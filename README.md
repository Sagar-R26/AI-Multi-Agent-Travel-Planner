# ✈️ TripMate AI — A Multi-Agent Travel Planner with LangGraph

An AI-powered travel planner that turns a natural-language trip request into a practical travel plan with flight suggestions, hotel ideas, and a day-by-day itinerary. The project uses a multi-agent workflow built with LangGraph, LangChain, and FastAPI — with each agent's output streamed to the UI in real time.

## Project Preview

```
┌──────────────────────────────────────────────────────────────────────┐
│                         TripMate AI Travel Planner                   │
├─────────────────┬───────────────────┬───────────────────────────────┤
│  ┌───────────┐  │  ┌─────────────┐  │  ┌─────────────────────────┐ │
│  │  Enter    │  │  │ Agent Steps │  │  │  Final Travel Plan       │ │
│  │  Request  │  │  │ ✈️ Flights  │  │  │  Trip Summary            │ │
│  │  + Quick  │  │  │ 🏨 Hotels   │  │  │  Flight Info             │ │
│  │  Prompts  │  │  │ 📝 Itinerary│  │  │  Hotel Suggestions       │ │
│  └───────────┘  │  │ 🎯 Final    │  │  │  Day-by-Day Itinerary    │ │
│                 │  └─────────────┘  │  │  Estimated Budget         │ │
│  ┌───────────┐  │                   │  └─────────────────────────┘ │
│  │ SSE       │  │  ┌─────────────┐  │  ┌─────────────────────────┐ │
│  │ Streaming │──│──│ Real-time   │──│──│  Copy / Download PDF    │ │
│  │ per Agent │  │  │ Updates     │  │  │                         │ │
│  └───────────┘  │  └─────────────┘  │  └─────────────────────────┘ │
└─────────────────┴───────────────────┴───────────────────────────────┘
```

## Features

- **Multi-Agent Orchestration** — Four specialised LangGraph agents (flight research, hotel research, itinerary planning, final response) run in sequence, each building on the previous agent's output
- **Real-Time Streaming** — Each agent's output is pushed to the browser via Server-Sent Events (SSE) as soon as it finishes; you see the flight results appear before the hotel agent even starts
- **Flight Research** — AviationStack API integration with smart route parsing; supports city names, country names, IATA codes, and natural-language queries
- **Hotel Research** — Tavily web search for accommodation suggestions relevant to your destination
- **AI Itinerary Generation** — Groq LLM (llama-3.3-70b) creates a practical, budget-aware day-by-day travel plan
- **Structured Final Response** — A second LLM pass formats everything into a polished travel plan with sections: Trip Summary, Flight Information, Hotel Suggestions, Day-by-Day Itinerary, Estimated Budget, Final Recommendations
- **Conversation Persistence** — All threads and agent outputs are stored in MySQL, allowing session continuation
- **Quick Prompts** — Pre-built example trips (Japan, Dubai, Thailand, Global Flights) for instant testing
- **PDF Export** — Download any travel plan as a formatted PDF
- **Copy to Clipboard** — One-click copy of the full travel plan

## System Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│                     User (Browser UI)                                │
└──────────────────────────────┬───────────────────────────────────────┘
                               │
┌──────────────────────────────▼───────────────────────────────────────┐
│                         app.py (FastAPI Server)                      │
│  - Serves HTML/CSS/JS frontend    - POST /api/travel/stream (SSE)   │
│  - GET / (index.html)             - Wraps backend generator         │
└──────────────────────────────┬───────────────────────────────────────┘
                               │
┌──────────────────────────────▼───────────────────────────────────────┐
│                       backend.py (LangGraph Workflow)                │
│                                                                    │
│  ┌────────────┐   ┌────────────┐   ┌────────────┐   ┌───────────┐ │
│  │ Flight     │──▶│ Hotel      │──▶│ Itinerary  │──▶│ Final     │ │
│  │ Agent      │   │ Agent      │   │ Agent      │   │ Agent     │ │
│  │ (tool call)│   │ (tool call)│   │ (LLM call) │   │ (LLM call)│ │
│  └─────┬──────┘   └─────┬──────┘   └─────┬──────┘   └─────┬─────┘ │
│        │                │                │                │        │
│  ┌─────▼──────┐   ┌─────▼──────┐   ┌─────▼──────┐   ┌─────▼─────┐ │
│  │ Aviation   │   │ Tavily     │   │ Groq LLM   │   │ Groq LLM  │ │
│  │ Stack API  │   │ Web Search │   │ llama-3.3  │   │ llama-3.3 │ │
│  └────────────┘   └────────────┘   └────────────┘   └───────────┘ │
└─────────────────────────────────────────────────────────────────────┘
                               │
