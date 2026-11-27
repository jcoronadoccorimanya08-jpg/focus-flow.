/**
 * Todos los sonidos salen de aquí, generados en el momento (Web Audio): sin archivos ni internet.
 *
 * - Alarma: fuerte, con compresor para que suene más alto sin distorsionar. Se programa en el reloj del audio
 *   para el segundo exacto en que termina tu sesión (suena a tiempo aunque el navegador frene la página).
 * - Fondo: río, fogata, lluvia, olas, viento y ruido suave, hechos con ruido filtrado.
 */
import type { AlarmSound, Ambient } from './types';

type Ctx = AudioContext;
let ctx: Ctx | null = null;
let master: GainNode | null = null;

function ac(): Ctx | null {
  if (ctx) return ctx;
  const C = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as typeof AudioContext | undefined;
  if (!C) return null;
  ctx = new C({ latencyHint: 'playback' });
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.knee.value = 6;
  comp.ratio.value = 6;
  comp.attack.value = 0.003;
  comp.release.value = 0.15;
  master = ctx.createGain();
  master.gain.value = 1;
  master.connect(comp).connect(ctx.destination);
  return ctx;
}

/** Llamar desde un toque (Inicio, Probar…): el navegador solo deja sonar después de un gesto. */
export function unlockAudio(): void {
  const c = ac();
  if (c && c.state !== 'running') void c.resume().catch(() => undefined);
}

// ---------------------------------------------------------------- Ruido base

const noiseCache = new Map<string, AudioBuffer>();
function noise(kind: 'white' | 'pink' | 'brown', seconds = 6): AudioBuffer {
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
    // Suaviza la unión del bucle.
    const fade = Math.floor(c.sampleRate * 0.05);
    for (let i = 0; i < fade; i++) {
      const f = i / fade;
      d[len - fade + i] = d[len - fade + i]! * (1 - f) + d[i]! * f;
    }
  }
  noiseCache.set(k, buf);
  return buf;
}

