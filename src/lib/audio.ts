/**
 * Todos los sonidos salen de aquí, generados en el momento (Web Audio): sin archivos ni internet.
 *
 * - Alarmas: instrumentos sintetizados con cuidado (campana de despertador, marimba, campanas, cristal, cuenco
 *   tibetano, pajaritos, digital), con sala (reverberación) para que suenen llenos y un compresor para que
 *   suenen fuerte sin romperse. Se programan para el segundo exacto en que termina tu sesión.
 * - Fondo: río, lluvia, tormenta, fogata, olas, viento, bosque con pajaritos, noche con grillos y ruido suave.
 */
import type { AlarmSound, Ambient } from './types';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** La «sala» (reverberación) que comparten todos los sonidos; cada sonido la usa dentro de su propio volumen. */
let room: AudioBuffer | null = null;
/** Mientras se programa un sonido: aquí se anotan sus partes para poder pararlas todas. */
let collect: AudioScheduledSourceNode[] | null = null;
const sourcesOf = new WeakMap<AudioNode, AudioScheduledSourceNode[]>();

function ac(): AudioContext | null {
  if (ctx) return ctx;
  const C = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as typeof AudioContext | undefined;
  if (!C) return null;
  ctx = new C({ latencyHint: 'playback' });
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 8;
  comp.ratio.value = 5;
  comp.attack.value = 0.004;
  comp.release.value = 0.2;
  const limiter = ctx.createGain();
  limiter.gain.value = 0.95;
  master = ctx.createGain();
  master.connect(comp).connect(limiter).connect(ctx.destination);
  // Sala: una reverberación suave generada (ruido con caída exponencial, en estéreo).
  room = impulse(ctx, 2.6, 2.8);
  return ctx;
}

function impulse(c: AudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** decay;
  }
  return buf;
}

/** Llamar desde un toque (Inicio, Probar…): el navegador solo deja sonar después de un gesto. */
export function unlockAudio(): void {
  const c = ac();
  if (c && c.state !== 'running') void c.resume().catch(() => undefined);
}

/**
 * Una salida con su parte «seca» y su parte en la sala. Las dos pasan por `dest`: al bajar el volumen de
 * `dest` (o al callar la alarma) se calla TODO, también el eco.
 */
function voiceOut(dest: AudioNode, send = 0.6): GainNode {
  const c = ac()!;
  const g = c.createGain();
  g.connect(dest);
  if (room && send > 0) {
    const s = c.createGain();
    s.gain.value = send * 0.32;
    const conv = c.createConvolver();
    conv.buffer = room;
    g.connect(s).connect(conv).connect(dest);
  }
  return g;
}

/** Anota una parte del sonido que se está programando (para poder pararla después). */
function track<T extends AudioScheduledSourceNode>(n: T): T {
  collect?.push(n);
  return n;
}

// ---------------------------------------------------------------- Instrumentos

/** Parcial sinusoidal con ataque y caída. */
function partial(out: AudioNode, freq: number, t: number, peak: number, decay: number, attack = 0.004, pan = 0) {
  const c = ac()!;
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, t);
  const e = c.createGain();
  e.gain.setValueAtTime(0.00001, t);
  e.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), t + attack);
  e.gain.exponentialRampToValueAtTime(0.00001, t + decay);
  let node: AudioNode = o.connect(e);
  if (pan && c.createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = pan;
    node = node.connect(p);
  }
  node.connect(out);
  track(o).start(t);
  o.stop(t + decay + 0.05);
}

/** Marimba: madera con resonador (fundamental + parciales 4× y 10× que se apagan rápido). */
function marimba(out: AudioNode, f: number, t: number, v = 0.5, pan = 0) {
  partial(out, f, t, v, 1.4, 0.003, pan);
  partial(out, f * 4, t, v * 0.32, 0.25, 0.002, pan);
  partial(out, f * 9.9, t, v * 0.12, 0.09, 0.001, pan);
  partial(out, f * 2, t, v * 0.1, 0.6, 0.003, pan);
}

