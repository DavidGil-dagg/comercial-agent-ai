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

export function VoiceAgent({
  onSpeakingChange,
}: {
  onSpeakingChange: (speaking: boolean) => void;
}) {
  const { agent } = useAgent({ agentId: "comercial_agent" });
  const [connected, setConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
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
    try {
      // 1. Token efímero desde el backend Python
      const tokenRes = await fetch(`${BACKEND_URL}/realtime-token`);
      if (!tokenRes.ok) {
        throw new Error(`Token error: ${tokenRes.status}`);
      }
      const tokenData = await tokenRes.json();
      const ephemeralKey = tokenData.value;
      if (!ephemeralKey) {
        throw new Error("El backend no devolvió una ephemeral key válida.");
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
        try {
          let output: string;
          try {
            const args = JSON.parse(ev.arguments || "{}");
            const instruction =
              ev.name === "search_product"
                ? `Busca productos con el término: "${args.query ?? ""}"`
                : ev.name === "create_quote"
                ? `Genera una cotización para el producto con id ${args.product_id} y cantidad ${args.quantity}`
                : `Ejecuta la acción "${ev.name}" con estos datos: ${JSON.stringify(args)}`;

            agent.addMessage({
              id: crypto.randomUUID(),
              role: "user",
              content: instruction,
            });
            const { newMessages } = await agent.runAgent();
            const reply = [...newMessages]
              .reverse()
              .find(
                (m) =>
                  m.role === "assistant" &&
                  typeof m.content === "string" &&
                  m.content.trim()
              );
            output = (reply?.content as string | undefined) ?? "Listo.";
          } catch (err) {
            console.error("Function call failed:", err);
            output = "Hubo un problema al procesar la solicitud.";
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
      // Liberar todo lo creado hasta el fallo (pc, AudioContext, micro…)
      cleanup();
    } finally {
      setConnecting(false);
    }
  }, [onSpeakingChange, agent, cleanup]);

  const disconnect = useCallback(() => {
    cleanup();
  }, [cleanup]);

  return (
    <button
      onClick={connected ? disconnect : connect}
      disabled={connecting}
      style={{
        padding: "14px 28px",
        border: "1px solid #ddd",
        borderRadius: 999,
        background: connected ? "#fee2e2" : "white",
        color: connected ? "#b91c1c" : "#111",
        cursor: connecting ? "wait" : "pointer",
        fontSize: 18,
        transition: "all 0.2s",
      }}
    >
      {connecting
        ? "Conectando…"
        : connected
        ? "Desconectar voz"
        : "🎤 Conectar voz"}
    </button>
  );
}
