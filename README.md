# ComercialAgent

Asesora comercial con IA para una tienda de informática. Atiende por voz o por chat, busca en el catálogo y prepara cotizaciones que se pueden imprimir o guardar en PDF.

![Pantalla de inicio: la asesora detrás del mostrador y el chat](./frontend/public/1.png)

| Catálogo | Cotización |
| --- | --- |
| ![Catálogo abierto junto al chat](./frontend/public/2.png) | ![Cotización de tres productos junto al chat](./frontend/public/4.png) |

Las capturas muestran el catálogo de ejemplo que incluye el proyecto. El texto de las respuestas es ilustrativo: el modelo lo redacta en cada conversación.

## Qué hace

- **Conversación por voz.** Se habla con la asesora en tiempo real y se la puede interrumpir. El avatar mueve los labios mientras responde.
- **Búsqueda flexible.** Entiende acentos, plurales, sinónimos («ordenador», «ratón») y un presupuesto máximo. Si nada encaja, lo dice y ofrece alternativas.
- **Cotizaciones de varios productos.** El código calcula los totales y comprueba el stock; el modelo nunca inventa un precio.
- **Todo a la vista.** Los productos y la cotización se abren junto al chat y se pueden volver a abrir desde la conversación.

## Puesta en marcha

### Requisitos

