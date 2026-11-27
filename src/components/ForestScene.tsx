import { forwardRef } from 'react';
import { addDays, addMonths, rangeDates, weekday, type ISODate } from '../lib/dates';
import { goalMinutes, hours, minutesOn } from '../lib/engine';
import type { AppState } from '../lib/types';
import { DAY_FILLS, TreeArt } from './TreeArt';

export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const W = 1080;
const H = 1350;

/** Un número al azar, pero siempre el mismo para el mismo día (así el bosque no «baila»). */
function seeded(d: ISODate): number {
  let h = 0;
  for (const ch of d) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h % 1000) / 1000;
}

/**
 * Tu bosque del mes como paisaje: cada fila es una semana (la primera atrás, la última adelante) y cada día que
 * estudiaste es un árbol, más grande y con más vida cuantos más minutos le diste.
 */
export const ForestScene = forwardRef<SVGSVGElement, { state: AppState; month: string; today: ISODate }>(function ForestScene({ state, month, today }, ref) {
  const first = `${month}-01` as ISODate;
  const last = addDays(addMonths(first, 1), -1);
  const lead = (weekday(first) + 6) % 7;
  const days = rangeDates(first, last < today ? last : today);
  const weeks = Math.ceil((lead + rangeDates(first, last).length) / 7);
  const goal = goalMinutes(state.settings);
  let total = 0;
  let trees = 0;
  let goalDays = 0;
  const items = days.map((d) => {
    const m = minutesOn(state, d);
    total += m;
    if (m > 0) trees++;
    if (m >= goal) goalDays++;
    const idx = lead + Number(d.slice(8)) - 1;
    return { d, m, w: Math.floor(idx / 7), wd: idx % 7, dry: m === 0 && state.sessions.some((s) => s.date === d && s.withered) };
  });
  const [y, mo] = month.split('-').map(Number);
  const top = 330;
  const bottom = 1180;
  const rowGap = (bottom - top) / Math.max(1, weeks);
  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="scene" role="img" aria-label={`Tu bosque de ${MONTHS[(mo ?? 1) - 1]}: ${trees} árboles`}>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FCE6C8" />
          <stop offset="0.45" stopColor="#D8EEDB" />
          <stop offset="1" stopColor="#B9DDB8" />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill="url(#sky)" />
      <circle cx="880" cy="190" r="70" fill="#FFD27A" opacity="0.9" />
      <path d={`M0 ${top + 40} Q 270 ${top - 30} 540 ${top + 30} T 1080 ${top + 10} V ${H} H 0 Z`} fill="#A9D3A0" />
      <path d={`M0 ${top + 250} Q 300 ${top + 170} 600 ${top + 240} T 1080 ${top + 220} V ${H} H 0 Z`} fill="#93C68A" />
      <path d={`M0 ${top + 520} Q 320 ${top + 440} 640 ${top + 520} T 1080 ${top + 500} V ${H} H 0 Z`} fill="#7FB874" />
      <path d={`M0 ${bottom - 40} Q 280 ${bottom - 110} 560 ${bottom - 50} T 1080 ${bottom - 70} V ${H} H 0 Z`} fill="#6AA862" />
      <text x="60" y="110" fontFamily="Arial, Helvetica, sans-serif" fontSize="54" fontWeight="700" fill="#22372A">
        Mi bosque de {MONTHS[(mo ?? 1) - 1]}
      </text>
      <text x="60" y="165" fontFamily="Arial, Helvetica, sans-serif" fontSize="30" fill="#3D5A46">
        {y} · {trees} {trees === 1 ? 'árbol' : 'árboles'} · {hours(total)} de estudio
      </text>
      <text x="60" y="210" fontFamily="Arial, Helvetica, sans-serif" fontSize="26" fill="#557260">
        {goalDays} {goalDays === 1 ? 'día' : 'días'} con mi meta cumplida
      </text>
      {items.map((it) => {
        if (it.m <= 0 && !it.dry) return null;
        const depth = 0.6 + (it.w / Math.max(1, weeks - 1)) * 0.55;
        const size = 205 * depth;
        const jx = (seeded(it.d) - 0.5) * 50;
        const cx = 95 + it.wd * 148 + jx;
        const baseY = top + rowGap * (it.w + 0.85);
        return <TreeArt key={it.d} minutes={it.dry ? 30 : it.m} withered={it.dry} size={size} x={cx - size / 2} y={baseY - size * (140 / 120) * 0.93} fills={DAY_FILLS} noGround />;
      })}
      <text x={W / 2} y={H - 60} textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize="26" fill="#2E4A37" opacity="0.85">
        Focus Flow · cada árbol es un día de estudio
      </text>
    </svg>
  );
});

/** Convierte la escena en una imagen PNG. */
export async function sceneToPng(svg: SVGSVGElement): Promise<Blob> {
  const xml = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((ok, fail) => {
      img.onload = () => ok();
      img.onerror = () => fail(new Error('No se pudo dibujar la imagen.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('Sin lienzo');
    g.drawImage(img, 0, 0, W, H);
    return await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Sin imagen'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
