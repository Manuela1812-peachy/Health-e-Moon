// Sons ambientes gerados no próprio aparelho (sem arquivos, sem internet, sem direitos autorais).
// Cada som é sintetizado uma vez como um laço suave com as pontas mescladas, para não haver cortes.
const SR = 32000;
const FADE = 1.0; // segundos de mescla no laço

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const lpK = fc => Math.exp(-2 * Math.PI * fc / SR);
function lp(x, fc) { const a = lpK(fc); let y = 0; for (let i = 0; i < x.length; i++) { y = (1 - a) * x[i] + a * y; x[i] = y; } return x; }
function hp(x, fc) { const a = lpK(fc); let y = 0; for (let i = 0; i < x.length; i++) { y = (1 - a) * x[i] + a * y; x[i] = x[i] - y; } return x; }
function white(n, r) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r() * 2 - 1; return x; }
function pink(n, r) { const x = new Float32Array(n); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < n; i++) { const w = r() * 2 - 1; b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; x[i] = (b0 + b1 + b2 + w * .1848) * .2; } return x; }
function brown(n, r) { const x = new Float32Array(n); let y = 0; for (let i = 0; i < n; i++) { y = (y + .02 * (r() * 2 - 1)) / 1.02; x[i] = y * 3.5; } return x; }
function norm(x, peak) { let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); const g = peak / m; for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
function add(dst, src, g = 1) { for (let i = 0; i < dst.length; i++) dst[i] += src[i] * g; return dst; }
function loop(x, L) { // mescla o fim no começo (potência constante)
  const n = Math.round(L * SR), f = Math.round(FADE * SR), out = new Float32Array(n);
  out.set(x.subarray(0, n));
  for (let i = 0; i < f; i++) { const t = i / f; out[i] = x[i] * Math.sin(t * Math.PI / 2) + x[n + i] * Math.cos(t * Math.PI / 2); }
  return out;
}
const N = L => Math.round((L + FADE) * SR);

