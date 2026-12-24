// Armazenamento persistente.
// No Claude: área privada da usuária (data/users/<id>/...), invisível até para outras pessoas
// com acesso ao artefato. Sempre mantém também uma cópia neste aparelho (IndexedDB), para que
// anotar nunca dependa da internet nem da IA.
import { P, idbPut, idbDel, idbPrefix, idbClear } from './platform.js';
import { toast } from './ui.js';

export const COLS = ['settings', 'notes', 'diary', 'books', 'stories', 'sleep', 'voices', 'narrations'];
export const TEXT_KINDS = ['manuscrito', 'sinopse', 'grade', 'fichas', 'biblia', 'notas'];
const cache = Object.fromEntries(COLS.map(c => [c, new Map()]));
const listeners = new Set();
const queues = new Map();
export const S = { ready: false, source: 'local', warning: '' };

export const DEFAULTS = {
  catName: '', catFur: 'branco', catEyes: 'azul',
  morning: '07:00',
  textScale: 1, contrast: 'normal', motion: 'auto', mode: 'ambos',
  narrator: '', narrMode: '', rate: 0.88, pitch: 1, chapterPauseMs: 3500, schedEvery: 0, schedSecs: 20,
  activityVoices: {}, favVoices: [], keepAlive: 'auto', stayAwake: true, timerScope: 'tudo', lum: 'normal', myVoicesSeen: false,
  voiceVolume: 1, ambientVolume: 0.7,
  voiceMap: { feminina: '', masculina: '', asmr: '' },
  levels: {}, favorites: [], mixes: [],
  timerMinutes: 30, fadeMinutes: 5,
  consent: { stories: false, organize: false, companion: false, claudeVoice: false, recordings: false, covers: false },
  pauseMs: 1100,
  profile: 'Sou escritora e gosto de muitos gêneros: romance, suspense, poesia, espionagem e fantasia.',
  sleepNeed: 8, seeded: false, onboarded: false,
};

const path = col => `data/users/${P.uid}/${col}/items`;
const key = (col, id) => `${col}|${id}`;
const enqueue = (k, fn) => { const p = (queues.get(k) || Promise.resolve()).then(fn, fn); queues.set(k, p.catch(() => {})); return p; };
const timeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
const emit = col => listeners.forEach(f => { try { f(col); } catch (e) { console.error(e); } });
S.on = fn => (listeners.add(fn), () => listeners.delete(fn));

async function cloudWrite(col, obj) {
  const { id, ...body } = obj; delete body._pending;
  for (let i = 0; i < 2; i++) {
    try { await P.caps.db.collection(path(col)).doc(id).set(JSON.parse(JSON.stringify(body))); return true; }
    catch (e) {
      if (e?.code === 'quota_exceeded') { toast('O espaço de dados está cheio. Exporte um backup e apague itens antigos.'); return false; }
      if (e?.code !== 'unavailable' || i) return false;
      await new Promise(r => setTimeout(r, 800 + Math.random() * 800));
    }
  }
  return false;
}

S.init = async function () {
  S.source = P.storage;
  const mirror = {};
  for (const c of COLS) {
    try { mirror[c] = await idbPrefix('items', c + '|'); } catch { mirror[c] = []; }
  }
  if (P.storage === 'claude') {
    try {
      const snaps = await timeout(Promise.all(COLS.map(c => P.caps.db.collection(path(c)).get())), 12000);
      COLS.forEach((c, i) => {
        snaps[i].docs.forEach(d => cache[c].set(d.id, { ...d.data(), id: d.id }));
        if (snaps[i].metadata?.fromCache) S.fromCache = true;
      });
      // Reenvia o que ficou só no aparelho por falha de conexão.
      for (const c of COLS) for (const m of mirror[c]) {
        if (m._pending && (!cache[c].has(m.id) || (m.updatedAt || 0) > (cache[c].get(m.id).updatedAt || 0))) {
          cache[c].set(m.id, m); enqueue(key(c, m.id), () => cloudWrite(c, m).then(ok => ok && idbPut('items', key(c, m.id), { ...m, _pending: false })));
        }
      }
      // Atualiza a cópia local em segundo plano.
      setTimeout(async () => { for (const c of COLS) for (const o of cache[c].values()) { try { await idbPut('items', key(c, o.id), o); } catch {} } }, 1500);
    } catch {
      S.warning = 'Não consegui alcançar seus dados no Claude agora. Mostrando a cópia guardada neste aparelho; o que você salvar será enviado quando a conexão voltar.';
      S.source = 'local-copy'; S.fromCache = true;
      for (const c of COLS) mirror[c].forEach(o => cache[c].set(o.id, o));
    }
  } else {
    for (const c of COLS) mirror[c].forEach(o => cache[c].set(o.id, o));
  }
  S.ready = true;
  return S;
};

