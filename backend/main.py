import json
import os
import uuid
from typing import Annotated, NotRequired, Optional

import httpx
from dotenv import load_dotenv

# Cargar .env ANTES de importar langchain/deepagents (leen OPENAI_API_KEY al importar)
load_dotenv()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from deepagents import create_deep_agent
from deepagents.graph import DeepAgentState
from copilotkit import CopilotKitMiddleware, LangGraphAGUIAgent
from ag_ui_langgraph import add_langgraph_fastapi_endpoint
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import Command
from langchain_core.tools import InjectedToolCallId, StructuredTool
from langchain_core.messages import ToolMessage
from langchain_core.utils.function_calling import convert_to_openai_tool


class ComercialAgentState(DeepAgentState):
    """Extiende el state del Deep Agent con las vistas que consume el frontend.

    Sin declarar estos campos aquí, el grafo no los reconoce como parte de su
    schema de salida y `add_langgraph_fastapi_endpoint`/`LangGraphAGUIAgent`
    los filtraría del STATE_SNAPSHOT final que llega al frontend (agent.state).
    """

    catalogView: NotRequired[Optional[list]]
    quoteView: NotRequired[Optional[dict]]

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Prompt y catálogo compartidos (Deep Agent + Voice Agent) ──

COMERCIAL_SYSTEM_PROMPT = (
    "Eres un asistente comercial experto y entusiasta. "
    "Ayudas a clientes a buscar productos y crear cotizaciones de forma clara, "
    "amable y persuasiva. Hablas en español, con tono de vendedor profesional, "
    "breve y natural cuando respondes por voz."
)

_CATALOG = [
    {
        "id": 1,
        "name": "Laptop Pro 15",
        "type": "Portátil",
        "price": 1299.0,
        "stock": 12,
        "image": "https://picsum.photos/seed/laptop-pro-15/600/400",
        "characteristics": {
            "Pantalla": "15.6\" FHD IPS",
            "Procesador": "Intel Core i7",
            "RAM": "16 GB",
            "Almacenamiento": "512 GB SSD",
            "Peso": "1.8 kg",
        },
    },
    {
        "id": 2,
        "name": "Mouse Inalámbrico",
        "type": "Accesorio",
        "price": 29.9,
        "stock": 50,
        "image": "https://picsum.photos/seed/mouse-inalambrico/600/400",
        "characteristics": {
            "Conectividad": "Bluetooth 5.0",
            "DPI": "1600",
            "Botones": "6",
            "Batería": "Recargable",
            "Peso": "90 g",
        },
    },
    {
        "id": 3,
        "name": "Teclado Mecánico",
        "type": "Accesorio",
        "price": 89.0,
        "stock": 30,
        "image": "https://picsum.photos/seed/teclado-mecanico/600/400",
        "characteristics": {
            "Switch": "Mecánico Rojo",
            "Layout": "QWERTY ES",
            "Retroiluminación": "RGB",
            "Conexión": "USB-C",
            "Peso": "750 g",
        },
    },
]
# ── Tools del agente (se renderizan en el chat vía CopilotKit) ──
# Los docstrings son la ÚNICA fuente de verdad: de ellos se derivan tanto las
# tools del Deep Agent como los schemas JSON para el Realtime API (voz).


def search_product(
    query: str, tool_call_id: Annotated[str, InjectedToolCallId]
) -> Command:
    """Buscar productos en el catálogo comercial por nombre, tipo o características.

    Búsqueda parcial, sin distinguir mayúsculas/minúsculas, sobre name, type y
    los valores del dict characteristics de cada producto.

    Si el cliente pide ver el catálogo completo, pregunta qué tienes disponible
    o usa una expresión genérica, invoca esta tool con query vacía (""). Si la
    query está vacía, es genérica o no encuentra ninguna coincidencia, devuelve
    el catálogo COMPLETO en vez de una lista vacía, para que el cliente siempre
    vea algo.

    Devuelve cada producto con id, name, type, price, stock, image (URL) y
    characteristics (dict de especificaciones).

    Args:
        query: Término de búsqueda (nombre, tipo o característica del producto).
            Usa cadena vacía para listar todo el catálogo.
    """
    q = query.strip().lower()

    def matches(p: dict) -> bool:
        if q in p["name"].lower() or q in p["type"].lower():
            return True
        return any(q in str(v).lower() for v in p["characteristics"].values())

    results = [p for p in _CATALOG if matches(p)] if q else list(_CATALOG)
    if not results:
        results = list(_CATALOG)

    # Se actualiza el state del grafo directamente (no un evento transitorio)
    # para que catalogView sobreviva al STATE_SNAPSHOT final que lee el frontend.
    return Command(
        update={
            "catalogView": results,
            "quoteView": None,
            "messages": [
                ToolMessage(
                    content=json.dumps({"products": results}),
                    tool_call_id=tool_call_id,
                )
            ],
        }
    )