┌──────────────────────────────▼───────────────────────────────────────┐
│                    MySQL Database (Persistence)                     │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────────┐  │
│  │  conversations (thread_id, user_query, created_at)           │  │
│  │  agent_outputs (thread_id, agent_name, output, created_at)   │  │
│  └──────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────┘
```

### Data Flow

1. **Request** — User types a natural-language trip request and clicks Generate Plan
2. **Stream Start** — FastAPI returns a `text/event-stream` response; the frontend begins listening for SSE events
3. **Flight Agent** — LangGraph calls `flight_agent`; it parses destinations from the query and fetches live flight data from AviationStack API; the result is streamed to the frontend immediately
4. **Hotel Agent** — LangGraph calls `hotel_agent`; it searches Tavily for hotel recommendations; the result is streamed immediately
5. **Itinerary Agent** — LangGraph calls `itinerary_agent`; it sends the flight + hotel data to Groq LLM to generate a structured day-by-day itinerary; the result is streamed immediately
6. **Final Agent** — LangGraph calls `final_agent`; it sends all previous data to Groq LLM for a polished, formatted final travel plan; the result is streamed immediately
7. **Complete** — The frontend displays all agent outputs and the final formatted travel plan with copy/export options
8. **Persist** — Each step is saved to MySQL (`conversations` + `agent_outputs` tables) for session history

## Software Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| Frontend | Vanilla HTML/CSS/JS | Web UI with SSE streaming client |
| Backend | FastAPI + Uvicorn | REST API and SSE streaming server |
| Agent Framework | LangGraph | Multi-agent state graph orchestration |
| LLM | Groq (llama-3.3-70b-versatile) | Itinerary generation + final response formatting |
| Flight API | AviationStack | Live flight status data |
| Web Search | Tavily | Hotel and accommodation research |
| Database | MySQL 8+ | Session and agent output persistence |
| Graph Checkpointer | LangGraph MemorySaver | In-memory state management |
| Markdown Rendering | marked.js | Client-side markdown to HTML |
| PDF Export | html2pdf.js | Client-side PDF generation |

## Requirements

- **Python 3.10+**
- **MySQL 8+** — Running and accessible
- **API Keys** — Groq, AviationStack, and Tavily
- **4GB+ RAM** recommended

### Python Dependencies

```
langgraph>=1.2.0
langchain>=1.3.0
langchain-groq>=1.1.0
mysql-connector-python>=9.2.0
fastapi>=0.136.0
uvicorn>=0.48.0
tavily-python>=0.7.0
airportsdata>=20260315
pycountry>=26.2.0
requests>=2.34.0
python-dotenv>=1.2.0
jinja2>=3.1.0
certifi>=2025.0.0
```

## Setup

### 1. Clone the Repository

```bash
git clone https://github.com/Sagar-R26/AI-Multi-Agent-Travel-Planner.git
cd AI-Multi-Agent-Travel-Planner
```

### 2. Install Python Dependencies

```bash
pip install -r requirements.txt
```

### 3. Set Up MySQL Database

```sql
CREATE DATABASE tripmate CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

Tables are created automatically on first run.

### 4. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your API keys and MySQL credentials:

