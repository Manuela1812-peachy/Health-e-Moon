// Sons: combinar, volume e "silenciar" de cada som, canais (ambiente, música, ronronar,
// narração, companhia), favoritos e misturas salvas. Tudo salvo automaticamente.
import { S } from '../store.js';
import { A, SOUNDS, PRESETS } from '../audio.js';
import { $, esc, icon, toast, modal } from '../ui.js';
import { renderMixer } from './parts.js';

export function render(root, app) {
  const st = S.settings();
  const favs = new Set(st.favorites || []);
  const ordered = [...SOUNDS].sort((a, b) => (favs.has(b.id) - favs.has(a.id)));
  root.innerHTML = `<h1>Sons</h1>
    <p class="muted">Gerados aqui mesmo, em laço suave. Funcionam sem internet. Mexer num volume nunca reinicia o som.</p>
    <div class="card"><div class="row"><button class="btn" id="mute" aria-pressed="${A.muted}">${A.muted ? 'Voltar o som' : 'Silenciar tudo'}</button><button class="btn" id="stop">Parar todos</button><button class="btn" id="purr" aria-pressed="${A.purring()}">${A.purring() ? 'Parar o ronronar' : 'Ronronar'}</button><button class="btn" id="timer">${icon('timer')} Temporizador</button></div>
      <h3 style="margin-top:14px">Canais</h3><div id="mix"></div></div>
    <div class="grid" id="list">${ordered.map(s => {
      const lv = A.levels[s.id] ?? .6, mu = !!A.soundMuted[s.id];
      return `<div class="card sound" data-id="${s.id}">
        <button class="tg" aria-pressed="${A.isOn(s.id)}" aria-label="${A.isOn(s.id) ? 'Parar' : 'Tocar'} ${esc(s.name)}">${icon(A.isOn(s.id) ? 'pause' : 'play')}</button>
        <div><b>${esc(s.name)}</b> <span class="small muted">${s.bus === 'musica' ? '· canal música' : ''}</span><label class="sr" for="v-${s.id}">Volume de ${esc(s.name)}</label><input id="v-${s.id}" type="range" min="0" max="1" step="0.02" value="${lv}">
          <button class="btn ghost smute" aria-pressed="${mu}" style="min-height:36px;padding:4px 10px">${mu ? 'Sem som' : 'Silenciar'}</button></div>
        <button class="fav" aria-pressed="${favs.has(s.id)}" aria-label="Favorito: ${esc(s.name)}">${favs.has(s.id) ? '★' : '☆'}</button></div>`;
    }).join('')}</div>
    <h2 style="margin-top:20px">Misturas</h2>
    <div class="row">${PRESETS.map((p, i) => `<button class="btn" data-p="${i}">${esc(p.name)}</button>`).join('')}</div>
    <h3 style="margin-top:16px">Suas misturas</h3>
    <div class="row" id="mixes">${(st.mixes || []).map((m, i) => `<span class="row" style="gap:4px"><button class="btn" data-m="${i}">${esc(m.name)}</button><button class="btn ghost" data-dm="${i}" aria-label="Apagar mistura ${esc(m.name)}">✕</button></span>`).join('') || '<p class="muted small">Nenhuma ainda.</p>'}</div>
    <div class="row" style="margin-top:10px"><button class="btn main" id="savemix">Salvar a mistura atual</button></div>`;

  renderMixer($('#mix', root));
  root.querySelectorAll('.sound').forEach(card => {
    const id = card.dataset.id, tg = $('.tg', card), vol = card.querySelector('input[type=range]'), sm = $('.smute', card);
    tg.onclick = () => { if (A.isOn(id)) A.stop(id); else A.start(id, Number(vol.value)); };
    vol.oninput = () => A.setLevel(id, Number(vol.value));
    sm.onclick = () => { const m = !A.soundMuted[id]; A.setSoundMuted(id, m); sm.setAttribute('aria-pressed', m); sm.textContent = m ? 'Sem som' : 'Silenciar'; };
    $('.fav', card).onclick = e => { const set = new Set(S.settings().favorites || []); set.has(id) ? set.delete(id) : set.add(id); S.saveSettings({ favorites: [...set] }); e.currentTarget.setAttribute('aria-pressed', set.has(id)); e.currentTarget.textContent = set.has(id) ? '★' : '☆'; };
  });
  const refresh = () => {
    root.querySelectorAll('.sound').forEach(card => { const on = A.isOn(card.dataset.id), tg = $('.tg', card); tg.setAttribute('aria-pressed', on); tg.setAttribute('aria-label', (on ? 'Parar ' : 'Tocar ') + card.querySelector('b').textContent); tg.innerHTML = icon(on ? 'pause' : 'play'); });
    const p = $('#purr', root); p.setAttribute('aria-pressed', A.purring()); p.textContent = A.purring() ? 'Parar o ronronar' : 'Ronronar';
  };
  const off = A.on(t => t === 'change' && refresh());
  $('#mute', root).onclick = e => { A.ensure(); A.setMuted(!A.muted); e.target.textContent = A.muted ? 'Voltar o som' : 'Silenciar tudo'; e.target.setAttribute('aria-pressed', A.muted); };
  $('#stop', root).onclick = () => A.stopAll();
  $('#purr', root).onclick = () => A.purr(!A.purring());
  $('#timer', root).onclick = () => app.timerDialog();
  const setLevels = levels => { A.applyMix(levels); for (const [id, v] of Object.entries(levels)) { const r = root.querySelector(`#v-${id}`); if (r) r.value = v; } };
  root.querySelectorAll('[data-p]').forEach(b => b.onclick = () => setLevels(PRESETS[b.dataset.p].levels));
  root.querySelectorAll('[data-m]').forEach(b => b.onclick = () => setLevels(S.settings().mixes[b.dataset.m].levels));
  root.querySelectorAll('[data-dm]').forEach(b => b.onclick = async () => { const mixes = [...S.settings().mixes]; mixes.splice(b.dataset.dm, 1); await S.saveSettings({ mixes }); app.rerender(); });
  $('#savemix', root).onclick = async () => {
    const levels = Object.fromEntries(A.playingSounds().map(k => [k, A.levels[k]]));
    if (!Object.keys(levels).length) { toast('Ligue pelo menos um som primeiro.'); return; }
    const name = await modal({ title: 'Nome da mistura', html: '<input id="mn" type="text" placeholder="Ex.: Chuva com lareira">', actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Salvar', kind: 'main', value: w => w.querySelector('#mn').value.trim() }] });
    if (!name) return;
    await S.saveSettings({ mixes: [...(S.settings().mixes || []), { name, levels }] }); toast('Mistura salva.'); app.rerender();
  };
  return off;
}