- [Node.js](https://nodejs.org) 20.9 o posterior
- [uv](https://docs.astral.sh/uv/), que instala Python 3.14 si no lo tienes
- Una clave de la [API de OpenAI](https://platform.openai.com/api-keys) con acceso a la Realtime API para la voz

### 1. Backend

```bash
cd backend
cp .env.example .env
uv sync
```

Escribe tu clave en `backend/.env` y arranca el servidor en `http://localhost:8123`:

```bash
uv run main.py
```

### 2. Frontend

En otra terminal:

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Abre `http://localhost:3000`. Usa `localhost` y no la IP del equipo: el backend solo acepta ese origen y el navegador lo exige para dar acceso al micrófono.

### 3. Pruébalo

- «Enséñame todo el catálogo»
- «Busco un portátil para trabajar»
- «Cotiza 2 laptops y 3 ratones»
- «¿Tienes algún accesorio por menos de 50?»

## Configuración

| Variable | Archivo | Por defecto | Para qué sirve |
| --- | --- | --- | --- |
| `OPENAI_API_KEY` | `backend/.env` | Obligatoria, salvo que uses un modelo local y no la voz | Chat y voz |
| `OPENAI_MODEL` | `backend/.env` | `gpt-6.1-terra` | Modelo del chat |
| `OPENAI_REASONING_EFFORT` | `backend/.env` | `low` con el modelo por defecto | Esfuerzo de razonamiento. No la definas con modelos que no razonan |
| `LOCAL_MODEL` | `backend/.env` | Sin definir | Identificador de un modelo local. Si está definido, el chat lo usa en vez de OpenAI |
| `LOCAL_MODEL_URL` | `backend/.env` | `http://localhost:1234/v1` | Dirección del servidor local |
| `LOCAL_MODEL_CONTEXT` | `backend/.env` | `16384` | Contexto con el que has cargado el modelo, en tokens |
| `LOCAL_REASONING_EFFORT` | `backend/.env` | Sin definir | Esfuerzo de razonamiento del modelo local, si lo admite |
| `LANGGRAPH_DEPLOYMENT_URL` | `frontend/.env.local` | `http://localhost:8123` | Dirección del agente para el servidor de Next.js |
| `NEXT_PUBLIC_BACKEND_URL` | `frontend/.env.local` | `http://localhost:8123` | Dirección del backend para el navegador (voz) |

### Usar un modelo local

El chat puede funcionar con [LM Studio](https://lmstudio.ai) en lugar de OpenAI. El modelo debe admitir llamadas a herramientas. Está probado con `google/gemma-4-12b-qat`, que ocupa 7,2 GB.

1. En LM Studio, elige un motor compatible con tu tarjeta gráfica. Con el motor de CPU las respuestas pueden tardar más de un minuto.
2. Carga el modelo y arranca el servidor:

   ```bash
   lms load <modelo> --context-length 16384
   lms server start
   ```

3. Define estas variables en `backend/.env` y reinicia el backend. `LOCAL_MODEL` es el identificador que muestra `lms ps`:

   ```env
   LOCAL_MODEL=google/gemma-4-12b-qat
   LOCAL_REASONING_EFFORT=none
   ```

Con `none`, Gemma responde sin razonar antes, que es bastante más rápido. No todos los modelos admiten ese valor.

La voz sigue usando la Realtime API de OpenAI, porque necesita un modelo de audio.

### Usar tu propio catálogo

Los productos están en la lista `CATALOG` de [`backend/catalog.py`](./backend/catalog.py). Cada uno lleva `id`, `name`, `type`, `price`, `stock`, `image` y `characteristics`. Guarda las imágenes en `frontend/public/products/` y pon en `image` la ruta, por ejemplo `/products/mi-producto.svg`.

El tono y las reglas de venta están en `_SALES_RULES`, en [`backend/main.py`](./backend/main.py). Las comparten el chat y la voz.

## Cómo funciona

```mermaid
flowchart LR
    subgraph Navegador
        Chat[Chat]
        Voz[Voz]
        Paneles[Productos y cotización]
    end
    Next["Next.js<br/>/api/copilotkit"]
    subgraph Backend["FastAPI, puerto 8123"]
        Agente["Deep Agent"]
        Catalogo["catalog.py<br/>búsqueda y totales"]
        Token["/realtime-token"]
    end
    Realtime["OpenAI Realtime API"]

    Chat --> Next
    Voz <-->|WebRTC| Realtime
    Voz -->|clave temporal| Token
    Voz -->|consultas| Next
    Next -->|AG-UI| Agente
    Agente --> Catalogo
    Agente -->|estado compartido| Paneles
```

- **Un solo agente para texto y voz.** La Realtime API decide cuándo hace falta consultar algo, pero la consulta la ejecuta el mismo Deep Agent del chat. Por eso las consultas de voz quedan en el mismo historial y abren los mismos paneles.
- **La clave de OpenAI no llega al navegador.** La voz se conecta con un token temporal que genera el backend.
- **Dos herramientas, una definición.** `search_product` y `create_quote` se describen en sus docstrings, y de ahí salen los esquemas del chat y de la voz.
- **Solo lo necesario.** El modelo no ve las herramientas de archivos, comandos y subagentes que Deep Agents incluye por defecto.

### Estructura

```
backend/
  main.py               Agente, instrucciones y API
  catalog.py            Catálogo, búsqueda y cotizaciones
  tests/                Pruebas de catalog.py
frontend/
  app/page.tsx          Página: escenario, chat y paneles
  app/globals.css       Paleta y distribución
  app/api/copilotkit/   Conexión con el agente
  components/           Avatar, voz, productos y cotización
  public/avatar/        Fotogramas del avatar
  public/products/      Ilustraciones del catálogo
Sprites/                Fotogramas originales del avatar
```

### Tecnologías

Next.js 16, React 19, CopilotKit (API v2), FastAPI, Deep Agents sobre LangGraph y `gpt-realtime-2.1` para la voz.

ESLint se mantiene en la versión 9 y TypeScript en la 6.0 porque los plugins de `eslint-config-next` todavía no admiten las siguientes.

## Desarrollo

Pruebas del backend:

```bash
cd backend
uv run pytest
```

Lint y compilación del frontend:

```bash
cd frontend
npm run lint
npm run build
```

## Solución de problemas

| Qué ves | Qué hacer |
| --- | --- |
| El backend no arranca y menciona `OPENAI_API_KEY` | Crea `backend/.env` a partir de `.env.example` y pon tu clave |
| «No ha llegado la respuesta» en el chat | Comprueba que el backend está en marcha, que la clave es válida y que tu cuenta tiene acceso al modelo |
| Error `Invalid input batch` con un modelo local | Vuelve a cargarlo con un tamaño de lote físico (*physical batch size*) de 2048 |
| «OpenAI no ha autorizado la voz» | La clave no es válida o no tiene acceso a la Realtime API |
| «El servidor no responde» al conectar la voz | Arranca el backend y revisa `NEXT_PUBLIC_BACKEND_URL` |
| El navegador no tiene permiso para el micrófono | Concédelo en la barra de direcciones y vuelve a conectar |

## Antes de publicarlo

El proyecto está pensado para ejecutarse en local. Para abrirlo a clientes reales falta:

- [ ] Proteger el backend con autenticación y límites de uso. Ahora cualquiera que llegue a `/realtime-token` puede gastar tu saldo de OpenAI, y el servidor escucha en toda la red local.
- [ ] Guardar las conversaciones en una base de datos. Ahora viven en memoria y se pierden al reiniciar.
- [ ] Conectar un catálogo real con stock actualizado.
- [ ] Permitir tu dominio en la configuración de CORS de `backend/main.py`.
