import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { PLAN_RULE } from '../domain/progress';
import { formatDayShort, formatKg } from './format';

export type WeekPoint = { weekStart: string; kg: number };

/**
 * Weekly average weight as a single line (dataviz skill: one series, trend over time, so a line
 * in one hue, no legend). Drawn in CSS pixels at the real width, with label sizes taken from the
 * root font size, so it stays readable at 200 % font. Values are never only in the chart: the
 * list below it on the Progress screen is its table view.
 */
export function WeightChart({ points }: { points: WeekPoint[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; font: number } | null>(null);
  const [active, setActive] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const font = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setSize({ width: el.clientWidth, font });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [points.length >= 2]);

  if (points.length < 2) {
    return (
      <p class="message">
        The chart starts when you have two weeks with at least {PLAN_RULE.minWeighInsPerWeek} weigh-ins each.
        {points.length === 1 && ` Your first weekly average is ${formatKg(points[0]!.kg)}.`}
      </p>
    );
  }

  const shown = active ?? points.length - 1;
  const readout = `Week of ${formatDayShort(points[shown]!.weekStart)}: ${formatKg(points[shown]!.kg)}`;

  return (
    <figure class="chart" aria-label="Chart of weekly average weight">
      <p class="chart-readout" aria-hidden="true">
        {readout}
      </p>
      <div ref={box} class="chart-box">
        {size && <Plot points={points} width={size.width} font={size.font} active={shown} onActive={setActive} />}
      </div>
      <figcaption class="visually-hidden">
        Weekly average weight, from {formatKg(points[0]!.kg)} in the week of {formatDayShort(points[0]!.weekStart)} to{' '}
        {formatKg(points[points.length - 1]!.kg)} in the week of {formatDayShort(points[points.length - 1]!.weekStart)}. All values are in the list below.
      </figcaption>
    </figure>
  );
}

function niceStep(range: number): number {
  if (range <= 4) return 1;
  if (range <= 10) return 2;
  return 5;
}

function Plot({ points, width, font, active, onActive }: { points: WeekPoint[]; width: number; font: number; active: number; onActive: (i: number | null) => void }) {
  const label = font * 1.125; // 18 px at the default size
  const height = Math.round(Math.max(14 * font, 220));
  const pad = { top: label * 1.6, right: label * 1.2, bottom: label * 2, left: label * 2.8 };
  const plotW = Math.max(width - pad.left - pad.right, 10);
  const plotH = height - pad.top - pad.bottom;

  const values = points.map((p) => p.kg);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const step = niceStep(hi - lo);
  const yMin = Math.floor((lo - 0.25) / step) * step;
  const yMax = Math.ceil((hi + 0.25) / step) * step;
  const ticks: number[] = [];
  for (let v = yMin; v <= yMax + 1e-9; v += step) ticks.push(v);

  const x = (i: number) => pad.left + (points.length === 1 ? plotW / 2 : (i * plotW) / (points.length - 1));
  const y = (kg: number) => pad.top + ((yMax - kg) / (yMax - yMin)) * plotH;
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');

  // X labels: first and last always; the middle one only if it clears both with a gap.
  // A label like "28 Dec" is about 3.4 em wide in this font; first is start-anchored, last end-anchored.
  const labelW = label * 3.6;
  const gap = label;
  // With a big font the plot can be too narrow for two labels: then only the latest week is named.
  const lastIndex = points.length - 1;
  const xLabels = x(lastIndex) - labelW - gap > x(0) + labelW ? [0, lastIndex] : [lastIndex];
  const mid = Math.round(lastIndex / 2);
  if (xLabels.length === 2 && points.length > 2 && x(mid) - labelW / 2 > x(0) + labelW + gap && x(mid) + labelW / 2 < x(lastIndex) - labelW - gap) {
    xLabels.splice(1, 0, mid);
  }

  const nearest = (clientX: number, svg: SVGSVGElement) => {
    const r = svg.getBoundingClientRect();
    const px = clientX - r.left;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    return best;
  };
  const last = points.length - 1;

  return (
    <svg
      class="chart-svg"
      width={width}
      height={height}
      aria-hidden="true"
      onPointerMove={(e) => onActive(nearest(e.clientX, e.currentTarget))}
      onPointerDown={(e) => onActive(nearest(e.clientX, e.currentTarget))}
      onPointerLeave={() => onActive(null)}
    >
      {ticks.map((t) => (
        <g>
          <line class="chart-grid" x1={pad.left} x2={pad.left + plotW} y1={y(t)} y2={y(t)} />
          <text class="chart-text" x={pad.left - label * 0.4} y={y(t)} dy="0.35em" text-anchor="end">
            {t}
          </text>
        </g>
      ))}
      {xLabels.map((i) => (
        <text
          class="chart-text"
          x={x(i)}
          y={height - label * 0.5}
          text-anchor={i === last ? 'end' : i === 0 ? 'start' : 'middle'}
        >
          {formatDayShort(points[i]!.weekStart).slice(4)}
        </text>
      ))}
      <line class="chart-cross" x1={x(active)} x2={x(active)} y1={pad.top} y2={pad.top + plotH} />
      <path class="chart-line" d={path} />
      {points.map((p, i) => (
        <circle class={`chart-dot${i === active ? ' is-active' : ''}`} cx={x(i)} cy={y(p.kg)} r={i === active ? 7 : 5} />
      ))}
    </svg>
  );
}
