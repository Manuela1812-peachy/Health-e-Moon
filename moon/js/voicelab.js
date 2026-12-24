// Minhas Vozes: processamento de áudio e biblioteca (tudo no aparelho, nada é enviado).
//
// A CLONAGEM não acontece aqui: o Claude bloqueia o download de modelos de voz dentro do app. O app
// prepara a amostra e divide o texto; a voz nova é gerada no VocoLoco (gratuito, no navegador dela) e
// o áudio volta para cá, ligado ao trecho certo do texto. O narrador toca esse áudio como mais uma voz.
//
// Dados: coleções "voices" e "narrations" (só textos e números). Os áudios ficam em IndexedDB
// ("blobs"), neste aparelho; para levar a outro, exportar e restaurar a biblioteca.
import { S } from './store.js';
import { P, getBlob, putBlob, delBlob, isQuota } from './platform.js';
import { toast } from './ui.js';
import { segment, recorded, N } from './narrator.js';
import { uid, modal } from './ui.js';

export const SR = 24000, MAXCHARS = 1900, LONG_SECONDS = 600, LONG_BYTES = 150e6;
export const VOCOLOCO = 'https://magkino.github.io/vocoloco_tts/';
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---------- Arquivos ----------
export const loadBlob = ref => ref ? getBlob(ref.id).catch(() => null) : Promise.resolve(null);
// Tipo certo mesmo quando o iPhone não informa (comum em .m4a, .mov e arquivos vindos do app Arquivos).
const EXT = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', m4a: 'audio/mp4', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav', caf: 'audio/x-caf', ogg: 'audio/ogg', webm: 'audio/webm' };
export const typeOf = f => f?.type || EXT[(/\.(\w+)$/.exec(f?.name || '') || [])[1]?.toLowerCase()] || 'application/octet-stream';
let memWarned = false;
export async function keepBlob(blob) {
  try { navigator.storage?.persist?.(); } catch {}
  const id = 'v' + uid();
  try {
    const where = await putBlob(id, blob);
    if (where === 'mem' && !memWarned) { memWarned = true; toast('Nesta tela o áudio fica guardado só enquanto o app estiver aberto. Para guardar de vez, abra o My Little Moon pela página do app no Claude.', 9000); }
    return { kind: where, id, size: blob.size, type: blob.type };
  } catch (e) { throw new Error(isQuota(e) ? 'O armazenamento deste aparelho está cheio. Apague gravações antigas ou exporte a biblioteca.' : 'Não consegui guardar o áudio neste aparelho.'); }
}
export const dropBlob = async ref => { if (!ref) return; const u = urls.get(ref.id); if (u) { URL.revokeObjectURL(u); urls.delete(ref.id); } await delBlob(ref.id).catch(() => {}); };
const urls = new Map();
export async function urlOf(ref) {
  if (!ref) return null; if (urls.has(ref.id)) return urls.get(ref.id);
  const b = await loadBlob(ref); if (!b) return null; const u = URL.createObjectURL(b); urls.set(ref.id, u);
  while (urls.size > 6) { const [k, v] = urls.entries().next().value; if (v === rec.el?.src) { urls.delete(k); urls.set(k, v); continue; } URL.revokeObjectURL(v); urls.delete(k); }
  return u;
}
export async function space() { try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, free: Math.max(0, (e.quota || 0) - (e.usage || 0)) }; } catch { return null; } }
export const mb = n => n >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' GB' : n >= 1e6 ? Math.round(n / 1e6) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';

