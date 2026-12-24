window.NUVEM_CFG = { app: 'moon', scripts: [{ src: 'js/app.js', modulo: true }], colecoes: ['settings', 'notes', 'diary', 'books', 'stories', 'sleep', 'chunks', 'voices', 'narrations'] };
// Guarda uma cópia dos registros do app na área privada da conta (data/users/<id>), além da que já fica no aparelho.
// Também guarda um histórico de retratos (cofre), tirado ANTES de o app abrir, para dar para voltar atrás se uma atualização errar.
// AO ATUALIZAR O APP: não renomear bancos, lojas, coleções nem chaves; mudança de formato só acrescenta; manter este arquivo como
// o primeiro script e o único que carrega os demais; conferir a coleção data/users/<id>/cofre/<app> antes de publicar.
// Regra de ouro: na dúvida, nada é apagado. Leitura incompleta da nuvem nunca vira exclusão nem substituição.
(() => {
  'use strict';
  const C = window.NUVEM_CFG, NOME = 'nuvem-mapa-' + C.app, INLINE = 60000, PEDACO = 60000, MAX_BIN = 6e6, MAX_TOTAL = 5e7;
  const ACEITOS = /^(image\/(png|jpeg|gif|webp)|video\/(mp4|webm)|application\/pdf)$/;
  const dorme = ms => new Promise(r => setTimeout(r, ms)), prazo = (p, ms) => Promise.race([p, dorme(ms).then(() => { throw new Error('prazo'); })]);
  const pede = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const fecha = t => new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('gravação interrompida')); });
  const COL = C.colecoes || null, bancos = C.bancos || [];
  const E = { estado: 'procurando', em: 0, freio: false, soAqui: 0, novidade: false }; let db, uid, assets, interno = 0, iniciou = false, fila = Promise.resolve();
  const col = (tipo, l) => db.collection(`data/users/${uid}/${tipo}/${l.id}`);
  const LOJAS = bancos.flatMap(b => b.lojas.map(l => ({ ...(typeof l === 'string' ? { nome: l } : l), banco: b, id: (b.apelido || b.nome) + '-' + (typeof l === 'string' ? l : l.nome) })));

  /* ---------- impressões digitais e texto estável ---------- */
  function hash(s) { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ a >>> 16, 2246822507) ^ Math.imul(b ^ b >>> 13, 3266489909); b = Math.imul(b ^ b >>> 16, 2246822507) ^ Math.imul(a ^ a >>> 13, 3266489909); return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0') + s.length.toString(36); }
  const estavel = v => Array.isArray(v) ? v.map(estavel) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => [k, estavel(v[k])])) : v;
  const txt = v => JSON.stringify(estavel(v));
  const digital = (l, v) => { let x = v; if (l.fora) { x = { ...v }; l.fora.forEach(k => delete x[k]); } return hash(txt(x)); };
  const idDoc = k => typeof k === 'string' && /^[\w-]{1,120}$/.test(k) ? 'r.' + k : 'h.' + hash(JSON.stringify(k));

  /* ---------- binários: viram arquivo da conta ou, se pequenos, pedaços ---------- */
  const b64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 32766) s += btoa(String.fromCharCode(...u.subarray(i, i + 32766))); return s; };
  const de64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
  const digBytes = async buf => crypto.subtle ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].slice(0, 12).map(x => x.toString(16).padStart(2, '0')).join('') : hash(b64(buf));
  // Troca cada binário por {$bin:n}. "bins" fica com os bytes para envio.
  async function desmonta(v, bins, tipo) {
    if (v instanceof Blob) { const buf = await v.arrayBuffer(); bins.push({ f: 'blob', n: v.name, t: v.type, buf }); return { $bin: await digBytes(buf), f: 'blob', t: v.type, n: v.name }; }
    if (v instanceof ArrayBuffer) { const t = tipo || ''; bins.push({ f: 'buf', t, buf: v }); return { $bin: await digBytes(v), f: 'buf', t }; }
    if (ArrayBuffer.isView(v)) { const buf = v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength); bins.push({ f: 'u8', t: tipo || '', buf }); return { $bin: await digBytes(buf), f: 'u8', t: tipo || '' }; }
    if (typeof v === 'string' && v.length > 20000) { const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,/.exec(v); if (m) { const buf = de64(v.slice(m[0].length)); bins.push({ f: 'url', t: m[1], buf }); return { $bin: await digBytes(buf), f: 'url', t: m[1] }; } return v; }
    if (v instanceof Date) return { $data: +v };
    if (Array.isArray(v)) { const o = []; for (const x of v) o.push(await desmonta(x, bins)); return o; }
    if (v && typeof v === 'object') { const o = {}, t = typeof v.type === 'string' ? v.type : typeof v.tipo === 'string' ? v.tipo : ''; for (const k of Object.keys(v)) if (v[k] !== undefined) o[k] = await desmonta(v[k], bins, t); return o; }
    return v;
  }
  async function monta(v, onde) {
    if (Array.isArray(v)) { const o = []; for (const x of v) o.push(await monta(x, onde)); return o; }
    if (v && typeof v === 'object') {
      if (v.$data !== undefined) return new Date(v.$data);
      if (v.$bin) { const buf = await onde(v); if (v.f === 'blob') return v.n ? new File([buf], v.n, { type: v.t }) : new Blob([buf], { type: v.t }); if (v.f === 'u8') return new Uint8Array(buf); if (v.f === 'url') return `data:${v.t};base64,${b64(buf)}`; return buf; }
      const o = {}; for (const k of Object.keys(v)) o[k] = await monta(v[k], onde); return o;
    }
    return v;
  }
  // Estados guardados como texto JSON (Chapter Zero) são abertos para dar para juntar por partes.
  const abre = (l, v) => l.json && typeof v === 'string' ? JSON.parse(v) : v, fechaV = (l, v) => l.json ? JSON.stringify(v) : v;

  /* ---------- juntar versões: base (último ponto comum), daqui e da nuvem ---------- */
  const igual = (a, b) => a === b || txt(a ?? null) === txt(b ?? null), obj = v => v && typeof v === 'object' && !Array.isArray(v) && !v.$bin;
  const comId = a => Array.isArray(a) && a.every(x => obj(x) && x.id != null);
  function juntar(b, a, n, prefA, r) {
    if (igual(a, n)) return a; if (b !== undefined && igual(a, b)) return n; if (b !== undefined && igual(n, b)) return a;
    if (obj(a) && obj(n)) { const o = {}, B = obj(b) ? b : {}; for (const k of new Set([...Object.keys(a), ...Object.keys(n)])) { const ta = k in a, tn = k in n; if (ta && tn) o[k] = juntar(B[k], a[k], n[k], prefA, r); else { const v = ta ? a[k] : n[k]; if (!(k in B) || !igual(v, B[k])) o[k] = v; } } return o; }
    if (comId(a) && comId(n) && (a.length || n.length)) { const B = new Map((comId(b) ? b : []).map(x => [x.id, x])), N = new Map(n.map(x => [x.id, x])), vistos = new Set(), o = []; for (const x of a) { vistos.add(x.id); if (N.has(x.id)) o.push(juntar(B.get(x.id), x, N.get(x.id), prefA, r)); else if (!B.has(x.id) || !igual(x, B.get(x.id))) o.push(x); } for (const x of n) if (!vistos.has(x.id) && (!B.has(x.id) || !igual(x, B.get(x.id)))) o.push(x); return o; }
    if (typeof a === 'number' && typeof n === 'number') return Math.max(a, n);
    r.conflito = true; return prefA ? a : n;
  }
  const quando = v => v && typeof v === 'object' ? +(v.mud || v._mud || v.v?._mud || v.updatedAt || v.at || 0) || 0 : 0;

  /* ---------- bancos do aparelho ---------- */
  let mapaP; const mapa = () => mapaP ||= new Promise((ok, no) => { const r = indexedDB.open(NOME, 2); r.onupgradeneeded = () => { for (const n of ['base', 'bins', 'cofre']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const mLe = async (s, k) => pede((await mapa()).transaction(s).objectStore(s).get(k));
  const mPoe = async (s, k, v) => { const t = (await mapa()).transaction(s, 'readwrite'), f = fecha(t); v === undefined ? t.objectStore(s).delete(k) : t.objectStore(s).put(v, k); await f; };
  async function mDaLoja(l) { const t = (await mapa()).transaction('base'), s = t.objectStore('base'), faixa = IDBKeyRange.bound(l.id + '|', l.id + '|\uffff'); const [ks, vs] = await Promise.all([pede(s.getAllKeys(faixa)), pede(s.getAll(faixa))]); return new Map(ks.map((k, i) => [k.slice(l.id.length + 1), vs[i]])); }
  // Abre o banco do app sem versão fixa; se ainda não existe, cria com a mesma estrutura que o app criaria.
  async function comBanco(b, fn) {
    interno++; let d; try { const r = indexedDB.open(b.nome, b.versao); r.onupgradeneeded = e => b.criar(r.result, e.oldVersion); d = await prazo(pede(r).catch(e => { if (e?.name !== 'VersionError') throw e; return pede(indexedDB.open(b.nome)); }), 8000); return await fn(d); } finally { d?.close(); interno--; }
  }
  async function local(l) {
    return comBanco(l.banco, async d => { const s = d.transaction(l.nome).objectStore(l.nome); const ks = await pede(s.getAllKeys()); const m = new Map(); for (const k of ks) if (!l.so || l.so.includes(k)) m.set(idDoc(k), k); return m; });
  }
  const lerUm = (l, k) => comBanco(l.banco, d => pede(d.transaction(l.nome).objectStore(l.nome).get(k)));
  const tarde = () => { if (iniciou) { E.novidade = true; throw new Error('app já aberto'); } }; // com o app na tela, nada é trocado por baixo dele
  async function gravarUm(l, k, v) { tarde(); if (l.aoReceber) v = l.aoReceber(v); await comBanco(l.banco, async d => { const t = d.transaction(l.nome, 'readwrite'), f = fecha(t), s = t.objectStore(l.nome); s.keyPath ? s.put(v) : s.put(v, k); await f; }); }
  const apagarUm = async (l, k) => { tarde(); return comBanco(l.banco, async d => { const t = d.transaction(l.nome, 'readwrite'), f = fecha(t); t.objectStore(l.nome).delete(k); await f; }); };

  /* ---------- nuvem ---------- */
  async function tenta(f) { for (let i = 0; ; i++) try { return await prazo(f(), 25000); } catch (e) { if (i >= 3 || !['unavailable', 'resource_exhausted', 'rate_limited', 'store_unavailable'].includes(e?.code)) throw e; await dorme(900 * 2 ** i + Math.random() * 600); } }
  const partes = (l, id) => col('partes', l).doc(id);
  // Nunca corta um emoji ao meio: o pedaço anda um caractere se cair no meio de um par.
  async function porTexto(l, base, s) { let n = 0; for (let i = 0; i < s.length;) { let f = Math.min(s.length, i + PEDACO); const c = s.charCodeAt(f - 1); if (f < s.length && c >= 0xd800 && c < 0xdc00) f--; const t = s.slice(i, f), d = `${base}.${n++}`; await tenta(() => partes(l, d).set({ t })); i = f; } return n; }
  async function lerTexto(l, base, n) { let s = ''; for (let i = 0; i < n; i++) { const d = await tenta(() => partes(l, `${base}.${i}`).get()); if (!d.exists) throw new Error('pedaço ausente'); s += d.data().t; } return s; }
  async function enviaBin(l, sha, b) {
    const ja = await mLe('bins', sha); if (ja) return ja; let ref;
    if (assets && ACEITOS.test(b.t) && b.buf.byteLength <= 32 * 1048576) ref = { a: (await tenta(() => assets.upload(new Blob([b.buf], { type: b.t })))).id };
    else { if (b.buf.byteLength > MAX_BIN || (await mLe('bins', '$total') || 0) + b.buf.byteLength > MAX_TOTAL) throw Object.assign(new Error('grande demais'), { soAqui: true }); ref = { p: await porTexto(l, 'b.' + sha, b64(b.buf)), l: l.id }; await mPoe('bins', '$total', (await mLe('bins', '$total') || 0) + b.buf.byteLength); }
    await mPoe('bins', sha, ref); return ref;
  }
  async function baixaBin(l, ref) { if (ref.a) { const r = await prazo(fetch('/_blob/' + encodeURIComponent(ref.a)), 40000); if (!r.ok) throw new Error('arquivo indisponível'); return r.arrayBuffer(); } return de64(await lerTexto({ id: ref.l || l.id }, 'b.' + ref.sha, ref.p)); }
  async function envia(l, id, k, j, h, bins, antes) {
    const refs = {}; for (const [sha, b] of bins) refs[sha] = await enviaBin(l, sha, b);
    const s = JSON.stringify(j), c = { k: JSON.stringify(k), h, em: Date.now(), refs: JSON.stringify(refs) };
    if (s.length <= INLINE) c.j = s; else { c.v = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); c.n = await porTexto(l, `${id}.${c.v}`, s); }
    await tenta(() => col('regs', l).doc(id).set(c)); // o registro só aponta para a versão nova depois de todos os pedaços chegarem
    if (antes?.v) for (let i = 0; i < antes.n; i++) partes(l, `${id}.${antes.v}.${i}`).delete().catch(() => {});
    return c;
  }
  const corpo = async (l, id, c) => JSON.parse(c.j ?? await lerTexto(l, `${id}.${c.v}`, c.n));
  async function recebe(l, id, c, j) { const refs = JSON.parse(c.refs || '{}'); const v = await monta(j, x => baixaBin(l, { ...refs[x.$bin], sha: x.$bin })); for (const s in refs) await mPoe('bins', s, refs[s]); await gravarUm(l, JSON.parse(c.k), fechaV(l, v)); }

  /** Compara um registro com a nuvem e resolve. aplicar=false: não mexe no aparelho com o app já aberto. */
  async function acerta(l, id, k, base, c, aplicar) {
    const cl = `${l.id}|${id}`, tem = k !== undefined;
    if (tem && l.fixo && base && c && c.h === base.h) return;
    if (l.fixo && tem && c && !c.del) { const rf = JSON.parse(c.refs || '{}'); for (const s in rf) await mPoe('bins', s, rf[s]); return mPoe('base', cl, { h: c.h, j: c.j }); }
    let j, h, bins; if (tem) { const v = await lerUm(l, k); if (v === undefined) return; const lista = []; j = await desmonta(abre(l, v), lista); const sh = []; (function anda(x) { if (Array.isArray(x)) x.forEach(anda); else if (x && typeof x === 'object') x.$bin ? sh.push(x.$bin) : Object.values(x).forEach(anda); })(j); bins = sh.map((s, i) => [s, lista[i]]); h = digital(l, j); }
    const vivo = c && !c.del, guarda = (h2, j2) => mPoe('base', cl, { h: h2, j: JSON.stringify(j2) });
    if (!tem) {
      if (!c) return base && mPoe('base', cl); if (c.del) return base && mPoe('base', cl);
      if (base && base.h === c.h && E.segura) return; // sumiço em massa: nada é apagado da conta sem ela confirmar
      if (base && base.h === c.h) { await tenta(() => col('regs', l).doc(id).set({ k: c.k, del: 1, em: Date.now() })); if (c.v) for (let i = 0; i < c.n; i++) partes(l, `${id}.${c.v}.${i}`).delete().catch(() => {}); return mPoe('base', cl); }
      if (!aplicar) { E.novidade = true; return; } const n = await corpo(l, id, c); await recebe(l, id, c, n); return guarda(c.h, n);
    }
    if (l.lento && vivo && base?.j?.length > 20000 && base.h === c.h && JSON.stringify(j).length < base.j.length * .35 && !await liberado()) { E.freio = true; return; }
    if (vivo && c.h === h) return base?.h === h ? undefined : guarda(h, j);
    if (!vivo) { if (c?.del && base && base.h === h) { if (!aplicar) { E.novidade = true; return; } await apagarUm(l, k); return mPoe('base', cl); } await envia(l, id, k, j, h, bins, c); return guarda(h, j); }
    if (base && base.h === c.h) { await envia(l, id, k, j, h, bins, c); return guarda(h, j); }
    if (!aplicar) { E.novidade = true; return; }
    const n = await corpo(l, id, c); if (base && base.h === h) { await recebe(l, id, c, n); return guarda(c.h, n); }
    // Os dois lados mudaram: junta por partes e, se algo bateu de frente, guarda a versão preterida inteira.
    const r = {}, prefA = quando(j) && quando(n) ? quando(j) >= quando(n) : !!base, m = juntar(base?.j ? JSON.parse(base.j) : undefined, j, n, prefA, r);
    if (r.conflito) { const g = JSON.stringify(prefA ? n : j), gid = `${id}.g${Date.now().toString(36)}`; const q = await porTexto(l, gid, g); await tenta(() => col('guardados', l).doc(gid).set({ de: id, em: Date.now(), n: q })); }
    const mh = digital(l, m), rl = {}; for (const [s, b] of bins) rl[s] = await enviaBin(l, s, b);
    const refs = { ...JSON.parse(c.refs || '{}'), ...rl }; for (const s in refs) await mPoe('bins', s, refs[s]);
    await recebe(l, id, { ...c, refs: JSON.stringify(refs) }, m); const pares = Object.keys(refs).map(s => [s, null]); await envia(l, id, k, m, mh, pares, c); return guarda(mh, m);
  }
  async function cabecas(l) { const q = await tenta(() => col('regs', l).get()); if (q.metadata?.fromCache) throw new Error('leitura incompleta'); return new Map(q.docs.map(d => [d.id, d.data()])); }

  /** Passa por todas as lojas. */
  async function tudo(aplicar) {
    const nu = await Promise.all(LOJAS.map(cabecas)), est = []; for (const [i, l] of LOJAS.entries()) est.push([l, await local(l), await mDaLoja(l), nu[i]]);
    const vazio = est.every(x => !x[1].size); E.soAqui = 0; let falhas = 0; await freia(est);
    for (const [l, loc, bas, nuv] of est) for (const id of new Set([...loc.keys(), ...bas.keys(), ...nuv.keys()])) {
      // Aparelho totalmente vazio é limpeza do sistema, não exclusão feita por ela: a nuvem volta inteira.
      const parar = aplicar && iniciou; if (parar) aplicar = false;
      try { await acerta(l, id, loc.get(id), vazio ? undefined : bas.get(id), nuv.get(id), aplicar); } catch (e) { if (e.soAqui) E.soAqui++; else { falhas++; console.warn('Nuvem:', l.id, id, e?.code || e?.message); if (e?.code === 'quota_exceeded') E.cheia = true; if (['revoked', 'not_granted'].includes(e?.code)) throw e; } }
    }
    if (falhas) throw Object.assign(new Error('parcial'), { parcial: true });
  }
  const liberado = async () => Date.now() - (await mLe('bins', '$ok') || 0) < 9e5;
  /** Se mais da metade de um tipo de registro sumiu de uma vez, segura a exclusão e pergunta. */
  async function freia(est) { let m = false; for (const [l, loc, bas] of est) if (!l.fixo && !l.fugaz) { let falta = 0; for (const id of bas.keys()) if (!loc.has(id)) falta++; if (falta >= 5 && falta > bas.size / 2) m = true; } E.segura = m && !await liberado(); if (E.segura) E.freio = true; }
  /** Só o que mudou agora. */
  async function parcial(ids) {
    const est = []; for (const l of LOJAS) est.push([l, await local(l), await mDaLoja(l)]); await freia(est);
    for (const l of LOJAS) if (ids.has(l.id)) {
      const [loc, bas] = [await local(l), await mDaLoja(l)];
      for (const id of new Set([...loc.keys(), ...bas.keys()])) {
        const base = bas.get(id), k = loc.get(id); if (l.fixo && k !== undefined && base) continue;
        if (k !== undefined && base) { const j = await desmonta(abre(l, await lerUm(l, k)), []); if (digital(l, j) === base.h) continue; }
        try { const d = await tenta(() => col('regs', l).doc(id).get()); if (d.metadata?.fromCache) throw new Error('leitura incompleta'); await acerta(l, id, k, base, d.exists ? d.data() : undefined, false); } catch (e) { if (e.soAqui) E.soAqui++; else throw e; }
      }
    }
  }

  /* ---------- cofre: retratos antigos, no aparelho e na conta ---------- */
  const gz = async t => { if (!window.CompressionStream) return 'r' + t; return 'g' + b64(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); };
  const ungz = async z => z[0] === 'r' ? z.slice(1) : new Response(new Blob([de64(z.slice(1))]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const cof = t => db.collection(`data/users/${uid}/${t}/${C.app}`), colApp = c => db.collection(C.raiz ? c : `data/users/${uid}/${c}/items`);
  async function retrato() {
    const d = {}, shas = new Set(); let n = 0;
    if (COL) { const qs = await Promise.all(COL.map(c => tenta(() => colApp(c).get()))); if (qs.some(q => q.metadata?.fromCache)) throw new Error('leitura incompleta'); COL.forEach((c, i) => { d[c] = {}; for (const x of qs[i].docs) { d[c][x.id] = x.data(); n++; } }); }
    else for (const l of LOJAS) { const loc = await local(l), bas = l.fixo ? await mDaLoja(l) : null; d[l.id] = {}; for (const [id, k] of loc) { let j; if (l.fixo) { const t = bas.get(id)?.j; if (!t) continue; j = JSON.parse(t); } else j = await desmonta(abre(l, await lerUm(l, k)), []); (function anda(x) { if (Array.isArray(x)) x.forEach(anda); else if (x && typeof x === 'object') x.$bin ? shas.add(x.$bin) : Object.values(x).forEach(anda); })(j); d[l.id][id] = { k, j }; n++; } }
    return { por: Object.fromEntries(Object.keys(d).map(c => [c, Object.keys(d[c]).length])), t: txt({ app: C.app, tipo: COL ? 'col' : 'loc', d }), n, shas: [...shas] };
  }
  const cLista = async () => { const t = (await mapa()).transaction('cofre'), s = t.objectStore('cofre'); return (await pede(s.getAll())).sort((a, b) => b.em - a.em); };
  const cPoe = async (k, v) => { const t = (await mapa()).transaction('cofre', 'readwrite'), f = fecha(t); v ? t.objectStore('cofre').put(v, k) : t.objectStore('cofre').delete(k); await f; };
  // Fica com os últimos retratos e mais um por dia; os muito grandes, em menor número.
  function sobra(lista) { const g = (lista[0]?.tam || 0) > 15e5, ult = g ? 3 : 8, dias = g ? 5 : 21, fica = new Set(lista.slice(0, ult)), vistos = new Set(); for (const x of lista) { const k = new Date(x.em).toDateString(); if (vistos.size < dias && !vistos.has(k)) { vistos.add(k); fica.add(x); } } return lista.filter(x => !fica.has(x)); }
  let ultRetrato = 0;
  async function fotografa(motivo) {
    const r = await retrato(); if (!r.n) return null; const ant = await cLista(), h = hash(r.t); ultRetrato = Date.now(); if (ant[0]?.h === h) return ant[0];
    if (COL && ant[0]?.por && motivo !== 'antes de voltar' && Object.keys(ant[0].por).some(c => c !== 'drafts' && ant[0].por[c] - (r.por[c] || 0) >= 5 && (r.por[c] || 0) < ant[0].por[c] / 2)) E.sumiu = true;
    const z = await gz(r.t), v = { em: Date.now(), h, n: r.n, por: r.por, shas: r.shas, motivo, tam: z.length, z }; await cPoe(v.em, v); for (const x of sobra([v, ...ant])) if (x.naConta || !db) await cPoe(x.em); return v;
  }
  async function cofreNaConta() {
    const loc = await cLista(); for (const x of loc.filter(x => !x.naConta).slice(0, 4).reverse()) {
      const refs = {}; for (const s of x.shas || []) { const q = await mLe('bins', s); if (q) refs[s] = q; } let n = 0; for (let i = 0; i < x.z.length; i += 60000) { const t = x.z.slice(i, i + 60000), d = `${x.em}.${n++}`; await tenta(() => cof('cofrepartes').doc(d).set({ t })); }
      await tenta(() => cof('cofre').doc('c' + x.em).set({ em: x.em, h: x.h, n: x.n, motivo: x.motivo || '', tam: x.tam, partes: n, refs: JSON.stringify(refs) })); await cPoe(x.em, { ...x, naConta: true });
    }
    const q = await tenta(() => cof('cofre').get()); if (q.metadata?.fromCache) return; for (const x of sobra(q.docs.map(d => d.data()).sort((a, b) => b.em - a.em))) { await tenta(() => cof('cofre').doc('c' + x.em).delete()); for (let i = 0; i < x.partes; i++) await tenta(() => cof('cofrepartes').doc(`${x.em}.${i}`).delete()); }
  }
  async function todosRetratos() { const m = new Map((await cLista()).map(x => [x.em, { ...x, aqui: true }])); if (db) try { const q = await tenta(() => cof('cofre').get()); for (const d of q.docs) { const x = d.data(); m.set(x.em, { ...x, ...m.get(x.em), refs: x.refs, partes: x.partes, naConta: true }); } } catch {} return [...m.values()].sort((a, b) => b.em - a.em); }
  async function abreRetrato(x) { let z = x.z; if (!z) { z = ''; for (let i = 0; i < x.partes; i++) { const d = await tenta(() => cof('cofrepartes').doc(`${x.em}.${i}`).get()); if (!d.exists) throw new Error('pedaço ausente'); z += d.data().t; } } const t = await ungz(z); if (x.h && hash(t) !== x.h) throw new Error('cópia com defeito'); return t; }
  /** Prepara a volta e reabre; a troca só acontece antes de o app abrir. */
  async function pedeVolta(t, refs) { const j = JSON.parse(t); if (j.app !== C.app || !j.d) throw new Error('Este arquivo é de outro app.'); await mPoe('bins', '$volta', { t, refs: refs || '{}' }); location.reload(); }
  async function aplicaVolta() {
    const v = await mLe('bins', '$volta'); if (!v) return; await fotografa('antes de voltar'); const j = JSON.parse(v.t), refs = JSON.parse(v.refs || '{}');
    if (COL) for (const c of COL) { const at = new Map((await tenta(() => colApp(c).get())).docs.map(d => [d.id, d.data()])); for (const [id, x] of Object.entries(j.d[c] || {})) { const a = at.get(id); if (a && txt(a) === txt(x)) continue; const n = { ...x }; if ('updatedAt' in n) n.updatedAt = Date.now(); if ('rev' in n) n.rev = Math.max(n.rev || 0, a?.rev || 0) + 1; await tenta(() => colApp(c).doc(id).set(n)); } }
    else for (const s in refs) if (!await mLe('bins', s)) await mPoe('bins', s, refs[s]);
    if (!COL) for (const l of LOJAS) { const loc = await local(l); for (const [id, { k, j: x }] of Object.entries(j.d[l.id] || {})) { if (l.fixo && loc.has(id)) continue; if (loc.has(id) && digital(l, await desmonta(abre(l, await lerUm(l, k)), [])) === digital(l, x)) continue; try { const val = await monta(x, async b => { const q = await mLe('bins', b.$bin); if (!q) throw new Error('arquivo fora da conta'); return baixaBin(l, { ...q, sha: b.$bin }); }); await gravarUm(l, k, fechaV(l, val)); } catch (e) { console.warn('Nuvem: volta', id, e?.message); E.faltou = (E.faltou || 0) + 1; } } }
    await mPoe('bins', '$volta'); await mPoe('bins', '$ok', Date.now()); E.voltou = true;
  }

  /* ---------- janela das cópias ---------- */
  async function historico() {
    document.getElementById('nuvem-copias')?.remove(); const host = document.createElement('div'); host.id = 'nuvem-copias'; host.style.cssText = 'position:fixed;inset:0;z-index:100000'; const S = host.attachShadow({ mode: 'open' }); const el = (t, x, f) => { const e = document.createElement(t); if (x) e.textContent = x; if (f) e.onclick = f; return e; };
    const st = el('style', `*{box-sizing:border-box;font:500 16px/1.45 Poppins,Nunito,system-ui,sans-serif;color:#4a2b45}.f{position:absolute;inset:0;background:rgba(40,20,45,.45);display:flex;align-items:flex-end;justify-content:center}@media(min-width:640px){.f{align-items:center}}.c{background:#fff;width:min(520px,100%);max-height:86%;overflow:auto;border-radius:22px 22px 0 0;padding:20px 20px calc(20px + env(safe-area-inset-bottom,0px))}@media(min-width:640px){.c{border-radius:22px}}h2{font-size:20px;font-weight:700;margin:0 0 6px}p{margin:0 0 14px;font-size:14.5px;color:#6d5068}.l{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:11px 0;border-top:1px solid #f0e2ee}.l small{display:block;font-size:13px;color:#7d6079}button{border:0;border-radius:14px;min-height:44px;padding:9px 16px;background:#f7e6f3;font-weight:600;cursor:pointer}button.o{background:#8b2f74;color:#fff}.r{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}`);
    const f = el('div'), c = el('div'); f.className = 'f'; c.className = 'c'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-label', 'Cópias de segurança'); f.append(c); S.append(st, f); f.onclick = e => { if (e.target === f) host.remove(); }; document.body.append(host);
    const titulo = (t, p) => c.replaceChildren(el('h2', t), el('p', p)), falhou = e => { titulo('Não deu certo', `${e?.message || 'Tente de novo.'} Nada foi alterado.`); fim(); }, fim = (...b) => { const r = el('div'); r.className = 'r'; r.append(...b, el('button', 'Fechar', () => host.remove())); c.append(r); };
    titulo('Cópias de segurança', 'Procurando…'); const lista = await todosRetratos(), nome = x => new Date(x.em).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    titulo('Cópias de segurança', lista.length ? 'Cada linha é como o app estava naquele momento. Ao voltar, o que você criou depois continua, e o estado de agora também vira uma cópia.' : 'Ainda não há nenhuma. A primeira nasce na próxima vez que você abrir o app com algo escrito.');
    for (const x of lista) { const l = el('div'), a = el('div'); l.className = 'l'; a.append(el('span', nome(x)), el('small', `${x.n} ${x.n === 1 ? 'registro' : 'registros'}, ${x.aqui && x.naConta ? 'no aparelho e na conta' : x.naConta ? 'na conta' : 'no aparelho'}`)); l.append(a, el('button', 'Voltar', () => { titulo(`Voltar para ${nome(x)}?`, 'O que mudou desde então volta a ser como era. O estado de agora fica guardado na lista, caso você se arrependa.'); const b = el('button', 'Voltar para esta', async () => { b.disabled = true; b.textContent = 'Preparando…'; try { await pedeVolta(await abreRetrato(x), x.refs); } catch (e) { falhou(e); } }); b.className = 'o'; fim(b); })); c.append(l); }
    const arq = el('input'); arq.type = 'file'; arq.accept = '.json,application/json'; arq.style.display = 'none'; arq.onchange = async () => { const g = arq.files[0]; if (!g) return; try { const o = JSON.parse(await g.text()); if (!o.copia) throw new Error('Este arquivo não é uma cópia feita aqui.'); await pedeVolta(o.copia, o.refs); } catch (e) { falhou(e); } }; c.append(arq);
    const b = []; if (lista[0]) b.push(el('button', 'Salvar em arquivo', async () => { try { const x = lista[0], t = await abreRetrato(x), refs = {}; for (const s of x.shas || []) { const q = await mLe('bins', s); if (q) refs[s] = q; } const d = await window.claude?.use?.('downloads'); if (!d) throw new Error('Este aparelho não salva arquivos por aqui.'); await d.save({ filename: `copia-${C.app}-${new Date(x.em).toISOString().slice(0, 10)}.json`, data: JSON.stringify({ app: C.app, em: x.em, refs: x.refs || JSON.stringify(refs), copia: t }) }); } catch (e) { if (e?.code !== 'declined') falhou(e); } })); b.push(el('button', 'Abrir arquivo', () => arq.click())); fim(...b);
  }
  E.historico = historico;

  /* ---------- fila, avisos e vida ---------- */
  const sujas = new Set(); let rel = 0, erros = 0, primeira = true, faltaTudo = true;
  function agenda(ms = 2500) { clearTimeout(rel); rel = setTimeout(roda, ms); }
  function roda() { return fila = fila.then(async () => {
    if (!db) return; const agora = new Set(sujas); sujas.clear();
    try { E.freio = false; if (COL) { if (Date.now() - ultRetrato > 6 * 36e5) await fotografa('durante o uso'); } else { if (faltaTudo) await tudo(!iniciou); else if (agora.size) await parcial(agora); else return; faltaTudo = false; if (iniciou && Date.now() - ultRetrato > 6 * 36e5) await fotografa('durante o uso'); } erros = 0; E.estado = 'guardado'; E.em = Date.now(); if (primeira && iniciou) pronta(); if (E.freio || E.sumiu) alerta(); else if (E.novidade) novidade(); setTimeout(() => { fila = fila.then(cofreNaConta).catch(e => console.warn('Nuvem: cofre', e?.code || e?.message)); }, iniciou ? 0 : 1500); }
    catch (e) { agora.forEach(x => sujas.add(x)); if (e.parcial) faltaTudo = true; erros++; E.estado = E.cheia ? 'cheia' : 'pendente'; if (erros === 2) faixa(E.cheia ? 'O espaço da conta encheu. O que você escrever continua salvo neste aparelho.' : 'Salvo neste aparelho. A cópia na conta vai ser enviada assim que der.', 6000); if (erros < 8) agenda(Math.min(120000, 5000 * 2 ** erros)); }
  }); }
  let fx; const tiraFaixa = () => { if (fx) { fx.fechada = true; fx.remove(); } }; function faixa(t, ms = 2600, ...bots) { const bot = bots.length; tiraFaixa(); fx = document.createElement('div'); fx.setAttribute('role', 'status'); fx.id = 'nuvem-faixa'; fx.style.cssText = `position:fixed;z-index:99999;left:0;right:0;margin:0 auto;width:fit-content;top:calc(env(safe-area-inset-top,0px) + 10px);max-width:92vw;box-sizing:border-box;display:flex;gap:10px;align-items:center;background:#fff;color:#4a2b45;font:500 14px/1.35 Poppins,system-ui,sans-serif;padding:9px 16px;border-radius:18px;box-shadow:0 4px 18px rgba(70,30,70,.25);${bot ? '' : 'pointer-events:none;'}`; const s = document.createElement('span'); s.textContent = t; fx.append(s); for (const [nb, fb] of bots) { const b = document.createElement('button'); b.type = 'button'; b.textContent = nb; b.style.cssText = 'all:unset;cursor:pointer;font-weight:700;color:#8b2f74;padding:8px 6px;white-space:nowrap'; b.onclick = fb; fx.append(b); } document.body.append(fx); if (!ms) { const eu = fx; for (const t of [800, 2500, 6000]) setTimeout(() => { if (fx === eu && !eu.fechada && !eu.isConnected) document.body.append(eu); }, t); } if (ms) { const eu = fx; setTimeout(() => eu.remove(), ms); } }
  const pronta = () => { primeira = false; if (E.freio || E.sumiu || E.novidade) return; faixa(E.voltou ? `Pronto, voltou.${E.faltou ? ` ${E.faltou} arquivo(s) não estavam na conta.` : ''}` : 'Tudo guardado na sua conta', 5000, ['Ver cópias', () => { tiraFaixa(); historico(); }]); };
  let alertou = false; function alerta() { if (alertou || !iniciou) return; alertou = true; faixa('Muita coisa sumiu deste app desde a última vez. As cópias estão guardadas.', 0, ['Ver cópias', () => { tiraFaixa(); historico(); }], ['Fui eu', async () => { tiraFaixa(); await mPoe('bins', '$ok', Date.now()); faltaTudo = true; agenda(200); }]); }
  let avisou = false; function novidade() { if (avisou || !iniciou) return; avisou = true; faixa('Há registros mais novos de outro aparelho.', 0, ['Atualizar', async () => { faixa('Atualizando…', 0); await roda(); location.reload(); }]); }
  const P = IDBObjectStore.prototype; for (const m of ['put', 'add', 'delete', 'clear']) { const o = P[m]; P[m] = function (...a) { if (!interno || iniciou) { const l = LOJAS.find(x => x.nome === this.name && x.banco.nome === this.transaction.db.name); if (l) { sujas.add(l.id); agenda(l.lento ? 9000 : 2500); } } return o.apply(this, a); }; }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (sujas.size) agenda(250); } else if (db && Date.now() - E.em > 90000) { faltaTudo = true; agenda(400); } }); addEventListener('online', () => { erros = 0; agenda(500); });
  E.texto = () => db ? E.estado === 'cheia' ? 'O espaço da conta encheu: o que é novo está só neste aparelho. Exporte um backup.' : `Seus registros ficam neste aparelho e também na área privada da sua conta do Claude.${E.em ? ` Última cópia: ${new Date(E.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.` : ''}${E.soAqui ? ` ${E.soAqui} ${E.soAqui === 1 ? 'arquivo grande ficou' : 'arquivos grandes ficaram'} só neste aparelho.` : ''}` : 'Seus registros estão neste aparelho. A conta não respondeu agora, então exporte um backup de vez em quando.';
  E.agora = () => { faltaTudo = true; return roda(); }; window.Nuvem = E;

  async function liga() {
    if (!window.claude?.use) return false; const [d, u] = await Promise.all([window.claude.use('db'), window.claude.use('user')]); if (!d || !u) return false;
    const i = await u.id(); if (!i) return false; assets = await Promise.race([window.claude.use('assets').catch(() => null), dorme(4000).then(() => null)]); uid = i; db = d; return true;
  }
  function abreApp() { if (iniciou) return; iniciou = true; C.scripts.reduce((p, s) => p.then(() => new Promise(ok => { const e = document.createElement('script'); e.src = s.src || s; if (s.modulo) e.type = 'module'; e.onload = e.onerror = ok; document.body.append(e); })), Promise.resolve()).then(() => { if (E.freio || E.sumiu) alerta(); else if (E.novidade) novidade(); }); }
  (async () => {
    let vazio = !COL; try { for (const l of LOJAS) if ((await local(l)).size) { vazio = false; break; } } catch (e) { console.warn('Nuvem: banco local', e?.message); return abreApp(); }
    let volta = null; try { volta = await mLe('bins', '$volta'); if (!COL && !vazio && !volta) await prazo(fotografa('ao abrir'), 6000); } catch (e) { console.warn('Nuvem: retrato', e?.message); }
    if (!window.claude?.use) { if (volta && !COL) await aplicaVolta().catch(() => {}); return abreApp(); }
    let foto; const fotoP = new Promise(r => { foto = r; });
    const pronto = liga().then(async ok => { if (!ok) { E.estado = 'indisponível'; return; } if (volta) await aplicaVolta(); else if (COL) await fotografa('ao abrir'); foto(); return roda(); }).catch(e => { console.warn('Nuvem:', e?.message); }).finally(foto);
    let t; if (vazio || volta) t = setTimeout(() => faixa(volta ? 'Voltando para a cópia escolhida…' : 'Buscando seus registros guardados…', 0), 900);
    await Promise.race([COL ? fotoP : pronto, dorme(volta ? 90000 : vazio ? 25000 : 4500)]); clearTimeout(t); if (/^(Buscando|Voltando)/.test(fx?.textContent)) tiraFaixa();
    abreApp(); if (E.estado === 'guardado') setTimeout(() => { if (primeira) pronta(); }, 1500);
  })();
})();
