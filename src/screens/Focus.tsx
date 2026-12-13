import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FlipClock, NowClock } from '../components/FlipClock';
import { Icon, type IconName } from '../components/Icon';
import { canMiniClock, MiniClock, useMiniClock } from '../components/MiniClock';
import { TreeArt } from '../components/TreeArt';
import { Segmented, Switch } from '../components/ui';
import { previewAlarm, unlockAudio } from '../lib/audio';
import { activityDef, AMBIENTS, PICKABLE, DEFAULT_REST_SEC, MODE_LABEL, PAUSE_TIPS } from '../lib/config';
import type { ISODate } from '../lib/dates';
import { toggleFullscreen, vibrate } from '../lib/device';
import { actMinutesOn, actTarget, activeSubjects, doneSessionsOn, elapsedMs, extraMs, hasExtra, FLOW_CHECK_MS, goalOn, hm, isActivityTimer, isBadDay, isFocus, isStudyAct, minutesOn, napsOn, remainingMs, treeOf } from '../lib/engine';
import { toast } from '../lib/feedback';
import { actions } from '../lib/store';
import { flowAsking, timer, timerLabel, useTimer } from '../lib/timer';
import { useBridgeStatus } from '../lib/widget';
import type { ActivityId, Ambient, AppState, Mode, Settings, TimerState } from '../lib/types';

const MODE_ICON: Record<Mode, IconName> = { work: 'briefcase', short: 'coffee', long: 'moon', flow: 'waves' };

