# Focus Flow — guía para Claude

PWA de estudio (Pomodoro) para usar en la laptop (Windows, instalada desde Chrome o Edge), el celular y la tablet. Reloj con números que voltean, un arbolito por día que crece con los minutos de estudio, estadísticas, materias, sonidos y sincronización cifrada. Independiente de las otras apps: no compartas código en tiempo de ejecución ni datos.

## Privacidad: reglas que no se rompen

- **El repositorio y el sitio son públicos.** Nunca pongas en el código, commits o issues datos de la persona: sus materias, temas, horarios, nombre ni respaldos.
- Las apps comparten el mismo sitio (mismo origen): las llaves empiezan con `focusflow.` y la base IndexedDB es `focusflow-v1`. Nunca leas ni borres llaves de otra app.
- Datos **solo cifrados** (`src/lib/store.ts`): AES-GCM con una llave al azar del dispositivo, no extraíble, guardada en IndexedDB. Sin patrón (pedido: que abra al instante). Sin cifrar solo el tema (`focusflow.theme`), el aviso de instalación, los metadatos de sincronización y, para Val Q, `focusflow.dias` (solo números: por día, minutos de estudio `m`, meta `meta`, minutos por actividad `a` —`lec`, `lecU`, `gym`, `med`, `anki`— y siestas `nap` con hora y minutos; nunca materias ni temas).
- Sin analítica ni librerías externas: la única conexión a internet es la sincronización cifrada (`src/lib/sync.ts`, `src/lib/syncSetup.ts`, Supabase `atusufrroqtbbuffzjrw`, funciones `put_blob`/`get_blob`; llave publishable en el código, la secreta nunca). Un dispositivo recién vinculado nunca pisa la nube; si los dos cambiaron, se juntan (`src/lib/merge.ts`).
- Los sonidos (alarma y fondo) se generan con Web Audio (`src/lib/audio.ts`): sin archivos ni internet.

## Reglas del producto

