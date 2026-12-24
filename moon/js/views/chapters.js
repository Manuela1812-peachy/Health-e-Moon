// Meus livros por capítulos: detecta os capítulos do manuscrito, deixa corrigir à mão,
// procurar um trecho e escolher de onde a leitura começa. O texto nunca é alterado.
import { S } from '../store.js';
import { N, detectChapters } from '../narrator.js';
import { AI } from '../ai.js';
import { $, esc, icon, toast, modal } from '../ui.js';
import { bookPos, fmtLeft } from './parts.js';

const cache = { key: '', paras: [], auto: [] };
export async function openBook(b) {
  const key = b.id + '|' + (b.manuscrito?.at || 0);
  if (cache.key !== key) {
    const paras = (await S.getText(b.id, 'manuscrito')).split(/\n+/).map(s => s.trim()).filter(Boolean);
    Object.assign(cache, { key, paras, auto: detectChapters(paras) });
  }
  const own = (b.chapters || []).filter(c => c.p < cache.paras.length);
  return { paras: cache.paras, chapters: own.length ? own : cache.auto, manual: own.length > 0 };
}
export async function readOriginal(app, b, from) {
  toast('Abrindo o manuscrito…');
  const { paras, chapters } = await openBook(b);
  if (!paras.length) { toast('O manuscrito está vazio.'); return; }
  let at = from !== undefined ? { p: from, s: 0 } : bookPos(b); if (at.p >= paras.length) at = { p: 0, s: 0 };
  N.load({ meta: { id: b.id, title: b.title, kind: 'book' }, paragraphs: paras, chapters, startParagraph: at.p, startSeg: at.s, activity: 'livros', loop: false, pauseFactor: 1.2 });
  if (S.settings().mode !== 'texto' && await AI.voiceOk()) N.play();
  app.go('ouvir');
}

export function chaptersView(root, app) {
  const id = app.state.chaptersFor, b = S.get('books', id);
  if (!b?.manuscrito) { app.state.chaptersFor = null; app.rerender(); return; }
  root.innerHTML = `<button class="btn ghost" id="back">${icon('back')} ${esc(b.title)}</button><h1 style="margin-top:14px">Capítulos</h1><div id="cl"><p class="muted">Abrindo o manuscrito…</p></div>`;
  $('#back', root).onclick = () => { app.state.chaptersFor = null; app.state.bookId = id; app.rerender(); };
  draw();
  async function draw() {
    const book = S.get('books', id), { paras, chapters, manual } = await openBook(book); if (!root.isConnected) return;
    const at = bookPos(book), cur = chapters.reduce((k, c, i) => c.p <= at.p ? i : k, 0);
    const secs = i => { let n = 0; for (let p = chapters[i].p; p < (chapters[i + 1]?.p ?? paras.length); p++) n += paras[p].length; return n / (14 * N.rate); };
    const save = list => S.put('books', { ...S.get('books', id), chapters: list }).then(draw), copy = () => chapters.map(c => ({ ...c }));
    const box = $('#cl', root);
    box.innerHTML = `<p class="muted">${chapters.length === 1 && !chapters[0].title ? 'Não encontrei títulos de capítulo neste texto. Procure um trecho abaixo para marcar onde cada capítulo começa.' : `${chapters.length} ${manual ? 'capítulos, organizados por você.' : 'partes encontradas pelos títulos do texto.'}`}</p>
      ${at.p ? `<div class="card soft"><p>Você parou em <b>${esc(chapters[cur].title || 'Texto completo')}</b>, com ${Math.round(at.p / paras.length * 100)}% do livro lido.</p><button class="btn main" id="cont">Continuar a leitura</button></div>` : ''}
      <div class="card"><label for="find" style="margin-top:0">Procurar um trecho para começar</label><input id="find" type="text" placeholder="Ex.: a porta do rinque"><ul class="list" id="found" style="margin-top:10px"></ul></div>
      <ul class="list">${chapters.map((c, i) => `<li class="item"><b>${esc(c.title || 'Texto completo')}</b><div class="small muted">~${fmtLeft(secs(i))}${at.p && i === cur ? ' · você está aqui' : ''}</div>
        <div class="acts"><button class="btn main" data-c="play" data-i="${i}">Ouvir daqui</button><button class="btn" data-c="name" data-i="${i}">Renomear</button>${i ? `<button class="btn" data-c="join" data-i="${i}">Juntar ao anterior</button>` : ''}</div></li>`).join('')}</ul>
      ${manual ? '<div class="row" style="margin-top:12px"><button class="btn ghost" id="redo">Voltar aos capítulos detectados</button></div>' : ''}`;
    $('#cont', box)?.addEventListener('click', () => readOriginal(app, S.get('books', id)));
    $('#redo', box)?.addEventListener('click', () => save(null));
    box.querySelectorAll('[data-c]').forEach(x => x.onclick = async () => {
      const i = Number(x.dataset.i), a = x.dataset.c;
      if (a === 'play') readOriginal(app, S.get('books', id), chapters[i].p);
      if (a === 'join') { const l = copy(); l.splice(i, 1); save(l); }
      if (a === 'name') { const t = await modal({ title: 'Nome do capítulo', html: `<input id="ct" type="text" value="${esc(chapters[i].title)}">`, actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Salvar', kind: 'main', value: w => w.querySelector('#ct').value.trim() }] }); if (t) { const l = copy(); l[i].title = t; save(l); } }
    });
    const nm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    $('#find', box).oninput = e => {
      const k = nm(e.target.value.trim()), out = []; if (k.length > 2) for (let p = 0; p < paras.length && out.length < 12; p++) if (nm(paras[p]).includes(k)) out.push(p);
      $('#found', box).innerHTML = out.map(p => { const i = Math.max(0, nm(paras[p]).indexOf(k) - 50); return `<li class="item"><div class="small">${i ? '…' : ''}${esc(paras[p].slice(i, i + 170))}…</div><div class="acts"><button class="btn main" data-fp="${p}">Ouvir daqui</button><button class="btn" data-fc="${p}">Começar capítulo aqui</button></div></li>`; }).join('') || (k.length > 2 ? '<li class="muted small">Nada encontrado.</li>' : '');
      box.querySelectorAll('[data-fp]').forEach(x => x.onclick = () => readOriginal(app, S.get('books', id), Number(x.dataset.fp)));
      box.querySelectorAll('[data-fc]').forEach(x => x.onclick = async () => {
        const p = Number(x.dataset.fc), t = await modal({ title: 'Novo capítulo', html: `<label for="ct">Nome</label><input id="ct" type="text" value="${esc(paras[p].length < 60 ? paras[p] : 'Capítulo ' + (chapters.filter(c => c.p < p).length + 1))}">`, actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Marcar', kind: 'main', value: w => w.querySelector('#ct').value.trim() }] });
        if (t) { const l = copy().filter(c => c.p !== p); if (l[0] && !l[0].title && l[0].p === 0) l[0].title = 'Começo'; l.push({ p, title: t }); save(l.sort((a, c) => a.p - c.p)); toast('Capítulo marcado.'); }
      });
    };
  }
}
