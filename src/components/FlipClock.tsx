import { useEffect, useState } from 'react';
import type { FlipStyle } from '../lib/types';

/** Una tarjeta que voltea cuando cambia su número (como un reloj de mesa). */
function FlipCard({ value, flip, narrow = false }: { value: string; flip: FlipStyle; narrow?: boolean }) {
  const [cur, setCur] = useState(value);
  const [prev, setPrev] = useState(value);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (value === cur) return;
    setPrev(cur);
    setCur(value);
    setN((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const anim = flip !== 'simple' && prev !== cur;
  return (
    <div className={`flip-card ${flip} ${narrow ? 'narrow' : ''}`} aria-hidden="true">
      <div className="half top">
        <span>{cur}</span>
      </div>
      <div className="half bottom">
        <span>{anim ? prev : cur}</span>
      </div>
      {anim && (
        <>
          <div key={`t${n}`} className="flap top">
            <span>{prev}</span>
          </div>
          <div key={`b${n}`} className="flap bottom" onAnimationEnd={() => setPrev(cur)}>
            <span>{cur}</span>
          </div>
        </>
      )}
      <i className="hinge" />
    </div>
  );
}

function Colon() {
  return (
    <div className="flip-colon" aria-hidden="true">
      <i />
      <i />
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * «25:00» con dos tarjetas: minutos y segundos. Desde la primera hora son tres: horas, minutos y segundos
 * («1:22:05»), así siempre ves que el reloj corre. En modo Flow (`up`) cuenta hacia arriba.
 */
export function FlipClock({ ms, flip, label, up = false }: { ms: number; flip: FlipStyle; label: string; up?: boolean }) {
  const total = Math.max(0, up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const hms = h > 0;
  const min = hms ? Math.floor(total / 60) % 60 : Math.floor(total / 60);
  const sec = total % 60;
  const time = `${hms ? `${plural(h, 'hora', 'horas')}, ` : ''}${plural(min, 'minuto', 'minutos')} y ${plural(sec, 'segundo', 'segundos')}`;
  return (
    <div className={`flip-clock ${hms ? 'hms' : ''}`} role="timer" aria-label={`${label}: ${up ? 'llevas' : 'faltan'} ${time}`}>
      {hms && (
        <>
          <FlipCard value={String(h)} flip={flip} narrow />
          <Colon />
        </>
      )}
      <FlipCard value={String(min).padStart(2, '0')} flip={flip} />
      <Colon />
      <FlipCard value={String(sec).padStart(2, '0')} flip={flip} />
    </div>
  );
}

/** Un reloj normal (hora actual), para el modo pantalla completa. */
export function NowClock({ now, flip }: { now: number; flip: FlipStyle }) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now)).split(':');
  return (
    <div className="flip-clock now" role="timer" aria-label={`Son las ${h}:${m}`}>
      <FlipCard value={h ?? '00'} flip={flip} />
      <Colon />
      <FlipCard value={m ?? '00'} flip={flip} />
    </div>
  );
}