/** Campana metálica (parciales no armónicos, como una campana real). */
function bell(out: AudioNode, f: number, t: number, v = 0.5, decay = 3.5, pan = 0) {
  const ratios: [number, number, number][] = [
    [0.5, 0.35, 1.3],
    [1, 1, 1],
    [1.19, 0.55, 0.8],
    [1.5, 0.4, 0.7],
    [2, 0.38, 0.6],
    [2.74, 0.22, 0.4],
    [3.76, 0.14, 0.28],
    [5.4, 0.08, 0.18],
  ];
  for (const [r, a, d] of ratios) partial(out, f * r, t, v * a, decay * d, 0.002, pan);
}

/** Copa de cristal: brillante y limpia. */
function glass(out: AudioNode, f: number, t: number, v = 0.45, pan = 0) {
  partial(out, f, t, v, 2.6, 0.006, pan);
  partial(out, f * 2.32, t, v * 0.35, 1.6, 0.004, pan);
  partial(out, f * 4.25, t, v * 0.15, 0.9, 0.003, pan);
  partial(out, f * 1.003, t, v * 0.5, 2.6, 0.006, -pan);
}

/** Cuenco tibetano: grave, largo, con un vaivén suave (dos parciales que «baten»). */
function bowl(out: AudioNode, f: number, t: number, v = 0.55) {
  for (const [r, a, d] of [
    [1, 1, 7],
    [1.006, 0.8, 7],
    [2.71, 0.35, 4.5],
    [2.725, 0.3, 4.5],
    [5.12, 0.12, 2.5],
  ] as const)
    partial(out, f * r, t, v * a, d, 0.02);
}

/** El timbre de un despertador mecánico: un martillo que golpea la campana muy rápido. */
function ringer(out: AudioNode, t: number, len: number, v = 0.42) {
  const strikes = Math.floor(len * 22);
  for (let i = 0; i < strikes; i++) {
    const tt = t + i / 22;
    const side = i % 2 ? 0.35 : -0.35;
    partial(out, 2350, tt, v, 0.11, 0.001, side);
    partial(out, 3620, tt, v * 0.55, 0.08, 0.001, side);
    partial(out, 5100, tt, v * 0.3, 0.05, 0.001, side);
    partial(out, 1180, tt, v * 0.25, 0.12, 0.001, side);
  }
}

/** Pajarito: silbidos que suben y bajan rápido. */
function chirp(out: AudioNode, t: number, v = 0.25, base = 3200, pan = 0) {
  const c = ac()!;
  const notes = 2 + Math.floor(Math.random() * 4);
  for (let i = 0; i < notes; i++) {
    const tt = t + i * (0.07 + Math.random() * 0.05);
    const o = c.createOscillator();
    o.type = 'sine';
    const f0 = base * (0.85 + Math.random() * 0.4);
    o.frequency.setValueAtTime(f0, tt);
    o.frequency.exponentialRampToValueAtTime(f0 * (1.25 + Math.random() * 0.5), tt + 0.035);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.8, tt + 0.06);
    const e = c.createGain();
    e.gain.setValueAtTime(0.0001, tt);
    e.gain.exponentialRampToValueAtTime(v, tt + 0.01);
    e.gain.exponentialRampToValueAtTime(0.0001, tt + 0.065);
    let n: AudioNode = o.connect(e);
    if (c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      n = n.connect(p);
    }
    n.connect(out);
    track(o).start(tt);
    o.stop(tt + 0.08);
  }
}

function beep(out: AudioNode, f: number, t: number, len: number, v: number) {
  const c = ac()!;
  const o = c.createOscillator();
  o.type = 'square';
  o.frequency.value = f;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 5000;
  const e = c.createGain();
  e.gain.setValueAtTime(0.0001, t);
  e.gain.exponentialRampToValueAtTime(v, t + 0.005);
  e.gain.setValueAtTime(v, t + len - 0.01);
  e.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(lp).connect(e).connect(out);
  track(o).start(t);
  o.stop(t + len + 0.02);
}

const N = (semis: number) => 440 * 2 ** (semis / 12); // 0 = La 440

