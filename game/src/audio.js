// Synthesised sound only: every effect is built from oscillators and filtered
// noise in the Web Audio API, so the game ships no audio files and makes no
// network request. Everything is guarded: with no AudioContext (or before the
// first user gesture) every call is a silent no-op, never a crash.

export function createAudio() {
  let context = null;
  let unlocked = false;

  function ensure() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      context = null;
    }
    return context;
  }

  /** Call from a user gesture (starting the game): sound may only begin after one. */
  function unlock() {
    const ctx = ensure();
    if (!ctx) return;
    unlocked = true;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function ready() {
    if (!unlocked) return null;
    const ctx = ensure();
    if (!ctx || ctx.state !== 'running') return null;
    return ctx;
  }

  /** A short burst of white noise through a filter, for thumps and cheers. */
  function noise(ctx, duration, filterType, frequency, gainValue, when = 0) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    const start = ctx.currentTime + when;
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(start);
    source.stop(start + duration);
  }

  function tone(ctx, type, from, to, duration, gainValue, when = 0) {
    const oscillator = ctx.createOscillator();
    oscillator.type = type;
    const start = ctx.currentTime + when;
    oscillator.frequency.setValueAtTime(from, start);
    if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainValue, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    oscillator.connect(gain).connect(ctx.destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  return {
    unlock,
    /** A boot to the ball: a low thump, deeper the harder the kick. */
    kick(power = 1) {
      const ctx = ready();
      if (!ctx) return;
      tone(ctx, 'sine', 150, 52, 0.14, 0.5 * power);
      noise(ctx, 0.08, 'lowpass', 900, 0.35 * power);
    },
    /** A softer pass: a short knock. */
    pass() {
      const ctx = ready();
      if (!ctx) return;
      tone(ctx, 'sine', 190, 90, 0.09, 0.3);
    },
    /** The ball rattling a board. */
    board() {
      const ctx = ready();
      if (!ctx) return;
      noise(ctx, 0.07, 'bandpass', 420, 0.22);
    },
    /** The referee's whistle: one blast, or two for full time. */
    whistle(long = false) {
      const ctx = ready();
      if (!ctx) return;
      tone(ctx, 'square', 2150, 2350, 0.32, 0.12);
      tone(ctx, 'square', 2350, 2150, 0.28, 0.1, 0.34);
      if (long) {
        tone(ctx, 'square', 2150, 2350, 0.5, 0.12, 0.72);
      }
    },
    /** The crowd roaring for a goal: a swell of filtered noise. */
    cheer() {
      const ctx = ready();
      if (!ctx) return;
      noise(ctx, 1.4, 'bandpass', 800, 0.5);
      noise(ctx, 1.0, 'highpass', 2400, 0.12, 0.1);
      tone(ctx, 'sine', 520, 780, 0.5, 0.05, 0.05);
    },
    /** A menu click. */
    click() {
      const ctx = ready();
      if (!ctx) return;
      tone(ctx, 'sine', 660, 660, 0.06, 0.18);
    },
  };
}
