"use client";

import { useEffect, useRef, useState } from "react";

const FPS = 12;
const FRAME_MS = 1000 / FPS;

// Frames de la animación "hablando" (imagen 1 → 5 en la carpeta sprite).
const FRAMES = [
  "/sprite/sprite-01.png",
  "/sprite/sprite-02.png",
  "/sprite/sprite-03.png",
  "/sprite/sprite-04.png",
  "/sprite/sprite-05.png",
];

export function SpriteAvatar({ isTalking }: { isTalking: boolean }) {
  const [frame, setFrame] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Precargar los frames para que no parpadee la primera vez que habla.
  useEffect(() => {
    FRAMES.forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

  useEffect(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (isTalking) {
      intervalRef.current = setInterval(() => {
        setFrame((f) => (f + 1) % FRAMES.length);
      }, FRAME_MS);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isTalking]);

  // En idle se muestra el primer frame; al hablar se cicla por los 5 frames.
  const src = FRAMES[isTalking ? frame : 0];

  return (
    <div aria-label="Avatar" className="avatar-frame">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt="Avatar"
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          userSelect: "none",
          pointerEvents: "none",
        }}
      />
    </div>
  );
}
