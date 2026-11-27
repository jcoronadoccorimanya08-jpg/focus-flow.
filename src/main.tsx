import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme, savedTheme } from './lib/look';
import { initStore } from './lib/store';
import { initTimer } from './lib/timer';
import { initWidgetBridge } from './lib/widget';
import './styles/app.css';

applyTheme(savedTheme());
// Widget de Android: escucha desde el principio, antes de que Chrome entregue el canal.
initWidgetBridge();
void initStore().then(() => initTimer());

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