def create_quote(
    product_id: int,
    quantity: int,
    tool_call_id: Annotated[str, InjectedToolCallId],
) -> Command | dict:
    """Crear una cotización para un producto existente del catálogo.

    Valida que product_id exista en el catálogo, que quantity sea mayor que 0
    y que haya stock suficiente. Si alguna validación falla, devuelve
    {"error": "..."} en vez de fabricar una cotización — en ese caso pide al
    cliente que aclare qué producto y cantidad quiere.

    Enriquece la respuesta con datos del producto (product_name, product_image,
    unit_price) para que el frontend pueda pintar una tarjeta de cotización.
    Devuelve quote_id, product_id, product_name, product_image, quantity,
    unit_price y total.

    Args:
        product_id: ID del producto.
        quantity: Cantidad solicitada.
    """
    product = next((p for p in _CATALOG if p["id"] == product_id), None)
    if product is None:
        return {"error": f"Producto con id {product_id} no existe en el catálogo."}
    if quantity <= 0:
        return {"error": "La cantidad debe ser mayor que 0."}
    if quantity > product["stock"]:
        return {
            "error": (
                f"Stock insuficiente: quedan {product['stock']} unidades de "
                f"{product['name']}."
            )
        }

    unit_price = product["price"]
    total = round(unit_price * quantity, 2)
    quote = {
        "quote_id": f"Q-{uuid.uuid4().hex[:8].upper()}",
        "product_id": product_id,
        "product_name": product["name"],
        "product_image": product["image"],
        "quantity": quantity,
        "unit_price": unit_price,
        "total": total,
    }

    return Command(
        update={
            "quoteView": quote,
            "catalogView": None,
            "messages": [
                ToolMessage(content=json.dumps(quote), tool_call_id=tool_call_id)
            ],
        }
    )


def _realtime_tool(fn) -> dict:
    """Genera el schema de function tool del Realtime API desde una tool Python.

    Deriva name/description/parameters de la función (docstring + type hints)
    para no mantener dos definiciones a mano. `tool_call_id` es un arg
    inyectado y nunca debe aparecer en el schema que ve el modelo.
    """
    tool = StructuredTool.from_function(fn, parse_docstring=True)
    spec = convert_to_openai_tool(tool)["function"]
    params = spec["parameters"]
    # Salvaguarda: por si el arg inyectado se colara en el schema generado.
    params.get("properties", {}).pop("tool_call_id", None)
    if "required" in params:
        params["required"] = [r for r in params["required"] if r != "tool_call_id"]
    return {
        "type": "function",
        "name": spec["name"],
        "description": spec["description"],
        "parameters": params,
    }


REALTIME_TOOLS = [_realtime_tool(search_product), _realtime_tool(create_quote)]


# ── Deep Agent ──

agent = create_deep_agent(
    model="openai:gpt-4o",
    tools=[search_product, create_quote],
    middleware=[CopilotKitMiddleware()],
    system_prompt=COMERCIAL_SYSTEM_PROMPT,
    checkpointer=MemorySaver(),
    state_schema=ComercialAgentState,
)

# ── AG-UI endpoint (para CopilotKit) ──

add_langgraph_fastapi_endpoint(
    app=app,
    agent=LangGraphAGUIAgent(
        name="comercial_agent",
        description="Asistente comercial con herramientas de búsqueda y cotización.",
        graph=agent,
    ),
    path="/",
)


@app.get("/health")
async def health():
    """Health check sencillo."""
    return {"status": "ok"}


# ── Endpoint para mint ephemeral token de OpenAI Realtime API ──


@app.get("/realtime-token")
async def realtime_token():
    """Genera un token efímero para conectar por WebRTC al Realtime API.

    Inyecta el system prompt comercial y las tools (search_product, create_quote)
    para que la sesión de voz tenga la misma personalidad y capacidades que el
    Deep Agent.

    Devuelve el JSON de OpenAI solo si la creación tiene éxito; en cualquier
    fallo responde 500/502 con {"error": ...} para que el frontend no intente
    negociar WebRTC con un token inexistente.
    """
    api_key = os.environ.get("OPENAI_API_KEY")
    if not api_key:
        return JSONResponse(
            status_code=500,
            content={"error": "OPENAI_API_KEY no está configurada en el backend."},
        )

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0)) as client:
            response = await client.post(
                "https://api.openai.com/v1/realtime/client_secrets",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                    "OpenAI-Safety-Identifier": "comercial-agent",
                },
                json={
                    "session": {
                        "type": "realtime",
                        "model": "gpt-realtime-2.1",
                        "instructions": COMERCIAL_SYSTEM_PROMPT,
                        "tools": REALTIME_TOOLS,
                        "tool_choice": "auto",
                        "audio": {"output": {"voice": "marin"}},
                    }
                },
            )
    except httpx.HTTPError as exc:
        return JSONResponse(
            status_code=502,
            content={
                "error": "No se pudo contactar con OpenAI Realtime API "
                f"({exc.__class__.__name__})."
            },
        )

    if response.status_code != 200:
        return JSONResponse(
            status_code=502,
            content={
                "error": "OpenAI rechazó la creación del token efímero.",
                "openai_status": response.status_code,
            },
        )

    return response.json()


def main():
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8123, reload=True)


if __name__ == "__main__":
    main()