const drops = (d, n, r, rate, lo, hi, ms) => { for (let t = 0; t < n;) { t += Math.floor(-Math.log(1 - r()) * SR / rate); const amp = lo + r() * r() * hi, len = Math.floor(SR * (ms + r() * ms * 2)); for (let k = 0; k < len && t + k < n; k++) d[t + k] += (r() * 2 - 1) * amp * Math.exp(-k / (len / 4)); } return d; };
const GEN = {
  branco(r) { const L = 20, x = white(N(L), r); lp(x, 11000); return loop(norm(x, .32), L); },
  marrom(r) { const L = 28, x = brown(N(L), r); hp(x, 25); lp(x, 1200); return loop(norm(x, .6), L); },
  chuvaforte(r) {
    const L = 26, n = N(L), x = pink(n, r); hp(x, 180); lp(x, 8000); norm(x, .5);
    const g = brown(n, r); lp(g, 260); add(x, norm(g, .22));
    const d = drops(new Float32Array(n), n, r, 260, .05, .45, .003); hp(d, 1200); add(x, d, .7);
    return loop(norm(x, .68), L);
  },
  // Floresta à noite: brisa nas folhas, grilos em coro e uma coruja bem distante.
  floresta(r) {
    const L = 36, n = N(L), x = pink(n, r); hp(x, 250); lp(x, 2600);
    for (let i = 0; i < n; i++) x[i] *= .55 + .45 * Math.sin(2 * Math.PI * i / SR / 12);
    norm(x, .16);
    for (const [f, every, amp, ph] of [[4150, .92, .05, 0], [3720, 1.31, .035, .4], [4600, 1.74, .022, .9]]) {
      for (let at = ph; at < L + FADE - .5; at += every * (.94 + r() * .12)) for (let c = 0; c < 3; c++) {
        const s0 = Math.floor((at + c * .055) * SR), len = Math.floor(SR * .038);
        for (let k = 0; k < len && s0 + k < n; k++) x[s0 + k] += Math.sin(2 * Math.PI * f * k / SR) * amp * Math.sin(Math.PI * k / len);
      }
    }
    for (const at of [9, 25]) for (const [o, dur] of [[0, .35], [.62, .22], [.92, .7]]) {
      const s0 = Math.floor((at + o) * SR), len = Math.floor(SR * dur);
      for (let k = 0; k < len && s0 + k < n; k++) x[s0 + k] += (Math.sin(2 * Math.PI * 392 * k / SR) + .2 * Math.sin(2 * Math.PI * 784 * k / SR)) * .035 * Math.pow(Math.sin(Math.PI * k / len), 1.5);
    }
    return loop(norm(x, .5), L);
  },
  rosa(r) { const L = 24, x = pink(N(L), r); lp(x, 9000); return loop(norm(x, .5), L); },
  chuva(r) {
    const L = 24, n = N(L), x = pink(n, r); hp(x, 500); lp(x, 6500); norm(x, .35);
    const d = new Float32Array(n);
    for (let t = 0; t < n;) {
      t += Math.floor(-Math.log(1 - r()) * SR / 70);
      const amp = .05 + r() * r() * .5, len = Math.floor(SR * (.004 + r() * .01));
      for (let k = 0; k < len && t + k < n; k++) d[t + k] += (r() * 2 - 1) * amp * Math.exp(-k / (len / 4));
    }
    hp(d, 1800); add(x, d, .8);
    for (let t = 0; t < n;) { t += Math.floor(-Math.log(1 - r()) * SR / 1.5); const f0 = 2500 + r() * 1500, len = Math.floor(SR * .02);
      for (let k = 0; k < len && t + k < n; k++) x[t + k] += Math.sin(2 * Math.PI * (f0 - k * 40) * k / SR) * .06 * Math.exp(-k / (len / 5)); }
    return loop(norm(x, .6), L);
  },
  trovoes(r) {
    const L = 40, n = N(L), x = pink(n, r); lp(x, 1400); norm(x, .08);
    const rumble = brown(n, r); lp(rumble, 140); lp(rumble, 140);
    const flutter = brown(n, r); lp(flutter, 3);
    const env = new Float32Array(n);
    for (const [at, dec] of [[5, 7], [23, 9], [31, 5]]) {
      const s = Math.floor(at * SR), atk = (.7 + r()) * SR;
      for (let i = s; i < n; i++) { const t = i - s; const e = t < atk ? t / atk : Math.exp(-(t - atk) / (dec * SR / 3)); env[i] += e * .6; if (e < .001 && t > atk) break; }
    }
    for (let i = 0; i < n; i++) x[i] += rumble[i] * env[i] * (1 + flutter[i] * 4) * .9;
    return loop(norm(x, .7), L);
  },
  lareira(r) {
    const L = 24, n = N(L), x = brown(n, r); lp(x, 320);
    const flick = brown(n, r); lp(flick, 1.5);
    for (let i = 0; i < n; i++) x[i] *= .6 + flick[i] * 2;
    norm(x, .35);
    const h = pink(n, r); hp(h, 2500); add(x, norm(h, .03));
    const c = new Float32Array(n);
    for (let t = 0; t < n;) {
      t += Math.floor(-Math.log(1 - r()) * SR / (r() < .15 ? 25 : 5));
      const clicks = 1 + Math.floor(r() * 3), amp = .15 + r() * .8;
      for (let j = 0, p = t; j < clicks; j++, p += Math.floor(SR * (.002 + r() * .006))) {
        const len = Math.floor(SR * (.001 + r() * .004));
        for (let k = 0; k < len && p + k < n; k++) c[p + k] += (r() * 2 - 1) * amp * Math.exp(-k / (len / 3));
      }
    }
    hp(c, 1200); add(x, c, .6);
    return loop(norm(x, .65), L);
  },
  vento(r) {
    const L = 32, n = N(L), w = white(n, r), x = new Float32Array(n);
    let low = 0, band = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, ph = 2 * Math.PI * t;
      const fc = 330 + 420 * (.5 + .5 * Math.sin(ph / 16 + .6 * Math.sin(ph / 8)));
      const f = 2 * Math.sin(Math.PI * fc / SR), q = .35;
      low += f * band; const high = w[i] - low - q * band; band += f * high;
      const amp = .35 + .65 * (.5 + .5 * Math.sin(ph / 32 * 3 + Math.sin(ph / 16)));
      x[i] = band * amp;
    }
    return loop(norm(x, .55), L);
  },
  oceano(r) {
    const L = 32, n = N(L), p = pink(n, r), b = brown(n, r); lp(b, 200);
    const x = new Float32Array(n); let y = 0;
    for (let i = 0; i < n; i++) {
      const t = (i / SR) % 8, ph = t < 3 ? t / 3 : 1 - (t - 3) / 5;
      const e = Math.pow(Math.sin(ph * Math.PI / 2), 2);
      const a = lpK(250 + 2600 * e); y = (1 - a) * p[i] + a * y;
      x[i] = y * (.15 + .85 * e) * 1.4 + b[i] * .25;
    }
    return loop(norm(x, .65), L);
  },
  musica(r) {
    const L = 32, n = N(L), x = new Float32Array(n);
    const chords = [[174.61, 220, 261.63, 329.63], [164.81, 196, 246.94, 293.66], [146.83, 174.61, 220, 261.63], [130.81, 164.81, 196, 246.94]];
    for (let i = 0; i < n; i++) {
      const tAbs = i / SR, t = tAbs % L; let s = 0;
      for (let k = 0; k < 4; k++) {
        let dt = t - k * 8; if (dt < -2) dt += L; if (dt > L - 2) dt -= L;
        if (dt < -2 || dt > 10) continue;
        const e = dt < 0 ? (dt + 2) / 2 * .5 : dt < 2 ? .5 + dt / 4 : dt < 8 ? 1 : Math.max(0, 1 - (dt - 8) / 2);
        for (const f0 of chords[k]) { const f = Math.round(f0 * L) / L; s += e * (Math.sin(2 * Math.PI * f * tAbs) + .25 * Math.sin(4 * Math.PI * f * tAbs) + .08 * Math.sin(6 * Math.PI * f * tAbs)); }
      }
      x[i] = s * .06;
    }
    const bells = [523.25, 587.33, 659.25, 783.99, 880];
    for (let at = .6; at < L; at += 1.33 + r() * .9) {
      if (r() < .3) continue;
      const f = bells[Math.floor(r() * bells.length)], s0 = Math.floor(at * SR), len = Math.floor(SR * 2.2), amp = .05 + r() * .04;
      for (let k = 0; k < len; k++) { const idx = (s0 + k) % Math.round(L * SR); x[idx] += Math.sin(2 * Math.PI * f * k / SR) * amp * Math.exp(-k / (SR * .5)) * Math.min(1, k / 60); }
    }
    const m = Math.round(L * SR), z = new Float32Array(2 * m); // já é periódico: filtra em volta para não estalar
    z.set(x.subarray(0, m)); z.set(x.subarray(0, m), m); lp(z, 3500); lp(z, 3500);
    return norm(z.slice(m), .5);
  },
  asmr(r) {
    const L = 24, n = N(L), x = new Float32Array(n), w = white(n, r);
    let low = 0, band = 0;
    const f = 2 * Math.sin(Math.PI * 4200 / SR);
    for (let i = 0; i < n; i++) { low += f * band; const hi = w[i] - low - .8 * band; band += f * hi; w[i] = band; }
    for (let at = .3; at < L + FADE - 1.4; at += 1.4 + r() * .7) {
      const s0 = Math.floor(at * SR), len = Math.floor(SR * (.8 + r() * .5)), amp = .2 + r() * .15;
      for (let k = 0; k < len && s0 + k < n; k++) x[s0 + k] += w[s0 + k] * amp * Math.pow(Math.sin(Math.PI * k / len), 2);
    }
    for (let at = 2; at < L; at += 4 + r() * 3) {
      const taps = 2 + Math.floor(r() * 3);
      for (let j = 0; j < taps; j++) {
        const s0 = Math.floor((at + j * (.18 + r() * .1)) * SR), f0 = 850 + r() * 500, len = Math.floor(SR * .06);
        for (let k = 0; k < len && s0 + k < n; k++) x[s0 + k] += Math.sin(2 * Math.PI * f0 * k / SR) * .18 * Math.exp(-k / (SR * .012));
      }
    }
    return loop(norm(x, .45), L);
  },
  // Ronronar contínuo e profundo: pulsos de ~23 Hz com ressonância de peito, sem silêncios.
  ronronar(r) {
    const L = 25.6, n = N(L), x = new Float32Array(n), nz = brown(n, r); lp(nz, 700);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = (i / SR) % 3.2, inhale = t < 1.3;
      // transição suave entre inspirar e expirar (sem cortes)
      const edge = Math.min(1, Math.min(Math.abs(t - 1.3), Math.abs(t), Math.abs(3.2 - t)) / .18);
      const amp = (inhale ? .78 : 1) * (.82 + .18 * edge);
      ph += (inhale ? 24.5 : 22.5) / SR;
      const s = Math.max(0, Math.sin(2 * Math.PI * ph)); const pulse = s * s * s;
      x[i] = pulse * (.5 + nz[i] * 1.6) * amp;
    }
    // ressonância do peito (~95 Hz) somada ao som principal
    const res = x.slice(); let low = 0, band = 0; const f = 2 * Math.sin(Math.PI * 95 / SR);
    for (let i = 0; i < n; i++) { low += f * band; const hi = res[i] - low - .25 * band; band += f * hi; res[i] = band; }
    norm(res, 1); add(x, res, .6); lp(x, 900); lp(x, 1400);
    return loop(norm(x, .85), L);
  },
};

