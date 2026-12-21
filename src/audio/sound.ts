// Sound effects, made in code with the Web Audio API: no audio files to load.
// Dice clicks and the wooden tile clunk are short bursts of filtered noise; the
// end-of-round notes are plain tones. Phones only start audio from a tap, so the
// audio context is created by the first sound played from one (the Roll button).
import type { ScoreStorage } from "../scores";

const PREF_KEY = "shutbox.sound";
const MASTER_GAIN = 0.6;

export interface Sound {
  readonly enabled: boolean;
  setEnabled(on: boolean): void;
  /** A soft tick when a tile is selected or unselected. */
  select(): void;
  /** A wooden clunk for each tile shut, slightly staggered. */
  shut(tiles: number): void;
  /** Dice hitting the felt, timed to a toss lasting `seconds`. */
  rattle(seconds: number, dice: number): void;
  roundOver(): void;
  shutTheBox(): void;
}

export interface Hit {
  /** Seconds after the toss starts. */
  time: number;
  /** Center frequency of the click, in hertz. */
  freq: number;
  gain: number;
}

/**
 * When the dice hit the felt. The toss animation (src/scene/dice3d.ts) bounces as
 * |sin(2.5πt)|, touching down at t = 0, 0.4, and 0.8, then settles; each die clicks
 * at each touchdown, a little apart, softer every time.
 */
export function rattleHits(seconds: number, dice: number): Hit[] {
  if (seconds <= 0) {
    return Array.from({ length: dice }, (_, d) => ({ time: d * 0.03, freq: 2000 + d * 400, gain: 0.5 }));
  }
  const touchdowns = [0, 0.4, 0.8, 0.94];
  const hits: Hit[] = [];
  touchdowns.forEach((at, bounce) => {
    for (let d = 0; d < dice; d++) {
      hits.push({
        time: at * seconds + d * 0.035,
        freq: 1800 + d * 500 + bounce * 150,
        gain: 0.9 * (1 - bounce * 0.22),
      });
    }
  });
  return hits.sort((a, b) => a.time - b.time);
}

/** Sound is on unless the player turned it off on this phone. */
export function loadSoundPreference(storage: ScoreStorage | null): boolean {
  try {
    return storage?.getItem(PREF_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveSoundPreference(storage: ScoreStorage | null, on: boolean): void {
  try {
    storage?.setItem(PREF_KEY, on ? "on" : "off");
  } catch {
    // Storage unavailable: the choice lasts for this visit only.
  }
}

type AudioContextConstructor = new () => AudioContext;

export function createSound(storage: ScoreStorage | null): Sound {
  let enabled = loadSoundPreference(storage);
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;

  /** The audio context, created on first use; null when sound is off or unsupported. */
  function audio(): AudioContext | null {
    if (!enabled) return null;
    if (!ctx) {
      const Ctor =
        globalThis.AudioContext ??
        (globalThis as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;
      if (!Ctor) return null;
      try {
        // Safari 17+: play as ambient audio, which follows the silent switch and
        // doesn't stop music already playing.
        const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
        if (session) session.type = "ambient";
        ctx = new Ctor();
      } catch {
        return null;
      }
      master = ctx.createGain();
      master.gain.value = MASTER_GAIN;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.5), ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  }

  /** A short burst of noise through a band-pass filter: dice, wood, and ticks. */
  function click(c: AudioContext, at: number, freq: number, gain: number, length = 0.04, q = 4): void {
    const source = c.createBufferSource();
    source.buffer = noise;
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const envelope = c.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(gain, at + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.001, at + length);
    source.connect(filter).connect(envelope).connect(master!);
    source.start(at, Math.random() * 0.4, length + 0.01);
  }

  /** A plain tone with a quick attack and a soft fade, optionally gliding in pitch. */
  function tone(c: AudioContext, at: number, freq: number, length: number, gain: number, endFreq = freq): void {
    const osc = c.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, at);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, at + length);
    const envelope = c.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(gain, at + 0.01);
    envelope.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(envelope).connect(master!);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  return {
    get enabled() {
      return enabled;
    },
    setEnabled(on) {
      enabled = on;
      saveSoundPreference(storage, on);
      if (!on) void ctx?.suspend();
    },
    select() {
      const c = audio();
      if (c) click(c, c.currentTime, 2600, 0.25, 0.025, 6);
    },
    shut(tiles) {
      const c = audio();
      if (!c) return;
      for (let i = 0; i < tiles; i++) {
        const at = c.currentTime + i * 0.06;
        click(c, at, 900, 0.8, 0.07, 3);
        tone(c, at, 190, 0.12, 0.35, 90);
      }
    },
    rattle(seconds, dice) {
      const c = audio();
      if (!c) return;
      for (const hit of rattleHits(seconds, dice)) click(c, c.currentTime + hit.time, hit.freq, hit.gain, 0.035, 5);
    },
    roundOver() {
      const c = audio();
      if (!c) return;
      tone(c, c.currentTime, 392, 0.35, 0.25); // G4
      tone(c, c.currentTime + 0.22, 294, 0.5, 0.25); // D4
    },
    shutTheBox() {
      const c = audio();
      if (!c) return;
      [523, 659, 784, 1047].forEach((freq, i) => tone(c, c.currentTime + 0.25 + i * 0.11, freq, 0.45, 0.22)); // C major
    },
  };
}