export function FocusScreen({ state, today, active }: { state: AppState; today: ISODate; active: boolean }) {
  const { t, now, ask } = useTimer();
  const s = state.settings;
  const [full, setFull] = useState(false);
  const [resetAsk, setResetAsk] = useState(false);
  const [newSubject, setNewSubject] = useState<string | null>(null);
  const bridge = useBridgeStatus();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setWaited(true), 4000);
    return () => window.clearTimeout(id);
  }, []);
  const android = /Android/i.test(navigator.userAgent);
  const mini = useMiniClock();

  // Atajos de teclado (laptop): Espacio, R, S, F.
  const keys = useRef({ toggle: () => timer.toggle(), reset: () => {}, full: () => {} });
  keys.current.reset = () => askReset();
  keys.current.full = () => toggleFull();
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        keys.current.toggle();
      } else if (e.key === 'r' || e.key === 'R') keys.current.reset();
      else if (e.key === 's' || e.key === 'S') timer.skip();
      else if (e.key === 'f' || e.key === 'F') keys.current.full();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  if (!t) return <main className="screen focus" aria-busy="true" />;

  const running = t.runningSince !== null;
  const rem = remainingMs(t, now);
  const ran = elapsedMs(t, now);
  const flow = t.mode === 'flow';
  const activity = isActivityTimer(t);
  const act: ActivityId = t.act ?? 'estudio';
  const def = activityDef(act);
  const bad = isBadDay(s, today);
  // 1.4: lectura y ejercicio pasados de la meta muestran el extra, contando para arriba.
  const extra = extraMs(t, now);
  const over = hasExtra(t) && ran >= t.durationMs;
  const progress = over ? 1 : flow ? (ran % FLOW_CHECK_MS) / FLOW_CHECK_MS : t.durationMs ? Math.min(1, ran / t.durationMs) : 0;
  const idle = !running && t.elapsedMs === 0;
  const done = doneSessionsOn(state, today);
  const todayMin = minutesOn(state, today);
  // Solo el estudio hace crecer el arbolito (también Anki y la lectura de la U).
  const liveMin = todayMin + (isFocus(t.mode) && !t.awaySince && isStudyAct(t.act, t.subjectId) ? ran / 60_000 : 0);
  const goal = goalOn(state, today);
  const tree = treeOf(liveMin);
  const subjects = activeSubjects(state);
  const tip = PAUSE_TIPS[(t.cycle + done) % PAUSE_TIPS.length]!;
  const dots = Math.max(1, s.untilLong);

  function askReset() {
    if (t && isFocus(t.mode) && elapsedMs(t, Date.now()) >= 60_000) setResetAsk(true);
    else timer.reset(false);
  }
  function toggleFull() {
    setFull((f) => !f);
    void toggleFullscreen();
  }

  return (
    <main className={`screen focus layout-${s.layout} ${full ? 'is-full' : ''} mode-${t.mode}`} style={{ ['--clock-scale' as string]: String(s.size / 100) }}>
      <section className="focus-main">
        <div className="acts" role="radiogroup" aria-label="¿Qué vas a hacer?">
          {[...PICKABLE, ...(def.hidden ? [def] : [])].map((a) => (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={act === a.id}
              className={`act-chip ${act === a.id ? 'on' : ''}`}
              disabled={running && act !== a.id}
              onClick={() => {
                if (!running && t.elapsedMs === 0) timer.setActivity(a.id);
                else if (act !== a.id) toast('Termina o reinicia esta vuelta para cambiar de actividad.', 'neutral');
              }}
            >
              <span aria-hidden="true">{a.emoji}</span> {a.label}
            </button>
          ))}
        </div>
        {activity ? (
          <ActivityGoalRow t={t} s={s} bad={bad} idle={idle} />
        ) : (
          <Segmented
            label="Modo"
            value={t.mode}
            disabled={running}
            onChange={(m) => timer.setMode(m)}
            options={(['work', 'short', 'long', 'flow'] as Mode[]).map((m) => ({
              id: m,
              label: (
                <>
                  <Icon name={MODE_ICON[m]} size={18} /> {MODE_LABEL[m]}
                </>
              ),
            }))}
          />
        )}

        <div className={`clock-wrap ${running ? 'running' : ''}`}>
          <FlipClock ms={flow ? ran : over ? extra : rem} up={flow || over} flip={s.flip} label={over ? `Extra de ${def.label.toLowerCase()}` : timerLabel(t)} />
          <div className="clock-bar" role="progressbar" aria-label="Avance de esta vuelta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <i style={{ width: `${progress * 100}%` }} />
          </div>
          {over ? (
            <p className="fine flow-note extra-note" role="status">
              ✅ Meta de {hm(Math.round(t.durationMs / 60_000))} lista. Llevas +{hm(Math.floor(extra / 60_000))} extra: se suma. Toca ✓ para guardar.
            </p>
          ) : activity ? (
            <p className="fine flow-note">{def.hint}</p>
          ) : flow ? (
            <p className="fine flow-note">🌊 Sin límite: te pregunto cada 50 minutos si sigues. Cuando quieras, toca «Terminar».</p>
          ) : (
          <div className="cycle-dots" aria-label={`Sesión ${Math.min(dots, t.cycle + (t.mode === 'work' ? 1 : 0))} de ${dots} antes de la pausa larga`}>
            {Array.from({ length: dots }, (_, i) => (
              <i key={i} className={i < t.cycle ? 'done' : i === t.cycle && t.mode === 'work' ? 'now' : ''} />
            ))}
          </div>
          )}
        </div>

        <div className="controls">
          <button type="button" className="round-btn" aria-label="Reiniciar (R)" title="Reiniciar (R)" onClick={askReset}>
            <Icon name="rotate" />
          </button>
          <button type="button" className={`btn primary big-btn ${running ? 'is-running' : ''}`} onClick={() => timer.toggle()} title="Iniciar / pausar (Espacio)">
            <Icon name={running ? 'pause' : 'play'} />
            {running ? 'Pausa' : idle ? 'Inicio' : 'Seguir'}
          </button>
          {flow || activity ? (
            <button type="button" className="round-btn" aria-label="Terminar y guardar (S)" title="Terminar y guardar (S)" disabled={ran < 60_000} onClick={() => timer.skip()}>
              <Icon name="check" />
            </button>
          ) : (
            <button type="button" className="round-btn" aria-label="Saltar a lo siguiente (S)" title="Saltar (S)" onClick={() => timer.skip()}>
              <Icon name="skip" />
            </button>
          )}
        </div>

        {act === 'ejercicio' && !idle && <RestTimer key={t.startedAt ?? 'x'} s={s} />}

        <p className="today-line">
          <Icon name="chart" size={16} /> Hoy: {done} {done === 1 ? 'completada' : 'completadas'} · {hm(todayMin)} de estudio · meta {Math.min(100, Math.round((todayMin / goal) * 100))} %
        </p>
        <TodayActivities state={state} today={today} t={t} ran={ran} bad={bad} />

        {android && waited && bridge === 'off' && (
          <p className="pause-tip alarm-tip">🔔 Para que la alarma suene aunque estés en WhatsApp o con la pantalla apagada, abre Focus Flow desde el ícono de <b>Rachas</b> (no desde Chrome).</p>
        )}
        {!isFocus(t.mode) && <p className="pause-tip">{tip}</p>}
        {running && isFocus(t.mode) && t.strict && <p className="strict-note">🔒 Estricto: si sales más de 10 s, tu arbolito se seca.</p>}

        <div className="corner-btns">
          {canMiniClock() && (
            <button
              type="button"
              className="icon-btn"
              aria-label={mini.win ? 'Cerrar el mini reloj' : 'Mini reloj flotante'}
              title="Mini reloj: queda encima de tus otras ventanas"
              onClick={() => (mini.win ? mini.close() : void mini.open())}
            >
              <Icon name="pip" size={20} />
              <span className="lbl">{mini.win ? 'Cerrar mini reloj' : 'Mini reloj'}</span>
            </button>
          )}
          <button type="button" className="icon-btn" aria-label={full ? 'Salir de pantalla completa (F)' : 'Pantalla completa (F)'} title="Pantalla completa (F)" onClick={toggleFull}>
            <Icon name={full ? 'x' : 'maximize'} size={20} />
            <span className="lbl">{full ? 'Salir' : 'Pantalla completa'}</span>
          </button>
        </div>
        {mini.win && createPortal(<MiniClock win={mini.win} s={s} />, mini.win.document.body)}
        {full && (
          <div className="full-now">
            <NowClock now={now} flip="simple" />
          </div>
        )}
      </section>

      <aside className="focus-side">
        <section className="card tree-card">
          <TreeArt minutes={liveMin} size={full ? 90 : 120} label={`Tu arbolito de hoy: ${tree.label}`} />
          <div className="tree-txt">
            <span className="eyebrow">Tu arbolito de hoy</span>
            <b>
              {tree.emoji} {tree.label}
            </b>
            <span className="muted">{tree.next ? `Faltan ${hm(Math.ceil(tree.next.inMinutes))}: ${tree.next.label.toLowerCase()}` : '¡Árbol completo! Cada minuto más es extra 💪'}</span>
            <div className="mini-bar" aria-hidden="true">
              <i style={{ width: `${Math.min(100, (liveMin / goal) * 100)}%` }} />
            </div>
            <span className="fine">
              Meta: {hm(liveMin)} de {hm(goal)}
            </span>
          </div>
        </section>

        <section className="card stack session-card">
          <div className="bad-day">
            <Switch
              label="😮‍💨 Hoy es día malo"
              hint={bad ? 'Hoy las metas son más cortas. Lo mínimo también cuenta: sin culpa.' : 'Si hoy no das más, las metas bajan (lectura 15, ejercicio 20, estudio un bloque).'}
              checked={bad}
              onChange={(v) => timer.setBadDay(v)}
            />
          </div>
          {!activity && (
            <>
              <Segmented
                label="Modo de la sesión"
                value={t.strict ? 'strict' : 'free'}
                disabled={running}
                onChange={(v) => timer.setStrict(v === 'strict')}
                options={[
                  { id: 'free', label: '🌿 Libre' },
                  { id: 'strict', label: '🔒 Estricto' },
                ]}
              />
              <p className="fine">{t.strict ? 'Si sales de la app más de 10 segundos mientras estudias, ese arbolito se seca.' : 'Puedes salir a tu celular, al PDF o al cuaderno: tu arbolito sigue creciendo.'}</p>
            </>
          )}
          {(act === 'estudio' || act === 'lectura' || act === 'anki') && (
          <label className="lbl-field">
            <span>{act === 'lectura' ? '¿Qué lees?' : 'Materia'}</span>
            <select
              className="field"
              value={t.subjectId ?? ''}
              onChange={(e) => {
                if (e.target.value === '__new') setNewSubject('');
                else timer.setSubject(e.target.value || undefined);
              }}
            >
              <option value="">{act === 'lectura' ? '📖 Libre (tu libro, no de la U)' : 'Sin materia'}</option>
              {subjects.map((x) => (
                <option key={x.id} value={x.id}>
                  {act === 'lectura' ? `De la U: ${x.name}` : x.name}
                </option>
              ))}
              <option value="__new">+ Nueva materia…</option>
            </select>
          </label>
          )}
          {newSubject !== null && (
            <form
              className="row-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newSubject.trim()) return;
                const had = state.subjects.some((x) => x.name.trim().toLowerCase() === newSubject.trim().toLowerCase());
                const id = actions.addSubject(newSubject, (subjects.length % 6) + 1);
                timer.setSubject(id);
                setNewSubject(null);
                toast(had ? 'Ya la tenías: la elegí.' : 'Materia agregada.', 'success');
              }}
            >
              <input className="field" autoFocus value={newSubject} onChange={(e) => setNewSubject(e.target.value)} placeholder="Anatomía, Fisiología…" aria-label="Nombre de la materia" />
              <button type="submit" className="btn primary" disabled={!newSubject.trim()}>
                Agregar
              </button>
              <button type="button" className="btn ghost" onClick={() => setNewSubject(null)}>
                Cancelar
              </button>
            </form>
          )}
          {(act === 'estudio' || act === 'lectura' || act === 'anki') && (
            <label className="lbl-field">
              <span>{act === 'lectura' ? 'Libro o capítulo (opcional)' : act === 'anki' ? 'Mazo (opcional)' : '¿Qué vas a estudiar?'}</span>
              <input className="field" value={t.topic ?? ''} onChange={(e) => timer.setTopic(e.target.value)} placeholder={act === 'estudio' ? 'Por ejemplo: huesos del cráneo' : ''} maxLength={120} />
            </label>
          )}
          <label className="lbl-field">
            <span>Sonido de fondo</span>
            <select
              className="field"
              value={s.ambient}
              onChange={(e) => {
                actions.updateSettings({ ambient: e.target.value as Ambient });
                window.setTimeout(() => timer.refreshSound(), 0);
              }}
            >
              {AMBIENTS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          <p className="fine kbd-hint">
            En la laptop: <kbd>Espacio</kbd> inicia o pausa · <kbd>R</kbd> reinicia · <kbd>S</kbd> salta · <kbd>F</kbd> pantalla completa
          </p>
        </section>
      </aside>

      <FinishedDialog state={state} today={today} />
      <SimpleDialog open={ask} title="¿Sigues ahí? 👀">
        <p className="dlg-body">Ya van varias vueltas seguidas sin que toques nada. Para no contar tiempo que no estudiaste, la siguiente sesión espera a que respondas.</p>
        <div className="dlg-actions">
          <button type="button" className="btn" onClick={() => timer.stillHere(false)}>
            No, parar
          </button>
          <button type="button" className="btn primary" onClick={() => timer.stillHere(true)}>
            Sí, seguir
          </button>
        </div>
      </SimpleDialog>
      <SimpleDialog open={flowAsking(t)} title="¿Sigues en Flow? 🌊">
        <p className="dlg-body">Llevas {hm(Math.floor(ran / 60_000))}. Si no respondes en 2 minutos, se pausa y ese rato no cuenta.</p>
        <div className="dlg-actions">
          <button type="button" className="btn" onClick={() => timer.skip()}>
            Terminar y guardar
          </button>
          <button type="button" className="btn primary" onClick={() => timer.flowContinue()}>
            Sigo 💪
          </button>
        </div>
      </SimpleDialog>
      <SimpleDialog open={resetAsk} title="¿Reiniciar esta sesión?" onClose={() => setResetAsk(false)}>
        <p className="dlg-body">Llevas {hm(Math.floor(ran / 60_000))} en esta sesión. ¿Los guardamos para tu arbolito?</p>
        <div className="dlg-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              timer.reset(false);
              setResetAsk(false);
            }}
          >
            Descartar
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              timer.reset(true);
              setResetAsk(false);
              toast('Guardado en tu arbolito 🌱', 'success');
            }}
          >
            Guardar y reiniciar
          </button>
        </div>
      </SimpleDialog>
    </main>
  );
}

