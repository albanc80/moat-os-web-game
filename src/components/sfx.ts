// Tiny Web Audio synth: no audio files. The AudioContext is created lazily on the first sound,
// which always follows a user gesture, so browsers' autoplay policy is satisfied.
import { useSyncExternalStore } from 'react';

const MUTE_KEY = 'moat-os:muted';
let ctx: AudioContext | null = null;
let muted = (() => { try { return localStorage.getItem(MUTE_KEY) === '1'; } catch { return false; } })();
const listeners = new Set<() => void>();

export function setMuted(next: boolean) {
  muted = next;
  try { localStorage.setItem(MUTE_KEY, next ? '1' : '0'); } catch { /* storage unavailable */ }
  listeners.forEach((l) => l());
}

export function useMuted(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => muted);
}

function audio(): AudioContext | null {
  if (muted || typeof window === 'undefined' || !('AudioContext' in window)) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null; // audio unavailable: play silently
  }
}

function tone(freq: number, dur: number, type: OscillatorType, peak: number, opts: { slideTo?: number; delay?: number; lowpass?: number } = {}) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + (opts.delay ?? 0);
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let node: AudioNode = osc;
  if (opts.lowpass) {
    const filter = a.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = opts.lowpass;
    osc.connect(filter);
    node = filter;
  }
  node.connect(gain).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  /** Mechanical pop: station placed. */
  pop: () => { tone(520, 0.09, 'sine', 0.25, { slideTo: 180 }); tone(1400, 0.03, 'square', 0.05); },
  /** Electric snap: cable connected. */
  snap: () => { tone(1800, 0.05, 'square', 0.08, { slideTo: 3200 }); tone(900, 0.07, 'triangle', 0.12, { delay: 0.03 }); },
  /** Pleasant chime: positive quarterly cash flow. */
  chime: () => { tone(880, 0.5, 'sine', 0.18); tone(1318.5, 0.6, 'sine', 0.14, { delay: 0.09 }); tone(1760, 0.5, 'sine', 0.08, { delay: 0.18 }); },
  /** Low warning buzz: hallucination incident. */
  buzz: () => { tone(110, 0.45, 'sawtooth', 0.16, { lowpass: 600 }); tone(116, 0.45, 'sawtooth', 0.1, { lowpass: 500, delay: 0.02 }); },
};