// ---------- Abrir áudio e vídeo ----------
export function mediaDuration(blob) {
  return new Promise(res => { const v = document.createElement('video'), u = URL.createObjectURL(blob), end = d => { clearTimeout(t); URL.revokeObjectURL(u); v.removeAttribute('src'); res(d); }; const t = setTimeout(() => end(0), 8000); v.preload = 'metadata'; v.onloadedmetadata = () => end(isFinite(v.duration) ? v.duration : 0); v.onerror = () => end(0); v.src = u; });
}
const toMono = b => { const n = b.length, o = new Float32Array(n); for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) o[i] += d[i] / b.numberOfChannels; } return o; };
// decodeAudioData com promessa e também no formato antigo (callback), que alguns iPhones ainda usam.
export async function decode(blob) {
  const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext, ctx = new AC(1, SR, SR);
  const buf = blob.arrayBuffer ? await blob.arrayBuffer() : await new Response(blob).arrayBuffer();
  const out = await new Promise((ok, no) => { try { const p = ctx.decodeAudioData(buf, ok, no); if (p?.then) p.then(ok, no); } catch (e) { no(e); } });
  return toMono(out);
}
// No iPhone o som só pode começar a partir de um toque: se o aparelho recusar, pede um toque e tenta de novo.
async function startByTouch(v, ctx) {
  const go = () => Promise.all([ctx.resume(), v.play()]);
  try { await Promise.race([go(), wait(4000).then(() => { throw new Error('tempo'); })]); if (ctx.state === 'running' && !v.paused) return; } catch {}
  let started = null;
  const ok = await modal({ title: 'Escutar o arquivo', html: '<p>O iPhone pede um toque para o app escutar o som deste arquivo. O som fica mudo; é só para separar a voz.</p>',
    actions: [{ label: 'Cancelar', value: false, kind: 'ghost' }, { label: 'Começar a escutar', kind: 'main', value: () => { started = go(); return true; } }] });
  if (!ok) throw new Error('A escuta foi cancelada.');
  await started;
}
// Vídeos longos ou que o navegador só sabe tocar: escuta o arquivo em tempo real, em silêncio, sem abrir tudo na memória.
export async function capture(blob, start, seconds, onProgress = () => {}) {
  const v = document.createElement('video'), u = URL.createObjectURL(blob), AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
  try {
    v.playsInline = true; v.preload = 'auto'; const src = ctx.createMediaElementSource(v), pr = ctx.createScriptProcessor(4096, 1, 1), mute = ctx.createGain(); mute.gain.value = 0;
    const chunks = []; let on = false; pr.onaudioprocess = e => { if (on) chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); }; src.connect(pr); pr.connect(mute).connect(ctx.destination); ctx.resume().catch(() => {}); // no iPhone só funciona com toque: ver startByTouch
    const ready = new Promise((ok, no) => { v.oncanplay = ok; v.onerror = () => no(new Error('Este aparelho não conseguiu abrir o arquivo.')); setTimeout(() => no(new Error('O arquivo demorou demais para abrir.')), 20000); });
    v.src = u; await ready; if (start) { const sk = new Promise(r => { v.onseeked = r; }); v.currentTime = start; await Promise.race([sk, wait(8000)]); }
    await startByTouch(v, ctx); on = true; const t0 = Date.now();
    while (!v.ended && v.currentTime < start + seconds && Date.now() - t0 < seconds * 1500 + 5000) { onProgress(Math.min(1, (v.currentTime - start) / seconds)); await wait(200); }
    on = false; v.pause(); const n = chunks.reduce((a, c) => a + c.length, 0), x = new Float32Array(n); let o = 0; for (const c of chunks) { x.set(c, o); o += c.length; }
    if (!n) throw new Error('Não encontrei som neste arquivo.');
    const off = new OfflineAudioContext(1, Math.ceil(n / ctx.sampleRate * SR), SR), b = off.createBuffer(1, n, ctx.sampleRate); b.copyToChannel(x, 0); const s = off.createBufferSource(); s.buffer = b; s.connect(off.destination); s.start(); return (await off.startRendering()).getChannelData(0);
  } finally { v.removeAttribute('src'); URL.revokeObjectURL(u); ctx.close().catch(() => {}); }
}

