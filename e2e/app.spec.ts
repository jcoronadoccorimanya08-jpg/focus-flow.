import { expect, test, type Page } from '@playwright/test';

const START = new Date('2026-11-27T20:00:00-04:00');

async function open(page: Page) {
  await page.clock.install({ time: START });
  await page.goto('./');
  await expect(page.locator('.flip-clock')).toBeVisible();
}

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

test('una sesión de 25 min: alarma, arbolito, bosque y corregir los minutos', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /faltan 25 minutos/);
  await page.getByLabel('¿Qué vas a estudiar?').fill('Huesos del cráneo');
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.clock.runFor(10 * 60_000);
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /faltan 15 minutos/);
  await page.clock.runFor(15 * 60_000 + 1000);
  const dlg = page.locator('dialog[open]');
  await expect(dlg).toContainText('¡Sesión completada!');
  await expect(dlg).toContainText('+25 min');
  await dlg.getByLabel('Terminé «Huesos del cráneo»').check();
  await dlg.getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByRole('radio', { name: /Breve pausa/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.today-line')).toContainText('1 completada · 25 min');
  await expect(page.locator('.tree-card')).toContainText('Brota el tronco');

  // En el bosque: corregir la sesión (me olvidé el reloj) a 10 min.
  await page.locator('.nav').getByRole('button', { name: 'Bosque' }).click();
  await page.getByRole('button', { name: /viernes 27 de noviembre/ }).click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet).toContainText('Huesos del cráneo');
  await sheet.getByRole('button', { name: 'Corregir' }).click();
  await sheet.getByLabel('Minutos que de verdad estudiaste').fill('10');
  await sheet.getByRole('button', { name: 'Guardar' }).click();
  await expect(sheet).toContainText('10 min');
  await expect(sheet).toContainText('corregida');
  await page.keyboard.press('Escape');

  await page.locator('.nav').getByRole('button', { name: 'Estadísticas' }).click();
  await expect(page.locator('.tile.accent')).toContainText('10 min');
  await expect(page.locator('.tile').filter({ hasText: 'temas terminados' })).toContainText('1');
});

test('modo estricto: salir más de 10 s seca el arbolito (y se puede salvar)', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: '🔒 Estricto' }).click();
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.clock.runFor(5 * 60_000);
  await setHidden(page, true);
  await page.clock.runFor(15_000);
  await setHidden(page, false);
  const dlg = page.locator('dialog[open]');
  await expect(dlg).toContainText('Tu arbolito se secó');
  await dlg.getByRole('button', { name: /Salvar mi arbolito/ }).click();
  await expect(page.locator('.today-line')).toContainText('5 min');
});

test('libre: salir no seca nada; el reloj sigue aunque recargues la página', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Inicio' }).click();
  await setHidden(page, true);
  await page.clock.runFor(3 * 60_000);
  await setHidden(page, false);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /faltan 21 minutos/);
  await expect(page.getByRole('button', { name: 'Pausa' })).toBeVisible();
});

test('atajos de teclado, reiniciar guardando y ajustes (tema y preajuste)', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Pausa' })).toBeVisible();
  await page.clock.runFor(4 * 60_000);
  await page.keyboard.press('r');
  const dlg = page.locator('dialog[open]');
  await dlg.getByRole('button', { name: 'Guardar y reiniciar' }).click();
  await expect(page.locator('.today-line')).toContainText('4 min');

  await page.locator('.nav').getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('radio', { name: /Arena/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'arena');
  await page.getByRole('button', { name: 'Largo (50-10-30)' }).click();
  await page.locator('.nav').getByRole('button', { name: 'Enfoque' }).click();
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /faltan 50 minutos/);
});

test('modo Flow: pregunta a los 50 min y, si respondes, sigue contando', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: /Flow/ }).click();
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.clock.fastForward(50 * 60_000);
  await page.clock.runFor(1000);
  const dlg = page.locator('dialog[open]');
  await expect(dlg).toContainText('¿Sigues en Flow?');
  await dlg.getByRole('button', { name: /Sigo/ }).click();
  await page.clock.fastForward(10 * 60_000 - 1000);
  await page.clock.runFor(500);
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /llevas 1 hora, 0 minutos/);
  await page.getByRole('button', { name: 'Terminar y guardar (S)' }).click();
  await expect(page.locator('.today-line')).toContainText('1 h');
});

