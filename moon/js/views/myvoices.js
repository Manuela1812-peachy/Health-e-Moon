// Minhas Vozes: criar vozes a partir de vídeos e gravações autorizadas e gerar narrações com elas.
// A geração acontece no VocoLoco, fora do app (ver voicelab.js); aqui tudo é preparado, guardado e tocado.
import { S } from '../store.js';
import { P } from '../platform.js';
import { N, stopSay } from '../narrator.js';
import { $, esc, icon, toast, modal, notice, confirmDialog, uid, copyText, fmtDate } from '../ui.js';
import { openBook, readOriginal } from './chapters.js';
import { READY } from './library.js';
import { playNarration, fmtLeft } from './parts.js';
import * as L from '../voicelab.js';

const TEST = 'Boa noite. A lua já está acesa, e o quarto ficou quietinho. Hoje eu vou ler para você uma história nova, bem devagar, até o sono chegar.';
const ACCEPT = 'audio/*,video/*,.mp4,.m4v,.mov,.mp3,.wav,.m4a,.aac,.caf';
const pcm = new Map(); // ondas já abertas nesta visita (arquivo -> Float32Array)
const secs = s => s < 60 ? `${s.toFixed(1).replace('.', ',')} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`;
const safe = s => String(s).replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'voz';
let player = null; const hush = () => { stopSay(); player?.pause(); player = null; };
async function listen(blobOrUrl) { hush(); if (N.speaking) N.pause(); const a = new Audio(typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl)); player = a; await a.play().catch(() => toast('Não consegui tocar este áudio.')); return a; }
const go = (app, vz) => { hush(); app.state.vz = vz; app.rerender(); };
async function save(name, blob) { // dentro do Claude, .wav só sai dentro de um .zip
  if (P.inClaude && /\.wav$/i.test(name)) { blob = await L.zip([{ name, blob }]); name = name.replace(/\.wav$/i, '.zip'); }
  try { await P.download(name, blob); toast('Arquivo salvo.'); return true; } catch (e) { if (e?.code !== 'declined') toast('O arquivo não foi salvo. Tente de novo.'); return false; }
}
const how = v => `<details><summary>Como gerar no VocoLoco</summary><ol class="small">
    <li>Abra o <a href="${L.VOCOLOCO}" target="_blank" rel="noopener">VocoLoco</a> no Safari (iPhone com iOS 26) ou no Chrome ou Edge do Windows. No primeiro uso ele baixa cerca de 2,7 GB; use Wi-Fi. É grátis e não pede conta.</li>
    <li>Na clonagem de voz, envie a amostra${v ? ` de "${esc(v.name)}"` : ''} que você salvou daqui. Ele escreve sozinho o que foi falado; confira.</li>
    <li>Cole o texto copiado, gere e baixe o áudio em MP3.</li><li>Volte aqui e importe o arquivo.</li></ol>
    <p class="small muted">A voz é processada no seu aparelho. O modelo é só para uso pessoal, não comercial: não serve para vender audiolivros.</p></details>`;

export function render(root, app) {
  const s = app.state.vz || { view: 'list' };
  ({ list, edit, new: create, narr })[s.view]?.(root, app, s);
  return hush;
}
const back = (root, app, to, label) => { $('#back', root).onclick = () => to ? go(app, to) : app.go('vozes'); };
const backBtn = l => `<button class="btn ghost" id="back">${icon('back')} ${l}</button>`;

