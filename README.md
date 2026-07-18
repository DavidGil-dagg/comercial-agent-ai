# 🚀 ComercialAgent

> **Tu agente de ventas impulsado por IA — con voz, avatar y cotizaciones en tiempo real.**

ComercialAgent es un asistente comercial inteligente que combina lo mejor de la IA conversacional con una experiencia de usuario inmersiva. Habla con él por voz, míralo "hablar" a través de un avatar animado y deja que gestione tu catálogo de productos y genere cotizaciones al instante.

## 👀 Vista previa

### Presentacion

<img src="./frontend/public/1.png" alt="Pantalla de presentacion de ComercialAgent" />

### Catalogo de productos

<img src="./frontend/public/2.png" alt="Vista del catalogo de productos en ComercialAgent" />

### Vista de producto

<img src="./frontend/public/3.png" alt="Vista de un producto en ComercialAgent" />

### Cotizacion generada

<img src="./frontend/public/4.png" alt="Vista de una cotizacion creada en ComercialAgent" />

---

## ✨ ¿Por qué ComercialAgent?

- 🎙️ **Voice Agent en tiempo real** — Conversa naturalmente con el agente usando la OpenAI Realtime API. Sin tipear, solo habla.
- 🧑‍💼 **Avatar animado** — Un avatar con animación por frames que "habla" mientras el agente responde, dándole vida a la interacción.
- 💬 **Chat limpio e inteligente** — Interfaz minimalista que muestra solo lo importante: las herramientas que el agente ejecuta y sus resultados.
- 🛒 **Catálogo y cotizaciones integradas** — Busca productos y genera cotizaciones profesionales sin salir de la conversación.
- 🤖 **Deep Agent con CopilotKit v2** — Potencia de LangGraph + la fluidez de la última generación de CopilotKit.

---

## 🏗️ Arquitectura

```
┌─────────────────────────────────────────────┐
│           Next.js Frontend (port 3000)       │
│                                              │
│  ┌───────────┐  ┌────────────────────────┐  │
│  │ SpriteAvat │  │  CopilotChat (v2)      │  │
│  │ (hablando) │  │  + useDefaultRenderTool│  │
│  └─────┬─────┘  └───────────┬────────────┘  │
│        │ isTalking           │               │
│  ┌─────┴─────┐               │               │
│  │VoiceAgent │               │               │
│  │ (WebRTC)  │               │               │
│  └─────┬─────┘               │               │
│        │                     │               │
│  ┌─────┴─────────────────────┴──────────┐   │
│  │  /api/copilotkit (CopilotRuntime)     │   │
│  │  → LangGraphHttpAgent                 │   │
│  └───────────────────┬──────────────────┘   │
└──────────────────────┼──────────────────────┘
                       │ HTTP (AG-UI)
┌──────────────────────┼──────────────────────┐
│      Python Backend (port 8123)             │
│                                             │
│  FastAPI                                    │
│  ├── "/" → AG-UI endpoint (Deep Agent)      │
│  ├── "/health" → health check               │
│  └── "/realtime-token" → ephemeral key      │
│                                             │
│  Deep Agent (deepagents + CopilotKitMW)     │
│  ├── Tools: search_product, create_quote    │
│  └── Model: openai:gpt-4o                   │
│                                             │
│  OpenAI Realtime API (gpt-realtime-2.1)     │
│  → mint ephemeral tokens for WebRTC         │
└─────────────────────────────────────────────┘
```

---

## 📁 Estructura del proyecto

```
ComercialAgent/
├── README.md                    # Este archivo
├── .agents/
│   └── skills/                # Skills de CopilotKit + LangChain/DeepAgents
├── backend/
│   ├── pyproject.toml        # uv project
│   ├── .env                   # OPENAI_API_KEY=tu_api_key
│   ├── langgraph.json         # Config LangGraph (para deploy)
│   └── main.py               # FastAPI + Deep Agent + realtime token
└── frontend/
    ├── package.json
    ├── next.config.ts
    ├── postcss.config.mjs      # Sin Tailwind (estilos inline/CSS puro)
    ├── .env.local             # LANGGRAPH_DEPLOYMENT_URL + NEXT_PUBLIC_BACKEND_URL
    ├── public/
    │   └── sprite/           # sprite-01.png … sprite-05.png (frames "hablando")
    ├── app/
    │   ├── layout.tsx         # CopilotKit provider (v2)
    │   ├── page.tsx           # Avatar + VoiceAgent + CopilotChat + tool rendering
    │   ├── globals.css        # Estilos limpios
    │   └── api/
    │       └── copilotkit/
    │           └── route.ts     # CopilotRuntime → LangGraphHttpAgent
    └── components/
        ├── SpriteAvatar.tsx    # Avatar por frames PNG
        ├── VoiceAgent.tsx      # Botón WebRTC + OpenAI Realtime API
        ├── ProductPanel.tsx    # Panel de catálogo (superpuesto al chat)
        └── QuotePanel.tsx      # Panel de cotización (superpuesto al chat)
```

