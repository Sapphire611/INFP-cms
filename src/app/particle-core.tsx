"use client";

import { useEffect, useRef } from "react";

export default function ParticleCore() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const controller = new AbortController();
    const { signal } = controller;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const pointer = { x: 0, y: 0, active: false };
    let strength = 0;
    let focusX = 0,
      focusY = 0;
    const dust = Array.from({ length: 160 }, () => [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random()]);
    const draw = (time: number) => {
      const t = motion.matches ? 0 : time / 1000;
      const w = canvas.width,
        h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const scale = Math.min(h / 21, w / 20);
      if (!scale) return;
      strength += ((pointer.active && !motion.matches ? 1 : 0) - strength) * 0.12;
      ctx.setTransform(scale, 0, 0, scale, w / 2, h / 2);
      const span = Math.min(38, w / (2 * scale));
      const gradient = ctx.createLinearGradient(-span * 0.8, -5, span * 0.8, 6);
      gradient.addColorStop(0, "#41bfff");
      gradient.addColorStop(0.4, "#b2faff");
      gradient.addColorStop(0.68, "#889aff");
      gradient.addColorStop(1, "#d776ff");
      ctx.fillStyle = gradient;
      ctx.globalCompositeOperation = "lighter";
      for (const [x, y, z] of dust) {
        const u = x * span;
        const v = y * (1 + z * 6) + Math.sin(x * 8 + t + z * 3) * 1.7;
        ctx.globalAlpha = Math.min(1, Math.abs(x) * 3) * (0.25 + 0.2 * Math.sin(t * 2 + z * 65));
        ctx.fillRect(u, v, 0.1 * z + 0.025, 0.1 * z + 0.025);
      }
      focusX += (pointer.x - focusX) * 0.12;
      focusY += (pointer.y - focusY) * 0.12;
      const columns = Math.ceil(span * 3.7);
      // Project successive rows of a rolling surface from back to front.
      for (let row = 0; row < 52; row++) {
        const z = row / 51;
        const perspective = 0.82 + 0.32 * z;
        const size = 0.055 + 0.079 * z;
        for (let i = -columns; i <= columns; i++) {
          const u = i / columns;
          const x = u * span * perspective;
          const envelope = Math.pow(1 - u * u, 1.6);
          const wave = 3.7 * Math.sin(6 * u + z * 3.6 - t * 0.52) + 1.9 * Math.sin(10 * u - z * 4 + t * 0.37);
          const y = (z - 0.5) * 5 + wave * envelope;
          const dx = focusX - x,
            dy = focusY - y;
          const influence = strength * Math.max(0, 1 - (dx * dx + dy * dy) / 48) ** 2;
          ctx.globalAlpha = envelope * (0.22 + 0.43 * z + 0.19 * influence);
          ctx.fillRect(x + dx * 0.08 * influence, y - 0.85 * influence, size, size);
        }
      }
      ctx.resetTransform();
      if (!motion.matches && !document.hidden) frame = requestAnimationFrame(draw);
    };
    function restart() {
      cancelAnimationFrame(frame);
      const ratio = Math.min(devicePixelRatio, 2);
      canvas.width = canvas.clientWidth * ratio;
      canvas.height = canvas.clientHeight * ratio;
      draw(performance.now());
    }
    const observer = new ResizeObserver(restart);
    observer.observe(canvas);
    motion.addEventListener("change", restart, { signal });
    document.addEventListener("visibilitychange", restart, { signal });
    canvas.addEventListener(
      "pointermove",
      (event) => {
        const box = canvas.getBoundingClientRect();
        const scale = Math.min(box.height / 21, box.width / 20);
        if (!scale) return;
        pointer.x = (event.clientX - box.left - box.width / 2) / scale;
        pointer.y = (event.clientY - box.top - box.height / 2) / scale;
        pointer.active = true;
      },
      { signal },
    );
    function release() {
      pointer.active = false;
    }
    canvas.addEventListener("pointerleave", release, { signal });
    window.addEventListener("blur", release, { signal });
    window.addEventListener("pointercancel", release, { signal });
    window.addEventListener(
      "pointerup",
      (event) => {
        if (event.pointerType === "touch") release();
      },
      { signal },
    );
    return () => {
      controller.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" />;
}