export const SOUNDS = [
  { id: 'chuva', name: 'Chuva fraca', seed: 11, bus: 'ambiente' }, { id: 'chuvaforte', name: 'Chuva forte', seed: 19, bus: 'ambiente' }, { id: 'trovoes', name: 'Trovões distantes', seed: 12, bus: 'ambiente' },
  { id: 'lareira', name: 'Lareira', seed: 13, bus: 'ambiente' }, { id: 'vento', name: 'Vento', seed: 14, bus: 'ambiente' },
  { id: 'oceano', name: 'Ondas do mar', seed: 15, bus: 'ambiente' }, { id: 'floresta', name: 'Floresta noturna', seed: 20, bus: 'ambiente' },
  { id: 'branco', name: 'Ruído branco', seed: 21, bus: 'ambiente' }, { id: 'rosa', name: 'Ruído rosa', seed: 16, bus: 'ambiente' }, { id: 'marrom', name: 'Ruído marrom', seed: 22, bus: 'ambiente' },
  { id: 'musica', name: 'Música instrumental', seed: 17, bus: 'musica' }, { id: 'asmr', name: 'ASMR suave', seed: 18, bus: 'ambiente' },
];
export const PRESETS = [
  { name: 'Chuva na janela', levels: { chuva: .7, trovoes: .25 } },
  { name: 'Lareira de inverno', levels: { lareira: .7, vento: .25 } },
  { name: 'Mar à noite', levels: { oceano: .7, vento: .15 } },
  { name: 'Floresta à noite', levels: { floresta: .6, vento: .12 } },
  { name: 'Silêncio macio', levels: { rosa: .5 } },
  { name: 'Caixinha de música', levels: { musica: .6, chuva: .2 } },
];

