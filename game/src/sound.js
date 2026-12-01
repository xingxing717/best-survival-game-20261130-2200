// Tiny WebAudio synth: every sound is a few oscillators or a burst of
// filtered noise, made up on the spot — no audio files, no network. The
// context is created on the first user gesture; everything is guarded, so a
// browser without audio just plays silent.
export function createSound() {
  let context = null;
  let master = null;
  let muted = false;
  let noiseBuffer = null;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.25;
      master.connect(context.destination);
      const length = Math.floor(context.sampleRate * 0.5);
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      return false;
    }
    return true;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure() || muted || context.state === 'suspended') return;
    try {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, context.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), context.currentTime + dur);
      gain.gain.setValueAtTime(vol, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(context.currentTime + dur + 0.02);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  function noise(dur, vol, filterFreq) {
    if (!ensure() || muted || context.state === 'suspended') return;
    try {
      const src = context.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq;
      const gain = context.createGain();
      gain.gain.setValueAtTime(vol, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
      src.stop(context.currentTime + dur + 0.02);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  function arpeggio(notes, step, type, vol) {
    notes.forEach((freq, index) => {
      setTimeout(() => tone(freq, 0.35, type, vol), index * step);
    });
  }

  return {
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    setMuted(value) {
      muted = value;
    },
    isMuted() {
      return muted;
    },
    click() { tone(660, 0.06, 'sine', 0.3); },
    chop() { noise(0.09, 0.5, 900); tone(140, 0.08, 'triangle', 0.4, 70); },
    pickup() { tone(520, 0.09, 'sine', 0.35, 780); },
    swing() { noise(0.12, 0.25, 2400); },
    build() { noise(0.1, 0.45, 700); setTimeout(() => noise(0.12, 0.4, 500), 90); },
    eat() { noise(0.08, 0.4, 1200); setTimeout(() => noise(0.08, 0.35, 900), 110); },
    hurt() { tone(220, 0.25, 'square', 0.35, 90); },
    growl() { tone(75, 0.7, 'sawtooth', 0.3, 55); },
    wolfDie() { tone(420, 0.3, 'square', 0.3, 120); },
    spike() { noise(0.15, 0.5, 1800); tone(180, 0.15, 'square', 0.3, 90); },
    nightfall() { tone(110, 1.2, 'sine', 0.3, 55); tone(165, 1.2, 'sine', 0.18, 82); },
    dawn() { arpeggio([392, 494, 587, 784], 140, 'sine', 0.3); },
    win() { arpeggio([523, 659, 784, 1047, 1319], 160, 'triangle', 0.35); },
    lose() { arpeggio([392, 330, 262, 196], 220, 'sine', 0.3); },
  };
}
