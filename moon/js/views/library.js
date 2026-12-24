// Biblioteca dos sonhos: universos literários, importação, cinco modos de narração, capas e acervo.
import { S, TEXT_KINDS } from '../store.js';
import { P } from '../platform.js';
import { A, PRESETS } from '../audio.js';
import { N, resolveVoice, errorText } from '../narrator.js';
import { LEARN, COMFORT } from '../content.js';
import { AI } from '../ai.js';
import { extractText } from '../importers.js';
import { $, esc, icon, toast, notice, uid, modal, confirmDialog, copyText, fmtDate, localDate } from '../ui.js';
import { renderPlayer, playNarration, playReady, CALM, RELAX, storyPos, localPos, modePills, setMode, tweak, noVoiceNotice, voiceName } from './parts.js';
import { readOriginal, chaptersView } from './chapters.js';
import { coverSection, bindCover, paintCover } from './covers.js';

const SEED = [
  { title: 'O Gelo Que Nos Cerca', characters: 'Alice e Alícia', colors: ['#8fb6e8', '#253a70'] },
  { title: 'Project Imperium', characters: 'Lionelly e Dawson', colors: ['#c9a0dc', '#3d2560'] },
  { title: 'Os Esquecidos', characters: 'Íris e Cael', colors: ['#9fd3c7', '#21434c'] },
];
// Modos de narração
export const MODES = [
  ['original', 'História original', 'Narra exatamente o manuscrito, palavra por palavra.'],
  ['desenvolvida', 'História desenvolvida', 'Transforma a grade de capítulos em narrativa.'],
  ['ineditas', 'Cenas inéditas', 'Momentos novos entre os seus personagens, sem mudar o manuscrito oficial.'],
  ['dormir', 'História para dormir', 'Seus personagens em situações tranquilas, com narração mais lenta.'],
  ['boba', 'História boba', 'Engraçada e carinhosa: com os seus personagens, ou totalmente original (escolha "Nenhum").'],
  ['inventada', 'História inventada', 'Totalmente original, criada do zero: uma borboleta, um farol, o que vier.'],
  ['curiosidades', 'Fatos curiosos', 'Fatos curiosos sobre um assunto que você escolhe, contados com calma.'],
  ['aprender', 'Me ensinando algo', 'Uma aula tranquila sobre um assunto que você escolhe.'],
];
// Tons (cenas inéditas e história para dormir). Também cobre os estilos das histórias da v1.
export const TONES = [['cotidiano', 'Cotidiano tranquilo'], ['romance', 'Romance aconchegante'], ['cuidado', 'Cuidado e proteção'], ['alternativo', 'Universo alternativo'], ['surpresa', 'Surpreenda-me']];
const DURATIONS = [10, 20, 30, 45, 60];
const styleName = k => k === 'meu' ? 'Texto meu' : (MODES.find(s => s[0] === k) || TONES.find(s => s[0] === k) || [k, k])[1];
const PALETTE = [['#f4bcd3', '#5a2a4e'], ['#c3b0f0', '#2f2766'], ['#8fa8e8', '#1f2c5c'], ['#f2c27a', '#4e3220'], ['#9fe0b5', '#1d4434']];
// Ritmo da narração por modo: velocidade e pausas.
const PACE = { dormir: { rateFactor: .9, pauseFactor: 1.7 }, inventada: { rateFactor: .95, pauseFactor: 1.4 }, boba: { rateFactor: 1, pauseFactor: 1 }, curiosidades: { rateFactor: .97, pauseFactor: 1.5 }, aprender: { rateFactor: .97, pauseFactor: 1.5 }, default: { rateFactor: 1, pauseFactor: 1.2 } };
const pace = m => PACE[m] || PACE.default;

const KINDS = [
  ['manuscrito', 'Manuscrito completo', 'Lido palavra por palavra na História original. O app nunca altera o texto.'],
  ['sinopse', 'Sinopse', 'A história em poucas linhas ou páginas.'],
  ['grade', 'Grade de capítulos', 'Um capítulo por linha ou bloco, ex.: "Capítulo 3 – Alice volta ao rinque…". Base da História desenvolvida.'],
  ['fichas', 'Personagens: fichas e anotações', 'Personalidade, aparência, jeito de falar, relações, manias.'],
  ['biblia', 'Bíblia do universo', 'Regras do mundo, lugares, história, vocabulário.'],
  ['notas', 'Outras anotações', 'Qualquer coisa que ajude a entender o livro.'],
];

// Cria os três universos iniciais só uma vez, e só se a leitura dos dados foi confirmada.
export async function seedIfNeeded() {
  const st = S.settings();
  if (st.seeded || S.fromCache || S.source === 'local-copy') return;
  if (S.list('books').length === 0) {
    for (const [i, b] of SEED.entries()) await S.put('books', { id: uid(), title: b.title, characters: b.characters, summary: '', colors: b.colors, order: i, seed: true });
  }
  await S.saveSettings({ seeded: true });
}

const hasAny = b => TEXT_KINDS.some(k => b[k]);
const material = b => hasAny(b) ? 'completo' : b.summary?.trim() ? 'resumo' : 'nenhum';
const MAT = { completo: 'Com material do livro', resumo: 'Só resumo', nenhum: 'Material necessário' };

// Divide a grade em capítulos.
export function parseGrade(text) {
  const head = /^\s*(cap[ií]tulo|cap\.|parte|chapter|ato)\s*[\divxlc]+|^\s*\d{1,3}\s*[.)\-–—:]/i;
  const items = []; let cur = null;
  for (const l of text.split('\n')) {
    if (head.test(l)) { if (cur) items.push(cur); cur = { title: l.trim(), body: l.trim() }; }
    else if (cur && l.trim()) cur.body += '\n' + l.trim();
  }
  if (cur) items.push(cur);
  if (items.length >= 2) return items.map(i => ({ title: i.title.slice(0, 90), body: i.body }));
  return text.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).map(b => ({ title: b.split('\n')[0].slice(0, 90), body: b }));
}

