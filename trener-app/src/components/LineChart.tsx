import { fmtDate } from '../lib/dates';

export interface Series { label: string; color: string; points: { x: string; y: number }[] }

/** Jednoduchý čiarový graf v SVG (os x = dátumy). */
export function LineChart({ series, height = 180, unit = '' }: { series: Series[]; height?: number; unit?: string }) {
  const all = series.flatMap((s) => s.points);
  if (all.length < 1) return <p className="muted small">Zatiaľ nie sú dáta.</p>;
  const W = 600, H = height, P = { l: 40, r: 12, t: 10, b: 24 };
  const xs = [...new Set(all.map((p) => p.x))].sort();
  const ys = all.map((p) => p.y);
  let min = Math.min(...ys), max = Math.max(...ys);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.1; min -= pad; max += pad;
  const x = (v: string) => P.l + (xs.length === 1 ? (W - P.l - P.r) / 2 : (xs.indexOf(v) / (xs.length - 1)) * (W - P.l - P.r));
  const y = (v: number) => P.t + (1 - (v - min) / (max - min)) * (H - P.t - P.b);
  const ticks = [min + pad, (min + max) / 2, max - pad];
  const labelEvery = Math.max(1, Math.ceil(xs.length / 6));
  return (
    <div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img">
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} stroke="#e5e7eb" />
            <text x={P.l - 6} y={y(t) + 4} textAnchor="end">{Math.round(t * 10) / 10}</text>
          </g>
        ))}
        {xs.map((v, i) => i % labelEvery === 0 && <text key={v} x={x(v)} y={H - 6} textAnchor="middle">{fmtDate(v).slice(3)}</text>)}
        {series.map((s) => (
          <g key={s.label}>
            <polyline fill="none" stroke={s.color} strokeWidth={2.5} points={s.points.map((p) => `${x(p.x)},${y(p.y)}`).join(' ')} />
            {s.points.map((p) => <circle key={p.x} cx={x(p.x)} cy={y(p.y)} r={3.5} fill={s.color}><title>{`${fmtDate(p.x)}: ${p.y} ${unit}`}</title></circle>)}
          </g>
        ))}
      </svg>
      {series.length > 1 && (
        <div className="row small">{series.map((s) => <span key={s.label} className="row" style={{ gap: 4 }}><span style={{ width: 10, height: 10, background: s.color, borderRadius: 2, display: 'inline-block' }} />{s.label}</span>)}</div>
      )}
    </div>
  );
}