- Español de Bolivia, directo, cálido y **sin culpa**.
- **El día cambia a las 00:00** de La Paz (`appDay`). Una sesión cuenta para el día en que empezó.
- **Actividades** (desde la 1.3, `ACTIVITIES` en `config.ts`, `Session.act`): Estudio (el Pomodoro de siempre, con pausas y Flow), Lectura (con materia = de la U; sin materia = «Libre», tu libro), Ejercicio (con «Serie lista» y descanso entre series, `restSec`), Meditar (cuenco al empezar y al terminar), Anki y Café-siesta (20 min; la pantalla puede apagarse). Cada una tiene meta de día bueno y de día malo (`actGoals`, `actTarget`) y es una cuenta regresiva con play y pausa, sin estricto. **Solo el estudio de la U hace crecer el arbolito y cuenta para la meta** (estudio, Anki y lectura con materia: `isStudy`, `counted`); lo demás se ve en «Tus actividades».
- **Plan de vacaciones (1.4, pedido de la persona)**: lectura **15 min** (día malo 10) y ejercicio **30 min** (día malo 15) (`GOALS_14`; se ponen una vez con `settings.goals14`, después mandan las de Ajustes). En lectura y ejercicio (`extra: true`, `hasExtra`) al llegar a la meta suena **una vez**, avisa y el reloj **sigue**: el tiempo extra se suma (`overAt`, `extraMs`) hasta que toques ✓ o hasta 4 h (`EXTRA_CAP_MIN`). Meditar y la café-siesta terminan en su meta como siempre. **Sin Anki**: ya no se elige (`hidden`, `PICKABLE`); sus sesiones viejas se siguen viendo y contando.
- **«Hoy es día malo»** (`settings.badDays`): las metas de ese día bajan y la de estudio pasa a un bloque (`goalOn`); la racha sigue.
- **Reloj**: desde la hora muestra horas, minutos y segundos («1:22:05», `clockText`, tres tarjetas), así se ve que corre.
- **Mini reloj flotante** (laptop, `src/components/MiniClock.tsx`): Document Picture-in-Picture de Chrome y Edge; queda encima de las otras ventanas y deja pausar o seguir.
- **Pomodoro** (`src/lib/timer.ts`): trabajo, breve pausa y pausa larga (cada `untilLong` sesiones). El reloj corre con la hora real (`runningSince` + `elapsedMs`), así no se atrasa con la pantalla apagada y sobrevive a recargar la página. Preajustes 25-5-15, 15-3-9, 50-10-30.
- **Libre o estricto** por sesión: en estricto, más de 10 s fuera de la app (`STRICT_AWAY_MS`) seca el arbolito; los minutos quedan anotados como `withered` y se pueden «salvar».
- **¿Sigues ahí?**: con inicio automático, después de 2 vueltas seguidas sin que toques nada (`AUTO_CHAIN_LIMIT`), la siguiente sesión de trabajo no empieza sola.
- **Materias** (Ajustes): no se repiten (mismo nombre sin tildes ni mayúsculas); se renombran, cambian de color, se archivan o se borran pasando sus sesiones, exámenes y repasos a otra («Juntar») o a «sin materia» (`deleteSubject`).
- **Corregir**: en Bosque → día, cada sesión se corrige (minutos reales, materia, tema, ✓) o se borra; también se agregan sesiones a mano.
- **Arbolito del día** (`treeOf`): semilla → tronco (25 min) → ramas (50) → hojas (60) → flores (2 h) → frutos (3 h). Dibujo propio en `src/components/TreeArt.tsx`.
- **Meta diaria** = `dailyGoal` sesiones × minutos de trabajo. Racha = días seguidos con la meta; hoy sin cumplir no corta.
- **Estadísticas** (`src/lib/engine.ts`): totales, promedio, % de días con meta, mejor día, comparación con la semana pasada, calendario de calor (18 semanas), por día de la semana, por hora, por materia y temas.
- **Alarma** fuerte, programada en el reloj del audio para el segundo exacto; se repite hasta 2 min o hasta «Listo». Aviso del sistema y vibración opcionales. Mientras corre, un murmullo casi inaudible evita que el navegador duerma la página.
- **Modo Flow** (`mode: 'flow'`): cronómetro sin límite (tope 6 h). Cada 50 min (`FLOW_CHECK_MS`) pregunta «¿Sigues?»; si no respondes en 2 min (`FLOW_ANSWER_MS`) se pausa justo en el aviso y ese rato no cuenta.
- **Plan** (pestaña): repaso espaciado (`REVIEW_DAYS` 1, 3, 7, 15; un tema marcado ✓ se agenda solo si `autoReviews`) y exámenes (`examStatus`: cuenta regresiva, horas meta, cuánto toca por día desde hoy hasta el día antes).
- **Bosque**: calendario (un árbol por día) o paisaje (`ForestScene`: cada fila es una semana; se guarda como PNG con colores fijos `DAY_FILLS`).
- **Alarmas** (`audio.ts`): despertador de campanilla, campanas, marimba, cristal, cuenco, pajaritos y bip; una para el fin del estudio (`alarm`) y otra para el fin de la pausa (`alarmBreak`), con reverberación generada. Fondo: lluvia, tormenta, río, olas, fogata, bosque, noche, viento y ruido suave.
- **Alarma del teléfono** (Android, abierta desde Rachas): al correr el reloj, la página manda `{kind: 'timer', endsAt}` (`sendTimer`) y Rachas programa una alarma exacta (`FocusAlarm.kt`) que muestra un aviso con sonido de alarma que se repite, aunque estés en otra app o con la pantalla apagada. Pausar, reiniciar o terminar con la página despierta la cancela (`sendTimer(null)`); si sonó la del teléfono, la página no vuelve a sonar.
- **Widget de Rachas** (`src/lib/widget.ts`, app `focusflow`): arbolito de hoy, minutos y meta, racha, la semana, repasos pendientes y próximo examen.
- **Rojo, el asistente de voz de la laptop** (pedido de la persona, 30/11/2026; `src/lib/rojo.ts`): solo en la laptop (nunca en el celular ni en la tablet), el mismo resumen del widget se manda también a `http://127.0.0.1:8765/apps`, el asistente que corre en esa misma computadora. No sale a internet y no agrega datos: es exactamente lo que ya recibe Rachas. Mientras la app está abierta se repite cada minuto (por si Rojo se prendió después); si Rojo está apagado, no pasa nada. Chrome pide un permiso una vez para el sitio; `/rojo.html` del sitio raíz ayuda a darlo.
- **Val Q** (`focusflow.dias`, solo números en este teléfono): Val Q marca solo el «Bloque profundo» (estudio 25 min o más), «Lectura», «Lectura de la U», «Gym», «Meditar» y «Anki» desde su mínimo, y anota la café-siesta en «Mi sueño».
- Atajos (laptop): Espacio, R, S, F. Pantalla completa y pantalla siempre encendida (Wake Lock).
- Botones de 48 px o más.

## Reglas técnicas

- Fechas siempre en `America/La_Paz` (`src/lib/dates.ts`).
- Reglas en `src/lib/engine.ts`, funciones puras con pruebas en `tests/`.
- Estado `schema: 1` validado en `src/lib/sanitize.ts`. Si cambias el formato, sube `schema` y migra. Nunca pierdas una sesión.
- **Versiones viejas en otro dispositivo** (`src/lib/compat.ts`): una versión que no conoce un campo nuevo lo borra al sincronizar. Por eso cada sesión nueva guarda `act` (también «estudio»), `badDays`/`actGoals`/`restSec` nunca se borran (se guardan vacíos) y, al recibir datos, `keepNewFields` recupera lo que falte de lo que ya había aquí. Si agregas otro campo, agrégalo ahí.
- Estilos con los tokens de `src/styles/app.css` (temas `oscuro`, `luz`, `medianoche`, `arena`).
- Antes de entregar: `npm run check`. Se publica copiando el build (`npx vite build --outDir ../jcoronadoccorimanya08-jpg.github.io/focus-flow --emptyOutDir`) a la carpeta `focus-flow/` del repositorio del sitio raíz.