/** Cada alarma: cuánto dura una vuelta y cómo suena. */
const ALARM: Record<AlarmSound, { len: number; play: (out: AudioNode, t: number) => void }> = {
  despertador: {
    len: 2.2,
    play: (o, t) => {
      ringer(o, t, 0.9);
      ringer(o, t + 1.15, 0.9);
    },
  },
  marimba: {
    len: 2.4,
    play: (o, t) => {
      // Una melodía corta y alegre (Do-Mi-Sol-Do, y vuelta).
      [3, 7, 10, 15, 10, 15, 19].forEach((s, i) => marimba(o, N(s), t + i * 0.16 + (i > 3 ? 0.18 : 0), 0.55, i % 2 ? 0.25 : -0.25));
    },
  },
  campanas: {
    len: 3.6,
    play: (o, t) => {
      // Como un reloj de torre: cuatro campanadas.
      [7, 3, 5, -2].forEach((s, i) => bell(o, N(s), t + i * 0.7, 0.42, 3.2, i % 2 ? 0.3 : -0.3));
    },
  },
  cristal: {
    len: 2.6,
    play: (o, t) => {
      [15, 19, 22, 27].forEach((s, i) => glass(o, N(s), t + i * 0.22, 0.4, i % 2 ? 0.4 : -0.4));
    },
  },
  cuenco: {
    len: 5,
    play: (o, t) => {
      bowl(o, N(-12), t, 0.6);
      bowl(o, N(-5), t + 2.4, 0.4);
    },
  },
  pajaros: {
    len: 2.4,
    play: (o, t) => {
      for (let i = 0; i < 6; i++) chirp(o, t + i * 0.35 + Math.random() * 0.15, 0.3, 2800 + Math.random() * 1400, Math.random() * 1.4 - 0.7);
    },
  },
  digital: {
    len: 1.6,
    play: (o, t) => {
      for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) beep(o, 2048, t + r * 0.7 + i * 0.11, 0.07, 0.35);
    },
  },
};

// ---------------------------------------------------------------- Alarma programada

let planned: { bus: GainNode; at: number } | null = null;
let ringing: GainNode | null = null;
let previewTimer: number | undefined;

function fadeOut(bus: GainNode | null) {
  const c = ac();
  if (!bus || !c) return;
  bus.gain.cancelScheduledValues(c.currentTime);
  bus.gain.setValueAtTime(bus.gain.value, c.currentTime);
  bus.gain.linearRampToValueAtTime(0, c.currentTime + 0.08);
  window.setTimeout(() => {
    // Para de verdad cada nota que quedaba programada (y su eco).
    for (const n of sourcesOf.get(bus) ?? []) {
      try {
        n.stop();
      } catch {
        /* ya terminó */
      }
    }
    sourcesOf.delete(bus);
    bus.disconnect();
  }, 150);
}

function schedule(atMs: number, kind: AlarmSound, volume: number, repeat: boolean): GainNode | null {
  const c = ac();
  if (!c || !master) return null;
  const bus = c.createGain();
  bus.gain.value = Math.max(0.05, Math.min(1, volume)) * 1.6;
  bus.connect(master);
  const out = voiceOut(bus, kind === 'digital' ? 0.15 : 0.7);
  const a = ALARM[kind];
  const start = c.currentTime + Math.max(0.05, (atMs - Date.now()) / 1000);
  const step = a.len + 0.9;
  const times = repeat ? Math.ceil(120 / step) : 1;
  collect = [];
  try {
    for (let i = 0; i < times; i++) a.play(out, start + i * step);
    sourcesOf.set(bus, collect);
  } finally {
    collect = null;
  }
  return bus;
}

/** Programa la alarma para la hora exacta `atMs` (reemplaza la programada, no la que ya suena). */
export function planAlarm(atMs: number, kind: AlarmSound, volume: number, repeat: boolean): void {
  fadeOut(planned?.bus ?? null);
  planned = null;
  const bus = schedule(atMs, kind, volume, repeat);
  if (bus) planned = { bus, at: atMs };
}

/** Terminó: si la alarma ya estaba programada para ese momento, sigue; si no, suena ahora. */
export function ringNow(kind: AlarmSound, volume: number, repeat: boolean, plannedFor?: number): void {
  fadeOut(ringing);
  if (planned && plannedFor && planned.at === plannedFor) {
    ringing = planned.bus;
    planned = null;
    return;
  }
  fadeOut(planned?.bus ?? null);
  planned = null;
  unlockAudio();
  ringing = schedule(Date.now(), kind, volume, repeat);
}