---

## 🛠️ Prerequisitos

- **Node.js 20+** (probado con v24)
- **uv** (gestor de paquetes Python): https://docs.astral.sh/uv/
- **OpenAI API key** con acceso a Realtime API
- **Python 3.14+** (uv lo instala automáticamente)

---

## ⚡ Instalación rápida

### 1. Skills (ya instaladas)

```bash
# CopilotKit v2 skills
npx skills add CopilotKit/CopilotKit/skills -y

# LangChain / Deep Agents skills
npx skills add langchain-ai/langchain-skills -y
```

### 2. Backend (Python + uv)

```bash
cd backend
uv sync                 # Instala dependencias desde pyproject.toml
```

Configura tu API key en `backend/.env`:

```
OPENAI_API_KEY=sk-...
```

### 3. Frontend (Next.js)

```bash
cd frontend
npm install
```

`frontend/.env.local` ya viene configurado:

```
LANGGRAPH_DEPLOYMENT_URL=http://localhost:8123
NEXT_PUBLIC_BACKEND_URL=http://localhost:8123
```

---

## ▶️ Ejecución

Necesitas **dos terminales** corriendo en paralelo:

### Terminal 1 — Backend

```bash
cd backend
uv run main.py
```

Servidor en `http://localhost:8123`.

### Terminal 2 — Frontend

```bash
cd frontend
npm run dev
```

Abre `http://localhost:3000` y ¡empieza a vender! 🎉

---

## 💡 Cómo usarlo

1. **Chat inteligente** — Escribe un mensaje y el Deep Agent responde. Las tool calls (`search_product`, `create_quote`) se muestran con estado y resultado en tiempo real.
2. **Avatar con personalidad** — En reposo muestra un frame fijo; cuando habla, cicla por 5 frames animados.
3. **Voice Agent** — Pulsa "🎤 Conectar voz", concede permiso de micrófono y habla con el agente de forma natural.
4. **Paneles emergentes** — Al buscar productos o crear cotizaciones, un panel elegante se superpone al chat conservando el historial.

---

## 🧩 Componentes clave

### `SpriteAvatar.tsx`
Animación por frames PNG que da vida al agente. En idle muestra el frame 1; al hablar, cicla los 5 frames a 12 FPS.

### `VoiceAgent.tsx`
Conexión WebRTC directa a OpenAI Realtime API. Gestiona micrófono, audio remoto y detección de habla con limpieza automática de recursos ante cualquier error.

### `page.tsx` — Tool Rendering
Usa `useDefaultRenderTool` para renderizar todas las tool calls del agente en el chat de forma limpia y consistente.

### Backend — Tools y schemas
Los docstrings de `search_product` / `create_quote` son la única fuente de verdad: el endpoint `/realtime-token` genera los JSON schemas del Realtime API automáticamente.

---

## 📌 Notas técnicas

- **CopilotKit "v2"**: API v2 (`@copilotkit/react-core/v2`), no el versionado npm.
- **Deep Agents**: `create_deep_agent` con `CopilotKitMiddleware()`.
- **CORS**: backend permite `http://localhost:3000`.
- **Realtime model**: `gpt-realtime-2.1`.

---

## 🔧 Troubleshooting

| Problema | Solución |
|----------|----------|
| `Missing credentials` en backend | Pon `OPENAI_API_KEY` real en `backend/.env` |
| Frontend no conecta | Verifica backend en `:8123` y `LANGGRAPH_DEPLOYMENT_URL` |
| Avatar no se ve | Confirma que existen `sprite-01.png` … `sprite-05.png` |
| Voice agent da error en `/realtime-token` | API key sin acceso a Realtime API o inválida |
| Micrófono no funciona | Usa `localhost` y concede permiso en el navegador |

---

## 🚀 Próximos pasos

- [ ] Más animaciones de avatar (escuchando, pensando)
- [ ] Renderers específicos por tool
- [ ] Conectar voice agent al mismo Deep Agent
- [ ] Catálogo real con base de datos
- [ ] Deploy con LangGraph Platform

---

<p align="center">Hecho con ❤️ y mucho ☕ por el equipo de ComercialAgent</p>