/** Diálogo nativo sin botones fijos. */
export function SimpleDialog({ open, title, onClose, children }: { open: boolean; title: string; onClose?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onCancel={(e) => (onClose ? onClose() : e.preventDefault())} onClose={onClose} aria-label={title}>
      <h2 className="dlg-title">{title}</h2>
      {open && children}
    </dialog>
  );
}

/** Al terminar: la alarma suena hasta que toques «Listo». */
function FinishedDialog({ state, today }: { state: AppState; today: ISODate }) {
  const { finished, t } = useTimer();
  const s = state.settings;
  const session = finished?.sessionId ? state.sessions.find((x) => x.id === finished.sessionId) : undefined;
  const todayMin = minutesOn(state, today);
  const tree = treeOf(todayMin);
  const nextLabel = finished ? `${MODE_LABEL[finished.nextMode]} (${finished.nextMode === 'work' ? s.work : finished.nextMode === 'short' ? s.short : s.long} min)` : '';
  const actDef = activityDef(finished?.act);
  const title = !finished ? '' : finished.kind === 'activity' ? actDef.done : finished.kind === 'work' ? '¡Sesión completada! 🌱' : finished.kind === 'break' ? '¡Se acabó la pausa! 📚' : 'Tu arbolito se secó 🥀';
  return (
    <SimpleDialog open={Boolean(finished)} title={title} onClose={() => timer.dismiss()}>
      {finished?.kind === 'work' && (
        <div className="finish">
          <TreeArt minutes={todayMin} size={110} />
          <p>
            <b>+{hm(finished.minutes ?? 0)}</b> · Tu arbolito: {tree.label.toLowerCase()} {tree.emoji}
          </p>
          {session?.topic && !s.autoCheck && (
            <label className="check-row">
              <input type="checkbox" checked={Boolean(session.done)} onChange={(e) => actions.updateSession(session.id, { done: e.target.checked })} />
              <span>Terminé «{session.topic}»</span>
            </label>
          )}
          <p className="muted">Sigue: {nextLabel}.</p>
        </div>
      )}
      {finished?.kind === 'activity' && finished.act && <ActivityDone state={state} today={today} act={finished.act} minutes={finished.minutes ?? 0} subjectId={session?.subjectId} />}
      {finished?.kind === 'break' && <p className="dlg-body">Recarga hecha. Sigue: {nextLabel}.</p>}
      {finished?.kind === 'withered' && (
        <div className="finish">
          <TreeArt minutes={30} size={100} withered />
          <p className="dlg-body">
            Saliste de la app {finished.awaySec ?? 0} segundos en modo estricto. Lo que estudiaste quedó anotado, pero este arbolito no suma. Sin culpa: si saliste por algo de tu estudio, sálvalo.
          </p>
          {session && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                actions.updateSession(session.id, { withered: false });
                toast('Arbolito salvado 🌱', 'success');
                timer.dismiss();
              }}
            >
              🌱 Salvar mi arbolito
            </button>
          )}
        </div>
      )}
      <div className="dlg-actions">
        <button type="button" className="btn" onClick={() => timer.dismiss()}>
          Listo
        </button>
        {finished && finished.kind !== 'withered' && finished.kind !== 'activity' && t && (
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              timer.dismiss();
              timer.start();
            }}
          >
            Empezar {MODE_LABEL[finished.nextMode].toLowerCase()}
          </button>
        )}
      </div>
    </SimpleDialog>
  );
}

