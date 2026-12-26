"use client";

import { useEffect, useState } from "react";

const FRAME_MS = 1000 / 12;

// Frames de la animación "hablando", recortados y alineados a partir de Sprites/.
const FRAMES = [1, 2, 3, 4, 5].map((n) => `/avatar/hablando-${n}.webp`);

export function SpriteAvatar({ isTalking }: { isTalking: boolean }) {
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (!isTalking) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const interval = setInterval(() => {
      setFrame((f) => (f + 1) % FRAMES.length);
    }, FRAME_MS);
    return () => clearInterval(interval);
  }, [isTalking]);

  // Todos los frames están montados y solo se alterna cuál se ve: así ninguno
  // parpadea la primera vez que habla. En reposo se muestra el primero.
  const visible = isTalking ? frame : 0;

  return (
    <div className="avatar" role="img" aria-label="Asesora de la tienda">
      {FRAMES.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt="" hidden={i !== visible} draggable={false} />
      ))}
    </div>
  );
}
