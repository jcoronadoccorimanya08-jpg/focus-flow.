import { useRef, useState } from 'react';
import { ForestScene, MONTHS as MONTHS_LOWER, sceneToPng } from '../components/ForestScene';
import { Icon } from '../components/Icon';
import { TreeArt } from '../components/TreeArt';
import { ConfirmDialog, ScreenHeader, Segmented, Sheet } from '../components/ui';
import { addDays, addMonths, formatLong, rangeDates, weekday, type ISODate } from '../lib/dates';
import { activeSubjects, counted, goalOn, hm, hours, isStudy, laPazHour, minutesOn, sessionsOn, totals, treeOf, TREE_STAGES } from '../lib/engine';
import { ACTIVITIES, activityDef } from '../lib/config';
import type { ActivityId } from '../lib/types';
import { toast } from '../lib/feedback';
import { actions } from '../lib/store';
import type { AppState, Session } from '../lib/types';

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export function ForestScreen({ state, today }: { state: AppState; today: ISODate }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState<ISODate | null>(null);
  const [view, setView] = useState<'calendario' | 'paisaje'>('calendario');
  const [saving, setSaving] = useState(false);
  const sceneRef = useRef<SVGSVGElement>(null);
  const first = `${month}-01` as ISODate;
  const last = addDays(addMonths(first, 1), -1);
  const lead = (weekday(first) + 6) % 7;
  const days = rangeDates(first, last);
  const tot = totals(state, first, last < today ? last : today);
  const trees = days.filter((d) => d <= today && minutesOn(state, d) > 0).length;
  const [y, m] = month.split('-').map(Number);

  return (
    <main className="screen">
      <ScreenHeader eyebrow="Cada día de estudio es un árbol" title="Tu bosque" />
      <div className="month-nav">
        <button type="button" className="icon-btn" aria-label="Mes anterior" onClick={() => setMonth(addMonths(first, -1).slice(0, 7))}>
          <Icon name="chevronLeft" />
        </button>
        <b>
          {MONTHS[(m ?? 1) - 1]} {y}
        </b>
        <button type="button" className="icon-btn" aria-label="Mes siguiente" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(addMonths(first, 1).slice(0, 7))}>
          <Icon name="chevronRight" />
        </button>
      </div>
      <p className="forest-sum">
        🌳 {trees} {trees === 1 ? 'árbol' : 'árboles'} · {hours(tot.minutes)} · {tot.goalDays} {tot.goalDays === 1 ? 'día' : 'días'} con tu meta{tot.withered ? ` · 🥀 ${tot.withered} ${tot.withered === 1 ? 'seco' : 'secos'}` : ''}
      </p>

      <Segmented
        label="Cómo ver tu bosque"
        value={view}
        onChange={setView}
        options={[
          { id: 'calendario', label: '🗓️ Calendario' },
          { id: 'paisaje', label: '🏞️ Paisaje' },
        ]}
      />
      {view === 'paisaje' && (
        <section className="card scene-card">
          <ForestScene ref={sceneRef} state={state} month={month} today={today} />
          <p className="fine">Cada fila es una semana (la primera atrás) y cada árbol, un día que estudiaste: más minutos, más grande y con más vida.</p>
          <button
            type="button"
            className="btn primary"
            disabled={saving}
            onClick={async () => {
              if (!sceneRef.current) return;
              setSaving(true);
              try {
                const blob = await sceneToPng(sceneRef.current);
                const name = `mi-bosque-${MONTHS_LOWER[(m ?? 1) - 1]}-${y}.png`;
                const file = new File([blob], name, { type: 'image/png' });
                if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
                  try {
                    await navigator.share({ files: [file], title: 'Mi bosque' });
                  } catch (err) {
                    if (!(err instanceof DOMException && err.name === 'AbortError')) throw err;
                  }
                } else {
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = name;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  setTimeout(() => URL.revokeObjectURL(url), 2000);
                  toast('Imagen guardada en Descargas 🖼️', 'success');
                }
              } catch {
                toast('No se pudo crear la imagen.', 'error');
              } finally {
                setSaving(false);
              }
            }}
          >
            <Icon name="image" size={18} /> {saving ? 'Creando…' : 'Guardar o compartir la imagen'}
          </button>
        </section>
      )}

      <section className={`card forest ${view === 'paisaje' ? 'hidden' : ''}`}>
        <div className="forest-grid" role="grid" aria-label="Tu bosque del mes">
          {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
            <span key={i} className="forest-wd" aria-hidden="true">
              {d}
            </span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`e${i}`} />
          ))}
          {days.map((d) => {
            const mins = minutesOn(state, d);
            const future = d > today;
            const dry = state.sessions.some((s) => s.date === d && s.withered);
            return (
              <button key={d} type="button" className={`forest-day ${d === today ? 'today' : ''} ${future ? 'future' : ''}`} disabled={future} onClick={() => setDay(d)} aria-label={`${formatLong(d)}: ${hm(mins)}`}>
                {mins > 0 ? <TreeArt minutes={mins} size={40} /> : <span className="forest-empty" aria-hidden="true" />}
                <span className="forest-num">{Number(d.slice(8))}</span>
                {mins > 0 && <span className="forest-min">{mins >= 60 ? hours(mins) : `${Math.round(mins)}'`}</span>}
                {dry && <span className="forest-dry" aria-label="Con un arbolito seco">🥀</span>}
              </button>
            );
          })}
        </div>
      </section>

      <section className="card stages">
        <b>Cómo crece tu arbolito cada día</b>
        <ul>
          {TREE_STAGES.map((t) => (
            <li key={t.min}>
              <span>{t.emoji}</span> {t.label} <span className="muted">{t.min ? `· ${hm(t.min)}` : '· al empezar'}</span>
            </li>
          ))}
        </ul>
      </section>

      <Sheet open={Boolean(day)} title={day ? formatLong(day) : ''} onClose={() => setDay(null)}>
        {day && <DayDetail state={state} day={day} />}
      </Sheet>
    </main>
  );
}

