import { useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { InstallCard } from '../components/InstallCard';
import { SyncCard } from '../components/SyncCard';
import { checkForUpdate } from '../components/UpdateBanner';
import { ConfirmDialog, ScreenHeader, SectionTitle, Segmented, Stepper, Switch } from '../components/ui';
import { previewAlarm, setAmbient, stopAmbient, unlockAudio } from '../lib/audio';
import { canShareFiles, downloadBackupText, parseBackup, serializeBackup, shareBackupText } from '../lib/backup';
import { ACTIVITIES, ALARMS, AMBIENTS, DEFAULT_REST_SEC, FLIPS, PRESETS, REST_OPTIONS, THEMES } from '../lib/config';
import { actGoal } from '../lib/engine';
import { askNotify, notifySupported } from '../lib/device';
import { toast } from '../lib/feedback';
import { actions, getState, replaceState } from '../lib/store';
import { syncCardProps } from '../lib/syncSetup';
import { timer, useTimer } from '../lib/timer';
import type { AlarmSound, Ambient, AppState, Layout, Settings } from '../lib/types';

export function SettingsScreen({ state }: { state: AppState }) {
  const s = state.settings;
  const set = (p: Partial<Settings>) => actions.updateSettings(p);
  const { t } = useTimer();
  const [confirmReset, setConfirmReset] = useState(false);
  const [restore, setRestore] = useState<AppState | null>(null);
  const [testing, setTesting] = useState(false);
  const [newSub, setNewSub] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const preset = PRESETS.find((p) => p.work === s.work && p.short === s.short && p.long === s.long)?.id;
  const running = t?.runningSince !== null && t?.runningSince !== undefined;

  const ambientChanged = (p: Partial<Settings>) => {
    set(p);
    window.setTimeout(() => {
      if (running) timer.refreshSound();
      else if (testing) setAmbient(p.ambient ?? s.ambient, p.ambientVolume ?? s.ambientVolume);
    }, 0);
  };

  const backup = async () => {
    const text = serializeBackup(state);
    try {
      if (canShareFiles()) {
        if ((await shareBackupText(text)) === 'cancelled') return;
      } else downloadBackupText(text);
      toast('Respaldo listo. Guárdalo en Drive.', 'success');
    } catch {
      downloadBackupText(text);
    }
  };

  return (
    <main className="screen settings">
      <ScreenHeader eyebrow="A tu manera" title="Ajustes" />
      <InstallCard appName="Focus Flow" />

      <SectionTitle>Tema</SectionTitle>
      <div className="theme-grid" role="radiogroup" aria-label="Tema">
        {THEMES.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={s.theme === x.id} className={`theme-pick th-${x.id}`} onClick={() => set({ theme: x.id })}>
            <span className="mini-flip">12</span>
            {x.label}
          </button>
        ))}
      </div>

      <SectionTitle>Estilo de volteo</SectionTitle>
      <div className="theme-grid three" role="radiogroup" aria-label="Estilo de volteo">
        {FLIPS.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={s.flip === x.id} className={`theme-pick flip-${x.id}`} onClick={() => set({ flip: x.id })}>
            <span className="mini-flip">12</span>
            {x.label}
          </button>
        ))}
      </div>

      <SectionTitle>Preajustes</SectionTitle>
      <div className="chips">
        {PRESETS.map((p) => (
          <button key={p.id} type="button" className={`chip-btn ${preset === p.id ? 'on' : ''}`} aria-pressed={preset === p.id} onClick={() => set({ work: p.work, short: p.short, long: p.long })}>
            {p.label}
          </button>
        ))}
      </div>

      <SectionTitle>Tiempos (minutos)</SectionTitle>
      <section className="card rows">
        <Stepper label="Sesión de trabajo" value={s.work} min={1} max={180} step={s.work >= 60 ? 5 : 1} onChange={(v) => set({ work: v })} />
        <Stepper label="Breve pausa" value={s.short} min={1} max={60} onChange={(v) => set({ short: v })} />
        <Stepper label="Pausa larga" value={s.long} min={1} max={90} onChange={(v) => set({ long: v })} />
        <Stepper label="Sesiones hasta la pausa larga" value={s.untilLong} min={1} max={12} onChange={(v) => set({ untilLong: v })} />
        <Stepper label="Meta diaria (sesiones)" value={s.dailyGoal} min={1} max={30} onChange={(v) => set({ dailyGoal: v })} />
        <p className="fine pad">
          Tu meta: {s.dailyGoal} × {s.work} min = {Math.round((s.dailyGoal * s.work) / 6) / 10} h al día.
        </p>
      </section>

      <SectionTitle>Actividades (minutos)</SectionTitle>
      <section className="card rows">
        {ACTIVITIES.filter((a) => a.id !== 'estudio' && a.id !== 'siesta' && !a.hidden).map((a) => {
          const g = actGoal(s, a.id);
          const put = (patch: Partial<typeof g>) => {
            const next = { ...g, ...patch };
            if (next.bad > next.good) next.bad = next.good;
            set({ actGoals: { ...(s.actGoals ?? {}), [a.id]: next } });
          };
          return (
            <div key={a.id} className="act-goals">
              <Stepper label={`${a.emoji} ${a.label}: día bueno`} value={g.good} min={5} max={240} step={5} onChange={(v) => put({ good: v })} />
              <Stepper label="Día malo" value={g.bad} min={5} max={g.good} step={5} onChange={(v) => put({ bad: v })} />
            </div>
          );
        })}
        <Stepper
          label="☕ Café-siesta"
          value={actGoal(s, 'siesta').good}
          min={10}
          max={45}
          step={5}
          onChange={(v) => set({ actGoals: { ...(s.actGoals ?? {}), siesta: { good: v, bad: v } } })}
        />
        <label className="row">
          <span className="row-txt">
            <b>🏋️ Descanso entre series</b>
            <span>Tocas «Serie lista» y te cuento este descanso.</span>
          </span>
          <select className="field narrow-field" value={s.restSec ?? DEFAULT_REST_SEC} onChange={(e) => set({ restSec: Number(e.target.value) })} aria-label="Descanso entre series">
            {REST_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {r < 60 ? `${r} s` : `${Math.floor(r / 60)} min${r % 60 ? ` ${r % 60} s` : ''}`}
              </option>
            ))}
          </select>
        </label>
        <p className="fine pad">El día malo cuenta igual: Val Q marca tu hábito desde ese mínimo. Una café-siesta de más de 30 min te deja atontado: mejor 20.</p>
      </section>

      <SectionTitle>Alarma y avisos</SectionTitle>
      <section className="card rows">
        {(
          [
            ['alarm', 'Al terminar de estudiar', 'Fuerte, para que no se te pase.'],
            ['alarmBreak', 'Al terminar la pausa', 'Para volver a estudiar.'],
          ] as const
        ).map(([key, label, hint]) => (
          <div key={key} className="row col alarm-row">
            <span className="row-txt">
              <b>{label}</b>
              <span>{hint}</span>
            </span>
            <div className="row-form">
              <select className="field" value={s[key]} onChange={(e) => set({ [key]: e.target.value as AlarmSound })} aria-label={label}>
                {ALARMS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              <button type="button" className="btn sm" onClick={() => previewAlarm(s[key], s.volume)}>
                <Icon name="volume" size={18} /> Probar
              </button>
            </div>
          </div>
        ))}
        <label className="row">
          <span className="row-txt">
            <b>Volumen</b>
            <span>{Math.round(s.volume * 100)} %</span>
          </span>
          <input className="range" type="range" min={10} max={100} step={5} value={Math.round(s.volume * 100)} onChange={(e) => set({ volume: Number(e.target.value) / 100 })} aria-label="Volumen de la alarma" />
        </label>
        <p className="fine pad">Sube el volumen del dispositivo para que suene fuerte.</p>
        <Switch label="Repetir hasta que toque «Listo»" hint="Suena hasta 2 minutos, como un despertador." checked={s.repeatAlarm} onChange={(v) => set({ repeatAlarm: v })} />
        <Switch label="Vibrar" checked={s.vibrate} onChange={(v) => set({ vibrate: v })} />
        <Switch
          label="Aviso del sistema"
          hint={notifySupported() ? (Notification.permission === 'denied' ? 'Bloqueado: actívalo en los permisos del navegador.' : 'Te avisa aunque estés en otra ventana o app.') : 'Este navegador no tiene avisos.'}
          checked={s.notify && notifySupported() && Notification.permission !== 'denied'}
          onChange={async (v) => {
            if (v && !(await askNotify())) {
              toast('El navegador no dio permiso para avisos.', 'error');
              set({ notify: false });
              return;
            }
            set({ notify: v });
          }}
        />
      </section>

      <SectionTitle>Sonido de fondo</SectionTitle>
      <section className="card rows">
        <div className="amb-grid" role="radiogroup" aria-label="Sonido de fondo">
          {AMBIENTS.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={s.ambient === a.id} className="chip-btn" onClick={() => ambientChanged({ ambient: a.id as Ambient })}>
              {a.label}
            </button>
          ))}
        </div>
        <label className="row">
          <span className="row-txt">
            <b>Volumen del fondo</b>
            <span>{Math.round(s.ambientVolume * 100)} %</span>
          </span>
          <input className="range" type="range" min={5} max={100} step={5} value={Math.round(s.ambientVolume * 100)} onChange={(e) => ambientChanged({ ambientVolume: Number(e.target.value) / 100 })} aria-label="Volumen del sonido de fondo" />
        </label>
        {!running && (
          <div className="row">
            <span className="row-txt">
              <b>Escuchar</b>
              <span>Suena solo mientras estudias.</span>
            </span>
            <button
              type="button"
              className="btn sm"
              disabled={s.ambient === 'off'}
              onClick={() => {
                unlockAudio();
                if (testing) stopAmbient();
                else setAmbient(s.ambient, s.ambientVolume);
                setTesting(!testing);
              }}
            >
              {testing ? 'Parar' : 'Escuchar'}
            </button>
          </div>
        )}
        <Switch label="También en las pausas" checked={s.ambientInBreaks} onChange={(v) => ambientChanged({ ambientInBreaks: v })} />
      </section>

      <SectionTitle>Comportamiento</SectionTitle>
      <section className="card rows">
        <Switch label="Inicio automático de las pausas" checked={s.autoBreaks} onChange={(v) => set({ autoBreaks: v })} />
        <Switch label="Inicio automático del trabajo" hint="Después de 2 vueltas solas, te pregunta «¿Sigues ahí?»." checked={s.autoWork} onChange={(v) => set({ autoWork: v })} />
        <Switch label="Marcar el tema como hecho al completar" checked={s.autoCheck} onChange={(v) => set({ autoCheck: v })} />
        <Switch label="Empezar en modo estricto" hint="Igual lo puedes cambiar antes de cada sesión." checked={s.strict} onChange={(v) => set({ strict: v })} />
        <Switch label="Pantalla siempre encendida" hint="Mientras corre el reloj (ideal en la tablet)." checked={s.keepAwake} onChange={(v) => set({ keepAwake: v })} />
      </section>

      <SectionTitle>Apariencia</SectionTitle>
      <section className="card rows">
        <div className="row col">
          <span className="row-txt">
            <b>Diseño</b>
          </span>
          <Segmented
            label="Diseño"
            value={s.layout}
            onChange={(v: Layout) => set({ layout: v })}
            options={[
              { id: 'auto', label: 'Automático' },
              { id: 'horizontal', label: 'Horizontal' },
              { id: 'vertical', label: 'Vertical' },
            ]}
          />
        </div>
        <label className="row">
          <span className="row-txt">
            <b>Tamaño del reloj</b>
            <span>{s.size} %</span>
          </span>
          <input className="range" type="range" min={70} max={150} step={5} value={s.size} onChange={(e) => set({ size: Number(e.target.value) })} aria-label="Tamaño del reloj" />
        </label>
      </section>

      <SectionTitle>Materias</SectionTitle>
      <section className="card rows">
        {state.subjects.map((x) => (
          <SubjectRow key={x.id} state={state} id={x.id} />
        ))}
        <form
          className="row-form pad"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newSub.trim()) return;
            const before = state.subjects.length;
            actions.addSubject(newSub, (state.subjects.length % 6) + 1);
            if (getState()?.subjects.length === before) toast(`Ya tienes «${newSub.trim()}»: no la repetí.`, 'neutral');
            setNewSub('');
          }}
        >
          <input className="field" value={newSub} onChange={(e) => setNewSub(e.target.value)} placeholder="Nueva materia" aria-label="Nueva materia" maxLength={40} />
          <button type="submit" className="btn primary" disabled={!newSub.trim()}>
            Agregar
          </button>
        </form>
        <p className="fine pad">Toca «Editar» para cambiarle el nombre o el color, juntarla con otra (si la pusiste repetida) o borrarla. Archivar la esconde de la lista, pero sus horas siguen en tus estadísticas.</p>
      </section>

      <SectionTitle>☁️ Celular ↔ tablet ↔ laptop</SectionTitle>
      <SyncCard code={s.syncCode} {...syncCardProps} />

      <SectionTitle>Respaldo</SectionTitle>
      <section className="card rows">
        <div className="row">
          <span className="row-txt">
            <b>Hacer un respaldo</b>
            <span>Un archivo .txt con tus sesiones, materias y ajustes.</span>
          </span>
          <button type="button" className="btn sm" onClick={() => void backup()}>
            <Icon name="download" size={18} /> Respaldar
          </button>
        </div>
        <div className="row">
          <span className="row-txt">
            <b>Recuperar un respaldo</b>
            <span>Reemplaza lo de este dispositivo.</span>
          </span>
          <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={18} /> Elegir archivo
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.json,text/plain,application/json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              setRestore(parseBackup(await f.text()));
            } catch (err) {
              toast(err instanceof Error ? err.message : 'Archivo inválido.', 'error');
            }
          }}
        />
      </section>

      <SectionTitle>Atajos en la laptop</SectionTitle>
      <section className="card pad kbd-list">
        <p>
          <kbd>Espacio</kbd> iniciar o pausar · <kbd>R</kbd> reiniciar · <kbd>S</kbd> saltar · <kbd>F</kbd> pantalla completa
        </p>
      </section>

      <div className="stack">
        <button
          type="button"
          className="btn"
          onClick={async () => {
            toast((await checkForUpdate()) ? 'Hay una versión nueva: toca «Actualizar» arriba.' : 'Ya tienes la última versión.', 'neutral');
          }}
        >
          <Icon name="refresh" size={18} /> Buscar actualización · v{__APP_VERSION__}
        </button>
        <button type="button" className="btn danger-text" onClick={() => setConfirmReset(true)}>
          Restablecer valores predeterminados
        </button>
      </div>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="¿Restablecer los ajustes?"
        body="Vuelven los tiempos, sonidos y apariencia de fábrica. Tus sesiones, materias y tu código no se tocan."
        confirmLabel="Restablecer"
        danger
        onConfirm={() => {
          actions.resetSettings();
          toast('Ajustes de fábrica.', 'neutral');
        }}
      />
      <ConfirmDialog
        open={Boolean(restore)}
        onClose={() => setRestore(null)}
        title="¿Recuperar este respaldo?"
        body={restore ? `Tiene ${restore.sessions.length} sesiones y ${restore.subjects.length} materias. Reemplaza lo de este dispositivo (y tu otro dispositivo lo recibe al sincronizar).` : ''}
        confirmLabel="Recuperar"
        onConfirm={() => {
          if (restore) replaceState(restore);
          toast('Respaldo recuperado.', 'success');
        }}
      />
    </main>
  );
}