// Mesa de som:
//   cada som -> ganho próprio (volume + silenciar) -> canal (ambiente | musica | ronronar)
//   canais -> master (redução gradual do temporizador) -> mudo geral -> saída
// Mudar um volume nunca reinicia o som: só ajusta o ganho, suavemente.
const BUSES = ['ambiente', 'musica', 'ronronar'];
class Engine {
  constructor() {
    this.ctx = null; this.nodes = new Map(); this.buffers = new Map();
    this.levels = {}; this.soundMuted = {};
    this.bus = Object.fromEntries(BUSES.map(b => [b, { vol: b === 'musica' ? .6 : .7, muted: false, node: null }]));
    this.muted = false; this.listeners = new Set(); this.timer = null;
  }
  on(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  emit(type, data) { this.listeners.forEach(f => { try { f(type, data); } catch (e) { console.error(e); } }); }
  ensure() {
    if (!this.ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.muteNode = this.ctx.createGain();
      this.muteNode.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.muteNode).connect(this.ctx.destination);
      for (const b of BUSES) { const g = this.ctx.createGain(); g.gain.value = this.bus[b].muted ? 0 : this.bus[b].vol; g.connect(this.master); this.bus[b].node = g; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  ramp(param, v, tc = .12) { if (!this.ctx) return; const t = this.ctx.currentTime; param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); param.setTargetAtTime(v, t, tc); }
  buffer(id) {
    if (this.buffers.has(id)) return this.buffers.get(id);
    const def = SOUNDS.find(s => s.id === id) || { seed: 99 };
    const data = GEN[id](rng(def.seed));
    const b = this.ctx.createBuffer(1, data.length, SR); b.copyToChannel(data, 0);
    this.buffers.set(id, b); return b;
  }
  busOf(id) { return id === 'ronronar' ? 'ronronar' : (SOUNDS.find(s => s.id === id)?.bus || 'ambiente'); }
  isOn(id) { return this.nodes.has(id); }
  anyOn() { return this.nodes.size > 0; }
  playingSounds() { return [...this.nodes.keys()].filter(k => k !== 'ronronar'); }
  start(id, level) {
    this.ensure();
    if (level === undefined) level = this.levels[id] ?? .6;
    this.levels[id] = level;
    if (this.nodes.has(id)) { this.setLevel(id, level); return; }
    const src = this.ctx.createBufferSource(); src.buffer = this.buffer(id); src.loop = true;
    const g = this.ctx.createGain(); g.gain.value = 0;
    src.connect(g).connect(this.bus[this.busOf(id)].node);
    src.start();
    g.gain.setTargetAtTime(this.soundMuted[id] ? 0 : level, this.ctx.currentTime, .6);
    this.nodes.set(id, { src, g });
    this.emit('change');
  }
  stop(id, soft = 1.2) {
    const n = this.nodes.get(id); if (!n) return;
    this.nodes.delete(id);
    const t = this.ctx.currentTime; n.g.gain.cancelScheduledValues(t); n.g.gain.setValueAtTime(n.g.gain.value, t); n.g.gain.setTargetAtTime(0, t, soft / 4);
    setTimeout(() => { try { n.src.stop(); n.src.disconnect(); n.g.disconnect(); } catch {} }, soft * 1000 + 400);
    this.emit('change');
  }
  setLevel(id, v) { this.levels[id] = v; const n = this.nodes.get(id); if (n && !this.soundMuted[id]) this.ramp(n.g.gain, v); this.emit('volumes'); }
  setSoundMuted(id, m) { this.soundMuted[id] = m; const n = this.nodes.get(id); if (n) this.ramp(n.g.gain, m ? 0 : (this.levels[id] ?? .6), .08); this.emit('volumes'); this.emit('change'); }
  setBusVolume(b, v) { this.bus[b].vol = v; if (this.bus[b].node && !this.bus[b].muted) this.ramp(this.bus[b].node.gain, v); this.emit('volumes'); }
  setBusMuted(b, m) { this.bus[b].muted = m; if (this.bus[b].node) this.ramp(this.bus[b].node.gain, m ? 0 : this.bus[b].vol, .08); this.emit('volumes'); }
  // compatibilidade com a v1
  get ambient() { return this.bus.ambiente.vol; }
  setAmbient(v) { this.setBusVolume('ambiente', v); }
  setMuted(m) { this.muted = m; if (this.muteNode) this.ramp(this.muteNode.gain, m ? 0 : 1, .1); this.emit('change'); }
  applyMix(levels) {
    for (const id of this.playingSounds()) if (!(id in levels)) this.stop(id);
    for (const [id, v] of Object.entries(levels)) this.start(id, v);
  }
  purr(on) { if (on) this.start('ronronar', this.levels.ronronar ?? 1); else this.stop('ronronar'); }
  purring() { return this.nodes.has('ronronar'); }
  stopAll(soft = 1.5) { for (const id of [...this.nodes.keys()]) this.stop(id, soft); }
  fadeOut(seconds) {
    if (!this.ctx) return Promise.resolve();
    const t = this.ctx.currentTime; const g = this.master.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + seconds);
    this.fading = true;
    return new Promise(r => setTimeout(() => { this.stopAll(.2); setTimeout(() => { this.restoreMaster(true); }, 700); r(); }, seconds * 1000));
  }
  restoreMaster(instant) {
    this.fading = false;
    if (!this.ctx) return; const g = this.master.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); if (instant) g.setValueAtTime(1, t); else { g.setValueAtTime(g.value, t); g.setTargetAtTime(1, t, .3); }
  }
  // ---------- Temporizador ----------
  startTimer(minutes, fadeMinutes = 5, scope = 'tudo') { // scope: 'tudo' ou 'narracao' (os sons continuam)
    this.cancelTimer(true);
    const end = Date.now() + minutes * 60000, fade = Math.min(fadeMinutes * 60, minutes * 60);
    this.timer = { end, fade, fading: false, total: minutes, scope };
    this.timer.iv = setInterval(() => {
      const left = (this.timer.end - Date.now()) / 1000;
      if (left <= this.timer.fade && !this.timer.fading) {
        this.timer.fading = true;
        if (this.ctx && scope === 'tudo') { const t = this.ctx.currentTime, g = this.master.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + Math.max(1, left)); }
        this.emit('timer-fade', { seconds: left });
      }
      if (left <= 0) { const tm = this.timer; this.cancelTimer(true, true); if (tm.scope === 'tudo') { this.stopAll(.2); setTimeout(() => this.restoreMaster(true), 700); } this.emit('timer-end', tm); }
      else this.emit('timer-tick', { left });
    }, 1000);
    this.emit('timer-tick', { left: minutes * 60 });
  }
  cancelTimer(silent, ended) {
    if (this.timer) { clearInterval(this.timer.iv); if (this.timer.fading && !ended && this.timer.scope === 'tudo') this.restoreMaster(); }
    this.timer = null; if (!silent) this.emit('timer-tick', { left: 0 });
  }
  timerLeft() { return this.timer ? Math.max(0, (this.timer.end - Date.now()) / 1000) : 0; }
  // Estado para salvar/restaurar
  snapshot() { return { buses: Object.fromEntries(BUSES.map(b => [b, { vol: this.bus[b].vol, muted: this.bus[b].muted }])), levels: { ...this.levels }, soundMuted: { ...this.soundMuted }, muted: this.muted }; }
  restore(st = {}) {
    for (const b of BUSES) if (st.buses?.[b]) { this.bus[b].vol = st.buses[b].vol ?? this.bus[b].vol; this.bus[b].muted = !!st.buses[b].muted; if (this.bus[b].node) this.bus[b].node.gain.value = this.bus[b].muted ? 0 : this.bus[b].vol; }
    Object.assign(this.levels, st.levels || {}); Object.assign(this.soundMuted, st.soundMuted || {});
  }
}

export const A = new Engine();
// Para testes automáticos.
export const _gen = { GEN, rng, SR };
