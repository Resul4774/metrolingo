import { useEffect, useRef } from "react";

export function Canvas3D({ burst = false }: { burst?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const size = burst ? 360 : 108;
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.height = size * ratio;
    ctx.scale(ratio, ratio);
    ctx.translate(size / 2, size / 2);
    const colors = ["#53e5c4", "#ffac52", "#9475fc", "#52acff"];
    const points = Array.from({ length: 48 }, (_, i) => {
      const z = 1 - (i + 0.5) / 24,
        r = Math.sqrt(1 - z * z);
      return [r * Math.cos(i * 2.4), r * Math.sin(i * 2.4), z];
    });
    let frame = 0,
      visible = false,
      elapsed = 0,
      last = 0;
    function draw(time: number) {
      if (!ctx) return;
      elapsed += last ? Math.min(50, time - last) : 0;
      last = time;
      ctx.clearRect(-size / 2, -size / 2, size, size);
      if (burst) {
        const t = Math.min(1, elapsed / 950);
        if (t === 1) return;
        ctx.globalAlpha = Math.min(1, 3 * (1 - t));
        points.forEach(([x, y, z], i) => {
          const d = 135 * (1 - (1 - t) ** 3),
            scale = 300 / (300 - z * d);
          ctx.save();
          ctx.translate(x * d * scale, (y * d + 95 * t * t - 35 * t) * scale);
          ctx.rotate(i + t * 6);
          ctx.fillStyle = colors[i % 4];
          ctx.fillRect(-2 * scale, -4 * scale, 4 * scale, 8 * scale);
          ctx.restore();
        });
      } else {
        for (let ring = 0; ring < 3; ring++) {
          const a = elapsed * 0.00045 + (ring * Math.PI) / 3;
          ctx.strokeStyle = ["#0a446e", "#ffffff", "#0c6370"][ring];
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          for (let j = 0; j <= 72; j++) {
            const b = (j * Math.PI) / 36,
              x = 38 * Math.cos(b),
              y = 38 * Math.sin(b);
            const z = x * Math.sin(a),
              scale = 150 / (150 - z);
            const u = x * Math.cos(a) * scale,
              v = (y * 0.85 - z * 0.526) * scale;
            ctx.lineTo(u, v);
            if (j === 12 + ring * 16) {
              ctx.stroke();
              ctx.fillStyle = ctx.strokeStyle;
              ctx.beginPath();
              ctx.arc(u, v, 3 * scale, 0, Math.PI * 2);
              ctx.fill();
              ctx.beginPath();
              ctx.moveTo(u, v);
            }
          }
          ctx.stroke();
        }
      }
      frame = requestAnimationFrame(draw);
    }
    function sync() {
      cancelAnimationFrame(frame);
      last = 0;
      if (motion.matches) {
        ctx?.clearRect(-size / 2, -size / 2, size, size);
        return;
      }
      if (visible && !document.hidden) frame = requestAnimationFrame(draw);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(canvas);
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", sync);
    };
  }, [burst]);
  return (
    <canvas
      ref={ref}
      className={burst ? "celebration" : "orb"}
      aria-hidden="true"
    />
  );
}