// ---------- Qualidade da gravação (medidas, não palpites) ----------
function fftMag(x, off, n = 1024) {
  const re = new Float32Array(n), im = new Float32Array(n); for (let i = 0; i < n; i++) re[i] = (x[off + i] || 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / n));
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + len / 2, tr = re[q] * c - im[q] * s, ti = re[q] * s + im[q] * c; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; } }
  const m = new Float32Array(n / 2); for (let i = 0; i < n / 2; i++) m[i] = re[i] * re[i] + im[i] * im[i]; return m;
}
const H = 1024;
export function levels(x) { const n = Math.floor(x.length / H), d = new Float32Array(n); for (let f = 0; f < n; f++) { let s = 0; for (let i = f * H; i < (f + 1) * H; i++) s += x[i] * x[i]; d[f] = 10 * Math.log10(s / H + 1e-10); } return d; }
export function analyse(x) {
  const db = levels(x), sec = x.length / SR; if (db.length < 20) return { sec, notes: [['ruim', 'Trecho curto demais.']], score: 0 };
  const ord = [...db].sort((a, b) => a - b), q = p => ord[Math.floor((ord.length - 1) * p)], low = q(.05), high = q(.9), snr = high - low; let clip = 0; for (const v of x) if (Math.abs(v) > .985) clip++; clip /= x.length;
  const avg = pick => { const fs = []; for (let f = 0; f < db.length; f++) if (pick(db[f])) fs.push(f); const step = Math.max(1, Math.floor(fs.length / 40)), m = new Float32Array(512); let c = 0; for (let k = 0; k < fs.length; k += step) { const g = fftMag(x, fs[k] * H); for (let i = 0; i < 512; i++) m[i] += g[i]; c++; } return c ? m.map(v => v / c) : m; };
  const bin = hz => Math.round(hz / SR * 1024), sum = (m, a, b) => { let s = 0; for (let i = bin(a); i < bin(b); i++) s += m[i]; return s; };
  const loud = avg(v => v > high - 8), quiet = avg(v => v < low + 4); let lg = 0, ar = 0, k = 0; for (let i = bin(120); i < bin(4000); i++) { lg += Math.log(quiet[i] + 1e-12); ar += quiet[i]; k++; } const flat = Math.exp(lg / k) / (ar / k + 1e-12), air = sum(loud, 3500, 11000) / (sum(loud, 80, 11000) + 1e-12);
  const notes = [];
  if (high < -60) notes.push(['ruim', 'Quase não há som neste trecho.']);
  else if (high < -36) notes.push(['aviso', 'O volume está baixo. Prefira um trecho com a pessoa mais perto do microfone.']);
  if (clip > .0005) notes.push(['aviso', 'O som está estourado em alguns pontos. Escolha um trecho mais suave.']);
  if (high >= -60 && low > -62) { if (snr < 14) notes.push(['ruim', flat < .12 ? 'Há um som contínuo ao fundo, que parece música ou zumbido. Isso atrapalha a voz nova.' : 'Há bastante ruído ao fundo.']); else if (snr < 24) notes.push(['aviso', flat < .12 ? 'Parece haver música ou zumbido baixo ao fundo.' : 'Há um pouco de ruído ao fundo.']); }
  if (high >= -60 && air < .0015) notes.push(['aviso', 'O som está abafado, como o de uma ligação telefônica.']);
  if (!notes.length) notes.push(['bom', 'Boa gravação.']);
  return { sec, snr: Math.round(snr), clip, flat: +flat.toFixed(3), notes, score: Math.max(0, Math.min(100, Math.round(snr * 2.2 - (clip > .0005 ? 20 : 0) - (air < .0015 ? 10 : 0) - (high < -36 ? 15 : 0)))) };
}
// Sugere o melhor trecho: fala contínua, poucas pausas longas, sem estouro.
export function suggest(x, want = 10) {
  const db = levels(x), n = db.length, w = Math.min(n, Math.round(want * SR / H)); if (n * H / SR <= want + .5) return [0, x.length / SR];
  const ord = [...db].sort((a, b) => a - b), th = (ord[Math.floor(n * .1)] + ord[Math.floor(n * .9)]) / 2; let best = -1e9, at = 0;
  for (let f = 0; f + w <= n; f += 6) { let sp = 0, gap = 0, big = 0; for (let k = f; k < f + w; k++) { if (db[k] > th) { sp++; gap = 0; } else big = Math.max(big, ++gap); } const r = sp / w, s = -Math.abs(r - .8) * 100 - Math.max(0, big - 18) + (db[f] < th ? 6 : 0) + (db[f + w - 1] < th ? 6 : 0); if (s > best) { best = s; at = f; } }
  return [at * H / SR, Math.min(x.length / SR, (at + w) * H / SR)];
}
// Junta os trechos escolhidos: tira o ronco grave, iguala o volume e deixa um respiro entre eles.
export function buildSample(clips) {
  const gap = Math.round(SR * .3), outs = clips.map(({ x, a, b }) => { const y = x.slice(Math.floor(a * SR), Math.floor(b * SR)); const k = Math.exp(-2 * Math.PI * 70 / SR); let l = 0; for (let i = 0; i < y.length; i++) { l = (1 - k) * y[i] + k * l; y[i] -= l; } const d = [...levels(y)].sort((p, q) => p - q), hi = d[Math.floor(d.length * .9)] ?? -20; let pk = 1e-6; for (const v of y) pk = Math.max(pk, Math.abs(v)); const g = Math.min(.92 / pk, 10 ** ((-17 - hi) / 20)), fd = Math.min(480, y.length >> 2); for (let i = 0; i < y.length; i++) y[i] *= g * Math.min(1, i / fd, (y.length - 1 - i) / fd); return y; });
  const o = new Float32Array(outs.reduce((s, y) => s + y.length, 0) + gap * Math.max(0, outs.length - 1)); let p = 0; for (const y of outs) { o.set(y, p); p += y.length + gap; } return o;
}
export function wav(x, sr = SR) {
  const b = new DataView(new ArrayBuffer(44 + x.length * 2)), w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true); return new Blob([b], { type: 'audio/wav' });
}
// O Claude não deixa salvar .wav; o próprio navegador converte a amostra em .m4a (leva a duração dela).
export async function toM4a(x, onProgress = () => {}) {
  const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'].find(t => window.MediaRecorder?.isTypeSupported?.(t)); if (!type) return null;
  const ctx = new (window.AudioContext || window.webkitAudioContext)(); try {
    await ctx.resume(); const b = ctx.createBuffer(1, x.length, SR); b.copyToChannel(x, 0); const s = ctx.createBufferSource(), d = ctx.createMediaStreamDestination(); s.buffer = b; s.connect(d); const r = new MediaRecorder(d.stream, { mimeType: type, audioBitsPerSecond: 160000 }), parts = []; r.ondataavailable = e => e.data.size && parts.push(e.data);
    const done = new Promise((ok, no) => { r.onstop = ok; r.onerror = no; }); r.start(); s.start(); const t0 = Date.now(), dur = x.length / SR; while (Date.now() - t0 < dur * 1000 + 250) { onProgress(Math.min(1, (Date.now() - t0) / 1000 / dur)); await wait(150); } r.stop(); await done; return new Blob(parts, { type: 'audio/mp4' });
  } catch { return null; } finally { ctx.close().catch(() => {}); }
}

