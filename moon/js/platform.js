// Camada de plataforma.
// O mesmo código roda em dois lugares:
//  1) Publicado no Claude (artefato): usa os recursos do Claude (dados privados na conta,
//     IA para histórias/companhia, voz do Claude, ditado, downloads).
//  2) Independente (qualquer hospedagem estática ou instalado na tela inicial):
//     usa o armazenamento do navegador (IndexedDB), vozes do sistema, reconhecimento de fala
//     do aparelho e, opcionalmente, um servidor próprio para IA/narração.
// Nada aqui finge funcionar: cada recurso informa se está disponível.

export const P = {
  inClaude: false,
  caps: { db: null, user: null, sample: null, tts: null, dictation: null, downloads: null, assets: null, desktop: null },
  uid: null,
  storage: 'local',      // 'claude' | 'local'
  capTimes: {},
  server: null,          // URL do servidor próprio (só no modo independente)
};

async function use(name, ms = 20000) {
  try {
    if (typeof window.claude?.use !== 'function') return null;
    return await Promise.race([window.claude.use(name), new Promise(r => setTimeout(() => r(null), ms))]);
  } catch { return null; }
}

P.init = async function () {
  P.inClaude = typeof window.claude?.use === 'function';
  if (P.inClaude) {
    // Dados primeiro; os outros recursos (voz, IA…) continuam chegando em segundo plano, sem prazo curto.
    const names = ['db', 'user', 'sample', 'tts', 'dictation', 'downloads', 'assets', 'desktop'];
    const pending = names.map(n => (async () => { try { return await window.claude.use(n); } catch { return null; } })());
    names.forEach((n, i) => pending[i].then(v => { if (v) { P.caps[n] = v; P.capTimes[n] = Math.round(performance.now()); window.dispatchEvent(new CustomEvent('mlm-cap', { detail: n })); } }));
    const quick = await Promise.all(pending.map(p => Promise.race([p, new Promise(r => setTimeout(() => r(null), 20000))])));
    names.forEach((n, i) => { if (quick[i]) P.caps[n] = quick[i]; });
    if (P.caps.db && P.caps.user) {
      try { P.uid = await P.caps.user.id(); } catch { P.uid = null; }
      if (P.uid) P.storage = 'claude';
    }
  }
  try { P.server = localStorage.getItem('mlm.server') || null; } catch { P.server = null; }
  if (P.inClaude) P.server = null; // o Claude bloqueia conexões a outros endereços
  // Se o app está sendo servido pelo servidor próprio, ele é encontrado sozinho.
  if (!P.inClaude && !P.server && location.protocol.startsWith('http')) {
    try { const r = await fetch('api/health', { signal: AbortSignal.timeout?.(2500) }); if (r.status === 401 || r.ok) P.server = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, ''); } catch {}
  }
  if (P.server) await P.refreshServer();
  if (!P.inClaude && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  return P;
};

// Chamada ao servidor próprio, com o código de acesso (se configurado).
P.serverFetch = (path, opts = {}) => {
  let token = ''; try { token = localStorage.getItem('mlm.serverToken') || ''; } catch {}
  return fetch(P.server.replace(/\/$/, '') + path, { ...opts, headers: { ...(opts.headers || {}), ...(token ? { 'x-mlm-token': token } : {}) } });
};
// Pede um recurso ao Claude de novo (útil se ele demorou a responder na abertura).
P.ensureCap = async (name, ms = 60000) => {
  if (P.caps[name] || !P.inClaude) return P.caps[name];
  const v = await Promise.race([(async () => { try { return await window.claude.use(name); } catch { return null; } })(), new Promise(r => setTimeout(() => r(null), ms))]);
  if (v) P.caps[name] = v; return v;
};
P.serverInfo = null;
P.refreshServer = async () => {
  try { const r = await P.serverFetch('/api/health'); P.serverInfo = r.ok ? await r.json() : { erro: r.status }; }
  catch { P.serverInfo = { erro: 'sem resposta' }; }
  return P.serverInfo;
};
P.setServer = url => {
  P.server = url || null;
  try { url ? localStorage.setItem('mlm.server', url) : localStorage.removeItem('mlm.server'); } catch {}
};

