"use client";

import { useEffect, useState, type ReactElement } from "react";
import {
  CopilotChat,
  useAgent,
  useConfigureSuggestions,
  useCopilotKit,
  useDefaultRenderTool,
} from "@copilotkit/react-core/v2";
import { SpriteAvatar } from "@/components/SpriteAvatar";
import { VoiceAgent } from "@/components/VoiceAgent";
import { ProductPanel } from "@/components/ProductPanel";
import { QuotePanel } from "@/components/QuotePanel";
import { ToolCallNote } from "@/components/ToolCallNote";
import type { Product, Quote } from "@/lib/types";

const SUGGESTIONS = [
  { title: "Ver el catálogo", message: "Enséñame todo el catálogo" },
  {
    title: "Busco un portátil para trabajar",
    message: "Busco un portátil para trabajar",
  },
  {
    title: "Cotizar 4 teclados mecánicos",
    message: "Cotiza 4 teclados mecánicos",
  },
];

const CHAT_LABELS = {
  chatInputPlaceholder: "Escribe qué necesitas…",
  chatInputToolbarSendButtonLabel: "Enviar",
  chatInputToolbarStopButtonLabel: "Detener",
  chatInputToolbarAddButtonLabel: "Añadir",
  chatDisclaimerText:
    "Las respuestas las genera una IA. Revisa la cotización antes de usarla.",
  chatScrollToBottomLabel: "Ir al último mensaje",
  chatConnectingLabel: "Conectando…",
  assistantMessageToolbarCopyMessageLabel: "Copiar",
  assistantMessageToolbarCopyCodeLabel: "Copiar",
  assistantMessageToolbarCopyCodeCopiedLabel: "Copiado",
  assistantMessageToolbarRegenerateLabel: "Volver a responder",
  userMessageToolbarCopyMessageLabel: "Copiar",
  userMessageToolbarEditMessageLabel: "Editar",
};

function Welcome({
  input,
  suggestionView,
}: {
  input: ReactElement;
  suggestionView: ReactElement;
}) {
  return (
    <div className="welcome">
      <div className="welcome-body">
        <h2>Dime qué buscas y te preparo la cotización</h2>
        {suggestionView}
      </div>
      {input}
    </div>
  );
}

export default function Page() {
  const [voiceSpeaking, setVoiceSpeaking] = useState(false);
  const [chatFailed, setChatFailed] = useState(false);
  const { agent } = useAgent({ agentId: "comercial_agent" });
  const { copilotkit } = useCopilotKit();

  // Cada petición nueva (texto, voz o botón) retira el aviso de error anterior.
  useEffect(() => {
    const { unsubscribe } = agent.subscribe({
      onRunInitialized: () => setChatFailed(false),
    });
    return unsubscribe;
  }, [agent]);

  // Estado compartido del agente: el backend deja aquí el último catálogo o
  // cotización, venga la petición del chat o de la voz. Solo hay un panel a la
  // vez; la cotización tiene prioridad por ser lo más específico.
  const products = agent.state?.catalogView as Product[] | null | undefined;
  const quote = agent.state?.quoteView as Quote | null | undefined;
  const panelOpen = Boolean(quote || products);

  const showPanel = (view: { products?: Product[]; quote?: Quote }) =>
    agent.setState({
      ...agent.state,
      catalogView: view.products ?? null,
      quoteView: view.quote ?? null,
    });

  const requestQuote = (product: Product) => {
    agent.addMessage({
      id: crypto.randomUUID(),
      role: "user",
      content: `Quiero una cotización de ${product.name}`,
    });
    void copilotkit.runAgent({ agent });
  };

  useConfigureSuggestions({
    suggestions: SUGGESTIONS,
    available: "before-first-message",
  });

  useDefaultRenderTool(
    {
      render: ({ name, status, result }) => (
        <ToolCallNote
          name={name}
          done={status === "complete"}
          result={result}
          onShowProducts={(items) => showPanel({ products: items })}
          onShowQuote={(item) => showPanel({ quote: item })}
        />
      ),
    },
    // CopilotKit cambia la instancia del agente al conectar con el runtime; sin
    // esta dependencia, los botones actuarían sobre la instancia inicial.
    [agent]
  );

  // También mueve los labios mientras escribe la respuesta en el chat.
  const lastMessage = agent.messages.at(-1);
  const isWriting =
    agent.isRunning && lastMessage?.role === "assistant" && Boolean(lastMessage.content);

  return (
    <main className={panelOpen ? "shop has-panel" : "shop"}>
      <aside className="stage">
        <h1>ComercialAgent</h1>
        <SpriteAvatar isTalking={voiceSpeaking || isWriting} />
        <div className="counter">
          <VoiceAgent speaking={voiceSpeaking} onSpeakingChange={setVoiceSpeaking} />
        </div>
      </aside>

      {/* El chat NUNCA se desmonta: los paneles se abren al lado (o encima, en
          pantallas estrechas) y conserva historial, scroll y estado interno. */}
      <div className="chat">
        <CopilotChat
          labels={CHAT_LABELS}
          welcomeScreen={Welcome}
          onError={() => setChatFailed(true)}
        />
        {chatFailed && (
          <p className="chat-error" role="alert">
            No ha llegado la respuesta. Comprueba que el servidor está en marcha y que
            su clave de OpenAI es válida, y vuelve a enviar el mensaje.
          </p>
        )}
      </div>

      {quote ? (
        <QuotePanel key={quote.quote_id} quote={quote} onClose={() => showPanel({})} />
      ) : products ? (
        <ProductPanel
          products={products}
          busy={agent.isRunning}
          onRequestQuote={requestQuote}
          onClose={() => showPanel({})}
        />
      ) : null}
    </main>
  );
}
