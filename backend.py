import os
import uuid
import json
import certifi
from dotenv import load_dotenv
from typing import TypedDict, Annotated, Iterator
import operator

import mysql.connector
from mysql.connector import Error as MySQLError

from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.memory import MemorySaver
from langchain_core.messages import AnyMessage, HumanMessage, AIMessage, SystemMessage
from langchain_groq import ChatGroq
from tools.tavily_tool import tavily_search
from tools.flight_tool import search_flights

load_dotenv()

os.environ["SSL_CERT_FILE"] = certifi.where()
os.environ["REQUESTS_CA_BUNDLE"] = certifi.where()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
if not GROQ_API_KEY:
    raise ValueError("GROQ_API_KEY is missing. Please add it to your .env file.")

llm = ChatGroq(model="llama-3.3-70b-versatile", api_key=GROQ_API_KEY)

AGENT_LABELS = {
    "flight_agent": "Flight Research Agent",
    "hotel_agent": "Hotel Research Agent",
    "itinerary_agent": "Itinerary Planning Agent",
    "final_agent": "Final Response Agent",
}

AGENT_ICONS = {
    "flight_agent": "✈️",
    "hotel_agent": "🏨",
    "itinerary_agent": "📝",
    "final_agent": "🎯",
}


class TravelState(TypedDict):
    messages: Annotated[list[AnyMessage], operator.add]
    user_query: str
    flight_results: str
    hotel_results: str
    itinerary: str
    llm_calls: int


def get_mysql_connection():
    try:
        conn = mysql.connector.connect(
            host=os.getenv("MYSQL_HOST", "localhost"),
            port=int(os.getenv("MYSQL_PORT", "3306")),
            user=os.getenv("MYSQL_USER", "root"),
            password=os.getenv("MYSQL_PASSWORD", ""),
            database=os.getenv("MYSQL_DATABASE", "tripmate"),
        )
        return conn
    except MySQLError as e:
        print(f"MySQL connection error: {e}")
        return None


def init_mysql():
    conn = get_mysql_connection()
    if not conn:
        print("Warning: MySQL not available. Running without persistence.")
        return
    try:
        cursor = conn.cursor()
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS conversations (
                id INT AUTO_INCREMENT PRIMARY KEY,
                thread_id VARCHAR(64) UNIQUE NOT NULL,
                user_query TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS agent_outputs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                thread_id VARCHAR(64) NOT NULL,
                agent_name VARCHAR(50) NOT NULL,
                output LONGTEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (thread_id) REFERENCES conversations(thread_id)
            )
        """)
        conn.commit()
    except MySQLError as e:
        print(f"MySQL init error: {e}")
    finally:
        conn.close()


def save_conversation(thread_id, user_query):
    conn = get_mysql_connection()
    if not conn:
        return
    try:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO conversations (thread_id, user_query) VALUES (%s, %s) ON DUPLICATE KEY UPDATE user_query = %s",
            (thread_id, user_query, user_query),
        )
        conn.commit()
    except MySQLError as e:
        print(f"MySQL save conversation error: {e}")
    finally:
        conn.close()


def save_agent_output(thread_id, agent_name, output):
    conn = get_mysql_connection()
    if not conn:
        return
    try:
        cursor = conn.cursor()
        cursor.execute(
            "INSERT INTO agent_outputs (thread_id, agent_name, output) VALUES (%s, %s, %s)",
            (thread_id, agent_name, output),
        )
        conn.commit()
    except MySQLError as e:
        print(f"MySQL save agent output error: {e}")
    finally:
        conn.close()


def flight_agent(state: TravelState):
    query = state["user_query"]
    flight_data = search_flights(query)
    return {
        "flight_results": flight_data,
        "messages": [AIMessage(content="Flight results fetched.")],
        "llm_calls": state.get("llm_calls", 0) + 1,
    }


def hotel_agent(state: TravelState):
    query = f"Best hotels for {state['user_query']}"
    hotel_results = tavily_search(query)
    return {
        "hotel_results": hotel_results,
        "messages": [AIMessage(content="Hotel information fetched.")],
        "llm_calls": state.get("llm_calls", 0) + 1,
    }


def itinerary_agent(state: TravelState):
    prompt = f"""
