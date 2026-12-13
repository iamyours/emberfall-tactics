// Emberfall Tactics — synthesized WebAudio sound, no audio files.
// Everything starts on the first user gesture; M or the speaker button mutes.
let ctx = null;
let master = null;
let muted = false;
let ambientStarted = false;

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}
export function isMuted() { return muted; }

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startAmbient();
  } catch { /* no audio available; game stays silent */ }
}

function startAmbient() {
  if (!ctx || ambientStarted) return;
  ambientStarted = true;
  // Slow dusk pad: two detuned triangles through a low-pass, breathing gain.
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420;
  const gain = ctx.createGain(); gain.gain.value = 0.035;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.016;
  lfo.connect(lfoGain); lfoGain.connect(gain.gain);
  for (const freq of [110, 164.8, 220]) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle'; osc.frequency.value = freq;
    osc.detune.value = (freq % 7) - 3;
    osc.connect(filter); osc.start();
  }
  filter.connect(gain); gain.connect(master);
  lfo.start();
}

function tone(freq, dur, { type = 'sine', vol = 0.2, slide = 0, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain); gain.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noise(dur, { vol = 0.2, freq = 1200, delay = 0, q = 0.8 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = q;
  const gain = ctx.createGain(); gain.gain.value = vol;
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(t0);
}

export const sfx = {
  click: () => tone(660, 0.06, { type: 'triangle', vol: 0.12 }),
  select: () => tone(520, 0.08, { type: 'triangle', vol: 0.14, slide: 160 }),
  step: () => noise(0.05, { vol: 0.05, freq: 500 }),
  swing: () => noise(0.14, { vol: 0.16, freq: 2200, q: 2 }),
  bow: () => { noise(0.1, { vol: 0.14, freq: 3000, q: 3 }); tone(880, 0.12, { vol: 0.06, slide: -500 }); },
  hit: () => { noise(0.12, { vol: 0.24, freq: 700 }); tone(140, 0.14, { type: 'square', vol: 0.1, slide: -60 }); },
  crit: () => { noise(0.2, { vol: 0.3, freq: 900 }); tone(196, 0.3, { type: 'sawtooth', vol: 0.14, slide: -90 }); tone(1318, 0.18, { vol: 0.1, delay: 0.03 }); },
  miss: () => noise(0.16, { vol: 0.1, freq: 3400, q: 4 }),
  death: () => { tone(220, 0.45, { type: 'triangle', vol: 0.18, slide: -150 }); noise(0.3, { vol: 0.1, freq: 400 }); },
  heal: () => { tone(659, 0.22, { vol: 0.12 }); tone(880, 0.3, { vol: 0.12, delay: 0.09 }); tone(1318, 0.36, { vol: 0.08, delay: 0.18 }); },
  fireball: () => { noise(0.5, { vol: 0.3, freq: 300, q: 0.5 }); tone(90, 0.5, { type: 'sawtooth', vol: 0.16, slide: -40 }); },
  stun: () => { tone(1180, 0.16, { type: 'square', vol: 0.08 }); tone(1180, 0.16, { type: 'square', vol: 0.08, delay: 0.18 }); },
  poison: () => tone(392, 0.25, { type: 'sine', vol: 0.1, slide: -180 }),
  horn: () => { tone(233, 0.35, { type: 'triangle', vol: 0.14 }); tone(349, 0.4, { type: 'triangle', vol: 0.12, delay: 0.12 }); },
  victory: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.42, { type: 'triangle', vol: 0.16, delay: i * 0.13 })),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, { type: 'triangle', vol: 0.14, delay: i * 0.16 })),
  star: (i) => tone(880 + i * 220, 0.3, { type: 'triangle', vol: 0.16 }),
};
