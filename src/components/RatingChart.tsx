import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { StoredEvent } from "../lib/rating";

type Point = { rating: number; event: StoredEvent | null };
const H = 168, TOP = 14, BOTTOM = 26, LEFT = 44, RIGHT = 14;
const STEPS = [5, 10, 20, 25, 50, 100, 200, 500];
const n0 = (x: number) => String(Math.round(x)); // "1013", as everywhere in the app
const shortDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/**
 * A player's rating after each match, oldest on the left. Drag along it (or focus it and use the arrow keys) to read a
 * match; the readout sits above the line, clear of the finger. The matches listed under it hold the same numbers.
 */
export default function RatingChart({ points, title, name }: { points: Point[]; title: string; name: (id: string) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const last = points.length - 1;
  const lo = Math.min(...points.map((p) => p.rating)), hi = Math.max(...points.map((p) => p.rating));
  const step = STEPS.find((s) => (hi - lo) / s <= 3) ?? 1000;
  const min = Math.floor((lo - 1) / step) * step, max = Math.ceil((hi + 1) / step) * step;
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
  const x = (i: number) => LEFT + (i / last) * (w - LEFT - RIGHT);
  const y = (r: number) => TOP + ((max - r) / (max - min)) * (H - TOP - BOTTOM);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.rating).toFixed(1)}`).join("");

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setAt(Math.max(0, Math.min(last, Math.round(((px - LEFT) / (w - LEFT - RIGHT)) * last))));
  };
  const key = (e: KeyboardEvent) => {
    const to = { ArrowLeft: (at ?? last) - 1, ArrowRight: (at ?? last) + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(last, to)));
  };
  const i = at ?? last, p = points[i], e = p.event;
  const what = !e ? "before these matches"
    : `${shortDay(e.date)}, ${e.gamesFor}–${e.gamesAgainst} v ${name(e.opponentIds[0])} & ${name(e.opponentIds[1])}`;

  return (
    <figure className="rchart">
      <figcaption>
        <span className="rchart-title">{title}</span>
        <span className="rchart-read" aria-live="polite"><b>{n0(p.rating)}</b> <span className="muted small">{what}</span></span>
      </figcaption>
      <div ref={box}>
        {w > 0 && (
          <svg width={w} height={H} role="img" tabIndex={0} onKeyDown={key} onBlur={() => setAt(null)}
            aria-label={`${title}: from ${n0(points[0].rating)} to ${n0(points[last].rating)}. Use the arrow keys to read each match.`}
            onPointerDown={move} onPointerMove={move} onPointerLeave={() => setAt(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={LEFT} x2={w - RIGHT} y1={y(t)} y2={y(t)} className="rchart-grid" />
                <text x={LEFT - 8} y={y(t) + 4} textAnchor="end">{n0(t)}</text>
              </g>
            ))}
            {points[1]?.event && <text x={LEFT} y={H - 6}>{shortDay(points[1].event.date)}</text>}
            {points[last].event && points[last].event!.date !== points[1].event?.date && <text x={w - RIGHT} y={H - 6} textAnchor="end">{shortDay(points[last].event!.date)}</text>}
            {at !== null && <line x1={x(i)} x2={x(i)} y1={TOP} y2={H - BOTTOM} className="rchart-cross" />}
            <path d={`${path}L${x(last).toFixed(1)} ${H - BOTTOM}L${LEFT} ${H - BOTTOM}Z`} className="rchart-area" />
            <path d={path} className="rchart-line" />
            <circle cx={x(i)} cy={y(p.rating)} r={5} className="rchart-dot" />
          </svg>
        )}
      </div>
    </figure>
  );
}