test('plan: un tema terminado se agenda para repasar y un examen dice cuánto toca por día', async ({ page }) => {
  await open(page);
  await page.getByLabel('¿Qué vas a estudiar?').fill('Ciclo de Krebs');
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.clock.fastForward(25 * 60_000);
  await page.clock.runFor(1000);
  const dlg = page.locator('dialog[open]');
  await dlg.getByLabel('Terminé «Ciclo de Krebs»').check();
  await dlg.getByRole('button', { name: 'Listo' }).click();
  await page.locator('.nav').getByRole('button', { name: 'Plan' }).click();
  await expect(page.getByText('Próximos repasos')).toBeVisible();
  await expect(page.locator('.item').filter({ hasText: 'Ciclo de Krebs' })).toContainText('Repaso 1 de 4');

  await page.getByRole('button', { name: 'Agregar un examen' }).click();
  await page.getByLabel('Examen', { exact: true }).fill('Parcial de Bioquímica');
  await page.getByLabel('Horas que quieres estudiar').fill('10');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.locator('.exam')).toContainText('Parcial de Bioquímica');
  await expect(page.locator('.exam')).toContainText('Llevas 25 min de 10 h');

  await page.locator('.nav').getByRole('button', { name: 'Bosque' }).click();
  await page.getByRole('radio', { name: /Paisaje/ }).click();
  await expect(page.locator('svg.scene')).toBeVisible();
  await expect(page.getByRole('button', { name: /Guardar o compartir la imagen/ })).toBeEnabled();
});

test('modo Flow: si no respondes en 2 min, se pausa en el aviso y ese rato no cuenta', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: /Flow/ }).click();
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.clock.fastForward(50 * 60_000);
  await page.clock.runFor(1000);
  await expect(page.locator('dialog[open]')).toContainText('¿Sigues en Flow?');
  await page.clock.fastForward(3 * 60_000);
  await page.clock.runFor(1000);
  await expect(page.getByRole('button', { name: 'Seguir' })).toBeVisible();
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /llevas 50 minutos/);
});

test('materias: no se repiten, se renombran y una repetida se junta sin perder minutos', async ({ page }) => {
  await open(page);
  await page.locator('.nav').getByRole('button', { name: 'Ajustes' }).click();
  const add = async (n: string) => {
    await page.getByLabel('Nueva materia').fill(n);
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  };
  await add('Imagenología');
  await add('imagenologia');
  await expect(page.locator('.row').filter({ hasText: '0 sesiones' })).toHaveCount(1);
  await add('Imagen');
  // Una sesión con «Imagen».
  await page.locator('.nav').getByRole('button', { name: 'Enfoque' }).click();
  await page.getByLabel('Materia').selectOption({ label: 'Imagen' });
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.clock.fastForward(25 * 60_000);
  await page.clock.runFor(1000);
  await page.locator('dialog[open]').getByRole('button', { name: 'Listo' }).click();
  // Renombrarla igual que la otra: queda «repetida» y se junta.
  await page.locator('.nav').getByRole('button', { name: 'Ajustes' }).click();
  const row = page.locator('.row').filter({ hasText: '1 sesión' });
  await row.getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('Imagenología');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('⚠️ repetida').first()).toBeVisible();
  await page.locator('.row').filter({ hasText: '1 sesión' }).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Juntar con «Imagenología»' }).click();
  await page.locator('dialog[open]').getByRole('button', { name: 'Juntar' }).click();
  await expect(page.locator('.row').filter({ hasText: 'Imagenología' })).toHaveCount(1);
  await expect(page.locator('.row').filter({ hasText: 'Imagenología' })).toContainText('1 sesión');
});

