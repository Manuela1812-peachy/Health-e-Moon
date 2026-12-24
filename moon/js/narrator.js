// Motor de narração do My Little Moon (v3).
// Usa as vozes nativas do aparelho pela Web Speech API (SpeechSynthesis): gratuito, sem chave e
// sem enviar o texto a serviço nenhum quando a voz é local. A voz do Claude continua como opção
// extra quando o app está aberto no Claude. Nenhuma voz é inventada: a lista vem do aparelho.
//
// Decisões para funcionar bem em navegadores diferentes:
//  - o texto é falado em trechos curtos (algumas vozes cortam falas com mais de ~14 segundos);
//  - "pausar" cancela a fala e guarda a palavra; "continuar" recomeça dali (o pause() nativo falha
//    em vários aparelhos);
//  - um vigia percebe quando o navegador esquece de avisar que a fala terminou;
//  - se uma voz on-line falhar sem internet, o app troca para uma voz local do mesmo idioma.
import { P } from './platform.js';
import { A } from './audio.js';

export const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
export const nativeSupported = () => !!synth && 'SpeechSynthesisUtterance' in window;

// ---------- Vozes ----------
export const CLAUDE_VOICES = [
  { id: 'claude:minha', name: 'A mesma voz que lê para você no Claude' },
  { id: 'claude:airy', name: 'Airy' }, { id: 'claude:buttery', name: 'Buttery' },
  { id: 'claude:glassy', name: 'Glassy' }, { id: 'claude:rounded', name: 'Rounded' },
];
// Vozes criadas por ela (voicelab.js preenche): áudio já gerado, ligado a trechos do texto.
export const recorded = { el: null, voices: () => [], find: () => null, url: async () => null, demo: async () => null };
export const isMine = id => String(id).startsWith('minha:');
const BETTER = /(premium|enhanced|aprimorad|melhorad|natural|neural)/i;
const SIMPLE = /eloquence|espeak|^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley|vov[óô])(?![a-z])/i;
// O navegador não informa o gênero da voz. Só é mostrado quando o próprio nome diz ("Female") ou
// quando é um nome conhecido; nos outros casos aparece "não informado".
const FEM = /\b(luciana|fernanda|joana|catarina|maria|francisca|thalita|heloisa|h[ée]lia|raquel|let[íi]cia|brenda|elza|giovanna|leila|manuela|yara|vit[óo]ria|camila|samantha|zira|m[óo]nica|paulina|karen|moira|tessa|victoria|allison|ava|susan|zoe|aria|jenny|sabina|helena|laura|am[ée]lie|audrey|anna|alice|flo|sandy|shelley|grandma|vov[óo])(?![a-zô])/i;
const MASC = /\b(felipe|daniel|ant[ôóo]nio|joaquim|duarte|f[áa]bio|donato|humberto|j[úu]lio|nicolau|val[ée]rio|david|mark|george|jorge|juan|diego|thomas|alex|fred|tom|guy|rishi|eddy|reed|rocko|grandpa|vovô)(?![a-z])/i;
function genderOf(v) {
  const s = v.name + ' ' + v.voiceURI;
  if (/(^|[^a-z])female|feminin|#female/i.test(s)) return 'feminina';
  if (/(^|[^a-z])male|masculin|#male/i.test(s)) return 'masculina';
  if (FEM.test(v.name)) return 'feminina'; if (MASC.test(v.name)) return 'masculina';
  return '';
}
const langTag = l => String(l || '').replace('_', '-');
let names; try { names = new Intl.DisplayNames(['pt-BR'], { type: 'language' }); } catch {}
export const langName = l => { try { const n = names.of(langTag(l)); return n[0].toUpperCase() + n.slice(1); } catch { return langTag(l) || 'Idioma não informado'; } };

function describe(v) {
  const lang = langTag(v.lang);
  return { id: 'system:' + v.voiceURI, name: v.name, lang, base: lang.slice(0, 2).toLowerCase(), local: v.localService !== false, gender: genderOf(v),
    quality: BETTER.test(v.name + ' ' + v.voiceURI) ? 'aprimorada' : SIMPLE.test(v.name) || SIMPLE.test(v.voiceURI) ? 'simples' : 'padrão', v };
}
// Ordem: português do Brasil, vozes locais, qualidade.
const score = x => (/^pt-br/i.test(x.lang) ? 100 : x.base === 'pt' ? 60 : 0) + (x.local ? 20 : 0) + ({ aprimorada: 10, padrão: 5, simples: 0 })[x.quality] + (x.v.default ? 1 : 0);
export function systemVoices() {
  if (!nativeSupported()) return [];
  const seen = new Set();
  return synth.getVoices().map(describe).filter(x => { const k = x.id + '|' + x.lang; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
export const claudeVoiceAvailable = () => !!P.caps.tts;
export const allVoices = () => [...recorded.voices(), ...systemVoices(), ...(claudeVoiceAvailable() ? CLAUDE_VOICES : [])];
export const isClaude = id => String(id).startsWith('claude:');
export const findVoice = id => allVoices().find(v => v.id === id) || null;
// Melhor voz automática: a primeira em português. '' = deixar o sistema escolher para pt-BR.
export function autoVoice() { return systemVoices().find(x => x.base === 'pt')?.id || ''; }
export function voiceName(id) {
  const v = findVoice(id);
  if (!v) return nativeSupported() ? 'Voz padrão do aparelho' : 'Nenhuma voz disponível';
  return isClaude(id) ? 'Claude: ' + v.name : isMine(id) ? v.name + ' (minha voz)' : `${v.name} (${v.lang})`;
}

export const ACTIVITIES = [['historia', 'Histórias para dormir'], ['livros', 'Meus livros'], ['aprender', 'Aprender enquanto descanso'], ['companhia', 'Companhia e gatinha']];
const cfg = { main: '', activity: {} };
// Voz pedida -> voz que existe agora. Se a escolhida não existir neste aparelho, usa a automática.
export function resolveVoice(id, activity) {
  for (const c of [id, cfg.activity[activity], cfg.main]) {
    if (!c) continue;
    if (isMine(c) ? recorded.voices().some(x => x.id === c) : isClaude(c) ? claudeVoiceAvailable() : systemVoices().some(x => x.id === c)) return c;
  }
  if (!nativeSupported() && claudeVoiceAvailable()) return 'claude:minha';
  return autoVoice();
}

// Quem fala quando não há áudio gerado: a voz principal, se for do aparelho, ou a automática.
export const spokenVoice = id => !isMine(id) ? id : systemVoices().some(x => x.id === cfg.main) ? cfg.main : autoVoice();

// A lista pode chegar depois (Chrome) ou mudar sem aviso (Safari): ouvimos o evento e também conferimos.
let signature = null;
function checkVoices() {
  if (!nativeSupported()) return;
  const now = systemVoices(), sig = now.map(x => x.id).join('\n');
  if (sig === signature) return;
  const before = signature === null || signature === '' ? null : new Set(signature.split('\n'));
  signature = sig;
  document.dispatchEvent(new CustomEvent('voices', { detail: { added: before ? now.filter(x => !before.has(x.id)) : [] } }));
}
if (nativeSupported()) {
  checkVoices();
  if (synth.addEventListener) synth.addEventListener('voiceschanged', checkVoices); else synth.onvoiceschanged = checkVoices;
  let n = 0; const iv = setInterval(() => { checkVoices(); if (++n > 20) clearInterval(iv); }, 500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(checkVoices, 400); });
  // O iPhone só libera a voz depois de um toque: o primeiro toque fala um "nada" silencioso.
  const unlock = () => { ['touchend', 'click', 'keydown'].forEach(t => document.removeEventListener(t, unlock, true)); if (synth.speaking || synth.pending) return; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch {} };
  ['touchend', 'click', 'keydown'].forEach(t => document.addEventListener(t, unlock, true));
}
export { checkVoices };

// ---------- Predefinições ----------
export const NARR_MODES = {
  sono: { name: 'Modo sono', hint: 'Lenta, suave e com pausas maiores.', rate: .75, pitch: .92, pauseMs: 2200, chapterPauseMs: 7000 },
  historia: { name: 'Modo história', hint: 'Confortável, com ritmo natural.', rate: .95, pitch: 1, pauseMs: 1000, chapterPauseMs: 3500 },
  aprendizado: { name: 'Modo aprendizado', hint: 'Clara, com tempo para compreender.', rate: .88, pitch: 1, pauseMs: 1500, chapterPauseMs: 4000 },
  pessoal: { name: 'Modo personalizado', hint: 'Você controla cada ajuste.' },
};
export function narrationValues(st) {
  const m = NARR_MODES[st.narrMode] || NARR_MODES.historia;
  return m.rate ? { rate: m.rate, pitch: m.pitch, pauseMs: m.pauseMs, chapterPauseMs: m.chapterPauseMs }
    : { rate: st.rate, pitch: st.pitch, pauseMs: st.pauseMs, chapterPauseMs: st.chapterPauseMs };
}

// ---------- Texto ----------
// Pausas programadas dentro do texto: [pausa] (5 s) ou [pausa 20] (segundos).
const PAUSE = /\[pausa(?:\s+(\d{1,3})\s*s?)?\]/gi;
export const displayText = p => p.replace(PAUSE, '').trim() || '· · ·';
const speakable = t => t.replace(/[*_#~`|<>\[\]]/g, ' '); // mesmo comprimento, para a posição da palavra continuar certa

export function segment(paragraphs, max = 140, base = 0) {
  const out = [];
  const words = (s, p) => { let cur = ''; for (const w of s.split(/(?<=\s)/)) { if ((cur + w).length > max && cur) { out.push({ text: cur.trim(), p }); cur = ''; } cur += w; } return cur; };
  const phrase = (para, p) => {
    if (!/[\p{L}\p{N}]/u.test(para)) { if (para.trim()) out.push({ text: '', pause: 1500, p }); return; } // "***" vira silêncio
    let cur = '';
    const push = () => { if (cur.trim()) out.push({ text: cur.trim(), p }); cur = ''; };
    for (const s of para.match(/[^.!?…]+[.!?…]+["”»)]*\s*|[^.!?…]+$|[.!?…]+\s*/g) || [para]) {
      if ((cur + s).length > max) push();
      if (s.length <= max) { cur += s; continue; }
      for (const x of s.split(/(?<=[,;:—])\s+/)) {
        if ((cur + x).length > max) push();
        cur = x.length > max ? words(x + ' ', p) : cur + x + ' ';
      }
    }
    push();
  };
  paragraphs.forEach((para, i) => {
    const p = base + i; let last = 0;
    for (const m of para.matchAll(PAUSE)) { phrase(para.slice(last, m.index), p); out.push({ text: '', pause: Math.min(120, Number(m[1] || 5)) * 1000, p }); last = m.index + m[0].length; }
    phrase(para.slice(last), p);
  });
  return out;
}

// ---------- Capítulos ----------
const NUM = '(?:\\d{1,3}|[ivxlc]{1,7}|um|dois|tr[êe]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|catorze|quatorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|sext[oa]|s[ée]tim[oa]|oitav[oa]|non[oa]|d[ée]cim[oa]|final|[úu]ltim[oa])';
const HEAD = new RegExp(`^(?:(?:cap[íi]tulo|cap\\.|chapter|parte|ato|livro)\\s+${NUM}(?![\\p{L}\\p{N}])|(?:pr[óo]logo|ep[íi]logo|interl[úu]dio|pref[áa]cio|introdu[çc][ãa]o|agradecimentos|prologue|epilogue)\\s*(?:$|[:–—-]))`, 'iu');
const BARE = /^(?:\d{1,3}\s*[.)]?|[IVXLC]{1,7}\.?)$/; // só um número ou algarismo romano
const isHead = s => { const t = s.replace(/^[#*\s]+|[*\s]+$/g, ''); return t.length > 0 && t.length <= 90 && HEAD.test(t) && !(t.length > 45 && /[.!?…]$/.test(t)); };
export function detectChapters(paras) {
  let heads = paras.map((t, p) => isHead(t) ? p : -1).filter(p => p >= 0);
  // Números sozinhos só valem como capítulo se não houver títulos escritos e se não parecerem números de página.
  if (!heads.length) { const b = paras.map((t, p) => BARE.test(t.trim()) ? p : -1).filter(p => p >= 0); if (b.length > 1 && b.length <= 80 && paras.length / b.length > 12) heads = b; }
  // Sumário no começo: títulos grudados que se repetem depois não são capítulos.
  const key = p => paras[p].toLowerCase().replace(/[\s.\d]+$/, m => m.replace(/[\s.]+/g, '')).trim();
  heads = heads.filter((p, i) => !(heads[i + 1] - p <= 1 && heads.slice(i + 1).some(q => key(q) === key(p))));
  const out = heads.map(p => {
    let title = paras[p].replace(/^[#*\s]+|[*\s]+$/g, ''); const next = paras[p + 1];
    if (next && title.length < 24 && next.length <= 60 && !/[.!?…:,;]$/.test(next) && !/^[—–-]/.test(next) && !isHead(next)) title += ' · ' + next;
    return { p, title };
  });
  if (!out.length) return [{ p: 0, title: '' }];
  if (out[0].p > 0) out.unshift({ p: 0, title: 'Abertura' });
  return out;
}

// ---------- Fala nativa ----------
let keep = null, lastCancel = 0; // "keep" evita que o navegador descarte a fala no meio
function cancelNative() { if (!synth) return; try { if (synth.speaking || synth.pending) { lastCancel = Date.now(); synth.cancel(); } } catch {} }
const fail = (code, message) => Object.assign(new Error(message || code), { code });
function speakNative(voiceId, text, ctl) {
  return new Promise((resolve, reject) => {
    const u = new SpeechSynthesisUtterance(speakable(text)); keep = u;
    const x = systemVoices().find(k => k.id === voiceId);
    if (x) { u.voice = x.v; u.lang = x.lang; } else u.lang = 'pt-BR';
    u.rate = Math.min(2, Math.max(.4, ctl.rate)); u.pitch = Math.min(2, Math.max(0, ctl.pitch ?? 1)); u.volume = Math.min(1, Math.max(0, ctl.volume()));
    let started = 0, quiet = 0, iv, over = false; const t0 = Date.now(), est = text.length / (8 * u.rate) * 1000;
    const end = (f, v) => { if (over) return; over = true; clearInterval(iv); u.onstart = u.onend = u.onerror = u.onboundary = null; f(v); };
    u.onstart = () => { started = Date.now(); ctl.onStart?.(); };
    u.onboundary = e => { if (ctl.isCurrent() && (!e.name || e.name === 'word')) ctl.onBoundary?.(e.charIndex); };
    u.onend = () => end(resolve, { ms: started ? Date.now() - started : 0 });
    u.onerror = e => ctl.isCurrent() ? end(reject, fail(e.error || 'synthesis-failed')) : end(resolve, { ms: 0 });
    const go = () => {
      if (over) return; if (!ctl.isCurrent()) return end(resolve, { ms: 0 });
      try { synth.speak(u); } catch { return end(reject, fail('synthesis-failed')); }
      iv = setInterval(() => {
        if (!ctl.isCurrent()) return end(resolve, { ms: 0 });
        if (synth.paused) { try { synth.resume(); } catch {} }
        if (!synth.speaking && !synth.pending) { if (++quiet >= 3) started ? end(resolve, { ms: 0 }) : end(reject, fail('no-start')); return; }
        quiet = 0; if (document.hidden) return;
        const since = Date.now() - (started || t0);
        if (!started && since > 12000) { cancelNative(); end(reject, fail('no-start')); }
        else if (started && since > est * 3 + 15000) { cancelNative(); end(reject, fail('stalled')); }
      }, 700);
    };
    // Sem espera quando nada foi cancelado (o iPhone exige falar dentro do toque).
    const gap = 90 - (Date.now() - lastCancel); if (gap > 0) setTimeout(go, gap); else go();
  });
}
function speakWith(id, text, ctl) {
  if (isClaude(id)) {
    const voice = id === 'claude:minha' ? undefined : id.slice(7); // sem voz escolhida, o Claude usa a voz da própria usuária
    ctl.onStart?.();
    return P.caps.tts.speak(text, { ...(voice ? { voice } : {}), rate: Math.min(1.5, Math.max(.7, ctl.rate)), language: 'pt-BR' }).then(() => ({ ms: 0 }));
  }
  if (!nativeSupported()) return Promise.reject(fail('unsupported'));
  return speakNative(id, text, ctl);
}
const ERR = {
  'not-allowed': 'O aparelho pede um toque para começar a falar. Toque em reproduzir.',
  network: 'Esta voz precisa de internet. Escolha uma voz marcada como "funciona offline".',
  interrupted: 'O aparelho interrompeu a voz (uma ligação, outro app ou a tela bloqueada). Toque em reproduzir para continuar da mesma palavra.',
  'no-start': 'A voz não começou a falar. Tente de novo ou escolha outra voz na Central de vozes.',
  stalled: 'A voz travou no meio da frase. Toque em reproduzir para continuar.',
  unsupported: 'Este navegador não oferece vozes do aparelho. O texto continua na tela.',
  not_granted: 'A voz do Claude está desligada nesta página. Escolha uma voz do aparelho.',
};
export const errorText = e => e?.code === 'demo' ? e.message : ERR[e?.code] || ERR[e?.message] || 'A voz falhou (' + (e?.code || e?.message || 'erro') + '). Tente de novo ou escolha outra voz.';

// ---------- Velocidade real da voz (para estimar o tempo restante) ----------
const cpsKey = id => 'mlm.cps.' + (id || 'auto');
const getCps = id => { try { return Number(localStorage.getItem(cpsKey(id))) || 14; } catch { return 14; } };

class Narrator {
  constructor() {
    Object.assign(this, { segs: [], cum: [0], paragraphs: [], chapters: [{ p: 0, title: '' }], i: 0, charIn: 0, state: 'idle', gen: 0,
      rate: .95, pitch: 1, pauseMs: 1000, chapterPauseMs: 3500, schedEvery: 0, schedSecs: 20, rateFactor: 1, pauseFactor: 1, preset: 'historia',
      volume: 1, muted: false, voice: '', activity: 'historia', listeners: new Set(), complete: true, meta: null, fadeEnd: 0, fadeLen: 0,
      loop: false, sleepAtChapter: null, resting: false, spokenMs: 0, ref: {}, hasBoundary: false });
  }
  on(f) { this.listeners.add(f); return () => this.listeners.delete(f); }
  emit(type = 'state', data) { this.listeners.forEach(f => { try { f(type, data); } catch (e) { console.error(e); } }); }
  get cur() { return this.segs[Math.min(this.i, this.segs.length - 1)]; }
  get paragraph() { return this.cur?.p ?? 0; }
  get segInParagraph() { const p = this.paragraph; let k = Math.min(this.i, this.segs.length - 1), n = 0; while (this.segs[k - 1]?.p === p) { k--; n++; } return n; }
  get active() { return this.state === 'playing' || this.state === 'waiting' || this.state === 'paused'; }
  get speaking() { return this.state === 'playing' || this.state === 'waiting'; }
  chapterOf(p) { let c = 0; for (let k = 0; k < this.chapters.length && this.chapters[k].p <= p; k++) c = k; return c; }
  get chapter() { return this.chapterOf(this.paragraph); }

  // Ajustes salvos -> motor. Chamado na abertura e sempre que algo muda.
  configure(st) {
    cfg.main = st.narrator || ''; cfg.activity = st.activityVoices || {};
    const v = narrationValues(st); this.preset = st.narrMode || 'historia';
    const changed = v.rate !== this.rate || v.pitch !== this.pitch;
    Object.assign(this, v, { schedEvery: Number(st.schedEvery) || 0, schedSecs: Number(st.schedSecs) || 20 });
    if (changed) this.retune(); this.emit('config');
  }
  load({ meta = {}, paragraphs = [], chapters, startParagraph = 0, startSeg = 0, complete = true, voice = '', activity = 'historia', rateFactor = 1, pauseFactor = 1, loop }) {
    this.stop(true);
    if (loop !== undefined) this.loop = loop;
    Object.assign(this, { meta, activity, voice, complete, rateFactor, pauseFactor, paragraphs: paragraphs.slice(), segs: segment(paragraphs), spokenMs: 0, sleepAtChapter: null });
    this.chapters = chapters?.length ? chapters : [{ p: 0, title: '' }];
    this.recount(); this.place(startParagraph, startSeg); this.recAt = null; this.told = '';
    this.state = 'idle'; this.emit(); this.emit('text');
  }
  recount() { this.cum = [0]; for (const s of this.segs) this.cum.push(this.cum[this.cum.length - 1] + s.text.length); }
  place(p, seg = 0) { let i = this.segs.findIndex(s => s.p >= p); if (i < 0) i = this.segs.length; else if (seg && this.segs[i + seg]?.p === this.segs[i].p) i += seg; this.i = i; this.charIn = 0; }
  append(paragraphs, complete = false) {
    const base = this.paragraphs.length; this.paragraphs.push(...paragraphs);
    this.segs.push(...segment(paragraphs, 140, base)); this.recount();
    this.complete = complete; this._more?.(); this.emit('text');
  }
  finish() { this.complete = true; this._more?.(); this.emit(); }
  resolveVoice() { return resolveVoice(this.voice, this.activity); }
  // No modo sono o ritmo já é lento: o ajuste extra de cada tipo de história não se soma.
  effRate() { return this.rate * (this.preset === 'sono' ? 1 : this.rateFactor); }
  effPause() { return this.pauseMs * (this.preset === 'sono' ? 1 : this.pauseFactor); }

  // ---------- Progresso real e tempo restante ----------
  charPos() { return (this.cum[Math.min(this.i, this.segs.length)] || 0) + (this.i < this.segs.length ? this.charIn : 0); }
  progress() { const t = this.cum[this.cum.length - 1]; return !t ? 0 : this.state === 'ended' ? 1 : Math.min(1, this.charPos() / t); }
  secondsUntil(p) { // do ponto atual até o parágrafo p (ou o fim)
    let e = p === undefined ? this.segs.length : this.segs.findIndex(s => s.p >= p); if (e < 0) e = this.segs.length;
    const chars = Math.max(0, this.cum[e] - this.charPos()); const last = this.segs[e - 1]?.p ?? 0;
    const paras = Math.max(0, last - this.paragraph), chs = this.chapters.filter(c => c.p > this.paragraph && c.p <= last).length;
    let extra = 0; for (let k = this.i; k < e; k++) extra += this.segs[k].pause || 0;
    const talk = chars / (getCps(this.resolveVoice()) * this.effRate());
    const sched = this.schedEvery ? Math.floor(talk / 60 / this.schedEvery) * this.schedSecs : 0;
    return talk + ((paras - chs) * this.effPause() + chs * this.chapterPauseMs + extra) / 1000 + sched;
  }
  remaining() { return this.secondsUntil(); }
  chapterRemaining() { return this.secondsUntil(this.chapters[this.chapter + 1]?.p); }

  currentVolume() {
    if (this.muted) return 0;
    let k = 1;
    if (this.fadeEnd) k = Math.min(1, (this.fadeEnd - Date.now()) / 1000 / this.fadeLen);
    else if (this.sleepAtChapter && this.complete) k = Math.min(1, this.chapterRemaining() / 60);
    return Math.max(k < 1 ? .03 * this.volume : 0, this.volume * k);
  }
  wait(ms) { return new Promise(r => { const t = setTimeout(done, ms), me = this; function done() { clearTimeout(t); me.ref.cancel = null; r(); } this.ref.cancel = done; }); }

  async run() {
    const my = ++this.gen; let tries = 0;
    this.state = 'playing'; this.emit();
    while (my === this.gen) {
      if (this.i >= this.segs.length) {
        if (this.complete) break;
        this.state = 'waiting'; this.emit();
        await new Promise(r => this._more = r); this._more = null;
        if (my !== this.gen) return;
        this.state = 'playing'; this.emit(); continue;
      }
      let s = this.segs[this.i]; this.emit('pos');
      if (s.pause) { await this.wait(s.pause); if (my !== this.gen) return; }
      else {
        const asked = this.resolveVoice(), part = isMine(asked) ? recorded.find(asked, this, this.i) : null;
        if (part) {
          try { await this.playPart(part, asked, my); if (my !== this.gen) return; this.i = part.to; s = this.segs[this.i]; tries = 0; }
          catch (e) { if (my !== this.gen) return; this.gen++; this.state = 'paused'; this.emit(); this.emit('error', e.message); return; }
        } else {
        if (isMine(asked) && this.told !== asked) { this.told = asked; this.emit('notice', `Este trecho ainda não foi gerado com a voz "${findVoice(asked)?.name}". Leio com a voz do aparelho.`); }
        const off = this.charIn, text = s.text.slice(off), voice = spokenVoice(asked), rate = this.effRate(); this.hasBoundary = false;
        try {
          const r = await speakWith(voice, text, { rate, pitch: this.pitch, volume: () => this.currentVolume(), isCurrent: () => my === this.gen,
            onBoundary: c => { this.hasBoundary = true; this.charIn = off + c; this.emit('tick'); } });
          if (my !== this.gen) return;
          tries = 0; this.spokenMs += r.ms;
          if (r.ms > 800 && text.length > 40) { const m = Math.min(30, Math.max(5, text.length / (r.ms / 1000) / rate)); try { localStorage.setItem(cpsKey(voice), (getCps(voice) * .8 + m * .2).toFixed(2)); } catch {} }
        } catch (e) {
          if (my !== this.gen) return;
          const code = e?.code;
          if ((code === 'busy' || code === 'rate_limited') && tries++ < 20) { await this.wait(1500); continue; }
          if ((code === 'interrupted' || code === 'canceled' || code === 'stalled') && (document.hidden ? tries++ < 60 : tries++ < 3)) { await this.wait(document.hidden ? 3000 : 700); continue; }
          // Voz on-line sem resposta: passa para uma voz local do mesmo idioma.
          const x = systemVoices().find(k => k.id === voice);
          if (x && !x.local) { const alt = systemVoices().find(k => k.local && k.base === x.base); if (alt) { this.voice = alt.id; this.emit('notice', `"${x.name}" precisa de internet. Continuei com "${alt.name}", que funciona offline.`); continue; } }
          this.gen++; this.state = 'paused'; this.emit(); this.emit('error', errorText(e)); return;
        }
        }
      }
      this.charIn = 0; this.i++;
      const nxt = this.segs[this.i], endChapter = nxt ? this.chapterOf(nxt.p) !== this.chapterOf(s.p) : this.complete;
      if (endChapter && this.sleepAtChapter) {
        const d = this.sleepAtChapter; this.sleepAtChapter = null; this.gen++;
        this.state = nxt ? 'paused' : 'ended'; this.emit('pos'); this.emit(); this.emit('chapter-stop', d); if (!nxt) this.emit('ended'); return;
      }
      if (!nxt) {
        if (this.complete && this.loop) { this.emit('loop'); await this.wait(this.effPause() * 2.5); if (my !== this.gen) return; this.i = 0; }
        continue;
      }
      if (nxt.p !== s.p) {
        // Pausa programada: a cada X minutos de fala, um descanso em silêncio.
        if (this.schedEvery && this.spokenMs >= this.schedEvery * 60000) { this.spokenMs = 0; this.resting = true; this.emit('tick'); await this.wait(this.schedSecs * 1000); this.resting = false; if (my !== this.gen) return; }
        await this.wait(document.hidden && isMine(this.resolveVoice()) ? 0 : endChapter ? this.chapterPauseMs : this.effPause());
      } else if (!s.pause) await this.wait(/[.!?…]["”»)]*$/.test(s.text) ? this.effPause() * .24 : 40);
    }
    if (my === this.gen) { this.state = 'ended'; this.i = this.segs.length; this.emit('pos'); this.emit(); this.emit('ended'); }
  }
  // Toca um trecho gerado com a voz dela, acompanhando o texto pela proporção de letras.
  async playPart(part, voice, my) {
    const el = recorded.el, c0 = this.cum[part.from], total = this.cum[part.to + 1] - c0, url = await recorded.url(part); if (my !== this.gen) return;
    if (!url) throw new Error('O áudio desta voz não está neste aparelho. Restaure a biblioteca em Minhas Vozes ou escolha outra voz.');
    const pos = this.charPos(), keepT = this.recAt?.key === part.key && this.recAt.pos === pos ? this.recAt.t : (pos - c0) / total * part.dur;
    await new Promise((ok, no) => {
      let over = false; const end = (f, v) => { if (over) return; over = true; this.recStop = null; el.ontimeupdate = el.onended = el.onpause = el.onerror = el.onloadedmetadata = null; f(v); };
      const apply = () => { el.preservesPitch = true; el.playbackRate = Math.min(1.5, Math.max(.7, this.effRate())); try { el.volume = Math.min(1, this.currentVolume()); } catch {} };
      this.recStop = () => { this.recAt = { key: part.key, pos: this.charPos(), t: el.currentTime }; end(ok); el.pause(); }; this.recApply = apply;
      el.onloadedmetadata = () => { if (keepT > .05) el.currentTime = Math.min(keepT, part.dur - .1); apply(); };
      el.ontimeupdate = () => { if (my !== this.gen) return; apply(); const c = c0 + el.currentTime / part.dur * total; let i = this.i; while (i < part.to && this.cum[i + 1] <= c) i++; if (i >= this.i) { const moved = i !== this.i; this.i = i; this.charIn = Math.max(0, Math.min(this.segs[i].text.length, Math.round(c - this.cum[i]))); this.emit(moved ? 'pos' : 'tick'); } };
      el.onended = () => { this.spokenMs += part.dur * 1000; try { localStorage.setItem(cpsKey(voice), (total / part.dur).toFixed(2)); } catch {} end(ok); };
      el.onpause = () => { if (el.ended || over || my !== this.gen) return; this.recAt = { key: part.key, pos: this.charPos(), t: el.currentTime }; end(ok); this.gen++; this.state = 'paused'; this.emit(); }; // ligação, outro app…
      el.onerror = () => end(no, new Error('Não consegui tocar este áudio.'));
      el.src = url; el.play().then(() => { if (my === this.gen) this.emit('tick'); }, e => { if (e?.name === 'AbortError') return; end(no, new Error(e?.name === 'NotAllowedError' ? ERR['not-allowed'] : 'Não consegui tocar este áudio.')); });
    });
  }
  hush() { this.gen++; this.recStop?.(); sayGen++; this.resting = false; this.ref.cancel?.(); cancelNative(); try { P.caps.tts?.stop(); } catch {} this._more?.(); }
  play() { if (!this.segs.length) return; if (this.state === 'ended' || this.i >= this.segs.length && this.complete) { this.i = 0; this.charIn = 0; } this.hush(); this.run(); }
  pause() { if (!this.active) return; this.hush(); this.state = 'paused'; this.emit(); }
  toggle() { this.speaking ? this.pause() : this.play(); }
  goto(p, seg = 0) {
    const was = this.speaking; this.hush(); this.place(Math.max(0, Math.min(this.paragraphs.length - 1, p)), seg); this.emit('pos');
    if (was) this.run(); else { this.state = 'paused'; this.emit(); }
  }
  jump(d) { this.goto(this.paragraph + d); }
  next() { this.jump(1); } prev() { this.jump(-1); }
  nextChapter() { const c = this.chapters[this.chapter + 1]; if (c) this.goto(c.p); return !!c; }
  prevChapter() { const c = this.chapter, at = this.paragraph - this.chapters[c].p; this.goto(this.chapters[at > 1 || !c ? c : c - 1].p); }
  seek(f) { const x = f * this.cum[this.cum.length - 1]; let i = this.cum.findIndex(c => c > x) - 1; if (i < 0) i = this.segs.length - 1; const s = this.segs[i]; let k = 0; while (this.segs[i - k - 1]?.p === s.p) k++; this.goto(s.p, k); }
  // Mudança de velocidade, tom, volume ou voz no meio da frase: recomeça da palavra atual com o novo
  // ajuste. Vozes que não informam a palavra recebem o ajuste no próximo trecho (poucos segundos).
  retune(force) {
    clearTimeout(this._rt); if (this.state !== 'playing') return;
    if (this.recStop && !force) { this.recApply(); return; }
    try { if (isClaude(this.resolveVoice())) P.caps.tts?.setRate?.(Math.min(1.5, Math.max(.7, this.effRate()))); } catch {}
    this._rt = setTimeout(() => { if (this.state === 'playing' && !this.ref.cancel && (force || this.hasBoundary)) { this.hush(); this.run(); } }, 350);
  }
  setVoice(id) { this.voice = id; this.retune(true); this.emit('config'); }
  setVolume(v) { this.volume = v; this.retune(); this.emit('volume'); }
  // Silenciar pausa a narração (alguns iPhones ignoram o volume da voz) e guarda o ponto.
  setMuted(m) { this.muted = m; if (m && this.speaking) { this.pause(); this._mp = true; } else if (!m && this._mp) { this._mp = false; if (this.state === 'paused') this.play(); } this.emit('volume'); }
  setLoop(on) { this.loop = on; this.emit(); }
  stop(silent) { this.hush(); this.fadeEnd = 0; this.sleepAtChapter = null; if (!silent) { this.state = 'idle'; this.emit(); } }
  async preview(voiceId, text = 'Boa noite. Eu fico aqui com você… sem pressa nenhuma.') {
    if (this.speaking) this.pause();
    return say(text, { voice: voiceId, volume: this.volume, rate: this.rate, pitch: this.pitch });
  }
}

// ---------- Falante da companhia (separado; nunca atropela a narração) ----------
export const companionVoice = { volume: .9, muted: false };
let sayGen = 0;
export const N = new Narrator();
export async function say(text, { voice, volume = companionVoice.volume, rate = N.rate, pitch = N.pitch } = {}) {
  if (N.speaking) return false;
  if (isMine(voice)) { const u = await recorded.demo(voice), el = recorded.el, me = ++sayGen; if (!u) throw fail('demo', 'O áudio desta voz não está neste aparelho.'); cancelNative(); el.src = u; el.playbackRate = 1; el.volume = volume; await el.play(); while (me === sayGen && !el.ended && !el.paused) await new Promise(r => setTimeout(r, 150)); if (me !== sayGen) { if (!N.speaking) el.pause(); return false; } return true; }
  const my = ++sayGen; cancelNative(); try { P.caps.tts?.stop(); } catch {}
  const id = spokenVoice(voice !== undefined ? voice : resolveVoice('', 'companhia'));
  for (const s of segment([text])) {
    if (my !== sayGen) return false; if (s.pause) continue;
    await speakWith(id, s.text, { rate, pitch, volume: () => (companionVoice.muted ? 0 : volume), isCurrent: () => my === sayGen });
  }
  return my === sayGen;
}
// Fala de teste: mede de verdade se a voz falou, por quanto tempo e se informou as palavras.
export async function probe(id, text, { rate = 1, volume = 1, stopAfter = 0 } = {}) {
  const my = ++sayGen; cancelNative(); let words = 0, at = 0;
  if (stopAfter) setTimeout(() => { if (my === sayGen) { sayGen++; cancelNative(); } }, stopAfter);
  try { const r = await speakNative(id, text, { rate, pitch: 1, volume: () => volume, isCurrent: () => my === sayGen, onBoundary: c => { words++; at = c; } }); return { ok: r.ms > 0, ms: r.ms, words, at, error: r.ms ? '' : 'sem som' }; }
  catch (e) { return { ok: false, ms: 0, words, at, error: errorText(e) }; }
}
export function stopSay() { sayGen++; if (!N.speaking) { cancelNative(); try { P.caps.tts?.stop(); } catch {} } }

A.on((type, d) => {
  if (type === 'timer-fade') { N.fadeLen = Math.max(1, d.seconds); N.fadeEnd = Date.now() + d.seconds * 1000; }
  if (type === 'timer-end') N.stop();
  if (type === 'timer-tick' && !A.timer) N.fadeEnd = 0; // temporizador cancelado: volume volta ao normal
});
