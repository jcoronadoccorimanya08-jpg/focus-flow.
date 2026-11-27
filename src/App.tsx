import { useEffect, useState } from 'react';
import { UpdateBanner, useServiceWorker } from './components/UpdateBanner';
import { BottomNav, ToastHost, type Tab } from './components/ui';
import { reviewsDue } from './lib/engine';
import { buildWidgetPayload, publishDays, sendWidget } from './lib/widget';
import { useToday } from './lib/hooks';
import { applyTheme } from './lib/look';
import { flush, useStore } from './lib/store';
import { sync } from './lib/syncSetup';
import { syncIdle, timer, useTimer } from './lib/timer';
import { FocusScreen } from './screens/Focus';
import { ForestScreen } from './screens/Forest';
import { PlanScreen } from './screens/Plan';
import { SettingsScreen } from './screens/Settings';
import { StatsScreen } from './screens/Stats';

export function App() {
  const sw = useServiceWorker();
  const { phase, state } = useStore();
  const today = useToday();
  const [tab, setTab] = useState<Tab>('enfoque');
  const { t } = useTimer();

  useEffect(() => {
    if (state) applyTheme(state.settings.theme);
  }, [state?.settings.theme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Si cambias los tiempos y el reloj está quieto, se actualiza solo.
  useEffect(() => {
    if (state) syncIdle(state.settings);
  }, [state?.settings.work, state?.settings.short, state?.settings.long]); // eslint-disable-line react-hooks/exhaustive-deps

  // Modo estricto y alarma al volver: la app sabe cuándo sales y vuelves.
  useEffect(() => {
    const onVis = () => {
      timer.visibility(document.visibilityState === 'visible');
      if (document.visibilityState === 'hidden') void flush();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', () => void flush());
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (phase === 'ready') void sync.syncNow();
  }, [phase]);

  // Widget de Rachas y, solo números, para el «Bloque profundo» de Val Q.
  useEffect(() => {
    if (!state) return;
    sendWidget(buildWidgetPayload(state, new Date()));
    publishDays(state, today);
  }, [state, today]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  if (phase === 'loading' || !state) return <div className="app" aria-busy="true" />;
  const running = t?.runningSince !== null && t?.runningSince !== undefined;

  return (
    <>
      <div className={`app tab-${tab}`}>
        <UpdateBanner needRefresh={sw.needRefresh} onUpdate={sw.update} />
        {tab === 'enfoque' && <FocusScreen state={state} today={today} active={tab === 'enfoque'} />}
        {tab === 'bosque' && <ForestScreen state={state} today={today} />}
        {tab === 'plan' && <PlanScreen state={state} today={today} onStudy={() => setTab('enfoque')} />}
        {tab === 'stats' && <StatsScreen state={state} today={today} />}
        {tab === 'ajustes' && <SettingsScreen state={state} />}
      </div>
      <BottomNav tab={tab} onChange={setTab} alerts={{ enfoque: running && tab !== 'enfoque', plan: reviewsDue(state, today).length > 0 }} />
      <ToastHost />
    </>
  );
}