/** Para probar en Ajustes: una vuelta. */
export function previewAlarm(kind: AlarmSound, volume: number): void {
  unlockAudio();
  fadeOut(ringing);
  ringing = schedule(Date.now() + 60, kind, volume, false);
  const bus = ringing;
  window.clearTimeout(previewTimer);
  previewTimer = window.setTimeout(
    () => {
      if (ringing === bus) {
        fadeOut(bus);
        ringing = null;
      }
    },
    (ALARM[kind].len + 3) * 1000,
  );
}

/** Calla todo: la que suena y la programada. */
export function cancelAlarm(): void {
  fadeOut(ringing);
  ringing = null;
  fadeOut(planned?.bus ?? null);
  planned = null;
}

export const stopAlarm = cancelAlarm;

// ---------------------------------------------------------------- Ruido base

const noiseCache = new Map<string, AudioBuffer>();
function noise(kind: 'white' | 'pink' | 'brown', seconds = 8): AudioBuffer {
  const c = ac()!;
  const k = `${kind}-${seconds}`;
  const hit = noiseCache.get(k);
  if (hit) return hit;
  const len = Math.floor(c.sampleRate * seconds);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0,
      last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w * 0.5;
      else if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      }
    }
    const fade = Math.floor(c.sampleRate * 0.08);
    for (let i = 0; i < fade; i++) {
      const f = i / fade;
      d[len - fade + i] = d[len - fade + i]! * (1 - f) + d[i]! * f;
    }
  }
  noiseCache.set(k, buf);
  return buf;
}

function loop(buf: AudioBuffer, dest: AudioNode, rate = 1): AudioBufferSourceNode {
  const c = ac()!;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.loopStart = 0.08;
  src.playbackRate.value = rate;
  src.connect(dest);
  src.start(0, Math.random() * (buf.duration - 0.5));
  return src;
}

function lfo(freq: number, depth: number, target: AudioParam): OscillatorNode {
  const c = ac()!;
  const o = c.createOscillator();
  o.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = depth;
  o.connect(g).connect(target);
  o.start();
  return o;
}

function filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ac()!.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function gain(v: number): GainNode {
  const g = ac()!.createGain();
  g.gain.value = v;
  return g;
}

/** Un golpecito de ruido (gota, chispa) con paneo. */
function tick(dest: AudioNode, t: number, peak: number, len: number, pan: number, freq: number, q = 1.2) {
  const c = ac()!;
  const s = c.createBufferSource();
  s.buffer = noise('white', 1);
  const bp = filter('bandpass', freq, q);
  const e = c.createGain();
  e.gain.setValueAtTime(0.0001, t);
  e.gain.exponentialRampToValueAtTime(peak, t + 0.002);
  e.gain.exponentialRampToValueAtTime(0.0001, t + len);
  let n: AudioNode = s.connect(bp).connect(e);
  if (c.createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = pan;
    n = n.connect(p);
  }
  n.connect(dest);
  s.start(t, Math.random() * 0.9, len + 0.02);
}

// ---------------------------------------------------------------- Sonidos de fondo

interface Running {
  kind: Ambient;
  out: GainNode;
  stop: () => void;
}
let amb: Running | null = null;

