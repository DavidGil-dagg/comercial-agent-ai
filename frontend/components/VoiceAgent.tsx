"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAgent } from "@copilotkit/react-core/v2";

const BACKEND_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8123";

// RMS por encima de este umbral cuenta como "hablando"
const SPEAKING_THRESHOLD = 0.02;
// Mantener el estado "hablando" unos ms tras el último sonido para no parpadear
// entre palabras.
const SPEAKING_HOLD_MS = 250;

/** Fallo con un mensaje ya redactado para el cliente. */
class VoiceError extends Error {}

function describeError(err: unknown): string {
  if (err instanceof VoiceError) return err.message;
  if (err instanceof DOMException && err.name === "NotAllowedError") {
    return "El navegador no tiene permiso para usar el micrófono. Actívalo en la barra de direcciones y vuelve a conectar.";
  }
  if (err instanceof DOMException && err.name === "NotFoundError") {
    return "No se ha encontrado ningún micrófono. Conecta uno y vuelve a intentarlo.";
  }
  return "La voz no se ha podido conectar. Vuelve a intentarlo o escribe en el chat.";
}

/** Traduce la tool call de la voz a una petición para el Deep Agent. */
function toInstruction(name: string, args: Record<string, unknown>): string {
  if (name === "search_product") {
    const query = args.query
      ? `Busca productos con el término: "${args.query}"`
      : "Muestra el catálogo completo";
    return args.max_price ? `${query}, hasta $${args.max_price} por unidad` : query;
  }
  if (name === "create_quote" && Array.isArray(args.items)) {
    const lines = (args.items as { product_id: number; quantity: number }[])
      .map(
        (i) =>
          `${i.quantity} ${i.quantity === 1 ? "unidad" : "unidades"} del producto con id ${i.product_id}`
      )
      .join(" y ");
    return `Genera una cotización de ${lines}`;
  }
  return `Ejecuta la acción "${name}" con estos datos: ${JSON.stringify(args)}`;
}

