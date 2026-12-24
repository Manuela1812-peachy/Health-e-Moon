// Constelação de ideias, Pote de pensamentos e Correio das Estrelas.
import { S } from '../store.js';
import { P } from '../platform.js';
import { AI } from '../ai.js';
import { $, esc, icon, toast, notice, uid, modal, confirmDialog, copyText, lastMorning, fmtDateTime, sleep, localDate } from '../ui.js';
import { audioChoices } from './parts.js';

export const CATS = [
  ['livros', 'Livros e personagens'], ['projetos', 'Aplicativos e projetos'], ['aleatorios', 'Pensamentos aleatórios'],
  ['amanha', 'Tarefas de amanhã'], ['preocupacoes', 'Preocupações e sentimentos'], ['semcat', 'Ainda sem categoria'],
];
const catName = k => (CATS.find(c => c[0] === k) || CATS[5])[1];

export const tonightNotes = () => { const b = lastMorning(S.settings().morning); return S.list('notes').filter(n => !n.archived && n.createdAt >= b); };
export const mailNotes = () => { const b = lastMorning(S.settings().morning); return S.list('notes').filter(n => !n.archived && n.createdAt < b); };

// Salva imediatamente. O texto original é preservado mesmo depois de editado.
export function saveNote({ text, category = 'semcat', kind = 'nota', recording = null }) {
  return S.put('notes', { id: uid(), text, original: text, category, kind, recording, archived: false });
}

const hashPos = id => { let h = 2166136261; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return [8 + (h % 840) / 10, 10 + ((h >>> 10) % 640) / 10, 1.6 + ((h >>> 20) % 20) / 10]; };

function skySVG(notes) {
  const bg = Array.from({ length: 40 }, (_, i) => { const [x, y] = hashPos('bg' + i); return `<circle cx="${x}" cy="${y * .56}" r=".25" fill="#fff" opacity=".35"/>`; }).join('');
  return `<svg viewBox="0 0 100 56.25" aria-label="Céu com ${notes.length} ${notes.length === 1 ? 'estrela' : 'estrelas'} desta noite">
    ${bg}
    ${notes.map(n => { const [x, y, r] = hashPos(n.id); return `<g class="star" tabindex="0" role="button" data-id="${esc(n.id)}" aria-label="${esc(n.text.slice(0, 60))}" style="transform-origin:${x}px ${y * .56}px"><circle class="twinkle" cx="${x}" cy="${y * .56}" r="${r * 1.5}" fill="#fbf1d6" opacity=".2"/><circle cx="${x}" cy="${y * .56}" r="${r * .6}" fill="#fbf1d6"/></g>`; }).join('')}
    <g transform="translate(88 44)" aria-hidden="true"><rect x="-4" y="-5" width="8" height="1.5" rx=".5" fill="#c3b0f0"/><path d="M-3.6 -3.5h7.2v1c1.2 1 1.2 2.6 1.2 4v3a1.5 1.5 0 0 1-1.5 1.5h-6.6a1.5 1.5 0 0 1-1.5-1.5v-3c0-1.4 0-3 1.2-4z" fill="#c3b0f022" stroke="#c3b0f0" stroke-width=".5"/></g>
  </svg>`;
}

function noteItem(n, { mail = false } = {}) {
  const sug = n.aiCategory && n.aiCategory !== n.category ? `<span class="chip ai">Sugestão da IA: ${esc(catName(n.aiCategory))}</span> <button class="btn ghost" data-act="accept" data-id="${esc(n.id)}" style="min-height:36px;padding:4px 10px">Aceitar</button>` : '';
  return `<li class="item"><div class="txt">${esc(n.text)}</div>
    ${n.text !== n.original ? `<details style="margin:8px 0 0"><summary class="small muted">Ver o que você escreveu originalmente</summary><div class="orig">${esc(n.original)}</div></details>` : ''}
    ${n.recording ? `<audio controls preload="none" data-rec="${esc(n.id)}" style="width:100%;margin-top:8px"></audio>` : ''}
    <div class="small muted" style="margin-top:6px">${fmtDateTime(n.createdAt)} · ${esc(catName(n.category))} ${sug}</div>
    <div class="acts"><button class="btn" data-act="edit" data-id="${esc(n.id)}">Editar</button><button class="btn" data-act="copy" data-id="${esc(n.id)}">Copiar</button>
    ${mail ? `<button class="btn" data-act="archive" data-id="${esc(n.id)}">Arquivar</button>` : ''}<button class="btn danger" data-act="del" data-id="${esc(n.id)}">Apagar</button></div></li>`;
}