| Variable | Description |
|----------|-------------|
| `GROQ_API_KEY` | Groq API key (get at https://console.groq.com) |
| `AVIATIONSTACK_API_KEY` | AviationStack API key (get at https://aviationstack.com) |
| `TAVILY_API_KEY` | Tavily API key (get at https://tavily.com) |
| `DEFAULT_ORIGIN_IATA` | Default departure airport IATA code (default: DAC) |
| `MYSQL_HOST` | MySQL host (default: localhost) |
| `MYSQL_PORT` | MySQL port (default: 3306) |
| `MYSQL_USER` | MySQL username |
| `MYSQL_PASSWORD` | MySQL password |
| `MYSQL_DATABASE` | MySQL database name (default: tripmate) |

### 5. Run the Application

```bash
python app.py
```

Open **http://127.0.0.1:8000** in your browser.

## Usage

### Generate a Travel Plan

1. Type your travel request in the text area, or click a quick-prompt button
2. Click **Generate Plan**
3. Watch each AI agent process your request in real time — cards appear sequentially with spinner animations and expandable output
4. When the final response agent completes, the formatted travel plan appears with six sections
5. Click **Copy** to copy the plan to your clipboard, or **Download PDF** to save it

### Example Requests

| Prompt | Behaviour |
|--------|-----------|
| `Plan a complete 7 days Japan trip from Bangladesh under 2 lakhs` | Searches DAC→NRT flights, hotels in Japan, 7-day itinerary |
| `Plan a 5 days Dubai trip from Dhaka with flights, hotels and sightseeing` | Searches DAC→DXB flights, hotels in Dubai, 5-day itinerary |
| `Give me all country flight info` | Fetches global live flight data without location filtering |
| `Plan a 7 days Thailand trip from Bangladesh with budget hotels` | Searches DAC→BKK flights, budget hotels in Thailand |

### SSE Streaming

The frontend uses the Fetch API with a `ReadableStream` reader to consume SSE events from `POST /api/travel/stream`. Each event contains:

```json
{
  "event": "agent_result",
  "agent": "flight_agent",
  "label": "Flight Research Agent",
  "icon": "✈️",
  "output": "Live flights from DAC to NRT\n\nAirline: ...",
  "thread_id": "user_abc123"
}
```

The final event signals completion:

```json
{
  "event": "complete",
  "thread_id": "user_abc123"
}
```

## Configuration

All settings are controlled via environment variables in `.env`:

| Variable | Default | Description |
|----------|---------|-------------|
| `GROQ_API_KEY` | — | Groq API key for LLM access |
| `AVIATIONSTACK_API_KEY` | — | AviationStack API key for flight data |
| `TAVILY_API_KEY` | — | Tavily API key for web search |
| `DEFAULT_ORIGIN_IATA` | `DAC` | Default departure airport code |
| `MYSQL_HOST` | `localhost` | MySQL server address |
| `MYSQL_PORT` | `3306` | MySQL server port |
| `MYSQL_USER` | `root` | MySQL user |
| `MYSQL_PASSWORD` | — | MySQL password |
| `MYSQL_DATABASE` | `tripmate` | MySQL database name |

## Project Structure

```
tripmate-ai/
├── app.py                  # FastAPI entry point — routes, SSE streaming endpoint
├── backend.py              # LangGraph multi-agent workflow + MySQL persistence
├── test.py                 # CLI test script for the backend
├── requirements.txt        # Python dependencies
├── Dockerfile              # Docker build instructions
├── .env.example            # Environment variable template
├── .gitignore
├── static/
│   ├── style.css           # Full UI styling with agent-step animations
│   └── script.js           # SSE streaming client, agent card rendering
├── templates/
│   └── index.html          # Main page with agent steps + result sections
└── tools/
    ├── __init__.py
    ├── flight_tool.py      # AviationStack API wrapper + route parser
    └── tavily_tool.py      # Tavily web search wrapper
```

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/` | Serve the web interface |
| POST | `/api/travel/stream` | Submit travel request, returns SSE stream |
| GET | `/health` | Health check |

### Example POST Request

```bash
curl -X POST http://127.0.0.1:8000/api/travel/stream \
  -H "Content-Type: application/json" \
  -d '{"message":"Plan a 3-day trip to Tokyo with a budget of $1200"}'
```

The response is a `text/event-stream` with per-agent results.

## How the Workflow Works

1. **Flight Agent** — Parses departure/destination from the query using regex + airport database, fetches live flight data from AviationStack API
2. **Hotel Agent** — Searches Tavily for hotel recommendations relevant to the destination
3. **Itinerary Agent** — Sends flight + hotel data to Groq LLM with a structured prompt to generate a day-by-day itinerary
4. **Final Agent** — Sends all collected data to Groq LLM with a formatting prompt to produce a polished travel plan with sections

Each agent's output is streamed to the frontend immediately upon completion, so you see results accumulate in real time.

## Acknowledgements

- [LangGraph](https://langchain-ai.github.io/langgraph/) — Framework for building multi-agent state graphs
- [LangChain](https://www.langchain.com) — LLM integration framework
- [Groq](https://groq.com) — Fast LLM inference API
- [AviationStack](https://aviationstack.com) — Real-time flight data API
- [Tavily](https://tavily.com) — AI-optimised web search API
- [FastAPI](https://fastapi.tiangolo.com) — Modern Python web framework
- [airportsdata](https://github.com/mwengler/airportsdata) — Airport database package

  
 ## Author

**Sagar R**
- GitHub: https://github.com/Sagar-R26
- Project: AI Multi Agent Travel Planner

