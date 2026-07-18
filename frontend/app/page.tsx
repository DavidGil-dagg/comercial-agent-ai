"use client";

import { useState } from "react";
import { CopilotChat, useAgent, useDefaultRenderTool } from "@copilotkit/react-core/v2";
import { SpriteAvatar } from "@/components/SpriteAvatar";
import { VoiceAgent } from "@/components/VoiceAgent";
import { ProductPanel } from "@/components/ProductPanel";
import { QuotePanel } from "@/components/QuotePanel";
import type { Product, Quote } from "@/lib/types";

export default function Page() {
  const [isTalking, setIsTalking] = useState(false);
  const { agent } = useAgent({ agentId: "comercial_agent" });

  // Estado compartido del agente: cuando la voice agent pide el catálogo o
  // una cotización, el backend devuelve el resultado y lo mostramos en
  // lugar del chat. Solo un panel puede estar activo a la vez; la
  // cotización tiene prioridad porque es la acción más reciente/específica.
  const catalogView = (agent.state?.catalogView as Product[] | undefined) ?? undefined;
  const quoteView = (agent.state?.quoteView as Quote | undefined) ?? undefined;
  const panelOpen = Boolean(quoteView || catalogView);

  // Renderizar TODAS las tool calls del Deep Agent en el chat (catch-all)
  useDefaultRenderTool({
    render: ({ name, status, parameters, result }) => {
      const params = parameters as Record<string, unknown> | undefined;
      const res = result as Record<string, unknown> | undefined;
      return (
      <div
        style={{
          margin: "8px 0",
          padding: "10px 12px",
          background: "#f5f5f5",
          borderRadius: 8,
          fontSize: 13,
        }}
      >
        <span style={{ fontWeight: 600 }}>
          {status === "complete" ? "✓" : "⏳"} {name}
        </span>
        {status === "inProgress" && params && (
          <pre style={{ marginTop: 6, fontSize: 12, color: "#555", whiteSpace: "pre-wrap" }}>
            {JSON.stringify(params, null, 2)}
          </pre>
        )}
        {status === "complete" && res && (
          <pre style={{ marginTop: 6, fontSize: 12, color: "#555", whiteSpace: "pre-wrap" }}>
            {JSON.stringify(res, null, 2)}
          </pre>
        )}
      </div>
      );
    },
  });

  return (
    <main className="app-layout">
      {/* Avatar + botón de voz (columna izquierda) */}
      <aside className="app-sidebar">
        <SpriteAvatar isTalking={isTalking} />
        <VoiceAgent onSpeakingChange={setIsTalking} />
      </aside>

      {/* Chat — única zona de interacción textual (columna derecha) */}
      <div className="app-chat">
        <div className="app-chat-inner">
          {/* El chat NUNCA se desmonta: al abrir un panel solo se oculta,
              para conservar historial, scroll y estado interno. */}
          <div style={{ visibility: panelOpen ? "hidden" : "visible", height: "100%" }}>
            <CopilotChat
              style={{ height: "100%" }}
              labels={{
                chatInputPlaceholder: "Escribe tu mensaje…",
                welcomeMessageText:
                  "¡Hola! Soy tu asistente comercial. ¿En qué puedo ayudarte?",
              }}
            />
          </div>

          {/* Panel superpuesto (catálogo o cotización) */}
          {quoteView ? (
            <div className="panel-overlay">
              <QuotePanel
                quote={quoteView}
                onClose={() => agent.setState({ ...agent.state, quoteView: null })}
              />
            </div>
          ) : catalogView ? (
            <div className="panel-overlay">
              <ProductPanel
                products={catalogView}
                onClose={() => agent.setState({ ...agent.state, catalogView: null })}
              />
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