async function editNote(n) {
  const r = await modal({ title: 'Editar registro', html: `<label for="et">Texto</label><textarea id="et">${esc(n.text)}</textarea>
    <label for="ec">Categoria</label><select id="ec">${CATS.map(([k, v]) => `<option value="${k}" ${k === n.category ? 'selected' : ''}>${v}</option>`).join('')}</select>
    ${n.original !== n.text ? `<p class="small muted" style="margin-top:10px">Original guardado:</p><div class="orig">${esc(n.original)}</div>` : ''}`,
    actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Salvar', kind: 'main', value: w => ({ text: w.querySelector('#et').value.trim(), category: w.querySelector('#ec').value }) }] });
  if (r && r.text) { await S.put('notes', { ...n, ...r }); toast('Atualizado.'); }
}

async function handleAct(e, app) {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const n = S.get('notes', b.dataset.id); if (!n) return;
  const a = b.dataset.act;
  if (a === 'edit') await editNote(n);
  if (a === 'copy') await copyText(n.text);
  if (a === 'archive') { await S.put('notes', { ...n, archived: true }); toast('Arquivado.'); }
  if (a === 'unarchive') { await S.put('notes', { ...n, archived: false }); toast('Voltou para o correio.'); }
  if (a === 'accept') await S.put('notes', { ...n, category: n.aiCategory });
  if (a === 'del' && await confirmDialog('Apagar registro?', 'Este registro será apagado para sempre.', 'Apagar', 'danger')) {
    if (n.recording) await P.deleteBlob(n.recording.ref);
    await S.del('notes', n.id); toast('Apagado.');
  }
  app.rerender();
}
async function attachAudio(root) {
  for (const el of root.querySelectorAll('audio[data-rec]')) { const n = S.get('notes', el.dataset.rec); const u = await P.blobURL(n?.recording?.ref); if (u) el.src = u; else el.replaceWith(Object.assign(document.createElement('p'), { className: 'small muted', textContent: 'A gravação está guardada em outro aparelho.' })); }
}

export function render(root, app, name) {
  if (name === 'correio') return correio(root, app);
  const notes = tonightNotes();
  const dict = P.dictation();
  const canRec = P.canRecord();
  root.innerHTML = `
    <div class="sky" id="sky">${skySVG(notes)}</div>
    <h2>O que está passando pela sua cabecinha hoje?</h2>
    <p class="muted">Podemos guardar tudo para amanhã.</p>
    <div class="card">
      <label for="cap" class="sr">Seu pensamento</label>
      <textarea id="cap" data-draft="estrela" placeholder="Escreva do seu jeito. Salva na hora.">${esc(app.draft.get('estrela'))}</textarea>
      <p class="muted small" id="partial" aria-live="polite"></p>
      <label for="ccat">Categoria (opcional)</label>
      <select id="ccat">${CATS.map(([k, v]) => `<option value="${k}" ${k === 'semcat' ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <div class="row" style="margin-top:12px">
        <button class="btn main" id="save">${icon('star')} Guardar estrela</button>
        ${dict ? `<button class="btn" id="dict" aria-pressed="false">${icon('mic')} Falar (vira texto)</button>` : ''}
        ${canRec ? `<button class="btn" id="rec" aria-pressed="false">${icon('rec')} Gravar voz</button>` : ''}
      </div>
      ${!dict ? `<p class="muted small" style="margin-top:8px">Para falar em vez de digitar aqui, use o microfone do teclado do seu aparelho.</p>` : ''}
    </div>
    <div class="row" style="margin:6px 0 16px"><button class="btn pink" id="jar" ${notes.length ? '' : 'disabled'}>${icon('jar')} Guardar tudo no pote</button>
      ${AI.available() ? `<button class="btn" id="ai" ${notes.length ? '' : 'disabled'}>Sugerir categorias com IA</button>` : ''}
      <a class="btn ghost" href="#correio">Correio das Estrelas</a></div>
    <div id="jarout"></div>
    <h3>Estrelas desta noite (${notes.length})</h3>
    <div id="lists">${notes.length ? CATS.map(([k, v]) => { const ns = notes.filter(n => n.category === k); return ns.length ? `<div class="cat-sec"><h3>${esc(v)} <span class="chip">${ns.length}</span></h3><ul class="list">${ns.map(n => noteItem(n)).join('')}</ul></div>` : ''; }).join('') : '<p class="empty">Nenhuma estrela ainda. O céu está tranquilo.</p>'}</div>`;

  const cap = $('#cap', root);
  $('#save', root).onclick = async () => {
    const t = cap.value.trim(); if (!t) { cap.focus(); return; }
    await saveNote({ text: t, category: $('#ccat', root).value });
    app.draft.clear('estrela'); cap.value = ''; toast('Estrela guardada.'); app.rerender();
  };
  root.addEventListener('click', e => handleAct(e, app));
  $('#sky', root).addEventListener('click', e => { const s = e.target.closest('.star'); if (s) { const n = S.get('notes', s.dataset.id); if (n) editNote(n).then(() => app.rerender()); } });
  $('#sky', root).addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.star')) { e.preventDefault(); e.target.closest('.star').dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
  attachAudio(root);

  // Ditado: fala vira texto no campo.
  let listening = false;
  if (dict) $('#dict', root).onclick = async e => {
    const btn = e.currentTarget;
    if (listening) { await dict.stop(); return; }
    listening = true; btn.setAttribute('aria-pressed', 'true'); btn.lastChild.textContent = ' Parar';
    dict.start(t => $('#partial', root).textContent = t, t => { cap.value = (cap.value ? cap.value + ' ' : '') + t.trim(); cap.dispatchEvent(new Event('input', { bubbles: true })); $('#partial', root).textContent = ''; },
      () => { listening = false; btn.setAttribute('aria-pressed', 'false'); btn.lastChild.textContent = ' Falar (vira texto)'; })
      .catch(err => { listening = false; btn.setAttribute('aria-pressed', 'false'); toast(err?.code === 'not_granted' ? 'Microfone não permitido. Você pode digitar.' : 'O ditado não funcionou agora. Você pode digitar.'); });
  };

  // Gravação de voz (fica só no aparelho).
  let recorder = null, chunks = [], t0 = 0;
  if (canRec) $('#rec', root).onclick = async e => {
    const btn = e.currentTarget;
    if (recorder) { recorder.stop(); return; }
    if (!(await AI.consent('recordings'))) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recorder = new MediaRecorder(stream); chunks = []; t0 = Date.now();
      recorder.ondataavailable = ev => ev.data.size && chunks.push(ev.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }); recorder = null;
        btn.setAttribute('aria-pressed', 'false'); btn.lastChild.textContent = ' Gravar voz';
        const ref = await P.saveBlob(blob, { preferCloud: false });
        const secs = Math.round((Date.now() - t0) / 1000);
        let text = cap.value.trim() || `Gravação de voz (${secs}s)`;
        await saveNote({ text, category: $('#ccat', root).value, kind: 'voz', recording: { ref, mime: blob.type, seconds: secs } });
        if (P.server) transcribe(blob, text);
        app.draft.clear('estrela'); toast('Gravação guardada neste aparelho.'); app.rerender();
      };
      recorder.start(); btn.setAttribute('aria-pressed', 'true'); btn.lastChild.textContent = ' Parar gravação';
    } catch (err) { recorder = null; toast('Não foi possível usar o microfone aqui. Você pode digitar ou usar o microfone do teclado.'); }
  };

  $('#ai', root)?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    if (!(await AI.consent('organize'))) return;
    btn.disabled = true; btn.textContent = 'Organizando…';
    try {
      const list = tonightNotes().map(n => ({ id: n.id, texto: n.original }));
      const prompt = `Você organiza anotações noturnas de uma escritora em categorias. NÃO desenvolva ideias, não sugira tarefas, não reescreva nada. Apenas classifique.
Categorias permitidas (use a chave): livros (livros e personagens), projetos (aplicativos e projetos), aleatorios (pensamentos aleatórios), amanha (tarefas de amanhã), preocupacoes (preocupações e sentimentos).
Responda somente JSON: um array de objetos {"id": "...", "categoria": "chave"}.
Anotações: ${JSON.stringify(list)}`;
      const res = await AI.ask(prompt, { tier: 'quick', json: true });
      let n = 0;
      for (const r of Array.isArray(res) ? res : []) {
        const note = S.get('notes', r.id); if (!note || !CATS.some(c => c[0] === r.categoria)) continue;
        await S.put('notes', { ...note, aiCategory: r.categoria, ...(note.category === 'semcat' ? {} : {}) }); n++;
      }
      toast(n ? 'Sugestões prontas. Você decide se aceita cada uma.' : 'A IA não trouxe sugestões.');
      app.rerender();
    } catch (err) { toast(AI.errorText(err)); btn.disabled = false; btn.textContent = 'Sugerir categorias com IA'; }
  });

  $('#jar', root).onclick = async () => {
    const svg = $('#sky svg', root); svg.classList.add('jar-anim');
    svg.querySelectorAll('.star').forEach((s, i) => { const [x, y] = hashPos(s.dataset.id); s.style.transitionDelay = (i * .12) + 's'; s.style.transform = `translate(${88 - x}px, ${43 - y * .56}px) scale(.3)`; s.style.opacity = '0'; });
    await sleep(2600);
    for (const n of tonightNotes()) if (!n.inJar) await S.put('notes', { ...n, inJar: true });
    const ac = audioChoices(app);
    $('#jarout', root).innerHTML = `<div class="card soft"><p class="jarmsg">Suas ideias estão seguras comigo. Você não precisa ficar acordada para não perdê-las.</p>
      <p class="muted" style="text-align:center">Amanhã de manhã elas chegam no Correio das Estrelas.</p>${ac.html}
      <div class="row" style="margin-top:10px;justify-content:center"><button class="btn" id="jdim">Escurecer a tela</button></div></div>`;
    ac.bind(root); $('#jdim', root).onclick = () => app.startDim(8);
    $('#jarout', root).scrollIntoView({ behavior: 'smooth' });
  };
}

async function transcribe(blob, fallback) {
  try {
    const r = await P.serverFetch('/api/transcribe', { method: 'POST', headers: { 'content-type': blob.type }, body: blob });
    if (!r.ok) return; const { text } = await r.json(); if (!text) return;
    const n = S.list('notes').find(x => x.text === fallback && x.kind === 'voz');
    if (n) S.put('notes', { ...n, text, original: text, transcribed: true });
  } catch {}
}

// ---------- Correio das Estrelas ----------
function correio(root, app) {
  const st = S.settings();
  const notes = mailNotes(); const archived = S.list('notes').filter(n => n.archived);
  const [h, m] = st.morning.split(':').map(Number); const now = new Date();
  const stillNight = now.getHours() < h || (now.getHours() === h && now.getMinutes() < m);
  const tab = app.state.mailTab || 'novos';
  const groups = [['ondeparei', 'Onde você parou', notes.filter(n => n.kind === 'ondeparei')], ...CATS.map(([k, v]) => [k, v, notes.filter(n => n.kind !== 'ondeparei' && n.category === k)])];
  root.innerHTML = `<a class="btn ghost" href="#constelacao">${icon('back')} Constelação</a>
    <h1 style="margin-top:14px">Correio das Estrelas</h1>
    ${stillNight && !app.state.peek ? `<div class="card soft"><p>Ainda é noite. O correio chega às <b>${esc(st.morning)}</b>. Descanse; está tudo guardado.</p><button class="btn ghost" id="peek">Ver mesmo assim</button></div>` : `
    <div class="tabs-in"><button aria-pressed="${tab === 'novos'}" data-tab="novos">Chegaram (${notes.length})</button><button aria-pressed="${tab === 'arq'}" data-tab="arq">Arquivados (${archived.length})</button></div>
    ${tab === 'novos' ? (notes.length ? `<div class="row" style="margin-bottom:14px"><button class="btn" id="copyall">Copiar tudo</button>${P.canDownload() ? '<button class="btn" id="exp">Exportar (.md)</button>' : ''}<button class="btn" id="archall">Arquivar tudo</button></div>
      ${groups.map(([k, v, ns]) => ns.length ? `<div class="cat-sec"><h3>${esc(v)}</h3><ul class="list">${ns.map(n => noteItem(n, { mail: true })).join('')}</ul></div>` : '').join('')}`
      : '<p class="empty">Nada no correio. Quando você guardar estrelas à noite, elas chegam aqui de manhã.</p>')
      : (archived.length ? `<ul class="list">${archived.map(n => noteItem(n).replace('data-act="copy"', 'data-act="unarchive"').replace('>Copiar<', '>Devolver ao correio<')).join('')}</ul>` : '<p class="empty">Nada arquivado.</p>')}`}
    <p class="muted small" style="margin-top:16px">O correio nunca manda alertas à noite. Horário da manhã: ${esc(st.morning)} (mude em Ajustes).</p>`;
  $('#peek', root)?.addEventListener('click', () => { app.state.peek = true; app.rerender(); });
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { app.state.mailTab = b.dataset.tab; app.rerender(); });
  const md = () => `# Correio das Estrelas\n\n${groups.map(([k, v, ns]) => ns.length ? `## ${v}\n\n${ns.map(n => `- ${n.text.replace(/\n/g, '\n  ')} _(${fmtDateTime(n.createdAt)})_`).join('\n')}\n` : '').join('\n')}`;
  $('#copyall', root)?.addEventListener('click', () => copyText(md()));
  $('#exp', root)?.addEventListener('click', () => P.download(`correio-das-estrelas-${localDate()}.md`, md(), 'text/markdown;charset=utf-8').catch(() => toast('O download não foi concluído.')));
  $('#archall', root)?.addEventListener('click', async () => { if (!await confirmDialog('Arquivar tudo?', 'Os registros saem do correio e ficam em Arquivados.', 'Arquivar')) return; for (const n of notes) await S.put('notes', { ...n, archived: true }); app.rerender(); });
  root.addEventListener('click', e => handleAct(e, app));
  attachAudio(root);
}