// ---------- ZIP simples (sem compressão) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
export async function zip(files) { // [{name, blob}]
  const out = [], dir = []; let off = 0; const enc = new TextEncoder();
  for (const { name, blob } of files) {
    const u = new Uint8Array(await blob.arrayBuffer()), nm = enc.encode(name); let c = ~0; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); c = ~c >>> 0;
    const head = (sig, extra) => { const h = new DataView(new ArrayBuffer(extra ? 46 : 30)); let o = 0; const w2 = v => { h.setUint16(o, v, true); o += 2; }, w4 = v => { h.setUint32(o, v, true); o += 4; }; w4(sig); if (extra) w2(20); w2(20); w2(0x800); w2(0); w2(0); w2(0x21); w4(c); w4(u.length); w4(u.length); w2(nm.length); w2(0); if (extra) { w2(0); w2(0); w2(0); w4(0); w4(off); } return h; };
    out.push(head(0x04034b50), nm, blob); dir.push(head(0x02014b50, true), nm); off += 30 + nm.length + u.length; if (off > 3.8e9) throw new Error('A biblioteca passou do tamanho que cabe em um arquivo. Exporte sem as gravações originais.');
  }
  const size = dir.reduce((s, d) => s + (d.byteLength ?? d.length), 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...out, ...dir, e], { type: 'application/zip' });
}
export async function unzip(file) { // lê só o índice; cada arquivo vira um pedaço do original
  const tail = new DataView(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer()); let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('Este arquivo não é uma biblioteca de vozes.');
  const n = tail.getUint16(e + 10, true), start = tail.getUint32(e + 16, true), dir = new DataView(await file.slice(start, start + tail.getUint32(e + 12, true)).arrayBuffer()), m = new Map(); let p = 0;
  for (let i = 0; i < n; i++) { const meth = dir.getUint16(p + 10, true), size = dir.getUint32(p + 24, true), nl = dir.getUint16(p + 28, true), xl = dir.getUint16(p + 30, true), cl = dir.getUint16(p + 32, true), off = dir.getUint32(p + 42, true), name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nl)); if (meth !== 0) throw new Error('Este ZIP foi recompactado. Use o arquivo original exportado pelo app.'); const lh = new DataView(await file.slice(off, off + 30).arrayBuffer()), at = off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true); m.set(name, file.slice(at, at + size)); p += 46 + nl + xl + cl; }
  return m;
}