export function VoiceAgent({
  speaking,
  onSpeakingChange,
}: {
  speaking: boolean;
  onSpeakingChange: (speaking: boolean) => void;
}) {
  const { agent } = useAgent({ agentId: "comercial_agent" });
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [consulting, setConsulting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSoundRef = useRef(0);
  // Cola para serializar las tool calls de voz: nunca dos runAgent en
  // paralelo sobre el mismo agente.
  const toolQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Limpieza única de todos los recursos WebRTC/audio. La usan disconnect,
  // el catch de connect (si falla a mitad) y el desmontaje del componente.
  const cleanup = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;

    dcRef.current?.close();
    dcRef.current = null;

    if (pcRef.current) {
      pcRef.current.getSenders().forEach((s) => s.track?.stop());
      pcRef.current.close();
      pcRef.current = null;
    }
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;

    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.srcObject = null;
      audioElRef.current = null;
    }

    lastSoundRef.current = 0;
    onSpeakingChange(false);
    setConsulting(false);
    setConnected(false);
  }, [onSpeakingChange]);

  const cleanupRef = useRef(cleanup);
  useEffect(() => {
    cleanupRef.current = cleanup;
  }, [cleanup]);

  // Si el componente se desmonta con la voz conectada, liberar micro/conexión.
  useEffect(() => () => cleanupRef.current(), []);

  const connect = useCallback(async () => {
    setConnecting(true);
    setError(null);
    try {
      // 1. Token efímero desde el backend Python
      const tokenRes = await fetch(`${BACKEND_URL}/realtime-token`).catch(() => {
        throw new VoiceError(
          "El servidor no responde. Comprueba que está en marcha y vuelve a conectar."
        );
      });
      if (!tokenRes.ok) {
        console.error("Realtime token error:", tokenRes.status, await tokenRes.text());
        throw new VoiceError(
          "OpenAI no ha autorizado la voz. Revisa la clave OPENAI_API_KEY del servidor."
        );
      }
      const tokenData = await tokenRes.json();
      const ephemeralKey = tokenData.value;
      if (!ephemeralKey) {
        throw new Error("El backend no devolvió un token efímero válido.");
      }

      // 2. Peer connection WebRTC (con STUN para funcionar detrás de NAT)
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });
      pcRef.current = pc;

      // Si la conexión ICE cae, reflejarlo en la UI y liberar recursos.
      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === "failed" ||
          pc.connectionState === "disconnected" ||
          pc.connectionState === "closed"
        ) {
          cleanup();
          setError("Se ha cortado la conexión de voz. Vuelve a conectarla para seguir.");
        }
      };

      // 3. Audio remoto (lo que dice el agente) + detección de "hablando"
      const audioEl = document.createElement("audio");
      audioEl.autoplay = true;
      audioElRef.current = audioEl;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      pc.ontrack = (e) => {
        audioEl.srcObject = e.streams[0];

        // Evita duplicar loops de detección si ontrack se dispara más de una vez
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }

        // AnalyserNode sobre el stream remoto para saber cuándo suena el audio.
        // NO conectamos al destino: el <audio> ya reproduce el sonido.
        const source = audioCtx.createMediaStreamSource(e.streams[0]);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const buf = new Uint8Array(analyser.fftSize);
        lastSoundRef.current = 0;

        const detect = () => {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / buf.length);
          const now = performance.now();
          if (rms > SPEAKING_THRESHOLD) {
            lastSoundRef.current = now;
          }
          onSpeakingChange(now - lastSoundRef.current < SPEAKING_HOLD_MS);
          rafRef.current = requestAnimationFrame(detect);
        };
        detect();
      };

      // 4. Micrófono local
      const ms = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = ms;
      pc.addTrack(ms.getTracks()[0]);

      // 5. Data channel para eventos del Realtime API.
      // Realtime sigue decidiendo CUÁNDO llamar search_product/create_quote,
      // pero la ejecución real se reenvía al Deep Agent (mismo hilo que el
      // chat de texto) vía agent.runAgent(), para que el resultado quede
      // reflejado en agent.state (catalogView/quoteView) igual que en texto.
      const dc = pc.createDataChannel("oai-events");
      dcRef.current = dc;

      const callTool = async (ev: {
        name: string;
        call_id: string;
        arguments: string;
      }): Promise<void> => {
        setConsulting(true);
        try {
          let output: string;
          try {
            const instruction = toInstruction(
              ev.name,
              JSON.parse(ev.arguments || "{}")
            );

            agent.addMessage({
              id: crypto.randomUUID(),
              role: "user",
              content: instruction,
            });
            const { newMessages } = await agent.runAgent();
            const lastText = (role: "tool" | "assistant") =>
              [...newMessages]
                .reverse()
                .map((m) => (m.role === role ? m.content : null))
                .find((c): c is string => typeof c === "string" && c.trim() !== "");
            const data = lastText("tool");
            const reply = lastText("assistant");
            if (!data && !reply) throw new Error("El agente no devolvió respuesta.");
            // `data` es el resultado exacto de la tool (precios, stock, total):
            // la voz no depende de lo que el chat haya decidido resumir.
            output = JSON.stringify({ data, reply });
          } catch (err) {
            console.error("Function call failed:", err);
            output = JSON.stringify({
              error: "No se pudo completar la consulta. No hay datos nuevos.",
            });
          }
          // Devolvemos el resultado al modelo para que continúe y hable la respuesta.
          dc.send(
            JSON.stringify({
              type: "conversation.item.create",
              item: {
                type: "function_call_output",
                call_id: ev.call_id,
                output,
              },
            })
          );
          dc.send(JSON.stringify({ type: "response.create" }));
        } catch (err) {
          console.error("No se pudo devolver el resultado al Realtime API:", err);
        } finally {
          setConsulting(false);
        }
      };

      dc.addEventListener("message", (e) => {
        let event: { type?: string } & Record<string, unknown>;
        try {
          event = JSON.parse(e.data);
        } catch {
          return; // mensaje no-JSON: ignorar
        }
        if (event.type === "response.function_call_arguments.done") {
          const ev = event as unknown as {
            name: string;
            call_id: string;
            arguments: string;
          };
          // Encadenar en la cola: las tool calls se ejecutan de una en una.
          toolQueueRef.current = toolQueueRef.current.then(() => callTool(ev));
        }
      });

      // 6. Handshake WebRTC con el Realtime API
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const sdpRes = await fetch("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        body: offer.sdp,
        headers: {
          Authorization: `Bearer ${ephemeralKey}`,
          "Content-Type": "application/sdp",
        },
      });
      if (!sdpRes.ok) {
        throw new Error(`Realtime handshake falló: ${sdpRes.status}`);
      }
      const answer = {
        type: "answer" as RTCSdpType,
        sdp: await sdpRes.text(),
      };
      await pc.setRemoteDescription(answer);

      setConnected(true);
    } catch (err) {
      console.error("Voice connection failed:", err);
      setError(describeError(err));
      // Liberar todo lo creado hasta el fallo (pc, AudioContext, micro…)
      cleanup();
    } finally {
      setConnecting(false);
    }
  }, [onSpeakingChange, agent, cleanup]);

  const disconnect = useCallback(() => {
    cleanup();
  }, [cleanup]);

  const status = connecting
    ? "Conectando…"
    : !connected
      ? "Pregunta por voz o escribe en el chat."
      : speaking
        ? "Hablando. Puedes interrumpir cuando quieras."
        : consulting
          ? "Un momento, lo consulto."
          : "Te escucho.";

  return (
    <div className="voice">
      {error ? (
        <p className="voice-status" role="alert">
          {error}
        </p>
      ) : (
        <p className="voice-status" role="status">
          {status}
        </p>
      )}
      <button
        type="button"
        className={connected ? "voice-button is-connected" : "voice-button"}
        onClick={connected ? disconnect : connect}
        disabled={connecting}
      >
        <MicIcon />
        {connected ? "Desconectar voz" : "Conectar voz"}
      </button>
    </div>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="9" y="2.5" width="6" height="12" rx="3" fill="currentColor" />
      <path
        d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