/** Meta de la actividad antes de empezar: los minutos de hoy (día bueno o malo) y −5 / +5. */
function ActivityGoalRow({ t, s, bad, idle }: { t: TimerState; s: Settings; bad: boolean; idle: boolean }) {
  const act = t.act ?? 'estudio';
  const min = Math.round(t.durationMs / 60_000);
  const target = actTarget(s, act, bad);
  if (act === 'siesta') return <p className="act-goal">☕ {min} min · después del almuerzo y antes de las 17:00</p>;
  return (
    <div className="act-goal">
      {idle && (
        <button type="button" className="round-btn sm" aria-label="Cinco minutos menos" disabled={min <= 5} onClick={() => timer.setMinutes(min - 5)}>
          −5
        </button>
      )}
      <span>
        <b>{min} min</b>
        <span className="fine">{min === target ? `Tu meta de hoy${bad ? ' (día malo)' : ''}` : `Tu meta de hoy: ${target} min`}</span>
      </span>
      {idle && (
        <button type="button" className="round-btn sm" aria-label="Cinco minutos más" disabled={min >= 240} onClick={() => timer.setMinutes(min + 5)}>
          +5
        </button>
      )}
    </div>
  );
}

/** Ejercicio: al terminar una serie, un toque y te cuento el descanso (con un bip al final). */
function RestTimer({ s }: { s: Settings }) {
  const rest = s.restSec ?? DEFAULT_REST_SEC;
  const [series, setSeries] = useState(0);
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = window.setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= until) {
        setUntil(null);
        previewAlarm('digital', s.volume);
        if (s.vibrate) vibrate([300, 120, 300]);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [until, s.volume, s.vibrate]);
  const left = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
  return (
    <div className="rest-row">
      <button
        type="button"
        className="btn big-btn rest-btn"
        onClick={() => {
          unlockAudio();
          setSeries((n) => n + 1);
          setNow(Date.now());
          setUntil(Date.now() + rest * 1000);
        }}
      >
        ✓ Serie lista
      </button>
      <span className="rest-left" aria-live="polite">
        {until ? (
          <>
            Descanso <b>{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</b>
          </>
        ) : series ? (
          `${series} ${series === 1 ? 'serie' : 'series'} · ¡a la siguiente!`
        ) : (
          `Descanso de ${rest} s entre series`
        )}
      </span>
      {until && (
        <button type="button" className="btn ghost sm" onClick={() => setUntil(null)}>
          Saltar descanso
        </button>
      )}
    </div>
  );
}

