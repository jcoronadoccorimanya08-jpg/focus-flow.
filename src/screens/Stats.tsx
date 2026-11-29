import { useState } from 'react';
import { ScreenHeader, SectionTitle, Segmented } from '../components/ui';
import { addDays, formatShort, weekdayShort, type ISODate } from '../lib/dates';
import { actMinutesOn, bestHour, bestStreak, byHour, bySubject, byWeekday, dailyBars, firstDay, goalOn, heatmap, hm, hours, laPazHour, minutesOn, mondayOf, napsOn, streak, totals, weekCompare, WEEKDAYS } from '../lib/engine';
import { rangeDates } from '../lib/dates';
import type { AppState } from '../lib/types';

type Range = 'semana' | 'mes' | 'todo';

export function StatsScreen({ state, today }: { state: AppState; today: ISODate }) {
  const [range, setRange] = useState<Range>('semana');
  const from = range === 'semana' ? mondayOf(today) : range === 'mes' ? (`${today.slice(0, 7)}-01` as ISODate) : firstDay(state);
  const tot = totals(state, from, today);
  const goal = goalOn(state, today);
  const todayMin = minutesOn(state, today);
  const run = streak(state, today);
  const best = bestStreak(state, today);
  const wk = weekCompare(state, today);
  const bars = dailyBars(state, range === 'todo' ? addDays(today, -29) : from, range === 'semana' ? addDays(from, 6) : today);
  const maxBar = Math.max(goal, ...bars.map((b) => b.minutes), 1);
  const wd = byWeekday(state, from, today);
  const maxWd = Math.max(1, ...wd);
  const hrs = byHour(state, from, today);
  const maxH = Math.max(1, ...hrs);
  const bh = bestHour(hrs);
  const bestWd = wd.some((v) => v > 0) ? WEEKDAYS[wd.indexOf(Math.max(...wd))] : null;
  const subs = bySubject(state, from, today);
  const heat = heatmap(state, today, 18);
  const topics = state.sessions
    .filter((s) => s.topic && s.date >= from && s.date <= today)
    .sort((a, b) => b.start.localeCompare(a.start))
    .slice(0, 10);

  return (
    <main className="screen stats">
      <ScreenHeader eyebrow="Cómo vas" title="Estadísticas" />
      <Segmented
        label="Periodo"
        value={range}
        onChange={setRange}
        options={[
          { id: 'semana', label: 'Esta semana' },
          { id: 'mes', label: 'Este mes' },
          { id: 'todo', label: 'Todo' },
        ]}
      />

      <div className="tiles">
        <div className="tile accent">
          <b>{hm(todayMin)}</b>
          <span>Hoy · meta {Math.min(100, Math.round((todayMin / goal) * 100))} %</span>
        </div>
        <div className="tile">
          <b>🔥 {run}</b>
          <span>
            {run === 1 ? 'día' : 'días'} seguidos con tu meta · récord {best}
          </span>
        </div>
        <div className="tile">
          <b className={wk.pct === null ? '' : wk.pct >= 0 ? 'up' : 'down'}>{wk.pct === null ? hm(wk.now) : `${wk.pct >= 0 ? '+' : ''}${wk.pct} %`}</b>
          <span>{wk.pct === null ? 'esta semana' : `que la semana pasada (${hm(wk.now)} vs ${hm(wk.before)})`}</span>
        </div>
        <div className="tile">
          <b>{hours(tot.minutes)}</b>
          <span>
            en total · {tot.sessions} {tot.sessions === 1 ? 'sesión' : 'sesiones'}
          </span>
        </div>
        <div className="tile">
          <b>{hm(tot.avgPerDay)}</b>
          <span>promedio por día ({hm(tot.avgPerActiveDay)} los días que estudiaste)</span>
        </div>
        <div className="tile">
          <b>{tot.goalPct} %</b>
          <span>
            de los días cumpliste tu meta ({tot.goalDays} de {tot.days})
          </span>
        </div>
        <div className="tile">
          <b>{tot.best ? hm(tot.best.minutes) : '—'}</b>
          <span>{tot.best ? `tu mejor día (${formatShort(tot.best.date)})` : 'tu mejor día'}</span>
        </div>
        <div className="tile">
          <b>✅ {tot.topicsDone}</b>
          <span>temas terminados{tot.withered ? ` · 🥀 ${tot.withered} secos` : ''}</span>
        </div>
      </div>

      <Activities state={state} from={from < firstDay(state) ? firstDay(state) : from} to={today} />

      <SectionTitle aside={`meta ${hm(goal)}`}>Minutos por día</SectionTitle>
      <section className="card chart-card">
        <div className={`bars ${bars.length > 10 ? 'dense' : ''}`} role="img" aria-label="Minutos estudiados cada día">
          <i className="goal-line" style={{ bottom: `calc(20px + (100% - 20px) * ${goal / maxBar})` }} aria-hidden="true" />
          {bars.map((b) => (
            <div key={b.date} className={`bar ${b.minutes >= goal ? 'met' : ''} ${b.date === today ? 'today' : ''} ${b.date > today ? 'future' : ''}`} title={`${formatShort(b.date)}: ${hm(b.minutes)}`}>
              <i style={{ height: `${(b.minutes / maxBar) * 100}%` }} />
              <span className="bar-lbl">{bars.length > 10 ? Number(b.date.slice(8)) : weekdayShort(b.date)}</span>
            </div>
          ))}
        </div>
      </section>

      <SectionTitle aside="últimas 18 semanas">Tu calendario de estudio</SectionTitle>
      <section className="card heat-card">
        <div className="heat" role="img" aria-label="Calendario de calor: más oscuro, más estudio">
          {heat.map((c) => (
            <i key={c.date} className={`l${c.level} ${c.future ? 'future' : ''} ${c.date === today ? 'today' : ''}`} title={`${formatShort(c.date)}: ${hm(c.minutes)}`} />
          ))}
        </div>
        <div className="heat-legend" aria-hidden="true">
          Menos <i className="l0" />
          <i className="l1" />
          <i className="l2" />
          <i className="l3" />
          <i className="l4" /> Meta
        </div>
      </section>

      <div className="two-col">
        <section>
          <SectionTitle aside={bestWd ? `rindes más los ${bestWd.toLowerCase()}` : undefined}>Por día de la semana</SectionTitle>
          <div className="card hbars">
            {WEEKDAYS.map((d, i) => (
              <div key={d} className="hbar">
                <span>{d}</span>
                <i style={{ width: `${(wd[i]! / maxWd) * 100}%` }} />
                <b>{hm(wd[i]!)}</b>
              </div>
            ))}
            <p className="fine">Promedio de cada día.</p>
          </div>
        </section>
        <section>
          <SectionTitle aside={bh !== null ? `mejor hora: ${String(bh).padStart(2, '0')}:00` : undefined}>Por hora</SectionTitle>
          <div className="card">
            <div className="hours" role="img" aria-label="A qué hora estudias">
              {hrs.map((m, h) => (
                <div key={h} className={`hour ${h === bh ? 'best' : ''}`} title={`${String(h).padStart(2, '0')}:00 · ${hm(m)}`}>
                  <i style={{ height: `${(m / maxH) * 100}%` }} />
                </div>
              ))}
            </div>
            <div className="hours-axis" aria-hidden="true">
              <span>0</span>
              <span>6</span>
              <span>12</span>
              <span>18</span>
              <span>23</span>
            </div>
            <p className="fine">{bh !== null ? `Te concentras mejor cerca de las ${String(bh).padStart(2, '0')}:00. Pon ahí lo más difícil.` : 'Todavía no hay sesiones en este periodo.'}</p>
          </div>
        </section>
      </div>

      <SectionTitle>Por materia</SectionTitle>
      <section className="card hbars">
        {!subs.length && <p className="muted">Todavía no hay sesiones en este periodo.</p>}
        {subs.map((x) => (
          <div key={x.id ?? 'none'} className="hbar subj">
            <span>
              <i className={`dot s${x.color}`} aria-hidden="true" /> {x.name}
            </span>
            <i style={{ width: `${x.pct}%` }} />
            <b>
              {hm(x.minutes)} · {x.pct} %
            </b>
          </div>
        ))}
      </section>

      <SectionTitle>Temas que estudiaste</SectionTitle>
      <section className="card list">
        {!topics.length && <p className="muted pad">Escribe «¿Qué vas a estudiar?» antes de empezar y aquí verás tu lista.</p>}
        {topics.map((s) => {
          const sub = state.subjects.find((x) => x.id === s.subjectId);
          const h = laPazHour(s.start);
          return (
            <div key={s.id} className="item">
              <span className="txt">
                <b>
                  {s.done ? '✅' : '•'} {s.topic}
                </b>
                <span>
                  {formatShort(s.date)} {String(h.hour).padStart(2, '0')}:{String(h.minute).padStart(2, '0')} · {hm(s.minutes)}
                  {sub ? ` · ${sub.name}` : ''}
                </span>
              </span>
            </div>
          );
        })}
      </section>
    </main>
  );
}