test('Flow pasada la hora: el reloj muestra 1:22:05 (con segundos, no se congela)', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: /Flow/ }).click();
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.clock.fastForward(50 * 60_000);
  await page.clock.runFor(1000);
  await page.locator('dialog[open]').getByRole('button', { name: /Sigo/ }).click();
  await page.clock.fastForward(32 * 60_000 + 4000);
  await page.clock.runFor(500);
  const clock = page.getByRole('timer');
  await expect(clock).toHaveAttribute('aria-label', /llevas 1 hora, 22 minutos y 5 segundos/);
  await expect(page.locator('.flip-clock.hms .flip-card')).toHaveCount(3);
  await page.clock.runFor(2000);
  await expect(clock).toHaveAttribute('aria-label', /22 minutos y 7 segundos/);
  await expect(page).toHaveTitle(/^1:22:0\d · Flow/);
});

test('1.4: lectura libre con día malo (10 min): suena en la meta, sigue contando y el extra se suma', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('radio', { name: /Anki/ })).toHaveCount(0);
  await page.getByRole('radio', { name: /Lectura/ }).click();
  await expect(page.locator('.act-goal')).toContainText('15 min');
  await expect(page.getByLabel('¿Qué lees?')).toHaveValue('');
  await page.locator('.bad-day').getByRole('switch').check();
  await expect(page.locator('.act-goal')).toContainText('10 min');
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /Lectura: faltan 10 minutos/);
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.clock.runFor(10 * 60_000 + 1000);
  await expect(page.getByRole('status').filter({ hasText: '¡Meta lista! Si sigues, el extra se suma.' })).toBeVisible();
  // No se cierra: el reloj sigue, ahora contando el extra.
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.clock.runFor(5 * 60_000);
  await expect(page.locator('.extra-note')).toContainText('+5 min extra');
  // Play y pausa también en el extra.
  await page.getByRole('button', { name: 'Pausa' }).click();
  await page.clock.runFor(10 * 60_000);
  await expect(page.locator('.extra-note')).toContainText('+5 min extra');
  await page.getByRole('button', { name: 'Seguir' }).click();
  await page.getByRole('button', { name: 'Terminar y guardar (S)' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Guardado: +15 min de lectura' })).toBeVisible();
  // La lectura libre no hace crecer el arbolito (no es de la U), pero queda en tus actividades.
  await expect(page.locator('.today-line')).toContainText('0 min de estudio');
  await expect(page.locator('.today-acts')).toContainText('📖 15/10 ✓');
  const share = await page.evaluate(() => JSON.parse(localStorage.getItem('focusflow.dias') ?? '{}'));
  expect(share.days['2026-11-27']).toEqual({ m: 0, meta: false, a: { lec: 15 } });
  await expect(page.getByRole('radio', { name: /Lectura/ })).toHaveAttribute('aria-checked', 'true');
});

test('ejercicio: descanso entre series con un toque; terminar antes guarda lo hecho', async ({ page }) => {
  await open(page);
  await page.getByRole('radio', { name: /Ejercicio/ }).click();
  await expect(page.locator('.act-goal')).toContainText('30 min');
  await page.getByRole('button', { name: 'Cinco minutos menos' }).click();
  await expect(page.locator('.act-goal')).toContainText('25 min');
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.clock.runFor(4 * 60_000);
  await page.getByRole('button', { name: '✓ Serie lista' }).click();
  await expect(page.locator('.rest-left')).toContainText('Descanso 1:30');
  await page.clock.runFor(91_000);
  await expect(page.locator('.rest-left')).toContainText('1 serie');
  await page.clock.runFor(16 * 60_000);
  await page.getByRole('button', { name: 'Terminar y guardar (S)' }).click();
  await expect(page.locator('.today-acts')).toContainText('🏋️ 21/30');
  // En el bosque se ve qué fue.
  await page.locator('.nav').getByRole('button', { name: 'Bosque' }).click();
  await page.getByRole('button', { name: /viernes 27 de noviembre/ }).click();
  await expect(page.locator('dialog[open]')).toContainText('🏋️ Ejercicio · 21 min');
});
