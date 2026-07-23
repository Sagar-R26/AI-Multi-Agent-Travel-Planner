from backend import run_travel_agent_stream

user_input = input("Enter travel request: ")

print("\n=== Running Multi-Agent Travel Planner ===\n")

for chunk in run_travel_agent_stream(user_input=user_input, thread_id="test_user"):
    import json
    data = json.loads(chunk)
    event = data.get("event")

    if event == "agent_result":
        label = data.get("label", data.get("agent", ""))
        icon = data.get("icon", "")
        output = data.get("output", "")
        print(f"\n{'='*60}")
        print(f"{icon} {label}")
        print(f"{'='*60}")
        print(output[:500] + ("..." if len(output) > 500 else ""))
        print()

    elif event == "complete":
        print("\n✅ All agents completed!")
        print(f"Thread ID: {data.get('thread_id', 'N/A')}")
