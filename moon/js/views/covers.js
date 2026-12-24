// Capas dos livros: importar da galeria/arquivos, gerar com IA (ilustração vetorial),
// ajustar enquadramento, mostrar ou esconder o título, substituir e remover.
// A capa fica salva com o livro (arquivos privados do artefato no Claude; no aparelho no modo independente).
import { S } from '../store.js';
import { P } from '../platform.js';
import { AI } from '../ai.js';
import { $, esc, toast, modal, confirmDialog } from '../ui.js';

const fitStyle = f => { f = f || {}; const z = f.zoom || 1; return `object-position:${f.x ?? 50}% ${f.y ?? 50}%;transform:scale(${z});transform-origin:${f.x ?? 50}% ${f.y ?? 50}%`; };

// Desenha a capa (imagem + título opcional) dentro de um elemento .cover já existente.
export async function paintCover(el, b) {
  el.querySelector('.coverimg')?.remove();
  el.classList.toggle('notitle', !!b.coverRef && b.coverTitle === false);
  if (!b.coverRef) return;
  const u = await P.blobURL(b.coverRef); if (!u || !el.isConnected) return;
  el.insertAdjacentHTML('afterbegin', `<img class="coverimg" alt="" src="${esc(u)}" style="${fitStyle(b.coverFit)}">`);
}

function shrink(file, max) {
  return new Promise((res, rej) => {
    const img = new Image(); img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? res(b) : rej(), 'image/jpeg', .88);
    }; img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}

async function setCover(b, blob, extra = {}) {
  const ref = await P.saveBlob(blob);
  const old = S.get('books', b.id)?.coverRef;
  await S.put('books', { ...S.get('books', b.id), coverRef: ref, coverFit: { x: 50, y: 50, zoom: 1 }, ...extra });
  if (old) P.deleteBlob(old);
}

