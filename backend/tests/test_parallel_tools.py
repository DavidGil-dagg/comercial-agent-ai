"""Los modelos reales pueden llamar a varias herramientas en el mismo turno."""

from langchain_core.messages import AIMessage
from langgraph.graph import START, StateGraph
from langgraph.prebuilt import ToolNode


def run_tools(monkeypatch, *calls):
    monkeypatch.setenv("OPENAI_API_KEY", "sk-openai-test")
    import main

    graph = StateGraph(main.ComercialAgentState)
    graph.add_node("tools", ToolNode([main.search_product, main.create_quote]))
    graph.add_edge(START, "tools")
    tool_calls = [
        {"name": name, "args": args, "id": f"call_{i}"}
        for i, (name, args) in enumerate(calls)
    ]
    return graph.compile().invoke(
        {"messages": [AIMessage(content="", tool_calls=tool_calls)]}
    )


def test_two_searches_at_once(monkeypatch):
    state = run_tools(
        monkeypatch,
        ("search_product", {"query": "laptop"}),
        ("search_product", {"query": "mouse"}),
    )
    assert [m.type for m in state["messages"]] == ["ai", "tool", "tool"]
    assert [p["id"] for p in state["catalogView"]] == [2]


def test_search_and_quote_at_once_show_the_last_one(monkeypatch):
    state = run_tools(
        monkeypatch,
        ("search_product", {"query": "laptop"}),
        ("create_quote", {"items": [{"product_id": 1, "quantity": 2}]}),
    )
    assert state["quoteView"]["total"] == 2598.0
    assert state["catalogView"] is None