function DayDetail({ state, day }: { state: AppState; day: ISODate }) {
  const list = sessionsOn(state, day);
  const mins = minutesOn(state, day);
  const tree = treeOf(mins);
  const [edit, setEdit] = useState<string | null>(null);
  const [del, setDel] = useState<Session | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <div className="stack day-detail">
      <div className="day-hero">
        <TreeArt minutes={mins} size={110} />
        <div>
          <b>
            {tree.emoji} {tree.label}
          </b>
          <p className="muted">
            {hm(mins)} de estudio · {list.filter((s) => counted(s) > 0).length} sesiones · meta {Math.min(100, Math.round((mins / goalOn(state, day)) * 100))} %
          </p>
        </div>
      </div>
      {!list.length && <p className="muted">Este día no hay sesiones. Si estudiaste sin el reloj, agrégala a mano.</p>}
      <div className="list card">
        {list.map((x) => {
          const sub = state.subjects.find((s) => s.id === x.subjectId);
          const h = laPazHour(x.start);
          const a = x.act && x.act !== 'estudio' ? activityDef(x.act) : null;
          return (
            <div key={x.id} className="ses">
              <div className="ses-row">
                <span className="ses-time">{`${String(h.hour).padStart(2, '0')}:${String(h.minute).padStart(2, '0')}`}</span>
                <span className="ses-txt">
                  <b>
                    {x.withered ? '🥀 ' : ''}
                    {a ? `${a.emoji} ${a.label}${x.act === 'lectura' && !x.subjectId ? ' libre' : ''} · ` : ''}
                    {hm(x.minutes)}
                    {sub ? <span className={`chip s${sub.color}`}>{sub.name}</span> : null}
                  </b>
                  <span>
                    {x.topic ? `${x.done ? '✅' : '•'} ${x.topic}` : x.manual ? 'Agregada a mano' : a ? (isStudy(x) ? 'Cuenta para tu arbolito' : 'No cuenta para tu arbolito') : 'Sin tema'}
                    {x.edited ? ' · corregida' : ''}
                  </span>
                </span>
                <button type="button" className="btn sm" onClick={() => setEdit(edit === x.id ? null : x.id)}>
                  {edit === x.id ? 'Cerrar' : 'Corregir'}
                </button>
              </div>
              {edit === x.id && <EditSession state={state} s={x} onDone={() => setEdit(null)} onDelete={() => setDel(x)} />}
            </div>
          );
        })}
      </div>
      {adding ? (
        <AddSession state={state} day={day} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className="btn" onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> Agregar una sesión a mano
        </button>
      )}
      <ConfirmDialog
        open={Boolean(del)}
        onClose={() => setDel(null)}
        title="¿Borrar esta sesión?"
        body="Sus minutos ya no cuentan para tu arbolito ni tus estadísticas."
        confirmLabel="Borrar"
        danger
        onConfirm={() => {
          if (del) actions.deleteSession(del.id);
          setEdit(null);
          toast('Sesión borrada.', 'neutral');
        }}
      />
    </div>
  );
}