// ---------- Narrações: dividir o texto em trechos que cabem no gerador ----------
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const span = segs => hash(segs.map(s => s.text).join(' ').replace(/\s+/g, ''));
// Cada trecho aponta para (parágrafo, frase) do texto original e guarda uma impressão digital dele.
export function splitParts(paragraphs, from = 0, to = paragraphs.length) {
  const segs = segment(paragraphs.slice(from, to), 140, from), parts = []; let cur = [], n = 0, kp = -1, k = 0;
  for (const s of segs) { if (s.p !== kp) { kp = s.p; k = 0; } s.k = k++; }
  const push = () => { while (cur.length && !cur[0].text) cur.shift(); if (cur.some(s => s.text)) { const a = cur[0], b = cur[cur.length - 1]; parts.push({ p: a.p, k: a.k, p2: b.p, k2: b.k, h: span(cur), chars: cur.reduce((t, s) => t + s.text.length, 0), text: partText(cur) }); } cur = []; n = 0; };
  for (const s of segs) {
    const len = s.text.length + 14;
    if (n + len > MAXCHARS) { // recua até o último fim de parágrafo ou de frase
      let c = -1; for (let i = cur.length - 1; i > cur.length * .5; i--) if (cur[i].p !== s.p && (i === cur.length - 1 || cur[i + 1].p !== cur[i].p)) { c = i; break; } if (c < 0) for (let i = cur.length - 1; i > 0; i--) if (/[.!?…]["”»)]*$/.test(cur[i].text)) { c = i; break; }
      const rest = c >= 0 ? cur.slice(c + 1) : []; if (c >= 0) cur = cur.slice(0, c + 1); push(); cur = rest; n = rest.reduce((t, r) => t + r.text.length + 14, 0);
    }
    cur.push(s); n += len;
  }
  push(); return parts;
}
function partText(segs) { let o = '', p = segs[0].p; for (const s of segs) { if (s.p !== p) { o = o.trimEnd() + '\n\n'; p = s.p; } o += s.pause ? `[pause ${Math.min(10, Math.max(1, Math.round(s.pause / 1000)))}s] ` : s.text.replace(/[*_#~`|<>]/g, '') + ' '; } return o.trim(); }
export const narrationsOf = (voiceId, contentId) => S.list('narrations').filter(n => (!voiceId || n.voiceId === voiceId) && (!contentId || n.contentId === contentId));
export const doneParts = n => n.parts.filter(p => p.audio).length;
export const ready = v => !!v.demo;
export const saveNarr = n => { const c = { ...n, parts: n.parts.map(({ text, ...p }) => p) }; return S.put('narrations', c); };
// Fala costuma ter de 9 a 22 letras por segundo: fora disso, o áudio talvez seja de outro trecho.
export const oddLength = (chars, dur) => dur > 0 && (chars / dur < 6 || chars / dur > 28);
export async function attach(n, i, file) {
  const dur = await mediaDuration(file); if (!dur) throw new Error(`Este aparelho não conseguiu abrir "${file.name}".`);
  const old = n.parts[i].audio, ref = await keepBlob(new Blob([file], { type: typeOf(file) || (/\.wav$/i.test(file.name) ? 'audio/wav' : 'audio/mpeg') })), cur = S.get('narrations', n.id); if (!cur) return null;
  const parts = cur.parts.map((p, k) => k === i ? { ...p, audio: { ref, dur, name: file.name } } : p), nn = { ...cur, parts }; await saveNarr(nn); if (old) await dropBlob(old.ref); return { n: nn, odd: oddLength(n.parts[i].chars, dur) };
}
export async function deleteNarr(n) { for (const p of n.parts) if (p.audio) await dropBlob(p.audio.ref); await S.del('narrations', n.id); }
export async function deleteVoice(v) { for (const n of narrationsOf(v.id)) await deleteNarr(n); for (const f of v.files || []) await dropBlob(f.ref); await dropBlob(v.sample?.ref); await dropBlob(v.demo?.ref); if (v.photo) await P.deleteBlob(v.photo); await S.del('voices', v.id); }
// Junta a narração em um arquivo: MP3 com MP3 sem perda; outros formatos viram WAV.
export async function joinAudio(n) {
  const bs = []; for (const p of n.parts) if (p.audio) { const b = await loadBlob(p.audio.ref); if (!b) throw new Error('Parte do áudio não está neste aparelho.'); bs.push(b); } if (!bs.length) throw new Error('Ainda não há áudio para exportar.');
  const isMp3 = async b => { const u = new Uint8Array(await b.slice(0, 3).arrayBuffer()); return (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) || (u[0] === 0xff && (u[1] & 0xe6) === 0xe2); };
  if ((await Promise.all(bs.map(isMp3))).every(Boolean)) { const out = []; for (const b of bs) { const h = new Uint8Array(await b.slice(0, 10).arrayBuffer()), id3 = h[0] === 0x49; out.push(b.slice(id3 ? 10 + (h[6] << 21 | h[7] << 14 | h[8] << 7 | h[9]) : 0)); } return { blob: new Blob(out, { type: 'audio/mpeg' }), ext: 'mp3' }; }
  const out = [new Uint8Array(44)]; let total = 0; for (const b of bs) { const x = await decode(b), g = new Int16Array(x.length + SR * .5); for (let i = 0; i < x.length; i++) g[i] = Math.max(-1, Math.min(1, x[i])) * 32767; out.push(g); total += g.length; }
  const h = new DataView(await wav(new Float32Array(0)).arrayBuffer()); h.setUint32(4, 36 + total * 2, true); h.setUint32(40, total * 2, true); out[0] = h; return { blob: new Blob(out, { type: 'audio/wav' }), ext: 'wav' };
}

// ---------- Exportar e restaurar a biblioteca ----------
export async function exportLibrary(withOriginals) {
  const files = [], voices = S.list('voices'), narrations = S.list('narrations'); let missing = 0;
  const add = async ref => { if (!ref || files.some(f => f.name === 'audio/' + ref.id)) return; const b = await loadBlob(ref); if (b) files.push({ name: 'audio/' + ref.id, blob: b }); else missing++; };
  const photos = {}; for (const v of voices) { await add(v.sample?.ref); await add(v.demo?.ref); if (withOriginals) for (const f of v.files || []) await add(f.ref); if (v.photo) try { const u = await P.blobURL(v.photo), b = await (await fetch(u)).blob(); photos[v.id] = b.type; files.push({ name: 'foto/' + v.id, blob: b }); } catch {} }
  for (const n of narrations) for (const p of n.parts) if (p.audio) await add(p.audio.ref);
  files.unshift({ name: 'vozes.json', blob: new Blob([JSON.stringify({ app: 'my-little-moon-vozes', formato: 1, em: new Date().toISOString(), voices, narrations, photos })]) }); return { blob: await zip(files), missing };
}
export async function importLibrary(file) {
  const m = await unzip(file), j = m.get('vozes.json') && JSON.parse(await m.get('vozes.json').text()); if (j?.app !== 'my-little-moon-vozes') throw new Error('Este arquivo não é uma biblioteca de vozes do My Little Moon.');
  const put = async ref => { const b = ref && m.get('audio/' + ref.id); if (b) await putBlob(ref.id, new Blob([b], { type: ref.type || '' })); };
  for (const v of j.voices) { await put(v.sample?.ref); await put(v.demo?.ref); for (const f of v.files || []) await put(f.ref); const ph = m.get('foto/' + v.id), had = S.get('voices', v.id)?.photo; if (ph && !had) v.photo = await P.saveBlob(new Blob([await ph.arrayBuffer()], { type: j.photos?.[v.id] || 'image/jpeg' })); else if (had) v.photo = had; await S.put('voices', v); }
  for (const n of j.narrations) { for (const p of n.parts) await put(p.audio?.ref); await S.put('narrations', n); } return { voices: j.voices.length, narrations: j.narrations.length };
}

// ---------- Ligação com o narrador ----------
const rec = recorded; rec.el = new Audio(); rec.el.preload = 'auto';
rec.voices = () => S.ready ? S.list('voices').filter(ready).map(v => ({ id: 'minha:' + v.id, name: v.name, mine: true })) : [];
// Trecho gravado que cobre a frase atual. A impressão digital garante que o áudio é deste texto.
rec.find = (voice, nar, i) => {
  if (nar.meta?.posOffset || !nar.meta?.id) return null; const s = nar.segs[i]; let a = i; while (nar.segs[a - 1]?.p === s.p) a--; const k = i - a, le = (p, q, r, t) => p < r || p === r && q <= t;
  for (const n of narrationsOf(voice.slice(6), nar.meta.id)) for (let x = 0; x < n.parts.length; x++) {
    const p = n.parts[x]; if (!p.audio || !le(p.p, p.k, s.p, k) || !le(s.p, k, p.p2, p.k2)) continue;
    const at = (pp, kk) => nar.segs.findIndex(z => z.p === pp) + kk, from = at(p.p, p.k), to = at(p.p2, p.k2); if (span(nar.segs.slice(from, to + 1)) !== p.h) continue;
    return { key: n.id + ':' + x, from, to, dur: p.audio.dur, ref: p.audio.ref, next: n.parts[x + 1]?.audio?.ref };
  }
  return null;
};
rec.url = async p => { const u = await urlOf(p.ref); if (p.next) urlOf(p.next); return u; };
rec.demo = async id => { const v = S.get('voices', id.slice(6)); return v?.demo ? urlOf(v.demo.ref) : null; };
// No iPhone o tocador precisa ser liberado por um toque. Só faz isso se existir narração guardada.
const prime = () => { if (!S.ready || !S.list('narrations').some(doneParts)) return; document.removeEventListener('touchend', prime, true); document.removeEventListener('click', prime, true); if (!rec.el.paused || N.speaking) return; const u = URL.createObjectURL(wav(new Float32Array(240))); rec.el.src = u; rec.el.play().catch(() => {}); };
document.addEventListener('touchend', prime, true); document.addEventListener('click', prime, true);