function build(kind: Exclude<Ambient, 'off'>, out: GainNode): () => void {
  const c = ac()!;
  const nodes: AudioScheduledSourceNode[] = [];
  const timers: number[] = [];
  const every = (ms: number, fn: () => void) => {
    fn();
    timers.push(window.setInterval(fn, ms));
  };
  const roomy = voiceOut(out, 0.8);

  if (kind === 'rio' || kind === 'olas') {
    if (kind === 'rio') {
      // Río: varias bandas de agua que cambian solas (el «gorgoteo») sobre un fondo grave.
      const bed = gain(0.35);
      bed.connect(out);
      const lp = filter('lowpass', 700);
      lp.connect(bed);
      nodes.push(loop(noise('brown'), lp));
      for (const [f, v, r] of [
        [420, 0.22, 0.31],
        [900, 0.16, 0.47],
        [1700, 0.1, 0.73],
        [3100, 0.05, 1.1],
      ] as const) {
        const g = gain(v);
        const bp = filter('bandpass', f, 3);
        bp.connect(g).connect(out);
        nodes.push(loop(noise('pink', 7), bp), lfo(r, f * 0.35, bp.frequency), lfo(r * 0.7, v * 0.6, g.gain));
      }
    } else {
      // Olas: suben y bajan lento, con espuma al romper.
      const swell = gain(0.4);
      const lp = filter('lowpass', 800);
      lp.connect(swell).connect(out);
      nodes.push(loop(noise('brown'), lp), lfo(0.075, 0.36, swell.gain), lfo(0.075, 600, lp.frequency));
      const foam = gain(0.08);
      const hp = filter('highpass', 2200);
      hp.connect(foam).connect(roomy);
      nodes.push(loop(noise('pink', 7), hp), lfo(0.075, 0.075, foam.gain));
    }
  } else if (kind === 'lluvia' || kind === 'tormenta') {
    const sheet = gain(kind === 'tormenta' ? 0.55 : 0.42);
    const hp = filter('highpass', 500);
    const lp = filter('lowpass', 8000);
    hp.connect(lp).connect(sheet).connect(out);
    nodes.push(loop(noise('pink'), hp));
    const low = gain(0.18);
    const lp2 = filter('lowpass', 400);
    lp2.connect(low).connect(out);
    nodes.push(loop(noise('brown'), lp2));
    // Gotas: en el techo, en la ventana y en hojas, de los dos lados.
    every(500, () => {
      const now = c.currentTime;
      for (let i = 0; i < (kind === 'tormenta' ? 22 : 14); i++) tick(roomy, now + Math.random() * 0.5, 0.04 + Math.random() * 0.1, 0.012 + Math.random() * 0.02, Math.random() * 1.8 - 0.9, 2500 + Math.random() * 4500, 2);
    });
    if (kind === 'tormenta') {
      // Truenos lejanos de vez en cuando.
      every(9000, () => {
        if (Math.random() < 0.55) return;
        const t = c.currentTime + Math.random() * 4;
        const s = c.createBufferSource();
        s.buffer = noise('brown', 8);
        const f = filter('lowpass', 180);
        const e = c.createGain();
        e.gain.setValueAtTime(0.0001, t);
        e.gain.exponentialRampToValueAtTime(0.9, t + 0.4 + Math.random() * 0.6);
        e.gain.exponentialRampToValueAtTime(0.0001, t + 5 + Math.random() * 3);
        s.connect(f).connect(e).connect(roomy);
        s.start(t, Math.random() * 3, 9);
      });
    }
  } else if (kind === 'fogata') {
    const rumble = gain(0.42);
    const lp = filter('lowpass', 260);
    lp.connect(rumble).connect(out);
    nodes.push(loop(noise('brown'), lp), lfo(0.23, 0.12, rumble.gain));
    const hiss = gain(0.04);
    const hp = filter('highpass', 3500);
    hp.connect(hiss).connect(out);
    nodes.push(loop(noise('pink', 6), hp), lfo(0.5, 0.03, hiss.gain));
    every(700, () => {
      const now = c.currentTime;
      for (let i = 0; i < 9; i++) {
        if (Math.random() < 0.45) continue;
        const t = now + Math.random() * 0.7;
        const big = Math.random() < 0.15;
        tick(roomy, t, big ? 0.7 : 0.15 + Math.random() * 0.35, big ? 0.05 : 0.006 + Math.random() * 0.02, Math.random() * 1.2 - 0.6, big ? 1500 : 2500 + Math.random() * 3000, 0.8);
        if (big) for (let k = 1; k < 4; k++) tick(roomy, t + k * 0.012, 0.25, 0.008, Math.random() - 0.5, 4000, 1);
      }
    });
  } else if (kind === 'viento') {
    const a = gain(0.5);
    const bp = filter('bandpass', 500, 1.2);
    bp.connect(a).connect(out);
    nodes.push(loop(noise('pink'), bp), lfo(0.045, 280, bp.frequency), lfo(0.09, 0.3, a.gain));
    const whistle = gain(0.06);
    const bp2 = filter('bandpass', 1400, 8);
    bp2.connect(whistle).connect(roomy);
    nodes.push(loop(noise('pink', 7), bp2), lfo(0.03, 500, bp2.frequency), lfo(0.07, 0.05, whistle.gain));
  } else if (kind === 'bosque') {
    const a = gain(0.22);
    const bp = filter('bandpass', 600, 0.8);
    bp.connect(a).connect(out);
    nodes.push(loop(noise('pink'), bp), lfo(0.05, 0.12, a.gain));
    // Hojas que se mueven.
    const leaves = gain(0.05);
    const hp = filter('highpass', 3000);
    hp.connect(leaves).connect(out);
    nodes.push(loop(noise('pink', 6), hp), lfo(0.13, 0.04, leaves.gain));
    every(1800, () => {
      if (Math.random() < 0.4) return;
      const birds = 1 + Math.floor(Math.random() * 2);
      for (let b = 0; b < birds; b++) chirp(roomy, c.currentTime + Math.random() * 1.6, 0.05 + Math.random() * 0.08, 2600 + Math.random() * 2200, Math.random() * 1.6 - 0.8);
    });
  } else if (kind === 'noche') {
    const a = gain(0.16);
    const lp = filter('lowpass', 500);
    lp.connect(a).connect(out);
    nodes.push(loop(noise('brown'), lp));
    // Grillos: un tono agudo que tiembla rápido, en dos lados.
    for (const [f, pan, rate] of [
      [4400, -0.5, 28],
      [4650, 0.55, 31],
    ] as const) {
      const o = c.createOscillator();
      o.frequency.value = f;
      const g = gain(0);
      const p = c.createStereoPanner ? c.createStereoPanner() : null;
      if (p) p.pan.value = pan;
      o.connect(g);
      (p ? g.connect(p) : g).connect(roomy);
      const trem = c.createOscillator();
      trem.type = 'square';
      trem.frequency.value = rate;
      const depth = gain(0.012);
      trem.connect(depth).connect(g.gain);
      const chirpEnv = c.createOscillator();
      chirpEnv.frequency.value = 0.9 + Math.random() * 0.3;
      const ed = gain(0.012);
      chirpEnv.connect(ed).connect(g.gain);
      o.start();
      trem.start();
      chirpEnv.start();
      nodes.push(o, trem, chirpEnv);
    }
  } else {
    const a = gain(0.6);
    const lp = filter('lowpass', 900);
    lp.connect(a).connect(out);
    nodes.push(loop(noise('brown'), lp));
  }

  return () => {
    for (const t of timers) window.clearInterval(t);
    for (const n of nodes) {
      try {
        n.stop();
      } catch {
        /* ya parado */
      }
    }
  };
}

