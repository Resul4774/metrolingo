import { useEffect, useRef, type PointerEvent } from "react";

export type TracePoint = { x: number; y: number };
export type TraceStroke = TracePoint[];

export function MiniTraceCanvas({
  character,
  strokes,
  onChange,
  guide = true,
  locked = false,
}: {
  character: string;
  strokes: TraceStroke[];
  onChange: (strokes: TraceStroke[]) => void;
  guide?: boolean;
  locked?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<{ id: number; stroke: TraceStroke } | null>(null);
  const committed = useRef(strokes);
  const frame = useRef(0);

  function paint() {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const { width, height } = element;
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = getComputedStyle(element).color;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = Math.max(4, width / 42);
    ctx.lineCap = ctx.lineJoin = "round";
    const paths = pointer.current
      ? [...committed.current, pointer.current.stroke]
      : committed.current;
    for (const points of paths) {
      const first = points[0];
      ctx.beginPath();
      if (points.length === 1) {
        ctx.arc(
          first.x * width,
          first.y * height,
          ctx.lineWidth / 2,
          0,
          2 * Math.PI,
        );
        ctx.fill();
        continue;
      }
      ctx.moveTo(first.x * width, first.y * height);
      for (let i = 1; i < points.length - 1; i++) {
        const a = points[i],
          b = points[i + 1];
        ctx.quadraticCurveTo(
          a.x * width,
          a.y * height,
          ((a.x + b.x) * width) / 2,
          ((a.y + b.y) * height) / 2,
        );
      }
      const last = points.at(-1)!;
      ctx.lineTo(last.x * width, last.y * height);
      ctx.stroke();
    }
  }

  useEffect(() => {
    committed.current = strokes;
    paint();
  }, [strokes]);

  useEffect(() => {
    const element = canvas.current!;
    const observer = new ResizeObserver(() => {
      const bounds = element.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      element.width = Math.max(1, Math.round(bounds.width * scale));
      element.height = Math.max(1, Math.round(bounds.height * scale));
      paint();
    });
    observer.observe(element);
    const appRoot = element.closest(".app");
    const theme = new MutationObserver(paint);
    if (appRoot) {
      theme.observe(appRoot, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }
    return () => {
      observer.disconnect();
      theme.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, []);

  function sample(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const native = event.nativeEvent;
    const samples = native.getCoalescedEvents?.();
    return (samples?.length ? samples : [native]).map(
      ({ clientX, clientY }) => ({
        x: (clientX - bounds.left) / bounds.width,
        y: (clientY - bounds.top) / bounds.height,
      }),
    );
  }

  function redraw() {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(paint);
  }

  function finish(event: PointerEvent<HTMLCanvasElement>, save: boolean) {
    if (pointer.current?.id !== event.pointerId) return;
    const { stroke } = pointer.current;
    pointer.current = null;
    if (save) {
      const [end] = sample(event);
      const last = stroke.at(-1)!;
      if (end.x !== last.x || end.y !== last.y) stroke.push(end);
      committed.current = [...committed.current, stroke];
      onChange(committed.current);
    }
    redraw();
  }

  return (
    <div className="drawing-grid mini-trace-grid">
      {guide && (
        <span className="drawing-guide" lang="ja" aria-hidden>
          {character}
        </span>
      )}
      <canvas
        ref={canvas}
        aria-label={`${character} çizim alanı`}
        onPointerDown={(event) => {
          if (locked || pointer.current || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pointer.current = { id: event.pointerId, stroke: sample(event) };
          redraw();
        }}
        onPointerMove={(event) => {
          if (pointer.current?.id !== event.pointerId) return;
          for (const point of sample(event)) pointer.current.stroke.push(point);
          redraw();
        }}
        onPointerUp={(event) => finish(event, true)}
        onPointerCancel={(event) => finish(event, false)}
        onLostPointerCapture={(event) => finish(event, false)}
      />
    </div>
  );
}
