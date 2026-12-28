"use strict";

/*
 * sound.js — small synthesized sound effects via WebAudio.
 * No audio files; everything is generated. Muted state persists.
 */
const Sound = (() => {
  let ctx = null;
  let muted = localStorage.getItem("cor-muted") === "1";

  function ensure() {
    if (muted) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  // iOS only allows audio started from a user gesture. Create/resume the
  // context on every early tap (regardless of mute state) so that sounds
  // fired later from async battle animations are already unlocked.
  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) { try { ctx = new AC(); } catch (e) { return; } }
    if (ctx.state === "suspended") ctx.resume();
    if (ctx.state === "running") document.removeEventListener("pointerdown", unlock);
  }
  document.addEventListener("pointerdown", unlock, { passive: true });

  // Everything plays through one bus: a compressor so layered effects don't
  // clip, and a short synthetic reverb so they sit in a space instead of
  // sounding like bare beeps.
  let bus = null, wet = null, white = null;

  // The noise those are made of takes a moment to roll, so it is ready before the
  // first tap needs it: two sides of a fading echo, and two seconds of white noise.
  function roll(rate) {
    const len = Math.floor(rate * 1.4), echo = [0, 1].map(() => new Float32Array(len)), hiss = new Float32Array(rate * 2);
    for (const d of echo) for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    for (let i = 0; i < hiss.length; i++) hiss[i] = Math.random() * 2 - 1;
    return { rate, echo, hiss };
  }
  let rolled = null;
  const prepare = () => { if (!rolled && !bus) rolled = roll(48000); };

  function out() {
    const c = ctx;
    if (bus && bus.context === c) return bus;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.2;
    comp.connect(c.destination);
    bus = c.createGain();
    bus.connect(comp);
    const { echo, hiss } = rolled && rolled.rate === c.sampleRate ? rolled : roll(c.sampleRate);
    rolled = null;
    // reverb: decaying noise as the impulse response
    const ir = c.createBuffer(2, echo[0].length, c.sampleRate);
    echo.forEach((d, ch) => ir.getChannelData(ch).set(d));
    const conv = c.createConvolver();
    conv.buffer = ir;
    wet = c.createGain();
    wet.gain.value = 0.22;
    bus.connect(conv).connect(wet).connect(comp);
    // white noise, shared by every noisy sound
    white = c.createBuffer(1, hiss.length, c.sampleRate);
    white.getChannelData(0).set(hiss);
    return bus;
  }

  const rnd = (a, b) => a + Math.random() * (b - a);

  function tone(freq, dur, type = "sine", vol = 0.15, when = 0, slideTo = null) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + when;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(out());
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, filterFreq = 1000, vol = 0.2, when = 0, q = 1) {
    sweep({ dur, f0: filterFreq, vol, when, q, attack: 0.002 });
  }

  // filtered noise with a shaped envelope and a moving filter:
  // f0 -> f1 (-> f2) over the sound's length
  function sweep({ dur, f0, f1 = f0, f2 = null, q = 1, vol = 0.2, when = 0, attack = 0.03, type = "bandpass", hold = 0 }) {
    const c = ensure();
    if (!c) return;
    const dest = out(), t0 = c.currentTime + when;
    const src = c.createBufferSource();
    src.buffer = white;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t0);
    if (f2 == null) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    else {
      f.frequency.exponentialRampToValueAtTime(f1, t0 + dur * 0.45);
      f.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    if (hold) g.gain.setValueAtTime(vol, t0 + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.05);
  }

  // an oscillator with vibrato or growl (frequency wobble), through a lowpass
  function voice({ type = "sawtooth", f0, f1 = f0, dur, vol = 0.1, when = 0, attack = 0.02, wobble = 0, rate = 20, cutoff = 4000 }) {
    const c = ensure();
    if (!c) return;
    const dest = out(), t0 = c.currentTime + when;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    if (wobble) {
      const lfo = c.createOscillator(), depth = c.createGain();
      lfo.frequency.value = rate;
      depth.gain.value = wobble;
      lfo.connect(depth).connect(osc.frequency);
      lfo.start(t0); lfo.stop(t0 + dur + 0.05);
    }
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = cutoff;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(lp).connect(g).connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // struck metal: a handful of inharmonic partials that ring and die at different rates
  function ring(base, dur, vol, when = 0) {
    [[1, 1], [2.76, 0.6], [5.4, 0.4], [8.93, 0.25], [13.3, 0.14]].forEach(([k, a], i) =>
      tone(base * k * rnd(0.985, 1.015), dur / (1 + i * 0.55), i ? "sine" : "triangle", vol * a, when));
  }

  // the air parting before a swung weapon
  function swoosh(when = 0, heavy = false) {
    sweep({ dur: heavy ? 0.36 : 0.26, f0: heavy ? 260 : 420, f1: heavy ? 1500 : 2600, f2: heavy ? 380 : 700, q: 2.2, vol: heavy ? 0.3 : 0.24, when, attack: 0.09 });
  }

  // steel on steel (or on a shield): a hard bite, then the blade sings
  function clash(when = 0, heavy = false) {
    sweep({ dur: 0.07, f0: 5200, f1: 2600, q: 0.7, vol: 0.4, when, attack: 0.001, type: "highpass" });
    ring(heavy ? rnd(420, 500) : rnd(760, 940), heavy ? 0.9 : 0.6, 0.11, when);
    ring(heavy ? rnd(610, 700) : rnd(1150, 1400), 0.4, 0.05, when + 0.012);
    if (heavy) { sweep({ dur: 0.2, f0: 240, f1: 120, q: 0.8, vol: 0.4, when, attack: 0.002 }); tone(90, 0.22, "sine", 0.25, when, 45); }
  }

  // random spits and pops of something burning
  function crackle(dur, when = 0, vol = 0.12) {
    for (let t = 0; t < dur; t += rnd(0.025, 0.09)) {
      sweep({ dur: rnd(0.012, 0.035), f0: rnd(1800, 5200), q: 3, vol: vol * rnd(0.4, 1), when: when + t, attack: 0.001 });
    }
  }

  // a jet of flame: a low roar under rushing air, with crackle over the top
  function flameJet(dur, when = 0, vol = 1) {
    sweep({ dur, f0: 180, f1: 420, f2: 160, q: 0.5, vol: 0.5 * vol, when, attack: 0.07, type: "lowpass", hold: dur * 0.55 });
    sweep({ dur, f0: 600, f1: 1500, f2: 500, q: 0.7, vol: 0.2 * vol, when, attack: 0.05, hold: dur * 0.5 });
    sweep({ dur: dur * 0.9, f0: 2400, f1: 4200, f2: 1800, q: 0.9, vol: 0.07 * vol, when: when + 0.03, attack: 0.08, hold: dur * 0.4 });
    voice({ f0: 62, f1: 44, dur, vol: 0.16 * vol, when, attack: 0.08, wobble: 9, rate: 27, cutoff: 380 });
    crackle(dur * 0.85, when + 0.08, 0.1 * vol);
  }

  return {
    prepare,
    get muted() { return muted; },
    setMuted(m) {
      muted = m;
      localStorage.setItem("cor-muted", m ? "1" : "0");
    },
    move()    { tone(220, 0.08, "triangle", 0.18); noise(0.05, 800, 0.08); },
    select()  { tone(330, 0.05, "triangle", 0.10); },
    clang()   { clash(); },
    swoosh(heavy) { swoosh(0, heavy); },
    // a weapon blow: heavy for halberds and great blades
    clash(heavy)  { clash(0, heavy); },
    thud()    { sweep({ dur: 0.3, f0: 260, f1: 90, q: 0.7, vol: 0.5, attack: 0.003, type: "lowpass" }); tone(72, 0.32, "sine", 0.34, 0, 36); },
    magic()   { tone(440, 0.3, "sine", 0.1, 0, 1320); tone(660, 0.25, "triangle", 0.06, 0.05, 1760); sweep({ dur: 0.4, f0: 1500, f1: 6000, q: 4, vol: 0.05, attack: 0.15 }); },
    boom()    { sweep({ dur: 0.7, f0: 900, f1: 90, q: 0.5, vol: 0.55, attack: 0.004, type: "lowpass" }); tone(110, 0.5, "sine", 0.3, 0, 34); sweep({ dur: 0.25, f0: 2200, f1: 500, q: 0.6, vol: 0.14, attack: 0.002 }); },
    zap()     { noise(0.12, 5200, 0.3, 0, 0.6); tone(1900, 0.09, "sawtooth", 0.07, 0, 180); sweep({ dur: 0.5, f0: 320, f1: 110, q: 0.6, vol: 0.3, when: 0.04, attack: 0.01, type: "lowpass" }); crackle(0.25, 0.02, 0.1); },
    fire()    { flameJet(0.6, 0, 0.7); },
    // the wyvern draws breath: a rising reptilian growl
    roar()    {
      voice({ f0: 70, f1: 150, dur: 0.5, vol: 0.2, attack: 0.1, wobble: 16, rate: 31, cutoff: 900 });
      voice({ f0: 105, f1: 228, dur: 0.5, vol: 0.09, attack: 0.1, wobble: 22, rate: 37, cutoff: 1400 });
      sweep({ dur: 0.5, f0: 300, f1: 1100, q: 1.2, vol: 0.14, attack: 0.2 });
    },
    // ...and lets it go
    dragonBreath(dur = 1.2) {
      voice({ f0: 165, f1: 58, dur: dur * 0.8, vol: 0.2, attack: 0.03, wobble: 20, rate: 33, cutoff: 1100 });
      flameJet(dur, 0, 1);
    },
    // ...or catches fire herself: a rush of air drawn in, and flame taking hold
    ignite(dur = 1) {
      sweep({ dur, f0: 260, f1: 2400, q: 1, vol: 0.16, attack: dur * 0.8 });
      sweep({ dur, f0: 140, f1: 480, q: 0.5, vol: 0.4, attack: dur * 0.7, type: "lowpass" });
      crackle(dur, 0.1, 0.12);
    },
    // a firebird's cry
    screech() {
      voice({ f0: 1500, f1: 2700, dur: 0.16, vol: 0.07, attack: 0.02, wobble: 60, rate: 38, cutoff: 6000 });
      voice({ f0: 2700, f1: 1100, dur: 0.5, vol: 0.09, when: 0.14, attack: 0.02, wobble: 90, rate: 33, cutoff: 6000 });
      sweep({ dur: 0.55, f0: 3200, f1: 1600, q: 2.5, vol: 0.06, when: 0.1, attack: 0.05 });
    },
    // a fireball bursting
    whoomp()  { sweep({ dur: 0.8, f0: 1400, f1: 120, q: 0.5, vol: 0.55, attack: 0.012, type: "lowpass" }); tone(95, 0.55, "sine", 0.28, 0, 38); crackle(0.5, 0.05, 0.12); },
    // the Pyromancer burns away, and flares up again somewhere else
    flameTravel(dur = 0.9) {
      flameJet(dur * 0.75, 0, 0.5);
      sweep({ dur: dur * 0.8, f0: 500, f1: 1700, f2: 600, q: 0.8, vol: 0.12, attack: dur * 0.35, hold: dur * 0.15 });
      sweep({ dur: 0.45, f0: 900, f1: 140, q: 0.5, vol: 0.3, when: dur * 0.62, attack: 0.02, type: "lowpass" });
    },
    // ...draws his fire together: a rising roar
    pyreGather(dur = 0.95) {
      sweep({ dur, f0: 120, f1: 620, q: 0.5, vol: 0.5, attack: dur * 0.8, type: "lowpass" });
      sweep({ dur, f0: 300, f1: 2600, q: 1.1, vol: 0.15, attack: dur * 0.85 });
      voice({ f0: 44, f1: 92, dur: dur + 0.1, vol: 0.16, attack: dur * 0.7, wobble: 8, rate: 17, cutoff: 480 });
      crackle(dur, 0.05, 0.12);
    },
    // ...hurls it
    pyreThrow(dur = 0.42) {
      sweep({ dur: dur + 0.1, f0: 340, f1: 1500, f2: 700, q: 0.6, vol: 0.42, attack: dur * 0.6 });
      voice({ f0: 120, f1: 74, dur: dur + 0.1, vol: 0.14, attack: 0.05, wobble: 18, rate: 29, cutoff: 900 });
    },
    // ...and it bursts: a heavy boom, fire rolling outward, and a low rumble
    pyreBurst() {
      sweep({ dur: 0.12, f0: 4200, f1: 600, q: 0.6, vol: 0.4, attack: 0.001 });
      sweep({ dur: 1.1, f0: 1300, f1: 60, q: 0.5, vol: 0.7, attack: 0.004, type: "lowpass" });
      tone(88, 0.9, "sine", 0.45, 0, 26);
      flameJet(1.1, 0.04, 0.8);
      sweep({ dur: 1.4, f0: 190, f1: 60, q: 0.6, vol: 0.3, when: 0.25, attack: 0.15, type: "lowpass" });
    },
    // a burnt husk falling to embers
    crumble(dur = 0.85) { crackle(dur, 0, 0.17); sweep({ dur, f0: 900, f1: 260, q: 0.7, vol: 0.1, attack: 0.1 }); },
    // the Archmage comes apart into starlight, and is himself again: a soft rush of air and small bells
    starlight(dur = 0.9) {
      sweep({ dur, f0: 900, f1: 3800, f2: 1300, q: 1.6, vol: 0.075, attack: dur * 0.35, hold: dur * 0.2 });
      [2093, 1760, 1568, 1318.5].forEach((f, i) => tone(f, 0.35, "sine", 0.022, i * 0.05));
      [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(f, 0.6, "sine", 0.034, dur * 0.68 + i * 0.05));
    },
    // ...and gathers a storm into his crook: a hum that climbs, and begins to crackle
    stormGather(dur = 0.95) {
      voice({ f0: 55, f1: 110, dur: dur + 0.1, vol: 0.12, attack: dur * 0.7, wobble: 3, rate: 13, cutoff: 700 });
      voice({ type: "triangle", f0: 392, f1: 784, dur, vol: 0.045, attack: dur * 0.8, wobble: 5, rate: 7, cutoff: 3000 });
      sweep({ dur, f0: 700, f1: 5200, q: 1.5, vol: 0.12, attack: dur * 0.85 });
      crackle(dur * 0.45, dur * 0.55, 0.07);
    },
    // a sharp crack to the crystals, a greater one inward, and the thunder rolling after
    lightning(dur = 1.2) {
      const crack = (when, vol) => {
        sweep({ dur: 0.07, f0: 7000, f1: 1800, q: 0.5, vol, when, attack: 0.001 });
        sweep({ dur: 0.28, f0: 2600, f1: 160, q: 0.5, vol: vol * 0.9, when: when + 0.01, attack: 0.002 });
      };
      crack(0, 0.3); crack(0.3, 0.62); crack(0.47, 0.22);
      crackle(dur * 0.9, 0.02, 0.2);
      voice({ f0: 98, f1: 92, dur: dur * 0.8, vol: 0.07, when: 0.02, attack: 0.02, wobble: 22, rate: 47, cutoff: 2400 });
      tone(92, 0.9, "sine", 0.4, 0.3, 27);
      sweep({ dur: 1.7, f0: 520, f1: 60, q: 0.5, vol: 0.5, when: 0.32, attack: 0.01, type: "lowpass" });
      sweep({ dur: 1.1, f0: 170, f1: 70, q: 0.6, vol: 0.32, when: 0.85, attack: 0.25, type: "lowpass" });
    },
    // the Seraph gathers the light: a chord swelling out of nothing, over a rising wind
    holyGather(dur = 0.95) {
      [[196, 0.1], [293.7, 0.085], [392, 0.075], [493.9, 0.055], [587.3, 0.04]].forEach(([f, v], i) =>
        voice({ type: i % 2 ? "triangle" : "sine", f0: f, dur: dur + 0.5, vol: v, attack: dur * (0.55 + i * 0.08), wobble: 2, rate: 5.5, cutoff: 3000 }));
      sweep({ dur, f0: 500, f1: 4200, q: 1.4, vol: 0.13, attack: dur * 0.85 });
    },
    // the pillar: a thunderclap, then a great clean roar with the chord ringing inside it
    holyPillar(dur = 1.5) {
      sweep({ dur: 0.3, f0: 5200, f1: 240, q: 0.6, vol: 0.55, attack: 0.002 });
      tone(110, 0.9, "sine", 0.45, 0, 29);
      sweep({ dur: 1, f0: 1100, f1: 70, q: 0.5, vol: 0.5, attack: 0.004, type: "lowpass" });
      sweep({ dur, f0: 380, f1: 760, f2: 260, q: 0.5, vol: 0.38, attack: 0.04, hold: dur * 0.5, type: "lowpass" });
      sweep({ dur, f0: 1500, f1: 3200, f2: 1100, q: 0.8, vol: 0.13, attack: 0.05, hold: dur * 0.5 });
      [98, 196, 293.7, 392].forEach((f, i) => voice({ type: "triangle", f0: f, dur: dur + 0.3, vol: 0.075 - i * 0.012, attack: 0.05, wobble: 3, rate: 6, cutoff: 2600 }));
      crackle(dur * 0.8, 0.05, 0.08);
    },
    // sparks and feathers: a few high bells
    holyChime() { [1174.7, 1568, 1975.5, 2349.3].forEach((f, i) => { tone(f, 1.1, "sine", 0.05 - i * 0.006, i * 0.09); }); },
    // Nyx gathers the night: a deep swell, the air rushing in, a rising whine
    voidGather(dur = 0.95) {
      voice({ type: "sine", f0: 36, f1: 74, dur: dur + 0.1, vol: 0.34, attack: dur * 0.7 });
      voice({ f0: 48, f1: 118, dur, vol: 0.13, attack: dur * 0.8, wobble: 7, rate: 11, cutoff: 520 });
      sweep({ dur, f0: 260, f1: 2600, q: 1.6, vol: 0.2, attack: dur * 0.85 });
      voice({ type: "sine", f0: 220, f1: 880, dur, vol: 0.035, attack: dur * 0.8, wobble: 14, rate: 19 });
    },
    // the lance: a crack as it lets go, then a heavy, tearing roar
    voidLance(dur = 1.45) {
      sweep({ dur: 0.22, f0: 3800, f1: 300, q: 0.6, vol: 0.45, attack: 0.002 });
      tone(120, 0.7, "sine", 0.4, 0, 30);
      sweep({ dur, f0: 210, f1: 520, f2: 150, q: 0.5, vol: 0.5, attack: 0.04, hold: dur * 0.6, type: "lowpass" });
      sweep({ dur, f0: 700, f1: 1700, f2: 420, q: 0.9, vol: 0.2, attack: 0.05, hold: dur * 0.6 });
      voice({ f0: 41, f1: 36, dur, vol: 0.3, attack: 0.03, wobble: 6, rate: 23, cutoff: 420 });
      voice({ f0: 82, f1: 98, dur, vol: 0.13, attack: 0.05, wobble: 11, rate: 13, cutoff: 1000 });
      voice({ type: "sine", f0: 740, f1: 990, dur, vol: 0.03, attack: 0.1, wobble: 60, rate: 17 });
      crackle(dur * 0.9, 0.06, 0.13);
    },
    voidHit() {
      sweep({ dur: 0.9, f0: 900, f1: 60, q: 0.5, vol: 0.6, attack: 0.004, type: "lowpass" });
      tone(78, 0.8, "sine", 0.42, 0, 27);
    },
    // drawn in, faster and faster, and shut
    voidSwallow(dur = 1.15) {
      sweep({ dur, f0: 300, f1: 3400, q: 1.8, vol: 0.2, attack: dur * 0.9 });
      voice({ type: "sine", f0: 60, f1: 210, dur, vol: 0.16, attack: dur * 0.85, wobble: 9, rate: 15 });
      crackle(dur * 0.8, 0.05, 0.07);
      sweep({ dur: 0.09, f0: 2600, f1: 500, q: 0.7, vol: 0.45, when: dur, attack: 0.001 });
      tone(96, 0.55, "sine", 0.42, dur, 26);
    },
    // dark energy gathering
    charge(dur = 0.7) {
      voice({ type: "sine", f0: 90, f1: 360, dur, vol: 0.12, attack: dur * 0.6, wobble: 12, rate: 17 });
      sweep({ dur, f0: 400, f1: 3600, q: 3, vol: 0.1, attack: dur * 0.8 });
    },
    // the Treant: timbers groaning up, a trunk falling, roots tearing out of the ground
    timberHeave() {
      voice({ f0: 62, f1: 128, dur: 0.95, vol: 0.17, attack: 0.3, wobble: 26, rate: 19, cutoff: 1100 });
      voice({ f0: 145, f1: 210, dur: 0.6, vol: 0.06, when: 0.3, attack: 0.15, wobble: 40, rate: 27, cutoff: 1700 });
      crackle(0.9, 0.08, 0.08);
      sweep({ dur: 0.95, f0: 500, f1: 1500, q: 0.7, vol: 0.09, attack: 0.5 });
    },
    treeSlam() {
      sweep({ dur: 0.1, f0: 3600, f1: 800, q: 0.7, vol: 0.6, attack: 0.001 });
      crackle(0.55, 0.01, 0.26);
      sweep({ dur: 1, f0: 760, f1: 55, q: 0.5, vol: 0.65, attack: 0.003, type: "lowpass" });
      tone(80, 0.9, "sine", 0.5, 0, 25);
      sweep({ dur: 0.9, f0: 2600, f1: 900, q: 0.6, vol: 0.1, when: 0.12, attack: 0.1 });
    },
    rootsBurst() {
      sweep({ dur: 0.9, f0: 120, f1: 420, f2: 90, q: 0.6, vol: 0.5, attack: 0.04, hold: 0.25, type: "lowpass" });
      voice({ f0: 74, f1: 165, dur: 0.8, vol: 0.15, attack: 0.05, wobble: 34, rate: 24, cutoff: 1200 });
      crackle(1.2, 0.02, 0.17);
    },
    // the Golem: stone grinding on stone, a blow that splits the ground, and lava welling up
    golemHeave() {
      sweep({ dur: 0.95, f0: 70, f1: 230, q: 0.8, vol: 0.5, attack: 0.55, type: "lowpass" });
      voice({ f0: 42, f1: 74, dur: 0.95, vol: 0.2, attack: 0.5, wobble: 14, rate: 17, cutoff: 420 });
      crackle(0.9, 0.1, 0.1);
    },
    quakeSlam() {
      sweep({ dur: 0.12, f0: 3400, f1: 500, q: 0.6, vol: 0.55, attack: 0.001 });
      tone(92, 1.1, "sine", 0.55, 0, 24);
      sweep({ dur: 1.3, f0: 800, f1: 50, q: 0.5, vol: 0.65, attack: 0.003, type: "lowpass" });
      crackle(0.7, 0.03, 0.26);
      voice({ f0: 48, f1: 30, dur: 1.2, vol: 0.2, attack: 0.02, wobble: 12, rate: 13, cutoff: 260 });
    },
    moltenOpen() {
      sweep({ dur: 1.5, f0: 240, f1: 620, f2: 160, q: 0.6, vol: 0.34, attack: 0.12, hold: 0.6, type: "lowpass" });
      sweep({ dur: 1.4, f0: 5200, f1: 2600, q: 0.7, vol: 0.09, attack: 0.1, hold: 0.5 });
      [0.15, 0.38, 0.62, 0.8, 1.05].forEach((t, i) => tone(70 + (i * 37) % 60, 0.2, "sine", 0.17, t, 190));
      crackle(1.2, 0.1, 0.1);
    },
    // great timbers: a creaking heave, then a splintering blow
    creak()   { voice({ f0: 95, f1: 150, dur: 0.55, vol: 0.1, attack: 0.1, wobble: 30, rate: 23, cutoff: 1300 }); crackle(0.5, 0.05, 0.06); },
    woodCrack() {
      sweep({ dur: 0.09, f0: 3200, f1: 900, q: 0.8, vol: 0.5, attack: 0.001 });
      crackle(0.3, 0.02, 0.2);
      sweep({ dur: 0.6, f0: 700, f1: 80, q: 0.5, vol: 0.55, attack: 0.004, type: "lowpass" });
      tone(64, 0.5, "sine", 0.34, 0, 30);
    },
    // ---- the robots
    // one breaks up: a bang, and parts that ring as they land
    wreck() {
      sweep({ dur: 0.45, f0: 1500, f1: 110, q: 0.5, vol: 0.5, attack: 0.002, type: "lowpass" });
      tone(105, 0.4, "sine", 0.3, 0, 38);
      sweep({ dur: 0.09, f0: 6000, f1: 2200, q: 0.7, vol: 0.32, attack: 0.001, type: "highpass" });
      for (const t of [0.05, 0.34, 0.46, 0.58, 0.67, 0.82, 0.95, 1.16]) { ring(rnd(380, 1500), rnd(0.12, 0.3), rnd(0.02, 0.06), t + rnd(0, 0.05)); sweep({ dur: 0.05, f0: rnd(1800, 3600), f1: 900, q: 1, vol: rnd(0.05, 0.16), when: t, attack: 0.001 }); }
      voice({ type: "square", f0: 620, f1: 70, dur: 0.85, vol: 0.035, when: 0.08, attack: 0.02, wobble: 40, rate: 13, cutoff: 1600 });       // its voice runs down
    },
    // one shuts down: its hum sinks and stops, with a few last sparks, and it falls
    powerDown() {
      voice({ type: "sawtooth", f0: 420, f1: 38, dur: 1.15, vol: 0.09, attack: 0.02, wobble: 10, rate: 17, cutoff: 1500 });
      voice({ type: "sine", f0: 1250, f1: 90, dur: 1.0, vol: 0.06, attack: 0.02, wobble: 22, rate: 11 });
      crackle(0.9, 0.035, 0.14);
      sweep({ dur: 0.3, f0: 700, f1: 90, q: 0.6, vol: 0.34, when: 0.92, attack: 0.004, type: "lowpass" });
      ring(410, 0.25, 0.04, 0.95);
    },
    // metal struck: a duller, heavier clash, and a spit of electricity
    clank(heavy) {
      sweep({ dur: 0.08, f0: 4200, f1: 1500, q: 0.6, vol: 0.42, attack: 0.001 });
      ring(heavy ? rnd(210, 260) : rnd(420, 520), heavy ? 0.6 : 0.35, 0.10); ring(heavy ? rnd(540, 620) : rnd(980, 1200), 0.28, 0.045, 0.01);
      sweep({ dur: 0.24, f0: 420, f1: 110, q: 0.7, vol: heavy ? 0.5 : 0.3, attack: 0.002, type: "lowpass" });
      crackle(0.28, 0.03, 0.13);
    },
    servo(dur = 0.4) { voice({ type: "triangle", f0: 210, f1: 430, dur, vol: 0.05, attack: 0.04, wobble: 6, rate: 41, cutoff: 2200 }); sweep({ dur, f0: 1200, f1: 2100, q: 5, vol: 0.05, attack: 0.05 }); },
    // the laser gathers: a hum that climbs until it sings
    laserCharge(dur = 0.95) {
      voice({ type: "sawtooth", f0: 70, f1: 210, dur: dur + 0.05, vol: 0.09, attack: dur * 0.7, wobble: 3, rate: 24, cutoff: 900 });
      voice({ type: "sine", f0: 330, f1: 1980, dur: dur + 0.05, vol: 0.06, attack: dur * 0.8, wobble: 8, rate: 31, cutoff: 6000 });
      sweep({ dur, f0: 900, f1: 7200, q: 2.4, vol: 0.09, attack: dur * 0.85 });
    },
    // and pours out: a hard crack, then a tearing buzz with metal hissing under it
    laserFire(dur = 1.1) {
      sweep({ dur: 0.12, f0: 8000, f1: 900, q: 0.5, vol: 0.5, attack: 0.001 });
      tone(150, 0.4, "sine", 0.34, 0, 42);
      voice({ type: "sawtooth", f0: 118, f1: 104, dur, vol: 0.17, attack: 0.012, wobble: 5, rate: 62, cutoff: 1700 });
      voice({ type: "square", f0: 237, f1: 209, dur, vol: 0.045, attack: 0.012, wobble: 9, rate: 53, cutoff: 3200 });
      voice({ type: "sine", f0: 1760, f1: 1480, dur, vol: 0.03, attack: 0.01, wobble: 50, rate: 29 });
      sweep({ dur, f0: 3200, f1: 5600, f2: 2600, q: 0.8, vol: 0.13, attack: 0.03, hold: dur * 0.6 });
      crackle(dur * 0.95, 0.04, 0.16);
    },
    // a blaster: a quick falling chirp
    blaster(both) {
      const f = rnd(0.94, 1.06) * (both ? 0.8 : 1);
      voice({ type: "sawtooth", f0: 1900 * f, f1: 190 * f, dur: 0.15, vol: 0.13, attack: 0.002, cutoff: 5200 });
      voice({ type: "square", f0: 950 * f, f1: 120 * f, dur: 0.17, vol: 0.06, attack: 0.002, cutoff: 3000 });
      sweep({ dur: 0.07, f0: 6200, f1: 1600, q: 0.7, vol: both ? 0.3 : 0.18, attack: 0.001 });
      if (both) tone(140, 0.22, "sine", 0.24, 0, 46);
    },
    // electricity let go: a harsh, broken buzz
    zap(dur = 0.6, vol = 1) {
      voice({ type: "sawtooth", f0: 118, f1: 96, dur, vol: 0.15 * vol, attack: 0.004, wobble: 34, rate: 47, cutoff: 3400 });
      voice({ type: "square", f0: 58, f1: 61, dur, vol: 0.08 * vol, attack: 0.004, wobble: 12, rate: 31, cutoff: 5200 });
      sweep({ dur: 0.05, f0: 7600, f1: 2400, q: 0.5, vol: 0.34 * vol, attack: 0.001 });
      crackle(dur, 0.018, 0.22 * vol);
    },
    // small engines, close together
    buzz(dur = 2) { for (const f of [196, 211, 233]) voice({ type: "sawtooth", f0: f, f1: f * 1.28, dur, vol: 0.022, attack: 0.25, wobble: 13, rate: 17 + f * 0.02, cutoff: 1500 }); },
    // a target marked
    mark() { for (const t of [0, 0.22, 0.38, 0.49, 0.57, 0.63]) tone(1480, 0.05, "sine", 0.075, t, 1480); },
    // light falling from a great height
    lance(dur = 0.3, last) {
      voice({ type: "sine", f0: 3200, f1: 520, dur: 0.09, vol: 0.07, attack: 0.004 });
      sweep({ dur: 0.14, f0: 7600, f1: 700, q: 0.5, vol: last ? 0.5 : 0.36, when: 0.06, attack: 0.001 });
      tone(last ? 118 : 150, last ? 0.6 : 0.3, "sine", last ? 0.42 : 0.28, 0.06, 34);
      voice({ type: "sawtooth", f0: 176, f1: 120, dur, vol: 0.10, when: 0.06, attack: 0.006, wobble: 6, rate: 58, cutoff: 2100 });
      crackle(dur + 0.15, 0.03, 0.14);
    },
    // a jet lighting, and pushing
    jet(dur = 0.6) {
      sweep({ dur, f0: 260, f1: 900, f2: 300, q: 0.5, vol: 0.4, attack: 0.05, hold: dur * 0.4, type: "lowpass" });
      sweep({ dur, f0: 1300, f1: 3800, f2: 1500, q: 0.8, vol: 0.13, attack: 0.06, hold: dur * 0.4 });
    },
    // treads: an engine that takes the strain, and links clattering over the wheels
    treads(dur = 1) {
      voice({ type: "sawtooth", f0: 46, f1: 62, dur, vol: 0.12, attack: 0.12, wobble: 7, rate: 19, cutoff: 420 });
      sweep({ dur, f0: 160, f1: 260, f2: 140, q: 0.6, vol: 0.20, attack: 0.12, hold: dur * 0.6, type: "lowpass" });
      for (let t = 0.05; t < dur - 0.08; t += 0.062) sweep({ dur: 0.03, f0: rnd(1500, 2300), f1: 800, q: 1.4, vol: rnd(0.02, 0.045), when: t, attack: 0.001 });
    },
    // the ground struck by a king: a blow felt more than heard, a wave rolling off, stones settling
    shockwave() {
      sweep({ dur: 0.10, f0: 3800, f1: 500, q: 0.5, vol: 0.42, attack: 0.001 });
      tone(96, 0.95, "sine", 0.5, 0, 24);
      sweep({ dur: 0.9, f0: 1500, f1: 70, q: 0.5, vol: 0.55, attack: 0.006, type: "lowpass" });
      voice({ type: "sine", f0: 210, f1: 52, dur: 0.7, vol: 0.14, attack: 0.02, wobble: 16, rate: 21 });
      crackle(0.9, 0.03, 0.13);
    },
    // and before it, strength gathering
    gather(dur = 0.8) {
      voice({ type: "sine", f0: 65, f1: 185, dur, vol: 0.20, attack: dur * 0.6, wobble: 4, rate: 15 });
      voice({ type: "triangle", f0: 196, f1: 588, dur, vol: 0.05, attack: dur * 0.7, wobble: 5, rate: 23, cutoff: 2600 });
      sweep({ dur, f0: 300, f1: 2400, q: 1.6, vol: 0.09, attack: dur * 0.85 });
    },
    // the end of a great attack: k is how great (a rook 1, a queen 1.6)
    blast(k = 1) {
      sweep({ dur: 0.09, f0: 6200, f1: 500, q: 0.5, vol: 0.40, attack: 0.001 });
      tone(118, 0.6 + 0.4 * k, "sine", Math.min(0.55, 0.38 + 0.1 * k), 0, 22);
      sweep({ dur: 0.55 + 0.45 * k, f0: 1700, f1: 60, q: 0.5, vol: Math.min(0.62, 0.42 + 0.12 * k), attack: 0.003, type: "lowpass" });
      if (k > 1.3) { sweep({ dur: 0.9, f0: 900, f1: 50, q: 0.5, vol: 0.42, when: 0.13, attack: 0.004, type: "lowpass" }); tone(74, 1.0, "sine", 0.3, 0.13, 20); }
      crackle(0.5 + 0.5 * k, 0.05, 0.12);
    },
    // falling out of the sky with everything alight
    plunge(dur = 0.4) {
      voice({ type: "sawtooth", f0: 620, f1: 120, dur, vol: 0.10, attack: 0.03, wobble: 18, rate: 33, cutoff: 1900 });
      sweep({ dur, f0: 3400, f1: 420, q: 0.6, vol: 0.30, attack: dur * 0.6 });
      sweep({ dur, f0: 420, f1: 130, q: 0.5, vol: 0.34, attack: dur * 0.5, type: "lowpass" });
    },
    // something catches, and burns harder and harder
    ignite(dur = 0.6) {
      sweep({ dur, f0: 240, f1: 1500, q: 0.5, vol: 0.36, attack: dur * 0.7, type: "lowpass" });
      voice({ type: "sawtooth", f0: 62, f1: 168, dur, vol: 0.10, attack: dur * 0.7, wobble: 14, rate: 37, cutoff: 1200 });
      crackle(dur, 0.05, 0.13);
    },
    cannon() {
      sweep({ dur: 0.07, f0: 5200, f1: 900, q: 0.5, vol: 0.42, attack: 0.001 });
      sweep({ dur: 0.42, f0: 1100, f1: 80, q: 0.5, vol: 0.55, attack: 0.002, type: "lowpass" });
      tone(128, 0.34, "sine", 0.38, 0, 34);
    },
    wingbeat() { sweep({ dur: 0.3, f0: 180, f1: 520, f2: 150, q: 0.9, vol: 0.2, attack: 0.1, type: "lowpass" }); },
    death()   { tone(300, 0.35, "sawtooth", 0.08, 0, 90); noise(0.2, 600, 0.1, 0.05); },
    check()   { tone(523, 0.12, "square", 0.08); tone(494, 0.2, "square", 0.08, 0.12); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, "triangle", 0.15, i * 0.14)); },
    defeat()  { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, "triangle", 0.13, i * 0.16)); },
  };
})();