/** Hoy en cada actividad: minutos de tu meta (✓ cuando la cumples). */
function TodayActivities({ state, today, t, ran, bad }: { state: AppState; today: ISODate; t: TimerState; ran: number; bad: boolean }) {
  const s = state.settings;
  const live = (a: ActivityId, part?: 'libre') => (t.runningSince !== null && t.act === a && (part !== 'libre' || !t.subjectId) ? ran / 60_000 : 0);
  const items = (['lectura', 'ejercicio', 'meditar'] as ActivityId[]).map((a) => {
    const min = (a === 'lectura' ? actMinutesOn(state, today, a, 'libre') + live(a, 'libre') : actMinutesOn(state, today, a) + live(a));
    const target = actTarget(s, a, bad);
    return { a, min: Math.floor(min), target, ok: min >= target };
  });
  const naps = napsOn(state, today).length;
  return (
    <ul className="today-acts" aria-label="Tus actividades de hoy">
      {items.map((x) => (
        <li key={x.a} className={x.ok ? 'ok' : x.min > 0 ? 'some' : ''}>
          <span aria-hidden="true">{activityDef(x.a).emoji}</span> {x.min}/{x.target}
          {x.ok ? ' ✓' : ''}
          <span className="sr-only"> minutos de {activityDef(x.a).label.toLowerCase()}</span>
        </li>
      ))}
      {naps > 0 && (
        <li className="ok">
          ☕ {naps} {naps === 1 ? 'siesta' : 'siestas'}
        </li>
      )}
    </ul>
  );
}