// ---------- Biblioteca ----------
async function list(root, app) {
  const vs = S.list('voices'), ns = S.list('narrations');
  root.innerHTML = `${backBtn('Central de vozes')}<h1 style="margin-top:14px">Minhas Vozes</h1>
    <p class="muted">Vozes feitas por você, a partir de vídeos e gravações autorizadas.</p>
    <div class="row" style="margin-bottom:14px"><button class="btn main" id="nv">Criar uma voz</button>${vs.length ? '<button class="btn" id="nn">Narrar um texto</button>' : ''}</div>
    ${vs.length ? '' : `<div class="card voicenow"><h3>Como funciona</h3><ol style="margin:0;padding-left:1.2em"><li>Você importa vídeos ou áudios e escolhe os melhores segundos.</li><li>O VocoLoco, um site gratuito, aprende essa voz no seu aparelho e lê os seus textos.</li><li>Você traz o áudio de volta, e ele toca aqui com chuva, temporizador e tudo mais.</li></ol></div>`}
    <ul class="list">${vs.map(v => `<li class="item vcard"><div class="vface" data-ph="${esc(v.id)}">${icon('heart')}</div><div><b>${esc(v.name)}</b><div class="small muted">${L.ready(v) ? 'Pronta para narrar' : v.sample ? 'Amostra pronta, falta a demonstração' : 'Rascunho'}</div>
      <div class="acts">${L.ready(v) ? `<button class="btn" data-a="demo" data-id="${esc(v.id)}">Ouvir</button>` : ''}<button class="btn" data-a="edit" data-id="${esc(v.id)}">${L.ready(v) ? 'Editar' : 'Continuar'}</button></div></div></li>`).join('')}</ul>
    ${ns.length ? `<h2 style="margin-top:22px">Narrações</h2><ul class="list">${ns.map(n => { const d = L.doneParts(n), v = S.get('voices', n.voiceId); return `<li class="item"><b>${esc(n.title)}</b><div class="small muted">${esc(v?.name || 'Voz')} · ${d} de ${n.parts.length} trechos · ${fmtDate(n.createdAt)}</div><div class="bar" style="margin-top:8px"><i style="width:${d / n.parts.length * 100}%"></i></div><div class="acts">${d ? `<button class="btn main" data-a="play" data-id="${esc(n.id)}">Ouvir</button>` : ''}<button class="btn" data-a="narr" data-id="${esc(n.id)}">${d < n.parts.length ? 'Continuar' : 'Abrir'}</button></div></li>`; }).join('')}</ul>` : ''}
    <div class="card" style="margin-top:20px"><h3>Guardar e levar</h3><p class="small muted">Os áudios ficam só neste aparelho. Exporte para ter uma cópia ou para levar do Windows ao iPhone.</p><p class="small" id="sp"></p>
      <div class="row"><button class="btn" id="ex" ${vs.length ? '' : 'disabled'}>Exportar biblioteca</button><label class="btn" style="margin:0">Restaurar biblioteca<input type="file" id="im" accept=".zip,application/zip" hidden></label></div><p class="small muted" id="msg" aria-live="polite"></p></div>`;
  back(root, app); $('#nv', root).onclick = () => go(app, { view: 'edit' }); $('#nn', root)?.addEventListener('click', () => go(app, { view: 'new' }));
  for (const v of vs) if (v.photo) P.blobURL(v.photo).then(u => { const el = root.querySelector(`[data-ph="${CSS.escape(v.id)}"]`); if (u && el) el.innerHTML = `<img src="${esc(u)}" alt="">`; });
  root.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { const { a, id } = b.dataset; if (a === 'edit') go(app, { view: 'edit', id }); if (a === 'narr') go(app, { view: 'narr', id }); if (a === 'play') playNarr(app, S.get('narrations', id)); if (a === 'demo') { const u = await L.urlOf(S.get('voices', id).demo.ref); u ? listen(u) : toast('O áudio desta voz está em outro aparelho. Restaure a biblioteca aqui.', 6000); } });
  L.space().then(s => { const el = $('#sp', root); if (s && el) el.textContent = `Em uso pelo app: ${L.mb(s.used)}. Ainda cabem cerca de ${L.mb(s.free)}.`; });
  const msg = t => { const e = $('#msg', root); if (e) e.textContent = t; };
  $('#ex', root).onclick = async () => { const r = await modal({ title: 'Exportar biblioteca', html: '<p>O arquivo leva as vozes, as amostras e as narrações.</p>', actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Sem as gravações originais', value: 'n' }, { label: 'Levar tudo', value: 's', kind: 'main' }] }); if (!r) return; try { msg('Preparando o arquivo…'); const { blob, missing } = await L.exportLibrary(r === 's'); await save('minhas-vozes.zip', blob); msg(missing ? `${missing} áudios não estavam neste aparelho e ficaram de fora.` : ''); } catch (e) { msg(e.message); } };
  $('#im', root).onchange = async e => { const f = e.target.files[0]; if (!f) return; try { msg('Restaurando…'); const r = await L.importLibrary(f); toast(`${r.voices} vozes e ${r.narrations} narrações restauradas.`); app.rerender(); } catch (err) { msg(err.message || 'Não consegui restaurar.'); } };
}

// ---------- Criar ou editar uma voz ----------
async function edit(root, app, s) {
  const v = structuredClone(S.get('voices', s.id) || { id: uid(), name: '', files: [], consent: null, transcript: '' }), isNew = !S.get('voices', v.id); s.id = v.id;
  root.innerHTML = `${backBtn('Minhas Vozes')}<h1 style="margin-top:14px">${isNew ? 'Uma voz nova' : esc(v.name || 'Voz')}</h1>
    <div class="card"><h3>1. De quem é a voz</h3><label for="vn">Nome da voz</label><input id="vn" type="text" value="${esc(v.name)}" placeholder="Ex.: Minha voz de leitura">
      <div class="row" style="margin-top:12px"><div class="vface" id="ph">${icon('heart')}</div><label class="btn" style="margin:0">Escolher foto<input type="file" id="pf" accept="image/*" hidden></label></div>
      <label class="check" style="margin-top:14px"><input type="checkbox" id="ok" ${v.consent ? 'checked' : ''}><span>Esta voz é minha, ou tenho autorização da pessoa (ou de quem responde por ela) para criar uma voz parecida. Não vou usá-la para enganar ninguém.</span></label></div>
    <div class="card"><h3>2. Vídeos e gravações</h3><p class="small muted">Pode escolher vários de uma vez: MP4, MOV, MP3, WAV ou M4A. O som dos vídeos é tirado aqui mesmo, e nada é enviado. O ideal é a pessoa falando sozinha, sem música.</p>
      <label class="btn main" style="margin:0">Importar arquivos<input type="file" id="fi" multiple accept="${ACCEPT}" hidden></label><p class="small" id="fm" aria-live="polite" style="margin-top:8px"></p><ul class="list" id="fl"></ul></div>
    <div class="card"><h3>3. Amostra da voz</h3><p class="small muted">Junta os trechos escolhidos acima. O melhor é ter de 5 a 12 segundos no total; o limite é 30.</p><div id="sm"></div></div>
    <div class="card"><h3>4. Demonstração</h3><p class="small muted">Só aqui dá para saber se a voz ficou parecida. O texto de teste é novo: a pessoa nunca o gravou.</p>
      <p class="txt orig">${TEST}</p><div class="row"><button class="btn" id="ct">Copiar texto de teste</button><a class="btn" href="${L.VOCOLOCO}" target="_blank" rel="noopener">Abrir o VocoLoco</a><label class="btn" style="margin:0">Importar demonstração<input type="file" id="di" accept="${ACCEPT}" hidden></label></div><div id="dm" style="margin-top:10px"></div>${how()}</div>
    <div class="row"><button class="btn main" id="sv">Salvar voz</button>${isNew ? '' : '<button class="btn danger" id="dl">Excluir voz</button>'}</div>`;
  const q = x => $(x, root), alive = () => root.isConnected, leave = () => ({ view: 'list' }); back(root, app, leave());
  // Tudo é guardado a cada passo; nada se perde se o app fechar no meio.
  const keep = async (needName) => { v.name = q('#vn')?.value.trim() || v.name || ''; if (needName && !v.name) { toast('Dê um nome para a voz.'); q('#vn').focus(); return false; } await S.put('voices', { ...v, name: v.name || 'Voz sem nome' }); return true; };
  const face = async () => { const u = v.photo && await P.blobURL(v.photo); if (u && alive()) q('#ph').innerHTML = `<img src="${esc(u)}" alt="">`; }; face();
  q('#vn').onchange = () => (v.files.length || S.get('voices', v.id)) && keep();
  q('#ok').onchange = e => { v.consent = e.target.checked ? { at: Date.now() } : null; if (S.get('voices', v.id)) keep(); sample(); };
  q('#pf').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { const b = await createImageBitmap(f), k = Math.min(1, 400 / Math.min(b.width, b.height)), c = document.createElement('canvas'), m = Math.min(b.width, b.height); c.width = c.height = Math.round(m * k); c.getContext('2d').drawImage(b, (b.width - m) / 2, (b.height - m) / 2, m, m, 0, 0, c.width, c.height); const jpg = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)), old = v.photo; v.photo = await P.saveBlob(jpg); await keep(); if (old) P.deleteBlob(old); face(); } catch { toast('Não consegui abrir esta foto. Tente uma em JPG ou PNG.'); } };
  const say = t => { if (alive()) q('#fm').textContent = t; };

  // Abre a onda de um arquivo; os longos são escutados em tempo real a partir do ponto escolhido.
  const open = async (f, blob) => {
    if (pcm.has(f.id)) return pcm.get(f.id); blob ||= await L.loadBlob(f.ref); if (!blob) throw new Error('A gravação original não está neste aparelho.');
    let x; const live = async () => { const n = Math.min(60, Math.max(3, (f.dur || 60) - (f.at || 0))); return L.capture(blob, f.at || 0, n, k => say(`Escutando "${f.name}": ${Math.round(k * 100)}%. Deixe esta tela aberta.`)); };
    if (f.long) x = await live(); else try { x = await L.decode(blob); } catch { f.long = true; x = await live(); }
    while (pcm.size > 3) pcm.delete(pcm.keys().next().value); pcm.set(f.id, x); return x;
  };
  q('#fi').onchange = async e => {
    const fs = [...e.target.files]; e.target.value = ''; const bad = [];
    for (const [i, file] of fs.entries()) {
      say(`Preparando ${i + 1} de ${fs.length}: ${file.name}`);
      try {
        const sp = await L.space(); if (sp && sp.free && file.size * 1.05 > sp.free) throw new Error('não cabe no espaço livre deste aparelho');
        const dur = await L.mediaDuration(file), f = { id: uid(), name: file.name, size: file.size, type: L.typeOf(file), dur, at: 0 };
        if (dur > L.LONG_SECONDS || file.size > L.LONG_BYTES) { f.long = true; const m = await modal({ title: 'Arquivo longo', html: `<p>"${esc(file.name)}" tem ${secs(dur)}. Vou escutar 60 segundos dele. Em que minuto a pessoa fala com mais clareza?</p><label for="am">Começar no minuto</label><input id="am" type="number" min="0" step="0.5" value="0" inputmode="decimal">`, actions: [{ label: 'Pular arquivo', value: null, kind: 'ghost' }, { label: 'Continuar', kind: 'main', value: w => w.querySelector('#am').value || '0' }] }); if (m === null) continue; f.at = Math.min(Math.max(0, dur - 5), Math.max(0, Number(m) * 60)); }
        const x = await open(f, file); if (x.length < L.SR) throw new Error('tem menos de um segundo de som');
        [f.a, f.b] = L.suggest(x); const r = L.analyse(x.slice(f.a * L.SR | 0, f.b * L.SR | 0)); f.notes = r.notes; f.score = r.score; f.len = x.length / L.SR; f.peaks = peaks(x); f.use = !v.files.some(k => k.use) && r.notes.every(n => n[0] !== 'ruim');
        f.ref = await L.keepBlob(file.type ? file : new Blob([file], { type: L.typeOf(file) })); v.files.push(f); await keep(); if (!alive()) return; files();
      } catch (err) { bad.push(`${file.name}: ${err.message || 'formato não reconhecido por este aparelho'}`); }
    }
    say(bad.length ? 'Não entraram: ' + bad.map(b => b.replace(/\.+$/, '')).join('; ') + '.' : ''); if (alive()) sample();
  };
  // O desenho da onda fica guardado com a gravação: não precisa reabrir o arquivo para mostrar.
  const peaks = x => Array.from({ length: 110 }, (_, i) => { let m = 0; for (let k = Math.floor(i * x.length / 110); k < (i + 1) * x.length / 110; k += 3) m = Math.max(m, Math.abs(x[k] || 0)); return Math.round(m * 100); });
  const draw = (c, f) => { const { peaks: p, a, b, len } = f, w = c.width = c.clientWidth * 2 || 600, h = c.height = 120, g = c.getContext('2d'), cs = getComputedStyle(document.documentElement), on = cs.getPropertyValue('--lilac'), off = cs.getPropertyValue('--line'); const pk = Math.max(1, ...p), bw = w / p.length; p.forEach((m, i) => { const t = (i + .5) / p.length * len, y = Math.max(4, m / pk * h * .9); g.fillStyle = t >= a && t <= b ? on : off; g.fillRect(i * bw, (h - y) / 2, bw * .6, y); }); };
  const files = () => {
    q('#fl').innerHTML = v.files.map(f => `<li class="item" data-f="${esc(f.id)}"><b class="fname">${esc(f.name)}</b><div class="small muted">${secs(f.dur || f.len || 0)} · ${L.mb(f.size)}${f.long ? ` · ouvindo a partir de ${secs(f.at || 0)}` : ''}</div>
      <canvas class="wave" aria-hidden="true"></canvas><div class="two"><label>Início<input type="range" data-r="a" min="0" max="${f.len}" step="0.1" value="${f.a}"></label><label>Fim<input type="range" data-r="b" min="0" max="${f.len}" step="0.1" value="${f.b}"></label></div>
      <p class="small" data-t></p><div data-n></div><div class="acts"><button class="btn" data-x="play">Ouvir trecho</button><button class="btn ${f.use ? 'main' : ''}" data-x="use" aria-pressed="${!!f.use}">${f.use ? 'Na amostra' : 'Usar este trecho'}</button><button class="btn danger" data-x="del">Apagar gravação</button></div></li>`).join('');
    q('#fl').querySelectorAll('[data-f]').forEach(li => {
      const f = v.files.find(k => k.id === li.dataset.f), cv = $('canvas', li), info = () => { $('[data-t]', li).textContent = `Trecho de ${secs(f.a)} a ${secs(f.b)}: ${secs(f.b - f.a)}`; $('[data-n]', li).innerHTML = f.notes.map(([k, t]) => `<p class="small q ${k}">${esc(t)}</p>`).join(''); }; info();
      const paint = () => f.peaks && draw(cv, f); paint();
      const ensure = async () => { try { const x = await open(f); say(''); paint(); return x; } catch (e) { say(e.message); return null; } };
      li.querySelectorAll('[data-r]').forEach(r => { r.oninput = () => { f[r.dataset.r] = Number(r.value); if (f.b - f.a < 1) r.dataset.r === 'a' ? f.a = Math.max(0, f.b - 1) : f.b = Math.min(f.len, f.a + 1); info(); paint(); }; r.onchange = async () => { li.querySelector('[data-r=a]').value = f.a; li.querySelector('[data-r=b]').value = f.b; const x = await ensure(); if (!x) return; const z = L.analyse(x.slice(f.a * L.SR | 0, f.b * L.SR | 0)); f.notes = z.notes; f.score = z.score; info(); await keep(); if (f.use) sample(); }; });
      li.querySelectorAll('[data-x]').forEach(b => b.onclick = async () => {
        const a = b.dataset.x; if (a === 'play') { const x = await ensure(); if (x) listen(L.wav(x.slice(f.a * L.SR | 0, f.b * L.SR | 0))); }
        if (a === 'use') { f.use = !f.use; await keep(); files(); sample(); }
        if (a === 'del' && await confirmDialog('Apagar esta gravação?', `"${f.name}" será apagada do app para sempre. O arquivo original na sua galeria não muda.`, 'Apagar', 'danger')) { await L.dropBlob(f.ref); pcm.delete(f.id); v.files = v.files.filter(k => k !== f); await keep(); files(); sample(); }
      });
    });
  };
  // ---------- Amostra ----------
  const sig = () => JSON.stringify(v.files.filter(f => f.use).map(f => [f.id, f.a, f.b]));
  function sample() {
    if (!alive()) return; const use = v.files.filter(f => f.use), tot = use.reduce((t, f) => t + f.b - f.a, 0), box = q('#sm'), fresh = v.sample && v.sample.sig === sig();
    const tip = !use.length ? 'Escolha pelo menos um trecho acima.' : tot < 3 ? 'Muito curta: junte pelo menos 3 segundos.' : tot > 30 ? 'Passou de 30 segundos: encurte os trechos.' : !v.consent ? 'Marque a autorização no passo 1 para continuar.' : '';
    box.innerHTML = `<p>${use.length ? `Total: <b>${secs(tot)}</b>${tot > 12 && tot <= 30 ? '. Funciona, mas entre 5 e 12 segundos costuma sair melhor.' : ''}` : ''}</p>${tip ? `<p class="small q aviso">${tip}</p>` : ''}
      <div class="row">${fresh ? '' : `<button class="btn main" id="mk" ${tip ? 'disabled' : ''}>${v.sample ? 'Refazer a amostra' : 'Preparar a amostra'}</button>`}${v.sample ? `<button class="btn" id="sp1">Ouvir amostra</button><button class="btn ${fresh ? 'main' : ''}" id="ss">Salvar amostra no aparelho</button>` : ''}</div><p class="small muted" id="sx" aria-live="polite"></p>`;
    $('#mk', box)?.addEventListener('click', async () => { try { const clips = []; for (const f of use) clips.push({ x: await open(f), a: f.a, b: f.b }); say(''); const x = L.buildSample(clips), old = v.sample, b = L.wav(x); v.sample = { ref: await L.keepBlob(b), dur: x.length / L.SR, sig: sig(), at: Date.now() }; await keep(); if (old) L.dropBlob(old.ref); sample(); listen(b); } catch (e) { toast(e.message, 6000); } });
    $('#sp1', box)?.addEventListener('click', async () => { const b = await L.loadBlob(v.sample.ref); b ? listen(b) : toast('A amostra está em outro aparelho.'); });
    $('#ss', box)?.addEventListener('click', async () => { const b = await L.loadBlob(v.sample.ref); if (!b) { toast('A amostra está em outro aparelho.'); return; } hush(); const nm = 'amostra ' + safe(v.name || 'voz'); if (!P.inClaude) return save(nm + '.wav', b); const x = await L.decode(b), m = await L.toM4a(x, k => { $('#sx', box).textContent = `Preparando o arquivo: ${Math.round(k * 100)}%`; }); $('#sx', box).textContent = ''; m ? save(nm + '.m4a', m) : save(nm + '.wav', b); });
  }
  // ---------- Demonstração ----------
  const demo = () => { q('#dm').innerHTML = v.demo ? `<div class="item"><b>Demonstração guardada</b><p class="small muted" style="margin:4px 0 0">Ficou parecida? Se não, escolha outro trecho e gere de novo.</p><div class="acts"><button class="btn main" id="dh">Ouvir</button><button class="btn danger" id="dd">Tirar</button></div></div>` : '<p class="small muted">Nenhuma demonstração ainda. A voz só aparece nas listas de narração depois dela.</p>'; $('#dh', root)?.addEventListener('click', async () => { const u = await L.urlOf(v.demo.ref); u ? listen(u) : toast('Este áudio está em outro aparelho.'); }); $('#dd', root)?.addEventListener('click', async () => { const o = v.demo; v.demo = null; await keep(); L.dropBlob(o.ref); demo(); }); };
  q('#ct').onclick = () => copyText(TEST);
  q('#di').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (!v.consent) { toast('Marque a autorização no passo 1 primeiro.'); return; } try { const dur = await L.mediaDuration(f); if (!dur) throw new Error('Este aparelho não conseguiu abrir o arquivo.'); const old = v.demo; v.demo = { ref: await L.keepBlob(f.type ? f : new Blob([f], { type: L.typeOf(f) })), dur, at: Date.now() }; await keep(); if (old) L.dropBlob(old.ref); demo(); listen(f); } catch (err) { toast(err.message, 6000); } };
  q('#sv').onclick = async () => { if (!v.consent) { toast('Marque a autorização para salvar.'); q('#ok').focus(); return; } if (await keep(true)) { toast(L.ready(v) ? 'Voz salva. Ela já aparece nas listas de narração.' : 'Voz salva. Falta a demonstração para narrar com ela.', 5000); go(app, leave()); } };
  $('#dl', root)?.addEventListener('click', async () => { const n = L.narrationsOf(v.id).length; if (!await confirmDialog('Excluir esta voz?', `As gravações, a amostra${n ? ` e ${n} ${n === 1 ? 'narração' : 'narrações'}` : ''} serão apagadas para sempre deste app. Não dá para desfazer.`, 'Excluir para sempre', 'danger')) return; await L.deleteVoice(S.get('voices', v.id)); toast('Voz excluída.'); go(app, leave()); });
  files(); sample(); demo();
}