export function render(root, app, name) {
  if (name === 'ouvir') return ouvir(root, app);
  if (app.state.chaptersFor) return chaptersView(root, app);
  if (app.state.storyFor !== undefined && app.state.storyFor !== null) return storyForm(root, app);
  if (app.state.bookId) return bookDetail(root, app);
  const tab = app.state.libTab || 'estante';
  root.innerHTML = `<h1>Biblioteca dos sonhos</h1>
    <div class="tabs-in"><button aria-pressed="${tab === 'estante'}" data-tab="estante">Estante</button><button aria-pressed="${tab === 'acervo'}" data-tab="acervo">Acervo de histórias</button><button aria-pressed="${tab === 'prontas'}" data-tab="prontas">Prontas para ouvir</button></div>
    <div id="body"></div>`;
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { app.state.libTab = b.dataset.tab; app.rerender(); });
  if (tab === 'acervo') return acervo($('#body', root), app);
  if (tab === 'prontas') return prontas($('#body', root), app);
  const books = S.list('books').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.createdAt - b.createdAt);
  const body = $('#body', root);
  body.innerHTML = `<div class="row" style="margin-bottom:14px"><button class="btn main" id="new">Adicionar livro</button><button class="btn" id="story">Criar uma história</button></div>
    <div class="shelf">${books.map(b => `<button class="book" data-id="${esc(b.id)}"><div class="cover" style="--c1:${esc(b.colors?.[0] || '#5b4aa8')};--c2:${esc(b.colors?.[1] || '#2a2456')}" data-cover="${esc(b.id)}"><b>${esc(b.title)}</b></div><small>${esc(b.characters || '')}</small><small>${MAT[material(b)]}</small></button>`).join('')}</div>
    ${books.length ? '' : '<p class="empty">Sua estante está vazia. Adicione um livro.</p>'}`;
  for (const b of books) paintCover(body.querySelector(`[data-cover="${CSS.escape(b.id)}"]`), b);
  body.querySelectorAll('.book').forEach(b => b.onclick = () => { app.state.bookId = b.dataset.id; app.rerender(); });
  $('#new', body).onclick = async () => {
    const r = await modal({ title: 'Novo livro', html: '<label for="nt">Título</label><input id="nt" type="text"><label for="nc">Personagens principais</label><input id="nc" type="text">', actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Adicionar', kind: 'main', value: w => ({ title: w.querySelector('#nt').value.trim(), characters: w.querySelector('#nc').value.trim() }) }] });
    if (!r?.title) return;
    const id = uid(); await S.put('books', { id, ...r, summary: '', colors: PALETTE[books.length % PALETTE.length], order: books.length });
    app.state.bookId = id; app.rerender();
  };
  $('#story', body).onclick = () => { app.state.storyFor = books[0]?.id || ''; app.rerender(); };
}

const newMs = id => { localPos.set(id, null); return { readPos: 0, readSeg: 0, posAt: Date.now(), chapters: null }; };
// ---------- Detalhe do livro ----------
function bookDetail(root, app) {
  const b = S.get('books', app.state.bookId);
  if (!b) { app.state.bookId = null; return render(root, app, 'biblioteca'); }
  const sec = ([kind, label, hint]) => {
    const meta = b[kind];
    return `<div class="card"><h3>${label}</h3><p class="muted small">${hint}</p>
      <p id="st-${kind}" class="small">${meta ? `${esc(meta.name || 'Texto colado')} · ${Number(meta.words || 0).toLocaleString('pt-BR')} palavras · atualizado em ${fmtDate(meta.at)}` : 'Nada adicionado ainda.'}</p>
      <div class="row"><label class="btn" style="margin:0">Importar (PDF, DOCX, TXT)<input type="file" accept=".pdf,.docx,.txt,.md,text/plain,application/pdf" data-import="${kind}" hidden></label>
      ${kind !== 'manuscrito' ? `<button class="btn" data-edit="${kind}">Escrever ou editar aqui</button>` : !meta ? '<button class="btn" data-edit="manuscrito">Colar o texto</button>' : ''}
      ${meta ? `<button class="btn" data-view="${kind}">Ver trecho</button><button class="btn danger" data-del="${kind}">Excluir</button>` : ''}</div></div>`;
  };
  root.innerHTML = `<button class="btn ghost" id="back">${icon('back')} Estante</button>
    <div class="row" style="margin:14px 0;align-items:flex-start">
      <div style="width:130px"><div class="cover" id="cv" style="--c1:${esc(b.colors?.[0] || '#5b4aa8')};--c2:${esc(b.colors?.[1] || '#2a2456')}"><b>${esc(b.title)}</b></div></div>
      <div style="flex:1;min-width:220px"><h1>${esc(b.title)}</h1><p class="muted">${esc(b.characters || '')}</p><span class="chip">${MAT[material(b)]}</span>
        <div class="row" style="margin-top:12px"><button class="btn main" id="mk">Criar história</button>${b.manuscrito ? `<button class="btn" id="read">${b.readPos ? 'Continuar a leitura original' : 'Ouvir a história original'}</button><button class="btn" id="chs">Capítulos</button>` : ''}</div></div>
    </div>
    ${material(b) === 'nenhum' ? notice('Este universo ainda não tem material. Para que as histórias não inventem fatos, adicione pelo menos um resumo, a sinopse, a grade ou o manuscrito.', 'info') : ''}
    ${coverSection(b)}
    <form class="card" id="info"><label for="bt">Título</label><input id="bt" type="text" value="${esc(b.title)}">
      <label for="bc">Personagens principais</label><input id="bc" type="text" value="${esc(b.characters || '')}">
      <label for="bs">Resumo</label><textarea id="bs" style="min-height:140px">${esc(b.summary || '')}</textarea>
      <div class="row" style="margin-top:10px"><button class="btn main">Salvar</button><label class="btn" style="margin:0">Importar resumo de arquivo<input type="file" accept=".pdf,.docx,.txt,.md,text/plain,application/pdf" id="impres" hidden></label></div></form>
    ${KINDS.map(sec).join('')}
    <div class="row"><button class="btn danger" id="delbook">Excluir livro</button></div>
    <p class="muted small" id="busy" aria-live="polite"></p>`;
  paintCover($('#cv', root), b); bindCover(root, b, app);
  $('#back', root).onclick = () => { app.state.bookId = null; app.rerender(); };
  $('#mk', root).onclick = () => { app.state.storyFor = b.id; app.rerender(); };
  $('#read', root)?.addEventListener('click', () => readOriginal(app, S.get('books', b.id)));
  $('#chs', root)?.addEventListener('click', () => { app.state.chaptersFor = b.id; app.rerender(); });
  $('#info', root).onsubmit = async e => { e.preventDefault(); await S.put('books', { ...S.get('books', b.id), title: $('#bt', root).value.trim() || b.title, characters: $('#bc', root).value.trim(), summary: $('#bs', root).value }); toast('Salvo.'); app.rerender(); };
  const busy = t => $('#busy', root).textContent = t;
  $('#impres', root).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { busy(`Lendo ${f.name}…`); const t = await extractText(f); $('#bs', root).value = t; busy(''); toast('Texto colocado no resumo. Toque em Salvar.'); }
    catch (err) { busy(''); toast(err.message || 'Não consegui importar.'); }
  };
  root.querySelectorAll('[data-import]').forEach(inp => inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return; const kind = inp.dataset.import; const label = KINDS.find(k => k[0] === kind)[1];
    try {
      busy(`Lendo ${f.name}…`);
      const text = await extractText(f);
      const words = text.split(/\s+/).filter(Boolean).length;
      if (b[kind] && !(await confirmDialog('Substituir?', `Já existe um texto em "${label}". O novo arquivo (${words.toLocaleString('pt-BR')} palavras) vai substituí-lo.`, 'Substituir'))) { busy(''); return; }
      busy('Guardando…');
      await S.setText(b.id, kind, text);
      await S.put('books', { ...S.get('books', b.id), [kind]: { name: f.name, words, chars: text.length, at: Date.now() }, ...(kind === 'manuscrito' ? newMs(b.id) : {}) });
      toast(`Importado: ${words.toLocaleString('pt-BR')} palavras.`); app.rerender();
    } catch (err) { busy(''); toast(err.message || 'Não consegui importar.'); }
  });
  root.querySelectorAll('[data-edit]').forEach(btn => btn.onclick = async () => {
    const kind = btn.dataset.edit; busy('Abrindo…'); const cur = await S.getText(b.id, kind); busy('');
    const r = await modal({ title: KINDS.find(k => k[0] === kind)[1], html: `<textarea id="tx" style="min-height:50vh">${esc(cur)}</textarea>`, actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Salvar', kind: 'main', value: w => w.querySelector('#tx').value }] });
    if (r === null || r === undefined) return;
    busy('Guardando…'); await S.setText(b.id, kind, r);
    await S.put('books', { ...S.get('books', b.id), [kind]: r.trim() ? { name: 'Escrito no app', words: r.split(/\s+/).filter(Boolean).length, chars: r.length, at: Date.now() } : null, ...(kind === 'manuscrito' ? newMs(b.id) : {}) });
    app.rerender();
  });
  root.querySelectorAll('[data-view]').forEach(btn => btn.onclick = async () => {
    const t = await S.getText(b.id, btn.dataset.view);
    modal({ title: 'Trecho', html: `<p class="muted small">Primeiros 3.000 caracteres de ${t.length.toLocaleString('pt-BR')}.</p><div class="txt" style="max-height:55vh;overflow:auto">${esc(t.slice(0, 3000))}</div>` });
  });
  root.querySelectorAll('[data-del]').forEach(btn => btn.onclick = async () => {
    const kind = btn.dataset.del; if (!await confirmDialog('Excluir este texto?', 'O texto será apagado do app. O arquivo original no seu aparelho não é afetado.', 'Excluir', 'danger')) return;
    await S.setText(b.id, kind, ''); await S.put('books', { ...S.get('books', b.id), [kind]: null }); app.rerender();
  });
  $('#delbook', root).onclick = async () => {
    if (!await confirmDialog('Excluir livro?', `"${b.title}", com todos os textos e a capa guardados no app, será apagado. As histórias já salvas continuam no acervo.`, 'Excluir livro', 'danger')) return;
    for (const k of TEXT_KINDS) if (b[k]) await S.setText(b.id, k, '');
    if (b.coverRef) await P.deleteBlob(b.coverRef);
    await S.del('books', b.id); app.state.bookId = null; app.rerender();
  };
}

// ---------- Recuperar contexto literário ----------
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const STOP = new Set('para com uma que como mais sem dos das nos nas pela pelo sobre entre quando onde porque muito muita isso esse essa este esta eles elas ele ela depois antes ainda tambem bem capitulo'.split(' '));
const cut = (t, n, what) => t.length > n ? t.slice(0, n) + `\n[…${what} continua]` : t;
async function gather(b, request, mode, chapter) {
  const parts = [];
  if (b.summary?.trim()) parts.push(`RESUMO DO LIVRO:\n${cut(b.summary.trim(), 5000, 'resumo')}`);
  const get = k => b[k] ? S.getText(b.id, k) : '';
  const [sinopse, fichas, biblia, notas, grade] = await Promise.all(['sinopse', 'fichas', 'biblia', 'notas', 'grade'].map(get));
  if (sinopse) parts.push(`SINOPSE:\n${cut(sinopse, 6000, 'sinopse')}`);
  if (fichas) parts.push(`PERSONAGENS (fichas e anotações):\n${cut(fichas, 9000, 'fichas')}`);
  if (biblia) parts.push(`BÍBLIA DO UNIVERSO:\n${cut(biblia, 8000, 'bíblia')}`);
  if (notas) parts.push(`OUTRAS ANOTAÇÕES DA AUTORA:\n${cut(notas, 4000, 'anotações')}`);
  if (grade && mode !== 'desenvolvida') parts.push(`GRADE DE CAPÍTULOS (visão geral):\n${cut(grade, 3000, 'grade')}`);
  if (b.manuscrito) {
    const ms = await S.getText(b.id, 'manuscrito');
    const keys = [...new Set(norm(`${b.characters || ''} ${request || ''} ${chapter?.body || ''}`).split(/[^a-z0-9]+/).filter(w => w.length > 3 && !STOP.has(w)))];
    const calm = mode === 'desenvolvida' ? [] : ['dormir', 'sono', 'cama', 'abraco', 'chuva', 'silencio', 'descanso', 'carinho', 'noite', 'cha', 'sorriso', 'calma'];
    const passages = []; for (let i = 0; i < ms.length; i += 1400) passages.push({ i, t: ms.slice(i, i + 1600) });
    for (const p of passages) { const n = norm(p.t); p.s = keys.reduce((a, k) => a + (n.split(k).length - 1) * 3, 0) + calm.reduce((a, k) => a + (n.includes(k) ? 1 : 0), 0); }
    const top = passages.sort((a, b) => b.s - a.s).slice(0, 8).sort((a, b) => a.i - b.i);
    if (top.length) parts.push(`TRECHOS DO MANUSCRITO (para voz, personalidade e relações; não copie):\n${top.map(p => '…' + p.t.trim() + '…').join('\n\n')}`);
  }
  return parts.join('\n\n');
}

// ---------- Assuntos (fatos curiosos / aprender): o app aprende os favoritos ----------
const STARTER_TOPICS = ['Psicologia', 'História', 'Idiomas', 'Literatura', 'Astronomia', 'Oceanos', 'Gatos', 'Mitologia', 'História da escrita', 'Línguas e palavras', 'Plantas', 'Música', 'Sonhos', 'Animais curiosos'];
export function topicsSorted() {
  const t = S.settings().topics || {};
  const score = ([, v]) => (v.n || 0) + (v.fav ? 5 : 0) + ((v.last || 0) > Date.now() - 14 * 864e5 ? 1 : 0);
  const used = Object.entries(t).sort((a, b) => score(b) - score(a)).map(([k, v]) => ({ name: k, ...v }));
  const rest = STARTER_TOPICS.filter(s => !t[s]).map(name => ({ name, n: 0 }));
  return [...used, ...rest];
}
async function useTopic(name, fav) {
  const t = { ...(S.settings().topics || {}) }; const cur = t[name] || { n: 0 };
  t[name] = { ...cur, n: (cur.n || 0) + (fav === undefined ? 1 : 0), last: Date.now(), ...(fav !== undefined ? { fav } : {}) };
  await S.saveSettings({ topics: t });
}
const TOPIC_MODES = ['curiosidades', 'aprender'];
const activityOf = m => TOPIC_MODES.includes(m) ? 'aprender' : m === 'original' ? 'livros' : 'historia';
const BOOK_MODES = ['original', 'desenvolvida', 'ineditas', 'dormir'];

// ---------- Formulário de história ----------
function storyForm(root, app) {
  const st = S.settings(); const books = S.list('books').sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const sel = app.state.storyFor || books[0]?.id;
  const lastMode = app.state.lastMode || 'dormir';
  const topics = topicsSorted();
  root.innerHTML = `<button class="btn ghost" id="back">${icon('back')} Biblioteca</button>
    <h1 style="margin-top:14px">Uma história para hoje</h1>
    ${AI.available() ? '' : notice('Criar histórias novas precisa de IA: funciona quando o app está aberto no Claude, ou com um servidor configurado em Ajustes. A história original e as histórias já salvas funcionam sempre.', 'info')}
    <form class="card" id="f">
      <label>O que vamos ouvir?</label>
      <div class="pills">${MODES.map(([k, v]) => `<label><input type="radio" name="mode" value="${k}" ${k === lastMode ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>
      <p class="muted small" id="modehint" style="margin-top:6px"></p>
      <div id="bookrow"><label for="u">Universo</label><select id="u"><option value="" id="nobook">Nenhum — história original, sem meus livros</option>${books.map(b => `<option value="${esc(b.id)}" ${b.id === sel ? 'selected' : ''}>${esc(b.title)} — ${esc(b.characters || '')}</option>`).join('')}</select></div>
      <div id="chaprow"><label for="ch">Capítulo da grade</label><select id="ch"></select></div>
      <div id="toprow"><label>Assunto <span class="muted small">(os que você mais escolhe ficam primeiro)</span></label>
        <div class="pills" id="tchips">${topics.slice(0, 10).map((t, i) => `<label><input type="radio" name="topic" value="${esc(t.name)}" ${i === 0 ? 'checked' : ''}><span>${t.fav ? '★ ' : ''}${esc(t.name)}</span></label>`).join('')}</div>
        <label for="tnew">Ou escreva outro assunto</label><input id="tnew" type="text" placeholder="Ex.: borboletas, vulcões, origem do chá">
        <label class="check"><input type="checkbox" id="tfav"> Marcar o assunto escolhido como favorito</label></div>
      <div id="mat"></div>
      <div id="tonerow"><label>Tom</label><div class="pills">${TONES.map(([k, v], i) => `<label><input type="radio" name="tone" value="${k}" ${i === 0 ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div></div>
      <div id="genopts">
        <label>Duração</label><div class="pills">${DURATIONS.map(d => `<label><input type="radio" name="dur" value="${d}" ${d === 20 ? 'checked' : ''}><span>${d} min</span></label>`).join('')}</div>
        <label for="durc">Ou outra duração (minutos)</label><input id="durc" type="number" min="3" max="120" inputmode="numeric" placeholder="Ex.: 15">
        <label for="req">Pedido (opcional)</label>
        <textarea id="req" data-draft="pedido" style="min-height:80px">${esc(app.draft.get('pedido'))}</textarea>
        <p class="muted small" style="margin:4px 0">Pode deixar em branco: a IA inventa sozinha. Ou peça ideias:</p>
        <div class="row"><button class="btn" type="button" id="ideas" ${AI.available() ? '' : 'disabled'}>Me dê ideias</button></div>
        <div class="pills" id="ideaout" style="margin-top:8px"></div>
      </div>
      <h3 style="margin-top:16px">Voz</h3>
      ${noVoiceNotice()}<p class="small muted" id="vnow"></p>
      ${modePills('nmode')}
      <label for="spd">Velocidade: <span id="spdv"></span></label><input id="spd" type="range" min="0.5" max="1.5" step="0.05" value="${N.rate}">
      <div class="row" style="margin-top:6px"><button class="btn ghost" type="button" id="prev">Ouvir prévia da voz</button><a class="btn ghost" href="#vozes">Trocar de voz</a></div>
      <label for="amb">Som ambiente</label><select id="amb"><option value="">Nenhum</option>${PRESETS.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" id="loop" ${st.loop ? 'checked' : ''}> Repetir em looping quando acabar</label>
      <label class="check" id="saverow"><input type="checkbox" id="save" checked> Guardar no acervo (texto)</label>
      <label class="check"><input type="checkbox" id="tmr"> Ligar o temporizador com a duração escolhida</label>
      <div class="row" style="margin-top:12px"><button class="btn main" id="go">Começar</button></div>
    </form>`;
  const f = $('#f', root);
  let chapters = [];
  const mode = () => f.querySelector('[name=mode]:checked').value;
  const loadChapters = async b => {
    chapters = b?.grade ? parseGrade(await S.getText(b.id, 'grade')) : [];
    $('#ch', f).innerHTML = chapters.map((c, i) => `<option value="${i}">${esc(c.title)}</option>`).join('');
    upd();
  };
  const upd = () => {
    const md = mode();
    if (md !== 'boba' && !$('#u', f).value && books[0]) { $('#u', f).value = sel || books[0].id; loadChapters(S.get('books', $('#u', f).value)); return; }
    const b = S.get('books', $('#u', f).value); const m = b ? material(b) : 'nenhum';
    $('#modehint', f).textContent = MODES.find(x => x[0] === md)[2];
    $('#bookrow', f).hidden = !(BOOK_MODES.includes(md) || md === 'boba');
    $('#nobook', f).hidden = $('#nobook', f).disabled = md !== 'boba';
    $('#chaprow', f).hidden = md !== 'desenvolvida';
    $('#toprow', f).hidden = !TOPIC_MODES.includes(md);
    $('#tonerow', f).hidden = !['ineditas', 'dormir', 'inventada'].includes(md);
    $('#genopts', f).hidden = md === 'original';
    $('#saverow', f).hidden = md === 'original';
    $('#req', f).placeholder = { boba: b ? 'Ex.: Dawson tentando ensinar Lionelly a fazer bolo.' : 'Ex.: uma lontra que abre uma livraria só para corujas.', inventada: 'Ex.: uma borboleta que coleciona cheiros de chuva.', desenvolvida: 'Ex.: dar mais tempo à conversa no corredor.', dormir: 'Ex.: Lionelly adormecendo no peito de Dawson durante a chuva.', curiosidades: 'Ex.: foco nos mais estranhos.', aprender: 'Ex.: comece do básico.' }[md] || 'Ex.: Alice e Alícia descansando depois da patinação.';
    let html = '', ok = AI.available();
    if (md === 'original') { ok = !!b?.manuscrito; if (!ok) html = notice('Este livro ainda não tem manuscrito. Importe na página do livro para ouvir a história original.', 'info'); }
    else if (md === 'desenvolvida') { if (!b?.grade) { ok = false; html = notice('Este livro ainda não tem grade de capítulos. Importe ou escreva na página do livro.', 'info'); } else if (!chapters.length) ok = false; }
    else if ((BOOK_MODES.includes(md) || (md === 'boba' && b)) && m === 'nenhum') { ok = false; html = notice('Sem material, a história teria que inventar fatos do seu universo. Adicione pelo menos um resumo primeiro, ou escolha "Nenhum" na História boba.', 'info'); }
    else if (BOOK_MODES.includes(md) || (md === 'boba' && b)) html = `<p class="small muted" style="margin-top:6px">Material: ${MAT[m]}${m === 'resumo' ? ' — a história vai se basear só no resumo.' : ''}</p>`;
    $('#mat', f).innerHTML = html; $('#go', f).disabled = !ok;
  };
  f.addEventListener('change', e => {
    if (e.target.id === 'u') loadChapters(S.get('books', e.target.value)); else upd();
  });
  $('#tnew', f).oninput = e => { if (e.target.value.trim()) f.querySelectorAll('[name=topic]').forEach(r => r.checked = false); };
  const spd = $('#spd', f); const act = () => activityOf(mode()), showSpd = () => { $('#spdv', f).textContent = Number(spd.value).toFixed(2).replace('.', ',') + '×'; $('#vnow', f).textContent = 'Quem vai ler: ' + voiceName(resolveVoice('', act())) + '.'; };
  spd.oninput = showSpd; spd.onchange = () => tweak({ rate: Number(spd.value) }).then(() => { f.querySelector('[name=nmode][value=pessoal]').checked = true; });
  f.querySelectorAll('[name=nmode]').forEach(x => x.onchange = () => { setMode(x.value); spd.value = N.rate; showSpd(); }); f.querySelectorAll('[name=mode]').forEach(x => x.addEventListener('change', showSpd)); showSpd();
  if (app.state.boba === 'nenhum') $('#u', f).value = '';
  loadChapters(S.get('books', $('#u', f).value));
  $('#back', root).onclick = () => { app.state.storyFor = null; app.rerender(); };
  $('#prev', root).onclick = async () => {
    const v = resolveVoice('', act()); if (!(await AI.voiceOk(v))) return;
    N.preview(v).catch(e => toast(errorText(e), 6000));
  };
  const topicValue = () => $('#tnew', f).value.trim() || f.querySelector('[name=topic]:checked')?.value || 'qualquer assunto bonito';
  $('#ideas', f).onclick = async e => {
    const btn = e.currentTarget; const md = mode(); const b = S.get('books', $('#u', f).value);
    if (!(await AI.consent('stories'))) return;
    btn.disabled = true; btn.textContent = 'Pensando…';
    try {
      const about = TOPIC_MODES.includes(md) ? `sobre o assunto "${topicValue()}"` : (b && md !== 'inventada' ? `com os personagens ${b.characters || ''} do livro "${b.title}" (sem inventar fatos canônicos)` : 'completamente originais, sem relação com livros');
      const list = await AI.ask(`Sugira 5 ideias curtas (no máximo 14 palavras cada), em português do Brasil, para "${MODES.find(x => x[0] === md)[1]}" ${about}. Tom calmo, nada assustador. Gostos da ouvinte: ${S.settings().profile || '—'}. Responda só com um array JSON de 5 strings.`, { json: true });
      $('#ideaout', f).innerHTML = (Array.isArray(list) ? list : []).slice(0, 5).map(t => `<label><input type="radio" name="idea" value="${esc(String(t))}"><span>${esc(String(t))}</span></label>`).join('');
      $('#ideaout', f).querySelectorAll('input').forEach(r => r.onchange = () => { $('#req', f).value = r.value; $('#req', f).dispatchEvent(new Event('input', { bubbles: true })); });
    } catch (err) { toast(AI.errorText(err)); }
    btn.disabled = false; btn.textContent = 'Outras ideias';
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const md = mode(); app.state.lastMode = md;
    const needBook = BOOK_MODES.includes(md);
    const b = (needBook || md === 'boba') && $('#u', f).value ? S.get('books', $('#u', f).value) : null; if (needBook && !b) return;
    app.state.boba = md === 'boba' && !b ? 'nenhum' : null;
    let tone = f.querySelector('[name=tone]:checked')?.value || 'cotidiano';
    S.saveSettings({ loop: $('#loop', f).checked });
    if (!(await AI.voiceOkFor(activityOf(md)))) return;
    const amb = $('#amb', f).value; if (amb !== '') A.applyMix(PRESETS[amb].levels);
    const minutes = Math.min(120, Math.max(3, Number($('#durc', f).value) || Number(f.querySelector('[name=dur]:checked')?.value || 20)));
    if ($('#tmr', f).checked) A.startTimer(md === 'original' ? minutes : minutes + 5, S.settings().fadeMinutes);
    N.loop = $('#loop', f).checked;
    app.state.storyFor = null;
    if (md === 'original') return readOriginal(app, b);
    if (!(await AI.consent('stories'))) return;
    if (tone === 'surpresa') tone = TONES[Math.floor(Math.random() * 4)][0];
    let topic = null;
    if (TOPIC_MODES.includes(md)) { topic = topicValue(); await useTopic(topic); if ($('#tfav', f).checked) await useTopic(topic, true); }
    const chIdx = Number($('#ch', f).value || 0);
    generate(app, { book: b, mode: md, tone, topic, minutes, request: $('#req', f).value.trim(), save: $('#save', f).checked, chapter: md === 'desenvolvida' ? { idx: chIdx, ...chapters[chIdx], total: chapters.length } : null });
    app.draft.clear('pedido');
  };
}

// ---------- Geração em partes (a narração começa antes de terminar) ----------
export const gen = { active: false, error: '', story: null, ctrl: null, opts: null, k: 0 };
const INTRO = 'Respire fundo… e se acomode. A história já vai começar.';
function clean(text) {
  return text.replace(/\r/g, '').replace(/^\s*(t[íi]tulo|title)\s*:.*$/im, '').replace(/[#*_`>]+/g, '').split(/\n\s*\n|\n(?=\S)/).map(s => s.trim()).filter(s => s.length > 1);
}
const VOICE_RULES = 'ESCRITA PARA SER OUVIDA: frases de tamanho variado, mais curtas que longas; pontuação que marque o fôlego (vírgulas, reticências em pausas suaves); diálogos curtos com quem fala sempre claro; nada de listas, siglas ou números escritos em algarismos.';
const BOOK_FIDELITY = book => `do livro "${book?.title}" (personagens principais: ${book?.characters || 'ver material'})`;
function buildPrompt({ book, mode, tone, topic, request, parent, chapter }, ctx, k, parts, per, tail) {
  const profile = S.settings().profile;
  const heads = {
    desenvolvida: () => `Transforme em narrativa em prosa o capítulo abaixo da grade de capítulos ${BOOK_FIDELITY(book)}.
REGRAS: siga os acontecimentos do capítulo na ordem da grade, sem acrescentar acontecimentos importantes que não estejam nela; desenvolva cenas, sensações e diálogos coerentes com as personalidades, as relações e as regras do universo descritas no MATERIAL. Não contradiga o material. Esta é uma versão narrada: o manuscrito oficial não muda.
TOM: o do próprio livro, contado com uma narração serena; momentos tensos são contados com suavidade, sem detalhes gráficos.
CAPÍTULO ${chapter.idx + 1} de ${chapter.total} — ${chapter.title}:\n${chapter.body}`,
    ineditas: () => `Escreva uma cena inédita entre os personagens ${BOOK_FIDELITY(book)}.
REGRAS: um momento novo, que não está no manuscrito, fiel às personalidades, à voz, às relações e às regras do universo do MATERIAL. Não invente fatos canônicos novos (passado, segredos, regras do mundo); se faltar informação, mantenha vago. Esta cena é NÃO CANÔNICA.
TOM: ${styleName(tone)}; caloroso e envolvente, sem suspense pesado, violência ou ganchos que deixem a ouvinte sem sono.`,
    dormir: () => `Escreva uma história para ajudar uma escritora a adormecer, com os personagens ${BOOK_FIDELITY(book)}.
REGRAS: use apenas fatos presentes no MATERIAL; não invente fatos canônicos novos; preserve personalidades, voz, relações e regras do universo. Esta história é NÃO CANÔNICA.
TOM: ${styleName(tone)}; muito calmo, lento, sensorial e seguro. Sem conflitos, suspense, perigo ou ganchos. Ritmo que desacelera aos poucos.`,
    boba: () => book ? `Escreva uma história boba e divertida com os personagens ${BOOK_FIDELITY(book)}: uma situação absurda, engraçada e carinhosa, como um episódio fora da história oficial.
REGRAS: fiel às personalidades e ao jeito de falar do MATERIAL (é daí que vem a graça); não invente fatos canônicos (passado, segredos); NÃO CANÔNICA; humor gentil; nada tenso; termine num clima de sono.`
      : `Escreva uma história completamente boba e encantadora, SEM nenhuma relação com os livros da ouvinte, pensada para alguém com este perfil: ${profile || 'escritora que gosta de histórias variadas'}.
REGRAS: humor gentil, absurdo e carinhoso; personagens originais (nada de personagens conhecidos de outras obras); nada assustador, triste ou tenso; termine de um jeito tranquilo e sonolento.`,
    inventada: () => `Escreva uma história completamente original, com personagens e mundo novos, SEM relação com os livros da ouvinte nem com outras obras conhecidas. Pode ser sobre qualquer coisa pequena e bonita — uma borboleta, um farol, uma padaria na lua. Gostos da ouvinte, para inspirar: ${profile || '—'}.
TOM: ${styleName(tone)}; acolhedor, delicado, sem tensão nem ganchos; termine em paz, num clima de sono.`,
    curiosidades: () => `Narre, como uma conversa calma ao pé do ouvido antes de dormir, uma sequência de fatos curiosos sobre: ${topic}.
REGRAS: use SOMENTE fatos bem estabelecidos e verdadeiros; se não tiver certeza de algo, não inclua; não invente números nem datas. Explique cada fato com simplicidade e encanto, ligando um ao outro. Nada assustador ou angustiante. Ao final, desacelere e convide ao descanso.`,
    aprender: () => `Ensine algo sobre: ${topic}, como uma aula particular tranquila para ouvir antes de dormir.
REGRAS: comece do básico e vá aos poucos, uma ideia por vez, com exemplos do dia a dia e pequenas recapitulações; somente informação correta e bem estabelecida (se não tiver certeza, deixe de fora); sem listas, fale como uma pessoa explicando com carinho. Ao final, resuma em poucas frases e convide ao descanso.`,
  };
  const head = heads[mode]();
  const usesMaterial = book && mode !== 'inventada' && !TOPIC_MODES.includes(mode);
  return `Escreva em português do Brasil.
${head}${request ? `\nPEDIDO ESPECIAL DA OUVINTE: ${request}` : ''}${parent ? `\nCONTINUAÇÃO de "${parent.title}". Final anterior (não repita o que já foi dito): ${parent.paragraphs.join('\n\n').slice(-1500)}` : ''}
${VOICE_RULES}
FORMATO: apenas parágrafos de prosa separados por linha em branco; sem títulos, markdown ou listas.${k === 1 ? ' Na primeira linha escreva "TÍTULO: " seguido de um título curto; depois o texto.' : ''}
EXTENSÃO: cerca de ${per} palavras. Esta é a parte ${k} de ${parts}. ${k < parts ? 'Não encerre ainda; pare num momento tranquilo.' : mode === 'desenvolvida' ? 'É a parte final: termine o capítulo num ponto de repouso.' : 'É a parte final: termine com tudo em paz, num clima de sono.'}
${tail ? `TEXTO ATÉ AGORA (continue a partir daqui, sem repetir):\n${tail}\n` : ''}${usesMaterial ? `\nMATERIAL:\n${ctx || '(sem material)'}` : ''}`;
}
const titleFor = ({ book, mode, topic }) => mode === 'curiosidades' ? `Fatos curiosos: ${topic}` : mode === 'aprender' ? `Aprendendo: ${topic}` : mode === 'inventada' ? 'História inventada' : book?.title || 'História boba';
async function generate(app, opts, resume = null) {
  const { book, mode = 'dormir', tone, topic, minutes, request, save, parent, chapter } = opts;
  const words = minutes * 110, parts = Math.max(1, Math.ceil(words / 900)), per = Math.round(words / parts);
  const story = resume || { id: uid(), bookId: book?.id || null, bookTitle: titleFor(opts), title: 'Em preparo', style: mode, tone: tone || null, topic: topic || null, chapterIdx: chapter?.idx ?? null, minutes, request, paragraphs: [], canon: false, favorite: false, position: 0, complete: false, parentId: parent?.id || null };
  Object.assign(gen, { active: true, error: '', story, opts, ctrl: new AbortController() });
  if (!resume) {
    N.load({ meta: { id: story.id, title: story.title, kind: 'story', posOffset: 1 }, paragraphs: [INTRO], complete: false, activity: activityOf(mode), ...pace(mode) });
    if (S.settings().mode !== 'texto') N.play(); // fala a introdução já no toque (libera a voz no iPhone)
    app.go('ouvir');
  }
  const usesMaterial = book && mode !== 'inventada' && !TOPIC_MODES.includes(mode);
  const ctx = usesMaterial ? await gather(book, request, mode, chapter) : '';
  for (let k = resume ? Math.max(1, gen.k) : 1; k <= parts; k++) {
    gen.k = k;
    const tail = story.paragraphs.join('\n\n').slice(-2000);
    try {
      const out = await AI.ask(buildPrompt({ ...opts, mode }, ctx, k, parts, per, tail), { tier: mode === 'desenvolvida' ? 'complex' : 'default', signal: gen.ctrl.signal });
      if (k === 1) { const m = out.match(/^\s*(?:t[íi]tulo|title)\s*:\s*(.+)$/im); story.title = (m?.[1] || (chapter ? chapter.title : `${story.bookTitle}: ${styleName(mode).toLowerCase()}`)).trim().slice(0, 90); N.meta.title = story.title; N.emit('text'); }
      const paras = clean(out);
      story.paragraphs.push(...paras);
      N.append(paras, k === parts);
      if (save) await S.put('stories', { ...story, complete: k === parts });
    } catch (err) {
      gen.active = false; gen.error = AI.errorText(err); N.finish(); N.emit('error', gen.error); app.updateQuick();
      if (location.hash === '#ouvir') app.rerender();
      return;
    }
  }
  story.complete = true; gen.active = false;
  if (save) await S.put('stories', { ...story });
  if (location.hash === '#ouvir') app.rerender();
}

// ---------- Player com estado da geração ----------
function ouvir(root, app) {
  const cleanup = renderPlayer(root, app);
  if (gen.error && N.meta?.id === gen.story?.id) {
    const div = document.createElement('div'); div.className = 'card soft'; div.style.marginTop = '14px';
    div.innerHTML = `${notice(esc(gen.error))}<div class="row"><button class="btn main" id="retry">Tentar continuar</button><button class="btn" id="pick">Escolher uma história pronta</button></div>`;
    root.append(div);
    $('#retry', div).onclick = () => { gen.error = ''; div.remove(); N.complete = false; generate(app, gen.opts, gen.story); };
    $('#pick', div).onclick = () => app.go('biblioteca', { libTab: 'acervo', bookId: null, storyFor: null });
  } else if (gen.active && N.meta?.id === gen.story?.id) {
    root.insertAdjacentHTML('beforeend', `<p class="muted small" style="margin-top:10px">Escrevendo a história em partes; a narração começa antes de tudo ficar pronto. Ela não altera seus originais.</p>`);
  }
  return cleanup;
}

// ---------- Acervo ----------
const canonNote = s => ({ desenvolvida: 'versão narrada', boba: s.bookId ? 'boba, não canônica' : 'história boba', inventada: 'original', curiosidades: 'fatos curiosos', aprender: 'aula', meu: 'texto seu' })[s.style] || 'não canônica';
function acervo(body, app) {
  const f = app.state.accFilter || 'todas';
  let list = S.list('stories').sort((a, b) => (b.lastPlayedAt || b.createdAt) - (a.lastPlayedAt || a.createdAt));
  if (f === 'favoritas') list = list.filter(s => s.favorite); if (f === 'andamento') list = list.filter(s => !s.done); if (f === 'meus') list = list.filter(s => s.style === 'meu');
  body.innerHTML = `<div class="row" style="margin-bottom:12px"><button class="btn main" id="addtxt">Adicionar um texto meu</button></div><div class="tabs-in">${[['todas', 'Todas'], ['favoritas', 'Favoritas'], ['andamento', 'Não terminadas'], ['meus', 'Meus textos']].map(([k, v]) => `<button aria-pressed="${f === k}" data-f="${k}">${v}</button>`).join('')}</div>
    ${list.length ? `<ul class="list">${list.map(s => `<li class="item"><b>${esc(s.title)}</b>
      <div class="small muted">${esc(s.bookTitle || '')} · ${esc(styleName(s.style))}${s.tone ? ' · ' + esc(styleName(s.tone)) : ''} · ~${s.minutes} min · ${fmtDate(s.createdAt)}${s.lastPlayedAt ? ' · ouvida em ' + fmtDate(s.lastPlayedAt) : ''}${s.complete ? '' : ' · incompleta'} · ${canonNote(s)}</div>
      <div class="acts">
        ${storyPos(s).p ? `<button class="btn main" data-a="resume" data-id="${esc(s.id)}">Continuar do parágrafo ${storyPos(s).p + 1}</button>` : ''}
        <button class="btn" data-a="play" data-id="${esc(s.id)}">Ouvir do início</button>
        <button class="btn" data-a="fav" data-id="${esc(s.id)}" aria-pressed="${!!s.favorite}">${s.favorite ? '★ Favorita' : '☆ Favoritar'}</button>
        ${s.style === 'meu' ? '' : `<button class="btn" data-a="next" data-id="${esc(s.id)}" ${AI.available() ? '' : 'disabled'}>${s.style === 'desenvolvida' ? 'Próximo capítulo' : s.topic ? 'Mais sobre ' + esc(s.topic) : 'Continuar na próxima noite'}</button>`}
        <button class="btn" data-a="copy" data-id="${esc(s.id)}">Copiar texto</button>
        ${P.canDownload() ? `<button class="btn" data-a="exp" data-id="${esc(s.id)}">Exportar</button>` : ''}
        <button class="btn danger" data-a="del" data-id="${esc(s.id)}">Apagar</button></div></li>`).join('')}</ul>` : '<p class="empty">Nenhuma história guardada ainda.</p>'}`;
  $('#addtxt', body).onclick = () => addText(app);
  body.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { app.state.accFilter = b.dataset.f; app.rerender(); });
  body.onclick = async e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const s = S.get('stories', b.dataset.id); if (!s) return;
    const a = b.dataset.a;
    if (a === 'play' || a === 'resume') {
      const at = a === 'resume' ? storyPos(s) : { p: 0, s: 0 };
      playNarration(app, { id: s.id, title: s.title, paragraphs: s.paragraphs, startParagraph: at.p, startSeg: at.s, activity: s.activity || activityOf(s.style), kind: 'story', loop: !!S.settings().loop, ...pace(s.style) });
    }
    if (a === 'fav') { await S.put('stories', { ...s, favorite: !s.favorite }); app.rerender(); }
    if (a === 'copy') copyText(`${s.title}\n\n${s.paragraphs.join('\n\n')}`);
    if (a === 'exp') P.download(`${s.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'historia'}.txt`, `${s.title}\n(${s.bookTitle}, ${canonNote(s)}, ${localDate(new Date(s.createdAt))})\n\n${s.paragraphs.join('\n\n')}`).catch(() => toast('O download não foi concluído.'));
    if (a === 'del' && await confirmDialog('Apagar história?', `"${s.title}" será apagada do acervo.`, 'Apagar', 'danger')) { await S.del('stories', s.id); app.rerender(); }
    if (a === 'next') {
      const book = s.bookId ? S.get('books', s.bookId) : null;
      if (s.bookId && !book) { toast('O livro desta história não está mais na estante.'); return; }
      if (!(await AI.consent('stories'))) return;
      if (!(await AI.voiceOkFor(activityOf(s.style)))) return;
      if (s.style === 'desenvolvida') {
        const chs = book?.grade ? parseGrade(await S.getText(book.id, 'grade')) : [];
        const idx = (s.chapterIdx ?? -1) + 1;
        if (!chs[idx]) { toast('Esse foi o último capítulo da grade.'); return; }
        return generate(app, { book, mode: 'desenvolvida', minutes: s.minutes, request: '', save: true, chapter: { idx, ...chs[idx], total: chs.length } });
      }
      if (s.topic) await useTopic(s.topic);
      generate(app, { book, mode: MODES.some(m => m[0] === s.style) ? s.style : 'dormir', tone: s.tone || (TONES.some(t => t[0] === s.style) ? s.style : 'cotidiano'), topic: s.topic, minutes: s.minutes, request: s.request, save: true, parent: s });
    }
  };
}

// ---------- Textos da própria usuária (colados ou importados), sem IA ----------
async function addText(app) {
  const r = await modal({ title: 'Um texto para ouvir', html: `<label for="at">Título</label><input id="at" type="text">
    <label>Onde guardar</label><div class="pills">${[['historia', 'Histórias'], ['aprender', 'Aprender'], ['companhia', 'Companhia']].map(([v, l], i) => `<label><input type="radio" name="aa" value="${v}" ${i ? '' : 'checked'}><span>${l}</span></label>`).join('')}</div>
    <label for="ax">Texto</label><textarea id="ax" style="min-height:32vh" placeholder="Cole ou escreva aqui. Use [pausa 10] para um silêncio de 10 segundos."></textarea>
    <label class="btn" style="margin-top:8px">Importar arquivo (PDF, DOCX, TXT)<input type="file" id="af" accept=".pdf,.docx,.txt,.md,text/plain,application/pdf" hidden></label><p class="small muted" id="am" aria-live="polite"></p>`,
    onOpen: w => { w.querySelector('#af').onchange = async e => { const f = e.target.files[0]; if (!f) return; const m = w.querySelector('#am'); m.textContent = `Lendo ${f.name}…`; try { w.querySelector('#ax').value = await extractText(f); if (!w.querySelector('#at').value) w.querySelector('#at').value = f.name.replace(/\.[^.]+$/, ''); m.textContent = 'Texto importado.'; } catch (err) { m.textContent = err.message || 'Não consegui importar.'; } }; },
    actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Guardar', kind: 'main', value: w => ({ title: w.querySelector('#at').value.trim(), activity: w.querySelector('[name=aa]:checked').value, text: w.querySelector('#ax').value.trim() }) }] });
  if (!r) return; if (!r.text) { toast('O texto está vazio.'); return; }
  const paragraphs = r.text.split(/\n+/).map(s => s.trim()).filter(Boolean);
  if (r.text.length > 90000) { // textos do tamanho de um livro ficam melhor na estante, com capítulos
    if (!await confirmDialog('Texto longo', 'Este texto tem tamanho de livro. Vou guardar na estante, com capítulos.', 'Guardar na estante')) return;
    const id = uid(); await S.setText(id, 'manuscrito', r.text);
    await S.put('books', { id, title: r.title || 'Texto sem título', characters: '', summary: '', colors: PALETTE[S.list('books').length % PALETTE.length], order: S.list('books').length, manuscrito: { name: 'Texto colado', words: r.text.split(/\s+/).length, chars: r.text.length, at: Date.now() } });
    app.state.libTab = 'estante'; app.state.bookId = id; return app.rerender();
  }
  await S.put('stories', { id: uid(), title: r.title || paragraphs[0].slice(0, 60), style: 'meu', activity: r.activity, bookTitle: '', paragraphs, minutes: Math.max(1, Math.round(r.text.length / (14 * N.rate * 60))), complete: true, position: 0, favorite: false, canon: false });
  app.state.accFilter = 'meus'; app.state.libTab = 'acervo'; toast('Guardado.'); app.rerender();
}

// ---------- Prontas para ouvir (sem internet e sem IA) ----------
export const READY = [['Histórias para dormir', 'historia', CALM], ['Aprender enquanto descanso', 'aprender', LEARN], ['Companhia', 'companhia', [...COMFORT, RELAX]]];
export async function resumeLast(app) {
  const l = S.settings().lastHeard; if (!l) return;
  const s = S.get('stories', l.id), b = S.get('books', l.id);
  if (b) return readOriginal(app, b);
  if (s) { const at = storyPos(s); return playNarration(app, { id: s.id, title: s.title, paragraphs: s.paragraphs, startParagraph: at.p, startSeg: at.s, kind: 'story', activity: s.activity || activityOf(s.style), loop: !!S.settings().loop, ...pace(s.style) }); }
  for (const [, act, items] of READY) { const it = items.find(x => x.id === l.id); if (it) return playReady(app, it, act, true); }
  toast('Esse texto não está mais guardado aqui.');
}
function prontas(body, app) {
  const l = S.settings().lastHeard;
  body.innerHTML = `<p class="muted">Funcionam sem internet e sem IA, com a voz do seu aparelho.</p>
    ${l ? `<div class="card soft"><p>Você estava ouvindo <b>${esc(l.title)}</b>.</p><button class="btn main" id="cont">Continuar de onde parei</button></div>` : ''}
    ${READY.map(([t, act, items], g) => `<h2 style="margin-top:20px">${t}</h2><ul class="list">${items.map((it, i) => `<li class="item row line" style="justify-content:space-between"><span><b>${esc(it.title)}</b>${it.topic ? `<br><span class="small muted">${esc(it.topic)}</span>` : ''}</span><button class="btn" data-r="${g}.${i}">${icon('play')} Ouvir</button></li>`).join('')}</ul>`).join('')}
    <div class="row" style="margin-top:18px"><button class="btn" id="mine">Adicionar um texto meu</button><button class="btn" id="ask">Escolher outro assunto com a IA</button></div>`;
  $('#cont', body)?.addEventListener('click', () => resumeLast(app));
  $('#mine', body).onclick = () => addText(app);
  $('#ask', body).onclick = () => { app.state.lastMode = 'aprender'; app.state.storyFor = ''; app.rerender(); };
  body.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { const [g, i] = b.dataset.r.split('.'); playReady(app, READY[g][2][i], READY[g][1]); });
}