/** Pone (o cambia) el sonido de fondo. «off» lo apaga. */
export function setAmbient(kind: Ambient, volume: number): void {
  const c = ac();
  if (!c || !master) return;
  if (amb && amb.kind === kind) {
    amb.out.gain.setTargetAtTime(volume, c.currentTime, 0.2);
    return;
  }
  stopAmbient();
  if (kind === 'off') return;
  unlockAudio();
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(master);
  out.gain.setTargetAtTime(volume, c.currentTime, 0.8);
  amb = { kind, out, stop: build(kind, out) };
}

export function stopAmbient(): void {
  const c = ac();
  const a = amb;
  amb = null;
  if (!a || !c) return;
  a.out.gain.setTargetAtTime(0, c.currentTime, 0.3);
  window.setTimeout(() => {
    a.stop();
    a.out.disconnect();
  }, 1500);
}

// ---------------------------------------------------------------- Mantener viva la página

let keep: { src: AudioBufferSourceNode; g: GainNode } | null = null;

/** Mientras corre una sesión: un murmullo casi inaudible para que el navegador no duerma la página. */
export function keepAlive(on: boolean): void {
  const c = ac();
  if (!c || !master) return;
  if (on && !keep) {
    const g = gain(0.0006);
    const lp = filter('lowpass', 120);
    lp.connect(g).connect(master);
    keep = { src: loop(noise('brown', 2), lp), g };
  } else if (!on && keep) {
    const k = keep;
    keep = null;
    try {
      k.src.stop();
    } catch {
      /* ya parado */
    }
    k.g.disconnect();
  }
}