S.settings = () => ({ ...DEFAULTS, ...(cache.settings.get('main') || {}), consent: { ...DEFAULTS.consent, ...(cache.settings.get('main')?.consent || {}) }, voiceMap: { ...DEFAULTS.voiceMap, ...(cache.settings.get('main')?.voiceMap || {}) } });
S.saveSettings = patch => S.put('settings', { ...S.settings(), ...patch, id: 'main' });

S.list = col => [...cache[col].values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
S.get = (col, id) => cache[col].get(id) || null;

S.put = function (col, obj) {
  const now = Date.now();
  const o = { ...obj, createdAt: obj.createdAt || now, updatedAt: now };
  cache[col].set(o.id, o); emit(col);
  const k = key(col, o.id);
  return enqueue(k, async () => {
    let ok = true;
    if (P.storage === 'claude') ok = await cloudWrite(col, o);
    try { await idbPut('items', k, { ...o, _pending: P.storage === 'claude' && !ok }); }
    catch { if (P.storage !== 'claude') { toast('Não consegui salvar neste aparelho. Exporte um backup.'); return false; } }
    if (!ok) toast('Guardado neste aparelho. Envio ao Claude pendente.');
    return o;
  });
};

S.del = function (col, id) {
  cache[col].delete(id); emit(col);
  const k = key(col, id);
  return enqueue(k, async () => {
    if (P.storage === 'claude') { try { await P.caps.db.collection(path(col)).doc(id).delete(); } catch {} }
    try { await idbDel('items', k); } catch {}
  });
};

// ---------- Trechos de textos longos (manuscrito, fichas, bíblia) ----------
// Guardados em pedaços de até ~12 mil caracteres, fora da memória principal.
const CHUNK = 12000;
function split(text) {
  const out = []; let cur = '';
  for (const para of text.split(/(\n)/)) {
    if (cur.length + para.length > CHUNK && cur) { out.push(cur); cur = ''; }
    if (para.length > CHUNK) { for (let i = 0; i < para.length; i += CHUNK) out.push(para.slice(i, i + CHUNK)); }
    else cur += para;
  }
  if (cur) out.push(cur);
  return out;
}
async function chunkDocs(bookId) {
  if (P.storage === 'claude' && S.source === 'claude') {
    try {
      const s = await timeout(P.caps.db.collection(path('chunks')).where('bookId', '==', bookId).get(), 15000);
      return s.docs.map(d => ({ ...d.data(), id: d.id }));
    } catch { /* usa a cópia */ }
  }
  return (await idbPrefix('items', 'chunks|' + bookId + '.')).filter(Boolean);
}
S.getText = async function (bookId, kind) {
  const docs = (await chunkDocs(bookId)).filter(d => d.kind === kind).sort((a, b) => a.idx - b.idx);
  return docs.map(d => d.text).join('');
};
S.setText = async function (bookId, kind, text) {
  const old = (await chunkDocs(bookId)).filter(d => d.kind === kind);
  const parts = text ? split(text) : [];
  for (let i = 0; i < parts.length; i++) {
    const id = `${bookId}.${kind}.${i}`; const o = { id, bookId, kind, idx: i, text: parts[i], updatedAt: Date.now() };
    if (P.storage === 'claude') { const ok = await cloudWrite('chunks', o); if (!ok) throw new Error('Falha ao salvar o texto no Claude.'); }
    await idbPut('items', key('chunks', id), o);
  }
  for (const d of old) if (d.idx >= parts.length) {
    if (P.storage === 'claude') { try { await P.caps.db.collection(path('chunks')).doc(d.id).delete(); } catch {} }
    try { await idbDel('items', key('chunks', d.id)); } catch {}
  }
  return parts.length;
};

// ---------- Backup ----------
S.exportAll = async function () {
  const data = Object.fromEntries(COLS.map(c => [c, S.list(c)]));
  const chunks = [];
  for (const b of S.list('books')) for (const kind of TEXT_KINDS) {
    if (!b[kind]) continue; const t = await S.getText(b.id, kind); if (t) chunks.push({ bookId: b.id, kind, text: t });
  }
  return { app: 'my-little-moon', formato: 1, exportadoEm: new Date().toISOString(), data, textos: chunks };
};
S.importAll = async function (json) {
  if (json?.app !== 'my-little-moon') throw new Error('Este arquivo não parece um backup do My Little Moon.');
  let n = 0;
  for (const c of COLS) for (const o of json.data?.[c] || []) { if (o?.id) { await S.put(c, o); n++; } }
  for (const t of json.textos || []) await S.setText(t.bookId, t.kind, t.text);
  return n;
};
S.wipe = async function () {
  for (const b of S.list('books')) for (const kind of TEXT_KINDS) if (b[kind]) await S.setText(b.id, kind, '');
  for (const c of COLS) for (const id of [...cache[c].keys()]) await S.del(c, id);
  try { await idbClear('items'); await idbClear('blobs'); } catch {}
  emit('*');
};
