import { useState } from 'react';
import { Icon } from '../components/Icon';
import { ConfirmDialog, ScreenHeader, SectionTitle } from '../components/ui';
import { addDays, formatLong, formatShort, type ISODate } from '../lib/dates';
import { activeSubjects, examStatus, hm, REVIEW_DAYS, reviewsDue, reviewsUpcoming, upcomingExams } from '../lib/engine';
import { toast } from '../lib/feedback';
import { actions } from '../lib/store';
import { timer, useTimer } from '../lib/timer';
import type { AppState, Exam, Review } from '../lib/types';

export function PlanScreen({ state, today, onStudy }: { state: AppState; today: ISODate; onStudy: () => void }) {
  const due = reviewsDue(state, today);
  const next = reviewsUpcoming(state, today, 14);
  const mastered = (state.reviews ?? []).filter((r) => r.done >= REVIEW_DAYS.length).length;
  const exams = upcomingExams(state, today);
  const past = (state.exams ?? []).filter((e) => e.date < today);
  const [addingReview, setAddingReview] = useState(false);
  const [examForm, setExamForm] = useState<Exam | 'new' | null>(null);
  const { t } = useTimer();
  const subName = (id?: string) => state.subjects.find((s) => s.id === id);

  const studyNow = (topic: string, subjectId?: string) => {
    if (t && t.runningSince === null && t.elapsedMs === 0) {
      if (t.mode !== 'work' && t.mode !== 'flow') timer.setMode('work');
      timer.setTopic(topic);
      timer.setSubject(subjectId);
      onStudy();
    } else toast('Termina o pausa tu sesión actual primero.', 'neutral');
  };

  return (
    <main className="screen plan">
      <ScreenHeader eyebrow="Lo que viene" title="Mi plan" />

      <SectionTitle aside={due.length ? `${due.length} para hoy` : 'al día ✓'}>🔁 Repasos de hoy</SectionTitle>
      <section className="card list">
        {!due.length && (
          <p className="muted pad">
            {(state.reviews ?? []).length ? 'Hoy no te toca repasar nada. 🎉' : 'Cuando marques un tema como terminado (✓), te recuerdo repasarlo a los 1, 3, 7 y 15 días. Así no se te olvida.'}
          </p>
        )}
        {due.map(({ r, late }) => (
          <ReviewRow key={r.id} r={r} late={late} sub={subName(r.subjectId)?.name} today={today} onStudy={() => studyNow(`Repaso: ${r.topic}`, r.subjectId)} />
        ))}
      </section>

      {next.length > 0 && (
        <>
          <SectionTitle aside="próximas 2 semanas">Próximos repasos</SectionTitle>
          <section className="card list">
            {next.map(({ r, due: d }) => (
              <div key={r.id} className="item">
                <span className="rv-date">{formatShort(d)}</span>
                <span className="txt">
                  <b>{r.topic}</b>
                  <span>
                    Repaso {r.done + 1} de {REVIEW_DAYS.length}
                    {subName(r.subjectId) ? ` · ${subName(r.subjectId)!.name}` : ''}
                  </span>
                </span>
              </div>
            ))}
          </section>
        </>
      )}

      {addingReview ? (
        <AddReview state={state} today={today} onDone={() => setAddingReview(false)} />
      ) : (
        <button type="button" className="btn" onClick={() => setAddingReview(true)}>
          <Icon name="plus" size={18} /> Agregar un tema para repasar
        </button>
      )}
      {mastered > 0 && <p className="fine">🏆 {mastered} {mastered === 1 ? 'tema dominado' : 'temas dominados'} (los 4 repasos hechos).</p>}

      <SectionTitle>📅 Exámenes</SectionTitle>
      {!exams.length && <p className="muted">Agrega tu próximo examen y te digo cuánto te toca estudiar cada día para llegar con todo.</p>}
      {exams.map((e) => {
        const st = examStatus(state, e, today);
        const sub = subName(e.subjectId);
        return (
          <section key={e.id} className="card exam">
            <div className="exam-count">
              <b>{st.daysLeft}</b>
              <span>{st.daysLeft === 0 ? '¡es hoy!' : st.daysLeft === 1 ? 'día' : 'días'}</span>
            </div>
            <div className="exam-txt">
              <b>{e.name}</b>
              <span className="muted">
                {formatLong(e.date)}
                {sub ? ` · ${sub.name}` : ' · todas las materias'}
              </span>
              <div className="mini-bar" aria-hidden="true">
                <i style={{ width: `${st.pct}%` }} />
              </div>
              <span className="fine">
                Llevas {hm(st.studied)} de {hm(st.goal)} ({st.pct} %)
              </span>
              {st.daysLeft > 0 && (
                <span className={`exam-today ${st.todayLeft === 0 ? 'ok' : ''}`}>
                  {st.todayLeft === 0 ? `✅ Hoy ya cumpliste (${hm(st.today)})` : `Hoy te toca ${hm(st.perDay)} · llevas ${hm(st.today)}`}
                </span>
              )}
            </div>
            <div className="exam-actions">
              <button type="button" className="btn sm primary" onClick={() => studyNow(e.name, e.subjectId)}>
                <Icon name="play" size={16} /> Estudiar
              </button>
              <button type="button" className="btn sm" onClick={() => setExamForm(e)}>
                Editar
              </button>
            </div>
          </section>
        );
      })}
      {examForm ? (
        <ExamForm state={state} today={today} exam={examForm === 'new' ? null : examForm} onDone={() => setExamForm(null)} />
      ) : (
        <button type="button" className="btn" onClick={() => setExamForm('new')}>
          <Icon name="plus" size={18} /> Agregar un examen
        </button>
      )}
      {past.length > 0 && (
        <details className="past">
          <summary>Exámenes pasados ({past.length})</summary>
          <div className="card list">
            {past.map((e) => {
              const st = examStatus(state, e, e.date);
              return (
                <div key={e.id} className="item">
                  <span className="txt">
                    <b>{e.name}</b>
                    <span>
                      {formatShort(e.date)} · estudiaste {hm(st.studied)} de {hm(st.goal)}
                    </span>
                  </span>
                  <button type="button" className="btn sm" onClick={() => actions.deleteExam(e.id)}>
                    Quitar
                  </button>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </main>
  );
}

function ReviewRow({ r, late, sub, today, onStudy }: { r: Review; late: number; sub?: string; today: ISODate; onStudy: () => void }) {
  const [del, setDel] = useState(false);
  return (
    <div className="item rv">
      <span className="txt">
        <b>{r.topic}</b>
        <span>
          Repaso {r.done + 1} de {REVIEW_DAYS.length} · lo aprendiste el {formatShort(r.learnedOn)}
          {sub ? ` · ${sub}` : ''}
          {late > 0 ? ` · ⏰ atrasado ${late} ${late === 1 ? 'día' : 'días'}` : ''}
        </span>
      </span>
      <div className="btn-row tight">
        <button type="button" className="btn sm" onClick={onStudy} aria-label={`Repasar ahora ${r.topic}`}>
          <Icon name="play" size={16} />
        </button>
        <button
          type="button"
          className="btn sm primary"
          onClick={() => {
            actions.reviewed(r.id, today);
            toast(r.done + 1 >= REVIEW_DAYS.length ? `🏆 ¡«${r.topic}» dominado!` : `✓ Repasado. El próximo: en ${REVIEW_DAYS[r.done + 1]! - REVIEW_DAYS[r.done]!} días.`, 'reward');
          }}
        >
          ✓ Repasado
        </button>
        <button type="button" className="btn sm ghost" aria-label={`Quitar ${r.topic}`} onClick={() => setDel(true)}>
          <Icon name="trash" size={16} />
        </button>
      </div>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="¿Quitar este repaso?" body={`«${r.topic}» ya no aparecerá en tus repasos.`} confirmLabel="Quitar" danger onConfirm={() => actions.deleteReview(r.id)} />
    </div>
  );
}

function AddReview({ state, today, onDone }: { state: AppState; today: ISODate; onDone: () => void }) {
  const [topic, setTopic] = useState('');
  const [sub, setSub] = useState(state.settings.lastSubjectId ?? '');
  const [when, setWhen] = useState(today);
  return (
    <form
      className="card stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!topic.trim()) return;
        actions.addReview(topic, when, sub || undefined);
        toast(`Listo: lo repasas el ${formatShort(addDays(when, 1))}.`, 'success');
        onDone();
      }}
    >
      <label className="lbl-field">
        <span>Tema</span>
        <input className="field" autoFocus value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Por ejemplo: ciclo de Krebs" maxLength={120} />
      </label>
      <div className="two">
        <label className="lbl-field">
          <span>Materia</span>
          <select className="field" value={sub} onChange={(e) => setSub(e.target.value)}>
            <option value="">Sin materia</option>
            {activeSubjects(state).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label className="lbl-field">
          <span>Lo aprendiste el</span>
          <input className="field" type="date" value={when} max={today} onChange={(e) => setWhen(e.target.value || today)} />
        </label>
      </div>
      <p className="fine">Te lo recuerdo a los 1, 3, 7 y 15 días.</p>
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={!topic.trim()}>
          Agregar
        </button>
        <button type="button" className="btn ghost" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function ExamForm({ state, today, exam, onDone }: { state: AppState; today: ISODate; exam: Exam | null; onDone: () => void }) {
  const [name, setName] = useState(exam?.name ?? '');
  const [date, setDate] = useState(exam?.date ?? addDays(today, 14));
  const [sub, setSub] = useState(exam?.subjectId ?? '');
  const [hours, setHours] = useState(String(exam?.goalHours ?? 20));
  const [del, setDel] = useState(false);
  const h = Number(hours.replace(',', '.'));
  const ok = name.trim() && date >= today && Number.isFinite(h) && h >= 1 && h <= 500;
  return (
    <form
      className="card stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        const data = { name: name.trim(), date, goalHours: h, since: exam?.since ?? today, ...(sub ? { subjectId: sub } : {}) };
        if (exam) actions.updateExam(exam.id, { ...data, subjectId: sub || undefined });
        else actions.addExam(data);
        toast(exam ? 'Examen guardado.' : '📅 Examen agregado. ¡Con todo!', 'success');
        onDone();
      }}
    >
      <label className="lbl-field">
        <span>Examen</span>
        <input className="field" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Por ejemplo: Parcial de Anatomía" maxLength={60} />
      </label>
      <div className="two">
        <label className="lbl-field">
          <span>Fecha</span>
          <input className="field" type="date" value={date} min={today} onChange={(e) => setDate(e.target.value || date)} />
        </label>
        <label className="lbl-field">
          <span>Horas que quieres estudiar</span>
          <input className="field" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
      </div>
      <label className="lbl-field">
        <span>Materia</span>
        <select className="field" value={sub} onChange={(e) => setSub(e.target.value)}>
          <option value="">Todas las materias</option>
          {activeSubjects(state).map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <p className="fine">Cuentan las sesiones {sub ? 'de esa materia' : 'de cualquier materia'} desde {exam ? `el ${formatShort(exam.since)}` : 'hoy'}.</p>
      <div className="btn-row">
        <button type="submit" className="btn primary" disabled={!ok}>
          Guardar
        </button>
        <button type="button" className="btn ghost" onClick={onDone}>
          Cancelar
        </button>
        {exam && (
          <button type="button" className="btn danger" onClick={() => setDel(true)}>
            <Icon name="trash" size={18} /> Quitar
          </button>
        )}
      </div>
      <ConfirmDialog
        open={del}
        onClose={() => setDel(false)}
        title="¿Quitar este examen?"
        body="Tus sesiones no se borran."
        confirmLabel="Quitar"
        danger
        onConfirm={() => {
          if (exam) actions.deleteExam(exam.id);
          onDone();
        }}
      />
    </form>
  );
}