// ---------- Textos que podem ser narrados ----------
function contents() {
  const o = []; for (const b of S.list('books')) if (b.manuscrito) o.push({ g: 'Meus livros', id: b.id, title: b.title, kind: 'book', activity: 'livros' });
  for (const s of S.list('stories')) if (s.complete) o.push({ g: 'Acervo de histórias', id: s.id, title: s.title, kind: 'story', activity: s.activity || (['curiosidades', 'aprender'].includes(s.style) ? 'aprender' : 'historia') });
  for (const [g, act, items] of READY) for (const it of items) o.push({ g: 'Prontas: ' + g, id: it.id, title: it.title, kind: 'calm', activity: act }); return o;
}
async function textOf(c) {
  if (c.kind === 'book') { const b = S.get('books', c.id); return b ? openBook(b) : null; }
  const s = c.kind === 'story' ? S.get('stories', c.id) : READY.flatMap(r => r[2]).find(x => x.id === c.id); return s ? { paras: s.paragraphs, chapters: [{ p: 0, title: '' }] } : null;
}
async function playNarr(app, n) {
  const c = contents().find(x => x.id === n.contentId); if (!c) { toast('O texto desta narração não está mais no app.'); return; }
  const first = n.parts.find(p => p.audio) || n.parts[0]; hush();
  if (c.kind === 'book') { await readOriginal(app, S.get('books', c.id), first.p); N.setVoice('minha:' + n.voiceId); return; }
  const t = await textOf(c); playNarration(app, { id: c.id, title: c.title, paragraphs: t.paras, startParagraph: first.p, kind: c.kind, activity: c.activity }); N.setVoice('minha:' + n.voiceId);
}
async function create(root, app, s) {
  const vs = S.list('voices'), cs = contents(), pre = s.content; let sel = cs.find(c => c.id === pre?.id) || cs[0], chapters = [];
  const groups = [...new Set(cs.map(c => c.g))];
  root.innerHTML = `${backBtn('Minhas Vozes')}<h1 style="margin-top:14px">Narrar um texto</h1><form class="card" id="f"><label for="nv">Voz</label><select id="nv">${vs.map(v => `<option value="${esc(v.id)}">${esc(v.name)}${L.ready(v) ? '' : ' (sem demonstração)'}</option>`).join('')}</select>
    <label for="nc">Texto</label><select id="nc">${groups.map(g => `<optgroup label="${esc(g)}">${cs.filter(c => c.g === g).map(c => `<option value="${esc(c.id)}" ${c === sel ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</optgroup>`).join('')}</select>
    <div id="chr" hidden><label for="nh">Capítulo</label><select id="nh"></select></div><p class="small muted" id="inf" style="margin-top:12px"></p><button class="btn main" id="ok">Dividir em trechos</button></form>
    <p class="small muted">Para narrar um texto colado ou um documento, adicione-o antes em <a href="#biblioteca" id="lib">Acervo › Adicionar um texto meu</a>.</p>`;
  back(root, app, { view: 'list' }); const q = x => $(x, root); q('#lib').onclick = () => { app.state.libTab = 'acervo'; };
  let t = null; const range = () => { const i = Number(q('#nh').value); return chapters.length > 1 && i >= 0 ? [chapters[i].p, chapters[i + 1]?.p ?? t.paras.length] : [0, t.paras.length]; };
  const info = () => { if (!t) return; const [a, b] = range(), ch = t.paras.slice(a, b).reduce((n, p) => n + p.length, 0); q('#inf').textContent = `Cerca de ${fmtLeft(ch / 14)} de áudio, em uns ${Math.max(1, Math.ceil(ch / 1700))} trechos. Você cola um trecho de cada vez no VocoLoco.`; };
  const load = async () => { sel = cs.find(c => c.id === q('#nc').value); t = await textOf(sel); if (!root.isConnected) return; chapters = t.chapters; q('#chr').hidden = chapters.length < 2; q('#nh').innerHTML = chapters.map((c, i) => `<option value="${i}" ${pre?.id === sel.id && pre.chapter === i ? 'selected' : ''}>${esc(c.title || 'Capítulo ' + (i + 1))}</option>`).join('') + '<option value="-1">O livro inteiro</option>'; info(); };
  q('#nc').onchange = load; q('#nh').onchange = info; await load();
  q('#f').onsubmit = async e => {
    e.preventDefault(); const [a, b] = range(), parts = L.splitParts(t.paras, a, b); if (!parts.length) { toast('Não há texto para narrar aqui.'); return; }
    const vid = q('#nv').value, ch = chapters.length > 1 && Number(q('#nh').value) >= 0 ? chapters[Number(q('#nh').value)].title : '', same = L.narrationsOf(vid, sel.id).find(n => n.parts.length === parts.length && n.parts[0].h === parts[0].h && n.parts.at(-1).h === parts.at(-1).h);
    if (same) return go(app, { view: 'narr', id: same.id });
    const n = { id: uid(), voiceId: vid, contentId: sel.id, title: sel.title + (ch ? ' · ' + ch : ''), from: a, to: b, parts }; await L.saveNarr(n); go(app, { view: 'narr', id: n.id });
  };
}

// ---------- Uma narração, trecho por trecho ----------
async function narr(root, app, s) {
  let n = S.get('narrations', s.id); if (!n) return go(app, { view: 'list' });
  const v = S.get('voices', n.voiceId), c = contents().find(x => x.id === n.contentId), t = c && await textOf(c); if (!root.isConnected) return;
  const texts = t ? L.splitParts(t.paras, n.from, n.to) : [], valid = i => texts[i]?.h === n.parts[i].h, broken = n.parts.some((_, i) => !valid(i));
  const back0 = `${backBtn('Minhas Vozes')}<h1 style="margin-top:14px">${esc(n.title)}</h1>`;
  const show = () => {
    const d = L.doneParts(n), nx = n.parts.findIndex(p => !p.audio);
    root.innerHTML = `${back0}<p class="muted">Voz: ${esc(v?.name || 'excluída')} · ${d} de ${n.parts.length} trechos prontos</p><div class="bar" style="margin-bottom:14px"><i style="width:${d / n.parts.length * 100}%"></i></div>
      ${broken ? notice('O texto mudou depois que esta narração foi dividida. Os trechos que não batem mais não serão tocados. Comece uma narração nova para esta parte.') : ''}
      <div class="row" style="margin-bottom:14px">${d ? '<button class="btn main" id="pl">Ouvir a narração</button>' : ''}<a class="btn" href="${L.VOCOLOCO}" target="_blank" rel="noopener">Abrir o VocoLoco</a>${nx >= 0 ? `<label class="btn" style="margin:0">Importar vários áudios<input type="file" id="many" multiple accept="${ACCEPT}" hidden></label>` : ''}</div>
      ${how(v)}<p class="small" id="nm" aria-live="polite"></p>
      <ul class="list">${n.parts.map((p, i) => `<li class="item ${i === nx ? 'nextp' : ''}"><b>Trecho ${i + 1}${p.audio ? ` · ${secs(p.audio.dur)}` : ''}</b>${p.audio && L.oddLength(p.chars, p.audio.dur) ? '<p class="small q aviso">A duração não combina com este texto. Confira se é o áudio certo.</p>' : ''}<p class="small muted clamp">${esc(texts[i]?.text || '')}</p>
        <div class="acts"><button class="btn ${i === nx ? 'main' : ''}" data-c="copy" data-i="${i}" ${valid(i) ? '' : 'disabled'}>Copiar texto</button>${p.audio ? `<button class="btn" data-c="hear" data-i="${i}">Ouvir</button>` : ''}<label class="btn" style="margin:0">${p.audio ? 'Trocar áudio' : 'Importar áudio'}<input type="file" data-one="${i}" accept="${ACCEPT}" hidden></label></div></li>`).join('')}</ul>
      <div class="row" style="margin-top:16px">${d ? '<button class="btn" id="xp">Exportar áudio</button>' : ''}<button class="btn danger" id="rm">Excluir narração</button></div>`;
    back(root, app, { view: 'list' }); const q = x => $(x, root), msg = t => { if (q('#nm')) q('#nm').textContent = t; };
    q('#pl')?.addEventListener('click', () => { if (!v || !L.ready(v)) { toast('Adicione a demonstração desta voz antes, em Editar.', 5000); return; } playNarr(app, n); });
    root.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => { const i = Number(b.dataset.i); if (b.dataset.c === 'copy') copyText(texts[i].text); else { const u = await L.urlOf(n.parts[i].audio.ref); u ? listen(u) : toast('Este áudio está em outro aparelho.'); } });
    const put = async pairs => { const bad = []; for (const [i, f] of pairs) { msg(`Guardando o trecho ${i + 1}…`); try { const r = await L.attach(n, i, f); if (!r) return; n = r.n; } catch (e) { bad.push(e.message); } } if (!root.isConnected) return; show(); if (bad.length) $('#nm', root).textContent = bad.join(' '); };
    root.querySelectorAll('[data-one]').forEach(x => x.onchange = () => x.files[0] && put([[Number(x.dataset.one), x.files[0]]]));
    q('#many')?.addEventListener('change', async e => {
      const fs = [...e.target.files].sort((a, b) => a.name.localeCompare(b.name, 'pt', { numeric: true })), free = n.parts.map((p, i) => p.audio ? -1 : i).filter(i => i >= 0), pairs = fs.slice(0, free.length).map((f, k) => [free[k], f]); if (!pairs.length) return;
      const ok = await modal({ title: 'Confira a ordem', html: `<ul class="list">${pairs.map(([i, f]) => `<li class="small"><b>Trecho ${i + 1}</b>: ${esc(f.name)}</li>`).join('')}</ul>${fs.length > free.length ? '<p class="small muted">Os arquivos a mais ficam de fora.</p>' : ''}`, actions: [{ label: 'Cancelar', value: false, kind: 'ghost' }, { label: 'Importar assim', value: true, kind: 'main' }] }); if (ok) put(pairs);
    });
    q('#xp')?.addEventListener('click', async () => { try { msg('Juntando os trechos…'); const { blob, ext } = await L.joinAudio(n); await save(`${safe(n.title)}.${ext}`, blob); msg(''); } catch (e) { msg(e.message); } });
    q('#rm').onclick = async () => { if (await confirmDialog('Excluir esta narração?', 'Os áudios dela serão apagados deste aparelho. O texto e a voz continuam.', 'Excluir', 'danger')) { await L.deleteNarr(n); go(app, { view: 'list' }); } };
  };
  show();
}