/** Una materia: renombrar, color, archivar, juntar con otra o borrar (sin perder minutos). */
function SubjectRow({ state, id }: { state: AppState; id: string }) {
  const x = state.subjects.find((m) => m.id === id)!;
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(x.name);
  const [into, setInto] = useState('');
  const [ask, setAsk] = useState(false);
  const { t } = useTimer();
  const others = state.subjects.filter((m) => m.id !== id);
  const count = state.sessions.filter((m) => m.subjectId === id).length;
  const twin = others.find((m) => m.name.trim().toLowerCase() === x.name.trim().toLowerCase());
  const target = state.subjects.find((m) => m.id === into);
  const remove = () => {
    actions.deleteSubject(id, into || undefined);
    if (t?.subjectId === id) timer.setSubject(into || undefined);
    toast(target ? `Juntada con «${target.name}».` : 'Materia borrada.', 'success');
  };
  if (!edit) {
    return (
      <div className="row">
        <span className="row-txt">
          <b className={x.archived ? 'muted' : ''}>
            <i className={`dot s${x.color}`} aria-hidden="true" /> {x.name}
            {x.archived ? ' (archivada)' : ''}
          </b>
          <span>
            {count} {count === 1 ? 'sesión' : 'sesiones'}
            {twin ? ' · ⚠️ repetida' : ''}
          </span>
        </span>
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            setName(x.name);
            setInto(twin?.id ?? '');
            setEdit(true);
          }}
        >
          Editar
        </button>
      </div>
    );
  }
  return (
    <form
      className="row col subj-edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        actions.updateSubject(id, { name: name.trim().slice(0, 40) });
        toast('Materia guardada.', 'success');
        setEdit(false);
      }}
    >
      <label className="lbl-field">
        <span>Nombre</span>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />
      </label>
      <div className="btn-row">
        <button type="submit" className="btn primary sm" disabled={!name.trim()}>
          Guardar
        </button>
        <button type="button" className="btn sm" onClick={() => actions.updateSubject(id, { color: (x.color % 6) + 1 })}>
          <i className={`dot s${x.color}`} aria-hidden="true" /> Color
        </button>
        <button type="button" className="btn sm" onClick={() => actions.updateSubject(id, { archived: !x.archived })}>
          {x.archived ? 'Volver a la lista' : 'Archivar'}
        </button>
        <button type="button" className="btn sm ghost" onClick={() => setEdit(false)}>
          Cerrar
        </button>
      </div>
      <div className="subj-del">
        <label className="lbl-field">
          <span>Borrar esta materia y pasar sus {count} {count === 1 ? 'sesión' : 'sesiones'} a…</span>
          <select className="field" value={into} onChange={(e) => setInto(e.target.value)}>
            <option value="">Sin materia</option>
            {others.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.archived ? ' (archivada)' : ''}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn sm danger" onClick={() => setAsk(true)}>
          <Icon name="trash" size={16} /> {target ? `Juntar con «${target.name}»` : 'Borrar materia'}
        </button>
      </div>
      <ConfirmDialog
        open={ask}
        onClose={() => setAsk(false)}
        title={target ? `¿Juntar «${x.name}» con «${target.name}»?` : `¿Borrar «${x.name}»?`}
        body={target ? `Sus ${count} sesiones, exámenes y repasos pasan a «${target.name}». No se pierde ningún minuto.` : `Sus ${count} sesiones quedan «sin materia». No se pierde ningún minuto.`}
        confirmLabel={target ? 'Juntar' : 'Borrar'}
        danger
        onConfirm={remove}
      />
    </form>
  );
}