function EditSession({ state, s, onDone, onDelete }: { state: AppState; s: Session; onDone: () => void; onDelete: () => void }) {
  const [min, setMin] = useState(String(s.minutes));
  const [topic, setTopic] = useState(s.topic ?? '');
  const [sub, setSub] = useState(s.subjectId ?? '');
  const [done, setDone] = useState(Boolean(s.done));
  const [act, setAct] = useState<ActivityId>(s.act ?? 'estudio');
  const n = Number(min.replace(',', '.'));
  const ok = Number.isFinite(n) && n >= 0 && n <= 24 * 60;
  return (
    <form
      className="stack edit-ses"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        actions.updateSession(s.id, { minutes: Math.round(n * 10) / 10, topic: topic.trim(), subjectId: sub || undefined, done, act });
        toast(n !== s.minutes ? `Corregida: ${hm(n)}.` : 'Guardado.', 'success');
        onDone();
      }}
    >
      <ActivitySelect value={act} onChange={setAct} />
      <label className="lbl-field">
        <span>Minutos que de verdad {act === 'estudio' ? 'estudiaste' : 'hiciste'}</span>
        <input className="field" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} />
      </label>
      <p className="fine">¿Dejaste el reloj corriendo? Escribe solo lo que estudiaste: el resto se borra y tu arbolito se ajusta.</p>
      <label className="lbl-field">
        <span>Materia</span>
        <select className="field" value={sub} onChange={(e) => setSub(e.target.value)}>
          <option value="">{act === 'lectura' ? 'Libre (tu libro)' : 'Sin materia'}</option>
          {state.subjects.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
              {x.archived ? ' (archivada)' : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="lbl-field">
        <span>Tema</span>
        <input className="field" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} />
      </label>
      <label className="check-row">
        <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />
        <span>Terminé este tema</span>
      </label>
      {s.withered && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            actions.updateSession(s.id, { withered: false });
            toast('Arbolito salvado 🌱', 'success');
            onDone();
          }}
        >
          🌱 Salvar este arbolito (salí por algo de estudio)
        </button>
      )}
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={!ok}>
          Guardar
        </button>
        <button type="button" className="btn danger" onClick={onDelete}>
          <Icon name="trash" size={18} /> Borrar
        </button>
      </div>
    </form>
  );
}

function AddSession({ state, day, onDone }: { state: AppState; day: ISODate; onDone: () => void }) {
  const [min, setMin] = useState(String(state.settings.work));
  const [time, setTime] = useState('10:00');
  const [sub, setSub] = useState(state.settings.lastSubjectId ?? '');
  const [topic, setTopic] = useState('');
  const [act, setAct] = useState<ActivityId>('estudio');
  const n = Number(min.replace(',', '.'));
  const ok = Number.isFinite(n) && n > 0 && n <= 12 * 60;
  const withSubject = act === 'estudio' || act === 'lectura' || act === 'anki';
  return (
    <form
      className="stack card add-ses"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        const start = new Date(`${day}T${time}:00-04:00`).toISOString();
        const subjectId = withSubject && sub ? sub : undefined;
        actions.addSession({ date: day, start, minutes: Math.round(n * 10) / 10, planned: Math.round(n * 10) / 10, manual: true, act, ...(subjectId ? { subjectId } : {}), ...(topic.trim() && withSubject ? { topic: topic.trim() } : {}) });
        const d = activityDef(act);
        toast(act === 'estudio' || act === 'anki' || (act === 'lectura' && subjectId) ? `+${hm(n)} en tu arbolito 🌱` : `${d.emoji} +${hm(n)} de ${d.label.toLowerCase()}`, 'success');
        onDone();
      }}
    >
      <ActivitySelect value={act} onChange={setAct} />
      <div className="two">
        <label className="lbl-field">
          <span>Minutos</span>
          <input className="field" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} />
        </label>
        <label className="lbl-field">
          <span>Empezaste a las</span>
          <input className="field" type="time" value={time} onChange={(e) => setTime(e.target.value || time)} />
        </label>
      </div>
      {withSubject && (
        <>
          <label className="lbl-field">
            <span>Materia</span>
            <select className="field" value={sub} onChange={(e) => setSub(e.target.value)}>
              <option value="">{act === 'lectura' ? 'Libre (tu libro)' : 'Sin materia'}</option>
              {activeSubjects(state).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="lbl-field">
            <span>Tema (opcional)</span>
            <input className="field" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={120} />
          </label>
        </>
      )}
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={!ok}>
          Agregar
        </button>
        <button type="button" className="btn ghost" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** ¿Qué fue? Estudio, lectura, ejercicio, meditar, Anki o café-siesta. */
function ActivitySelect({ value, onChange }: { value: ActivityId; onChange: (a: ActivityId) => void }) {
  return (
    <label className="lbl-field">
      <span>¿Qué fue?</span>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value as ActivityId)}>
        {ACTIVITIES.filter((a) => !a.hidden || a.id === value).map((a) => (
          <option key={a.id} value={a.id}>
            {a.emoji} {a.label}
          </option>
        ))}
      </select>
    </label>
  );
}