// Limpa o SVG devolvido pela IA: só desenho, nada que rode código ou busque coisas fora.
export function cleanSVG(text) {
  const m = String(text).match(/<svg[\s\S]*<\/svg>/i); if (!m) return null;
  let s = m[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/(href|xlink:href)\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, '')
    .replace(/url\(\s*['"]?(?!#)[^)]*\)/gi, 'none').replace(/@import[^;]*;/gi, '');
  if (!/xmlns=/.test(s)) s = s.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  if (s.length > 400000) return null;
  return s;
}

const STYLES = ['Aquarela suave', 'Fantasia luminosa', 'Minimalista e elegante', 'Noir e mistério', 'Romance delicado', 'Inverno e gelo', 'Céu estrelado'];

async function generateDialog(b, app) {
  if (!(await AI.consent('covers'))) return;
  const [sinopse, ms] = await Promise.all([b.sinopse ? S.getText(b.id, 'sinopse') : '', b.manuscrito ? S.getText(b.id, 'manuscrito') : '']);
  const bases = [sinopse && ['sinopse', 'Sinopse'], b.summary?.trim() && ['resumo', 'Resumo'], ms && ['manuscrito', 'Trecho do manuscrito'], ['propria', 'Minha descrição']].filter(Boolean);
  const r = await modal({ title: 'Gerar capa com IA', html: `
    <p class="muted small">A IA desenha uma ilustração vetorial (estilo livro ilustrado). O texto escolhido é enviado a ${esc(AI.source())}.</p>
    <label>Baseada em</label><div class="pills">${bases.map(([k, l], i) => `<label><input type="radio" name="cb" value="${k}" ${i === 0 ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <label for="cd">Descrição (opcional; obrigatória em "Minha descrição")</label><textarea id="cd" style="min-height:80px" placeholder="Ex.: duas patinadoras sob a aurora, tons de azul e lilás"></textarea>
    <label for="cs">Estilo</label><select id="cs">${STYLES.map(s => `<option>${s}</option>`).join('')}</select>
    <label class="check"><input type="checkbox" id="ct" checked> Escrever o título na capa</label>`,
    actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Gerar', kind: 'main', value: w => ({ base: w.querySelector('[name=cb]:checked')?.value, desc: w.querySelector('#cd').value.trim(), style: w.querySelector('#cs').value, title: w.querySelector('#ct').checked }) }] });
  if (!r) return;
  if (r.base === 'propria' && !r.desc) { toast('Escreva uma descrição para a capa.'); return; }
  const src = { sinopse: sinopse.slice(0, 3000), resumo: (b.summary || '').slice(0, 3000), manuscrito: ms.slice(0, 2500), propria: '' }[r.base] || '';
  let svg = null, adjust = '';
  for (;;) {
    toast('Desenhando a capa… isso leva alguns segundos.', 20000);
    try {
      const prompt = `Crie a ilustração da capa de um livro como um único SVG completo e autocontido.
Formato: viewBox="0 0 600 900", retrato. Use somente formas SVG, gradientes (linearGradient/radialGradient) e filtros simples (feGaussianBlur). Nada de imagens externas, fontes externas, scripts ou foreignObject.
Qualidade: composição de capa profissional, com camadas, profundidade, luz e sombra, paleta harmoniosa, detalhes delicados. Estilo: ${r.style}.
${r.title ? `Escreva o título "${b.title}" de forma elegante e bem legível (font-family serif), integrado à arte, sem cortar.` : 'Não escreva nenhum texto na capa.'}
Livro: "${b.title}"${b.characters ? `, personagens principais: ${b.characters}` : ''}.
${src ? `Inspire-se neste material do livro (não copie o texto para a capa):\n${src}` : ''}
${r.desc ? `Pedido da autora: ${r.desc}` : ''}
${svg && adjust ? `Ajuste a capa anterior conforme este pedido: ${adjust}\nCapa anterior:\n${svg.slice(0, 60000)}` : ''}
Responda somente com o código SVG, começando em <svg e terminando em </svg>.`;
      const out = await AI.ask(prompt, { tier: 'complex' });
      const clean = cleanSVG(out);
      if (!clean) throw new Error('A IA não devolveu uma imagem válida.');
      svg = clean;
    } catch (err) { toast(err?.message?.startsWith('A IA') ? err.message : AI.errorText(err)); return; }
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const act = await modal({ title: 'Prévia da capa', html: `<img src="${url}" alt="Prévia da capa gerada" style="width:100%;max-width:300px;display:block;margin:0 auto;border-radius:10px">
      <label for="ca">Quer mudar algo? (opcional)</label><input id="ca" type="text" placeholder="Ex.: mais escura, com neve caindo">`,
      actions: [{ label: 'Descartar', value: null, kind: 'ghost' }, { label: 'Gerar de novo', value: w => ({ a: 'again', t: w.querySelector('#ca').value.trim() }) }, { label: 'Usar esta capa', kind: 'main', value: { a: 'use' } }] });
    URL.revokeObjectURL(url);
    if (!act) return;
    if (act.a === 'use') { await setCover(b, new Blob([svg], { type: 'image/svg+xml' }), { coverSource: 'ia', coverTitle: !r.title }); toast('Capa salva.'); app.rerender(); return; }
    adjust = act.t; if (!adjust) svg = null; // sem pedido: gera outra do zero
  }
}

async function adjustDialog(b, app) {
  const u = await P.blobURL(b.coverRef); if (!u) { toast('A capa não está disponível neste aparelho.'); return; }
  const f = { x: 50, y: 50, zoom: 1, ...(b.coverFit || {}) };
  const r = await modal({ title: 'Ajustar capa', html: `
    <div class="cover" id="adjprev" style="width:180px;margin:0 auto;--c1:${esc(b.colors?.[0] || '#5b4aa8')};--c2:${esc(b.colors?.[1] || '#2a2456')}"><img class="coverimg" alt="" src="${esc(u)}" style="${fitStyle(f)}"><b>${esc(b.title)}</b></div>
    <label for="az">Aproximar</label><input id="az" type="range" min="1" max="2.5" step="0.05" value="${f.zoom}">
    <label for="ax">Posição horizontal</label><input id="ax" type="range" min="0" max="100" value="${f.x}">
    <label for="ay">Posição vertical</label><input id="ay" type="range" min="0" max="100" value="${f.y}">
    <label class="check"><input type="checkbox" id="at" ${b.coverTitle !== false ? 'checked' : ''}> Mostrar o título do app sobre a capa</label>`,
    onOpen: w => { const upd = () => { w.querySelector('#adjprev img').setAttribute('style', fitStyle({ x: +w.querySelector('#ax').value, y: +w.querySelector('#ay').value, zoom: +w.querySelector('#az').value })); w.querySelector('#adjprev').classList.toggle('notitle', !w.querySelector('#at').checked); }; w.addEventListener('input', upd); upd(); },
    actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Salvar', kind: 'main', value: w => ({ coverFit: { x: +w.querySelector('#ax').value, y: +w.querySelector('#ay').value, zoom: +w.querySelector('#az').value }, coverTitle: w.querySelector('#at').checked }) }] });
  if (r) { await S.put('books', { ...S.get('books', b.id), ...r }); app.rerender(); }
}

export function coverSection(b) {
  return `<div class="card"><h3>Capa</h3><p class="muted small">${b.coverRef ? (b.coverSource === 'ia' ? 'Capa gerada com IA.' : 'Imagem escolhida por você.') : 'Sem capa ainda: aparece a cor do livro.'}</p>
    <div class="row"><label class="btn" style="margin:0">${b.coverRef ? 'Trocar imagem' : 'Escolher imagem'}<input type="file" accept="image/*" id="coverfile" hidden></label>
    ${AI.available() ? `<button class="btn" id="coverai">${b.coverRef ? 'Gerar outra com IA' : 'Gerar com IA'}</button>` : ''}
    ${b.coverRef ? '<button class="btn" id="coveradj">Ajustar</button><button class="btn danger" id="coverdel">Remover</button>' : ''}</div></div>`;
}
export function bindCover(root, b, app) {
  $('#coverfile', root).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const blob = f.type === 'image/svg+xml' ? f : await shrink(f, 1200); await setCover(b, blob, { coverSource: 'imagem', coverTitle: false }); toast('Capa salva.'); app.rerender(); }
    catch { toast('Não consegui usar essa imagem.'); }
  };
  $('#coverai', root)?.addEventListener('click', () => generateDialog(S.get('books', b.id), app));
  $('#coveradj', root)?.addEventListener('click', () => adjustDialog(S.get('books', b.id), app));
  $('#coverdel', root)?.addEventListener('click', async () => {
    if (!await confirmDialog('Remover capa?', 'O livro volta a mostrar só a cor.', 'Remover', 'danger')) return;
    const cur = S.get('books', b.id); await P.deleteBlob(cur.coverRef); await S.put('books', { ...cur, coverRef: null, coverFit: null, coverSource: null }); app.rerender();
  });
}