// ---------- IndexedDB (cópia local e modo independente) ----------
let dbp;
export function idb() {
  if (!dbp) dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('my-little-moon', 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('items'); d.createObjectStore('blobs'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('IndexedDB bloqueado'));
      setTimeout(() => rej(new Error('IndexedDB não respondeu')), 6000); // algumas prévias nunca respondem
    } catch (e) { rej(e); }
  });
  return dbp;
}
function tx(store, mode, fn) {
  return idb().then(d => new Promise((res, rej) => {
    const t = d.transaction(store, mode); const s = t.objectStore(store); const out = fn(s);
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
}
export const idbPut = (store, key, val) => tx(store, 'readwrite', s => { s.put(val, key); });
export const idbDel = (store, key) => tx(store, 'readwrite', s => { s.delete(key); });
export const idbGet = (store, key) => tx(store, 'readonly', s => s.get(key));
export const idbPrefix = (store, prefix) => tx(store, 'readonly', s => s.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff')));
export const idbClear = store => tx(store, 'readwrite', s => { s.clear(); });

// ---------- Arquivos guardados no aparelho, compatíveis com iPhone ----------
// O WebKit do iPhone (Safari e o app do Claude) costuma recusar guardar um Blob/File inteiro no IndexedDB
// ("Error preparing Blob/File data"). Por isso o arquivo é guardado em pedaços de bytes (ArrayBuffer),
// que o iPhone aceita, e é remontado na hora de usar. Arquivos antigos, guardados como Blob, continuam lendo.
// Se o aparelho não deixar guardar nada (algumas prévias), o arquivo fica na memória enquanto a tela estiver aberta.
const CHUNK = 4 * 1024 * 1024, memBlobs = new Map();
const bytesOf = b => b.arrayBuffer ? b.arrayBuffer() : new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsArrayBuffer(b); });
export const isQuota = e => e?.name === 'QuotaExceededError' || /quota|espaço/i.test(e?.message || '');
export async function putBlob(id, blob) {
  const n = Math.max(1, Math.ceil(blob.size / CHUNK)); let done = 0;
  try {
    for (; done < n; done++) await idbPut('blobs', `${id}#${done}`, await bytesOf(blob.slice(done * CHUNK, (done + 1) * CHUNK)));
    await idbPut('blobs', id, { mlmChunks: n, type: blob.type || '', size: blob.size });
    return 'idb';
  } catch (e) {
    for (let i = 0; i < done; i++) idbDel('blobs', `${id}#${i}`).catch(() => {});
    if (isQuota(e)) throw e;
    try { await idbPut('blobs', id, blob); return 'idb'; } catch (e2) { if (isQuota(e2)) throw e2; } // navegadores que aceitam Blob direto
    memBlobs.set(id, blob); return 'mem';
  }
}
export async function getBlob(id) {
  if (memBlobs.has(id)) return memBlobs.get(id);
  const v = await idbGet('blobs', id).catch(() => null);
  if (!v) return null;
  if (v instanceof Blob) return v;
  if (v instanceof ArrayBuffer) return new Blob([v]);
  if (v.mlmChunks) { const parts = []; for (let i = 0; i < v.mlmChunks; i++) { const c = await idbGet('blobs', `${id}#${i}`); if (!c) return null; parts.push(c); } return new Blob(parts, { type: v.type }); }
  return null;
}
export async function delBlob(id) {
  memBlobs.delete(id);
  const v = await idbGet('blobs', id).catch(() => null);
  if (v?.mlmChunks) for (let i = 0; i < v.mlmChunks; i++) await idbDel('blobs', `${id}#${i}`).catch(() => {});
  await idbDel('blobs', id).catch(() => {});
}

// ---------- Arquivos (capas, gravações) ----------
// Imagens vão para os arquivos privados do artefato quando possível; o resto fica no aparelho.
P.saveBlob = async function (blob, { preferCloud = true } = {}) {
  if (preferCloud && P.caps.assets && /^image\//.test(blob.type)) {
    try { const a = await P.caps.assets.upload(blob); return { kind: 'asset', id: a.id }; } catch { /* cai para o aparelho */ }
  }
  const id = 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const where = await putBlob(id, blob);
  return { kind: where, id };
};
const urlCache = new Map();
P.blobURL = async function (ref) {
  if (!ref) return null;
  if (ref.kind === 'asset') return '/_blob/' + encodeURIComponent(ref.id);
  if (urlCache.has(ref.id)) return urlCache.get(ref.id);
  try { const b = await getBlob(ref.id); if (!b) return null; const u = URL.createObjectURL(b); urlCache.set(ref.id, u); return u; }
  catch { return null; }
};
P.deleteBlob = async function (ref) {
  if (!ref) return;
  try { if (ref.kind === 'asset') await P.caps.assets?.delete(ref.id); else await delBlob(ref.id); } catch {}
};

// ---------- Downloads / exportação ----------
P.canDownload = () => !P.inClaude || !!P.caps.downloads;
P.download = async function (filename, data, mime = 'text/plain;charset=utf-8') {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  if (P.inClaude) {
    if (!P.caps.downloads) throw new Error('sem_download');
    const text = typeof data === 'string' ? data : null;
    await P.caps.downloads.save({ filename, data: text ?? blob });
    return true;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return true;
};

// ---------- Fala → texto ----------
// Retorna um objeto {start(onPartial,onFinal,onEnd), stop()} ou null se indisponível.
P.dictation = function () {
  if (P.caps.dictation) {
    const d = P.caps.dictation;
    let offs = [];
    return {
      kind: 'claude',
      start(onPartial, onFinal, onEnd) {
        offs.forEach(f => typeof f === 'function' && f()); offs = [];
        offs.push(d.onPartial?.(({ text }) => onPartial(text)));
        offs.push(d.onFinal?.(({ text }) => onFinal(text)));
        offs.push(d.onState?.(({ state }) => { if (state === 'idle') onEnd?.(); }));
        return d.start();
      },
      stop() { return d.stop(); },
    };
  }
  if (P.inClaude) return null;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  let rec;
  return {
    kind: 'aparelho',
    start(onPartial, onFinal, onEnd) {
      rec = new SR(); rec.lang = 'pt-BR'; rec.interimResults = true; rec.continuous = true;
      rec.onresult = e => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]; if (r.isFinal) onFinal(r[0].transcript); else interim += r[0].transcript;
        }
        onPartial(interim);
      };
      rec.onend = () => onEnd?.(); rec.onerror = () => onEnd?.();
      rec.start(); return Promise.resolve();
    },
    stop() { try { rec?.stop(); } catch {} return Promise.resolve(); },
  };
};

// Gravação de áudio (consentimento pedido antes, na tela).
P.canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
