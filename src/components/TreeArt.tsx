/**
 * El arbolito del día, dibujado a mano en SVG (diseño propio). Crece con tus minutos:
 * semilla → brota el tronco (25) → ramas (50) → hojas (60) → flores (2 h) → frutos (3 h).
 */
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * clamp(t, 0, 1);

/** Colores fijos (para la imagen que se guarda, que no lleva los estilos de la app). */
export interface TreeFills {
  ground: string;
  seed: string;
  wood: string;
  leaf: string;
  leaf2: string;
  light: string;
  flower: string;
  fruit: string;
  dry: string;
}

export const DAY_FILLS: TreeFills = { ground: '#7DA36A', seed: '#A0764F', wood: '#7A5232', leaf: '#3DBE6E', leaf2: '#2A9E59', light: '#7EE0A3', flower: '#FF8EC6', fruit: '#F2553A', dry: '#9C8F7C' };

export function TreeArt({
  minutes,
  size = 120,
  withered = false,
  label,
  x,
  y,
  fills,
  noGround = false,
}: {
  minutes: number;
  size?: number;
  withered?: boolean;
  label?: string;
  x?: number;
  y?: number;
  fills?: TreeFills;
  noGround?: boolean;
}) {
  const c = (name: string) => (fills ? undefined : name);
  const f = fills ? (k: keyof TreeFills) => (withered && k !== 'ground' && k !== 'seed' ? fills.dry : fills[k]) : () => undefined;
  const m = Math.max(0, minutes);
  const ground = 128;
  const trunkH = m <= 0 ? 0 : m < 60 ? lerp(10, 46, m / 60) : lerp(46, 62, (m - 60) / 120);
  const trunkW = m < 60 ? lerp(3, 7, m / 60) : lerp(7, 10, (m - 60) / 120);
  const top = ground - trunkH;
  const canopyR = m < 60 ? 0 : lerp(20, 34, (m - 60) / 120);
  const cls = withered ? 'tree withered' : 'tree';
  const flowers = m >= 120 ? Math.round(lerp(3, 9, (m - 120) / 60)) : 0;
  const fruits = m >= 180 ? 6 : 0;
  // Puntos fijos sobre la copa (siempre iguales para el mismo árbol).
  const spots = [
    [-0.55, -0.25],
    [0.5, -0.4],
    [-0.15, -0.75],
    [0.25, 0.15],
    [-0.6, 0.25],
    [0.65, 0.25],
    [0.05, -0.35],
    [-0.3, 0.45],
    [0.35, -0.85],
  ] as const;
  const cy = top - canopyR * 0.55;
  return (
    <svg className={fills ? undefined : cls} x={x} y={y} width={size} height={size * (140 / 120)} viewBox="0 0 120 140" role="img" aria-label={label ?? 'Tu arbolito'}>
      {!noGround && <ellipse className={c('tr-ground')} cx="60" cy={ground + 3} rx="40" ry="7" fill={f('ground')} />}
      {m <= 0 && <ellipse className={c('tr-seed')} cx="60" cy={ground - 2} rx="6" ry="4.5" fill={f('seed')} />}
      {m > 0 && <rect className={c('tr-trunk')} x={60 - trunkW / 2} y={top} width={trunkW} height={trunkH + 2} rx={trunkW / 2} fill={f('wood')} />}
      {m > 0 && m < 60 && (
        <g className={c('tr-sprout')} fill={f('leaf')}>
          <path d={`M60 ${top + 2} q -${lerp(6, 14, m / 50)} -${lerp(3, 8, m / 50)} -${lerp(10, 20, m / 50)} ${lerp(2, -2, m / 50)} q ${lerp(6, 12, m / 50)} ${lerp(6, 10, m / 50)} ${lerp(10, 20, m / 50)} -${lerp(2, -2, m / 50)}z`} />
          <path d={`M60 ${top + 2} q ${lerp(6, 14, m / 50)} -${lerp(4, 10, m / 50)} ${lerp(11, 22, m / 50)} -${lerp(1, 4, m / 50)} q -${lerp(6, 12, m / 50)} ${lerp(7, 12, m / 50)} -${lerp(11, 22, m / 50)} ${lerp(1, 4, m / 50)}z`} />
        </g>
      )}
      {m >= 50 && (
        <g className={c('tr-branch')} stroke={f('wood')} fill="none" strokeLinecap="round">
          <path d={`M60 ${top + trunkH * 0.45} l -${lerp(12, 20, (m - 50) / 70)} -${lerp(10, 16, (m - 50) / 70)}`} strokeWidth={lerp(2.5, 4, (m - 50) / 130)} />
          <path d={`M60 ${top + trunkH * 0.3} l ${lerp(12, 20, (m - 50) / 70)} -${lerp(12, 18, (m - 50) / 70)}`} strokeWidth={lerp(2.5, 4, (m - 50) / 130)} />
        </g>
      )}
      {m >= 50 && m < 60 && (
        <g className={c('tr-leaf')} fill={f('leaf')}>
          <circle cx={60 - 16} cy={top + trunkH * 0.45 - 14} r="6" />
          <circle cx={60 + 16} cy={top + trunkH * 0.3 - 15} r="6" />
          <circle cx="60" cy={top - 4} r="7" />
        </g>
      )}
      {canopyR > 0 && (
        <g className={c('tr-canopy')}>
          <circle cx="60" cy={cy} r={canopyR} fill={f('leaf')} />
          <circle cx={60 - canopyR * 0.75} cy={cy + canopyR * 0.35} r={canopyR * 0.68} fill={f('leaf2')} />
          <circle cx={60 + canopyR * 0.75} cy={cy + canopyR * 0.35} r={canopyR * 0.68} fill={f('leaf2')} />
          <circle className={c('tr-canopy-light')} cx={60 - canopyR * 0.25} cy={cy - canopyR * 0.35} r={canopyR * 0.45} fill={f('light')} opacity={fills ? 0.55 : undefined} />
        </g>
      )}
      {flowers > 0 &&
        spots.slice(0, flowers).map(([x, y], i) => <circle key={`f${i}`} className={c('tr-flower')} fill={f('flower')} cx={60 + x * canopyR} cy={cy + y * canopyR} r={canopyR * 0.1 + 1} />)}
      {fruits > 0 &&
        spots.slice(0, fruits).map(([x, y], i) => <circle key={`r${i}`} className={c('tr-fruit')} fill={f('fruit')} cx={60 + y * canopyR * 0.9} cy={cy + x * canopyR * 0.6 + canopyR * 0.15} r={canopyR * 0.13 + 1.2} />)}
    </svg>
  );
}
