import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FlipClock, NowClock } from '../components/FlipClock';
import { Icon, type IconName } from '../components/Icon';
import { TreeArt } from '../components/TreeArt';
import { Segmented } from '../components/ui';
import { AMBIENTS, MODE_LABEL, PAUSE_TIPS } from '../lib/config';
import type { ISODate } from '../lib/dates';
import { toggleFullscreen } from '../lib/device';
import { activeSubjects, doneSessionsOn, elapsedMs, FLOW_CHECK_MS, goalMinutes, hm, isFocus, minutesOn, remainingMs, treeOf } from '../lib/engine';
import { toast } from '../lib/feedback';
import { actions } from '../lib/store';
import { flowAsking, timer, useTimer } from '../lib/timer';
import { useBridgeStatus } from '../lib/widget';
import type { Ambient, AppState, Mode } from '../lib/types';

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
  const progress = flow ? (ran % FLOW_CHECK_MS) / FLOW_CHECK_MS : t.durationMs ? Math.min(1, ran / t.durationMs) : 0;
  const idle = !running && t.elapsedMs === 0;
  const done = doneSessionsOn(state, today);
  const todayMin = minutesOn(state, today);
  const liveMin = todayMin + (isFocus(t.mode) && !t.awaySince ? ran / 60_000 : 0);
  const goal = goalMinutes(s);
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

        <div className={`clock-wrap ${running ? 'running' : ''}`}>
          <FlipClock ms={flow ? ran : rem} up={flow} flip={s.flip} label={MODE_LABEL[t.mode]} />
          <div className="clock-bar" role="progressbar" aria-label="Avance de esta vuelta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <i style={{ width: `${progress * 100}%` }} />
          </div>
          {flow ? (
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
          {flow ? (
            <button type="button" className="round-btn" aria-label="Terminar y guardar (S)" title="Terminar y guardar (S)" disabled={ran < 60_000} onClick={() => timer.skip()}>
              <Icon name="check" />
            </button>
          ) : (
            <button type="button" className="round-btn" aria-label="Saltar a lo siguiente (S)" title="Saltar (S)" onClick={() => timer.skip()}>
              <Icon name="skip" />
            </button>
          )}
        </div>

        <p className="today-line">
          <Icon name="chart" size={16} /> Hoy: {done} {done === 1 ? 'completada' : 'completadas'} · {hm(todayMin)} de concentración · meta {Math.min(100, Math.round((todayMin / goal) * 100))} %
        </p>

        {android && waited && bridge === 'off' && (
          <p className="pause-tip alarm-tip">🔔 Para que la alarma suene aunque estés en WhatsApp o con la pantalla apagada, abre Focus Flow desde el ícono de <b>Rachas</b> (no desde Chrome).</p>
        )}
        {!isFocus(t.mode) && <p className="pause-tip">{tip}</p>}
        {running && isFocus(t.mode) && t.strict && <p className="strict-note">🔒 Estricto: si sales más de 10 s, tu arbolito se seca.</p>}

        <button type="button" className="icon-btn full-btn" aria-label={full ? 'Salir de pantalla completa (F)' : 'Pantalla completa (F)'} title="Pantalla completa (F)" onClick={toggleFull}>
          <Icon name={full ? 'x' : 'maximize'} size={20} />
          <span className="lbl">{full ? 'Salir' : 'Pantalla completa'}</span>
        </button>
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
          <label className="lbl-field">
            <span>Materia</span>
            <select
              className="field"
              value={t.subjectId ?? ''}
              onChange={(e) => {
                if (e.target.value === '__new') setNewSubject('');
                else timer.setSubject(e.target.value || undefined);
              }}
            >
              <option value="">Sin materia</option>
              {subjects.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
              <option value="__new">+ Nueva materia…</option>
            </select>
          </label>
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
          <label className="lbl-field">
            <span>¿Qué vas a estudiar?</span>
            <input className="field" value={t.topic ?? ''} onChange={(e) => timer.setTopic(e.target.value)} placeholder="Por ejemplo: huesos del cráneo" maxLength={120} />
          </label>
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
  const title = !finished ? '' : finished.kind === 'work' ? '¡Sesión completada! 🌱' : finished.kind === 'break' ? '¡Se acabó la pausa! 📚' : 'Tu arbolito se secó 🥀';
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
        {finished && finished.kind !== 'withered' && t && (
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