/** Lo que no es estudio también cuenta: lectura, ejercicio, meditar, Anki y siestas del periodo. */
function Activities({ state, from, to }: { state: AppState; from: ISODate; to: ISODate }) {
  const days = to >= from ? rangeDates(from, to) : [];
  const sum = (f: (d: ISODate) => number) => days.reduce((n, d) => n + f(d), 0);
  const rows = [
    { k: 'lec', emoji: '📖', label: 'Lectura libre', min: sum((d) => actMinutesOn(state, d, 'lectura', 'libre')) },
    { k: 'lecU', emoji: '📚', label: 'Lectura de la U', min: sum((d) => actMinutesOn(state, d, 'lectura', 'u')) },
    { k: 'gym', emoji: '🏋️', label: 'Ejercicio', min: sum((d) => actMinutesOn(state, d, 'ejercicio')) },
    { k: 'med', emoji: '🧘', label: 'Meditar', min: sum((d) => actMinutesOn(state, d, 'meditar')) },
    { k: 'anki', emoji: '🧠', label: 'Anki', min: sum((d) => actMinutesOn(state, d, 'anki')) },
  ].filter((r) => r.min > 0);
  const naps = sum((d) => napsOn(state, d).length);
  if (!rows.length && !naps) return null;
  return (
    <>
      <SectionTitle>Tus actividades</SectionTitle>
      <section className="card rows">
        {rows.map((r) => (
          <div key={r.k} className="row">
            <span className="row-txt">
              <b>
                {r.emoji} {r.label}
              </b>
            </span>
            <b>{hm(r.min)}</b>
          </div>
        ))}
        {naps > 0 && (
          <div className="row">
            <span className="row-txt">
              <b>☕ Café-siestas</b>
            </span>
            <b>{naps}</b>
          </div>
        )}
      </section>
    </>
  );
}