/** Al terminar una actividad: cuánto llevas hoy y qué se marca solo en Val Q. */
function ActivityDone({ state, today, act, minutes, subjectId }: { state: AppState; today: ISODate; act: ActivityId; minutes: number; subjectId?: string }) {
  const s = state.settings;
  const d = activityDef(act);
  const bad = isBadDay(s, today);
  const part = act === 'lectura' ? (subjectId ? 'u' : 'libre') : undefined;
  const total = actMinutesOn(state, today, act, part);
  const target = actTarget(s, act, bad);
  const valq =
    act === 'siesta'
      ? 'Tu siesta se anota sola en «Mi sueño» de Val Q.'
      : act === 'lectura' && subjectId
        ? 'Val Q marca sola tu «Lectura de la U» (15 min o más) y crece tu arbolito.'
        : `Val Q marca solo tu «${d.valq}» cuando llegas a ${actTarget(s, act, true)} min.`;
  return (
    <div className="finish">
      <p className="act-done-emoji" aria-hidden="true">
        {d.emoji}
      </p>
      <p>
        <b>+{hm(minutes)}</b>
        {act !== 'siesta' && (
          <>
            {' '}
            · hoy llevas {hm(total)} {part !== 'u' ? `de ${target} min ${total >= target ? '✓' : ''}` : ''}
          </>
        )}
      </p>
      <p className="muted">{valq} Ábrelo en este celular para que se marque.</p>
    </div>
  );
}