function loop(buf: AudioBuffer, dest: AudioNode): AudioBufferSourceNode {
  const c = ac()!;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  src.loopStart = 0.05;
  src.connect(dest);
  src.start();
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

// ---------------------------------------------------------------- Sonidos de fondo

interface Running {
  kind: Ambient;
  out: GainNode;
  stop: () => void;
}
let amb: Running | null = null;

function filter(type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ac()!.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

function build(kind: Exclude<Ambient, 'off'>, out: GainNode): () => void {
  const c = ac()!;
  const nodes: AudioScheduledSourceNode[] = [];
  let timer: number | undefined;
  const g = (v: number) => {
    const n = c.createGain();
    n.gain.value = v;
    return n;
  };

  if (kind === 'rio') {
    const a = g(0.55);
    const bp = filter('bandpass', 600, 0.6);
    a.connect(out);
    bp.connect(a);
    nodes.push(loop(noise('brown'), bp));
    const b = g(0.18);
    const hp = filter('bandpass', 2400, 0.9);
    hp.connect(b).connect(out);
    nodes.push(loop(noise('pink', 5), hp));
    nodes.push(lfo(0.13, 0.12, a.gain), lfo(0.41, 0.07, b.gain), lfo(0.07, 220, bp.frequency));
  } else if (kind === 'fogata') {
    const rumble = g(0.5);
    const lp = filter('lowpass', 320);
    lp.connect(rumble).connect(out);
    nodes.push(loop(noise('brown'), lp), lfo(0.3, 0.12, rumble.gain));
    const crackleBus = g(0.9);
    const hp = filter('highpass', 1800);
    hp.connect(crackleBus).connect(out);
    const white = noise('white', 1);
    const schedule = () => {
      const now = c.currentTime;
      for (let i = 0; i < 14; i++) {
        if (Math.random() > 0.55) continue;
        const t = now + Math.random() * 1.0;
        const s = c.createBufferSource();
        s.buffer = white;
        const env = c.createGain();
        const peak = 0.15 + Math.random() * 0.6;
        const len = 0.004 + Math.random() * 0.03;
        env.gain.setValueAtTime(0, t);
        env.gain.linearRampToValueAtTime(peak, t + 0.002);
        env.gain.exponentialRampToValueAtTime(0.0001, t + len);
        s.connect(env).connect(hp);
        s.start(t, Math.random() * 0.9, len + 0.02);
      }
    };
    schedule();
    timer = window.setInterval(schedule, 1000);
  } else if (kind === 'lluvia') {
    const a = g(0.6);
    const hp = filter('highpass', 700);
    const lp = filter('lowpass', 7000);
    hp.connect(lp).connect(a).connect(out);
    nodes.push(loop(noise('pink'), hp));
    const drops = g(0.35);
    const bp = filter('bandpass', 3000, 2);
    bp.connect(drops).connect(out);
    const white = noise('white', 1);
    const schedule = () => {
      const now = c.currentTime;
      for (let i = 0; i < 25; i++) {
        const t = now + Math.random();
        const s = c.createBufferSource();
        s.buffer = white;
        const env = c.createGain();
        env.gain.setValueAtTime(0.0001, t);
        env.gain.exponentialRampToValueAtTime(0.2 + Math.random() * 0.3, t + 0.003);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
        s.connect(env).connect(bp);
        s.start(t, Math.random() * 0.9, 0.05);
      }
    };
    schedule();
    timer = window.setInterval(schedule, 1000);
  } else if (kind === 'olas') {
    const swell = g(0.45);
    const lp = filter('lowpass', 900);
    lp.connect(swell).connect(out);
    nodes.push(loop(noise('brown'), lp), lfo(0.09, 0.38, swell.gain), lfo(0.09, 500, lp.frequency));
    const foam = g(0.1);
    const hp = filter('highpass', 2500);
    hp.connect(foam).connect(out);
    nodes.push(loop(noise('pink', 5), hp), lfo(0.09, 0.09, foam.gain));
  } else if (kind === 'viento') {
    const a = g(0.6);
    const bp = filter('bandpass', 500, 1.4);
    bp.connect(a).connect(out);
    nodes.push(loop(noise('pink'), bp), lfo(0.05, 300, bp.frequency), lfo(0.11, 0.25, a.gain));
  } else {
    const a = g(0.7);
    const lp = filter('lowpass', 1000);
    lp.connect(a).connect(out);
    nodes.push(loop(noise('brown'), lp));
  }

  return () => {
    window.clearInterval(timer);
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
  if (!c) return;
  if (amb && amb.kind === kind) {
    amb.out.gain.setTargetAtTime(volume * 0.9, c.currentTime, 0.2);
    return;
  }
  stopAmbient();
  if (kind === 'off') return;
  unlockAudio();
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(master!);
  out.gain.setTargetAtTime(volume * 0.9, c.currentTime, 0.6);
  amb = { kind, out, stop: build(kind, out) };
}

export function stopAmbient(): void {
  const c = ac();
  const a = amb;
  amb = null;
  if (!a || !c) return;
  a.out.gain.setTargetAtTime(0, c.currentTime, 0.25);
  window.setTimeout(() => {
    a.stop();
    a.out.disconnect();
  }, 1200);
}

// ---------------------------------------------------------------- Alarma

/** Duración de una vuelta de cada alarma (s). */
const PATTERN_S: Record<AlarmSound, number> = { alarma: 1.6, digital: 1.4, campana: 2.6, suave: 2.4 };

function tone(bus: AudioNode, type: OscillatorType, freq: number, t: number, len: number, peak: number) {
  const c = ac()!;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  const e = c.createGain();
  e.gain.setValueAtTime(0.0001, t);
  e.gain.exponentialRampToValueAtTime(peak, t + 0.008);
  e.gain.setValueAtTime(peak, t + Math.max(0.01, len - 0.03));
  e.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(e).connect(bus);
  o.start(t);
  o.stop(t + len + 0.02);
}

function bell(bus: AudioNode, freq: number, t: number, peak: number, decay = 2.2) {
  const c = ac()!;
  for (const [mult, amp] of [
    [1, 1],
    [2.76, 0.5],
    [5.4, 0.25],
    [8.93, 0.12],
  ] as const) {
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq * mult;
    const e = c.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(peak * amp, t + 0.005);
    e.gain.exponentialRampToValueAtTime(0.0001, t + decay / mult ** 0.3);
    o.connect(e).connect(bus);
    o.start(t);
    o.stop(t + decay + 0.1);
  }
}

function pattern(kind: AlarmSound, bus: AudioNode, t: number) {
  if (kind === 'alarma') {
    // Como alarma de verdad: bip-bip-bip-bip agudo y alternado, cuadrado (corta el ruido del cuarto).
    for (let i = 0; i < 4; i++) {
      tone(bus, 'square', i % 2 ? 1320 : 990, t + i * 0.18, 0.13, 0.55);
      tone(bus, 'sawtooth', i % 2 ? 660 : 495, t + i * 0.18, 0.13, 0.25);
    }
    for (let i = 0; i < 4; i++) tone(bus, 'square', i % 2 ? 1320 : 990, t + 0.85 + i * 0.18, 0.13, 0.55);
  } else if (kind === 'digital') {
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) tone(bus, 'square', 2048, t + r * 0.65 + i * 0.1, 0.06, 0.5);
  } else if (kind === 'campana') {
    bell(bus, 880, t, 0.9);
    bell(bus, 660, t + 1.1, 0.8);
  } else {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => bell(bus, f, t + i * 0.32, 0.55, 1.4));
  }
}

/** La alarma programada para el final de la sesión (todavía no suena). */
let planned: { bus: GainNode; at: number } | null = null;
/** La que está sonando ahora. */
let ringing: GainNode | null = null;
let alarmStopTimer: number | undefined;

function fadeOut(bus: GainNode | null) {
  const c = ac();
  if (!bus || !c) return;
  bus.gain.cancelScheduledValues(c.currentTime);
  bus.gain.setValueAtTime(bus.gain.value, c.currentTime);
  bus.gain.linearRampToValueAtTime(0, c.currentTime + 0.05);
  window.setTimeout(() => bus.disconnect(), 200);
}

function schedule(atMs: number, kind: AlarmSound, volume: number, repeat: boolean): GainNode | null {
  const c = ac();
  if (!c) return null;
  const bus = c.createGain();
  bus.gain.value = Math.max(0.05, Math.min(1, volume)) * 1.4;
  bus.connect(master!);
  const start = c.currentTime + Math.max(0.05, (atMs - Date.now()) / 1000);
  const step = PATTERN_S[kind] + 0.6;
  const times = repeat ? Math.ceil(120 / step) : 2;
  for (let i = 0; i < times; i++) pattern(kind, bus, start + i * step);
  return bus;
}

/**
 * Programa la alarma para la hora exacta `atMs`. Si `repeat`, se repite hasta 2 minutos o hasta «Listo».
 * Reemplaza la que estaba programada (no la que ya suena).
 */
export function planAlarm(atMs: number, kind: AlarmSound, volume: number, repeat: boolean): void {
  fadeOut(planned?.bus ?? null);
  planned = null;
  const bus = schedule(atMs, kind, volume, repeat);
  if (bus) planned = { bus, at: atMs };
}

/** La sesión terminó: si la alarma ya estaba programada para ese momento, sigue; si no, suena ahora. */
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

/** Para probar en Ajustes: una sola vuelta. */
export function previewAlarm(kind: AlarmSound, volume: number): void {
  unlockAudio();
  fadeOut(ringing);
  ringing = schedule(Date.now(), kind, volume, false);
  window.clearTimeout(alarmStopTimer);
  const bus = ringing;
  alarmStopTimer = window.setTimeout(() => {
    if (ringing === bus) {
      fadeOut(bus);
      ringing = null;
    }
  }, (PATTERN_S[kind] * 2 + 1.4) * 1000);
}

/** Calla todo: la que suena y la programada (pausa, reiniciar, «Listo»). */
export function cancelAlarm(): void {
  fadeOut(ringing);
  ringing = null;
  fadeOut(planned?.bus ?? null);
  planned = null;
}

export const stopAlarm = cancelAlarm;

// ---------------------------------------------------------------- Mantener viva la página

let keep: { src: AudioBufferSourceNode; g: GainNode } | null = null;

/**
 * Mientras corre una sesión: un murmullo casi inaudible para que el navegador no duerma la página y la alarma
 * y el aviso lleguen a tiempo aunque estés en otra ventana.
 */
export function keepAlive(on: boolean): void {
  const c = ac();
  if (!c) return;
  if (on && !keep) {
    const g = c.createGain();
    g.gain.value = 0.0015;
    const lp = filter('lowpass', 120);
    lp.connect(g).connect(master!);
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
