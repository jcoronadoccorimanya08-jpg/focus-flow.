import { useEffect, useState } from 'react';
import type { FlipStyle } from '../lib/types';

/** Una tarjeta que voltea cuando cambia su número (como un reloj de mesa). */
function FlipCard({ value, flip }: { value: string; flip: FlipStyle }) {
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
    <div className={`flip-card ${flip}`} aria-hidden="true">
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

/**
 * «25:00» con dos tarjetas: minutos y segundos. En modo Flow (`up`) cuenta hacia arriba y, desde la primera
 * hora, muestra horas y minutos («1:05»).
 */
export function FlipClock({ ms, flip, label, up = false }: { ms: number; flip: FlipStyle; label: string; up?: boolean }) {
  const total = Math.max(0, up ? Math.floor(ms / 1000) : Math.ceil(ms / 1000));
  const hours = up && total >= 3600;
  const mm = hours ? String(Math.floor(total / 3600)) : String(Math.floor(total / 60)).padStart(2, '0');
  const ss = hours ? String(Math.floor(total / 60) % 60).padStart(2, '0') : String(total % 60).padStart(2, '0');
  const spoken = up
    ? `${label}: llevas ${Math.floor(total / 3600) ? `${Math.floor(total / 3600)} horas y ` : ''}${Math.floor(total / 60) % (hours ? 60 : 1000)} minutos`
    : `${label}: faltan ${Math.floor(total / 60)} minutos y ${total % 60} segundos`;
  return (
    <div className={`flip-clock ${hours ? 'hm' : ''}`} role="timer" aria-label={spoken}>
      <FlipCard value={mm} flip={flip} />
      <div className="flip-colon" aria-hidden="true">
        <i />
        <i />
      </div>
      <FlipCard value={ss} flip={flip} />
    </div>
  );
}

/** Un reloj normal (hora actual), para el modo pantalla completa. */
export function NowClock({ now, flip }: { now: number; flip: FlipStyle }) {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/La_Paz', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(now)).split(':');
  return (
    <div className="flip-clock now" role="timer" aria-label={`Son las ${h}:${m}`}>
      <FlipCard value={h ?? '00'} flip={flip} />
      <div className="flip-colon" aria-hidden="true">
        <i />
        <i />
      </div>
      <FlipCard value={m ?? '00'} flip={flip} />
    </div>
  );
}