Create a complete travel itinerary.

User Query:
{state['user_query']}

Flight Results:
{state['flight_results']}

Hotel Results:
{state['hotel_results']}

Make the itinerary practical, budget-aware, and easy to follow.
"""
    response = llm.invoke([
        SystemMessage(content="You are an expert travel planner."),
        HumanMessage(content=prompt),
    ])
    return {
        "itinerary": response.content,
        "messages": [response],
        "llm_calls": state.get("llm_calls", 0) + 1,
    }


def final_agent(state: TravelState):
    final_prompt = f"""
Generate the final travel response for the user.

User Request:
{state['user_query']}

Flights:
{state['flight_results']}

Hotels:
{state['hotel_results']}

Itinerary:
{state['itinerary']}

Format the final answer beautifully using these sections:

1. Trip Summary
2. Flight Information
3. Hotel Suggestions
4. Day-by-Day Itinerary
5. Estimated Budget
6. Final Recommendations

Important:
- Be clear and practical.
- Mention that live flight API may not provide ticket prices if pricing is unavailable.
- Keep the response useful for real travel planning.
"""
    response = llm.invoke([
        SystemMessage(content="You are a professional AI travel booking assistant."),
        HumanMessage(content=final_prompt),
    ])
    return {
        "messages": [response],
        "llm_calls": state.get("llm_calls", 0) + 1,
    }


graph = StateGraph(TravelState)

graph.add_node("flight_agent", flight_agent)
graph.add_node("hotel_agent", hotel_agent)
graph.add_node("itinerary_agent", itinerary_agent)
graph.add_node("final_agent", final_agent)

graph.add_edge(START, "flight_agent")
graph.add_edge("flight_agent", "hotel_agent")
graph.add_edge("hotel_agent", "itinerary_agent")
graph.add_edge("itinerary_agent", "final_agent")
graph.add_edge("final_agent", END)

checkpointer = MemorySaver()
travel_graph = graph.compile(checkpointer=checkpointer)

init_mysql()


def run_travel_agent_stream(user_input: str, thread_id: str | None = None) -> Iterator[str]:
    if not thread_id:
        thread_id = f"user_{uuid.uuid4().hex}"

    save_conversation(thread_id, user_input)

    config = {"configurable": {"thread_id": thread_id}}

    input_data = {
        "messages": [HumanMessage(content=user_input)],
        "user_query": user_input,
        "flight_results": "",
        "hotel_results": "",
        "itinerary": "",
        "llm_calls": 0,
    }

    for event in travel_graph.stream(input_data, config):
        for node_name, state_update in event.items():
            label = AGENT_LABELS.get(node_name, node_name)
            icon = AGENT_ICONS.get(node_name, "🤖")

            agent_output = ""
            if node_name == "flight_agent":
                agent_output = state_update.get("flight_results", "")
            elif node_name == "hotel_agent":
                agent_output = state_update.get("hotel_results", "")
            elif node_name == "itinerary_agent":
                agent_output = state_update.get("itinerary", "")
            elif node_name == "final_agent":
                messages = state_update.get("messages", [])
                if messages:
                    agent_output = messages[-1].content if hasattr(messages[-1], "content") else str(messages[-1])

            save_agent_output(thread_id, node_name, agent_output)

            yield json.dumps({
                "event": "agent_result",
                "agent": node_name,
                "label": label,
                "icon": icon,
                "output": agent_output,
                "thread_id": thread_id,
            })

    if not thread_id:
        thread_id = "unknown"

    yield json.dumps({
        "event": "complete",
        "thread_id": thread_id,
    })
