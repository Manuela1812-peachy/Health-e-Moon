// Ajustes: companhia, correio, acessibilidade, vozes, privacidade, backup e servidor próprio.
import { PLACES, place, sunTimes, hhmm, weather, refreshWeather, canSync } from '../sky.js';
import { S } from '../store.js';
import { P } from '../platform.js';
import { N, resolveVoice, voiceName, nativeSupported } from '../narrator.js';
import { renderMixer, modeName } from './parts.js';
import { AI } from '../ai.js';
import { $, esc, toast, modal, confirmDialog, localDate, notice } from '../ui.js';
import { catSVG } from '../art.js';
import { configHealth, salvarConfigHealth, healthBridgeTexto } from '../health-bridge.js';

const CONSENTS = [
  ['stories', 'Histórias com IA', 'Envia o material do universo escolhido (resumo, fichas, bíblia, trechos do manuscrito) e seu pedido.'],
  ['organize', 'Organizar anotações com IA', 'Envia o texto das anotações da noite para sugerir categorias.'],
  ['companion', 'Conversa com a companhia', 'Envia as mensagens da conversa atual.'],
  ['claudeVoice', 'Voz do Claude', 'Envia o texto a ser narrado ao Claude.'],
  ['covers', 'Capas com IA', 'Envia título, personagens e o texto escolhido como base para desenhar a capa.'],
  ['recordings', 'Gravações de voz', 'Guarda gravações só neste aparelho.'],
];

export function render(root, app) {
  const st = S.settings();
  const where = S.source === 'claude' ? 'Na sua área privada do Claude (só a sua conta acessa), com uma cópia neste aparelho.' : S.source === 'local-copy' ? 'Mostrando a cópia deste aparelho; os dados no Claude não responderam agora.' : 'Somente neste aparelho (navegador). Faça backups de vez em quando.';
  root.innerHTML = `<h1>Ajustes</h1>
  <div class="card" id="vozcard"><h3>Voz e narração</h3>
    <p>Quem lê para você: <b>${esc(voiceName(resolveVoice(st.narrator)))}</b><br><span class="muted small">${esc(modeName())} · ${Number(N.rate).toFixed(2).replace('.', ',')}×</span></p>
    <p class="muted small">As vozes vêm do seu aparelho, sem custo. Na Central você ouve cada uma, escolhe favoritas, muda o ritmo e testa a tela bloqueada.</p>
    <div class="row"><a class="btn main" href="#vozes">Abrir a Central de vozes</a><a class="btn" href="#minhas-vozes">Minhas Vozes</a></div></div>
  <form class="card" id="cat"><h3>Companhia</h3>
    <div style="max-width:260px" id="catprev">${catSVG({ fur: st.catFur, eyes: st.catEyes, label: st.catName || 'Gatinha' })}</div>
    <label for="cn">Nome</label><input id="cn" type="text" value="${esc(st.catName)}" placeholder="Escolha um nome">
    <label for="cf">Pelagem</label><select id="cf">${['branco', 'creme', 'cinza', 'preto'].map(v => `<option ${v === st.catFur ? 'selected' : ''}>${v}</option>`).join('')}</select>
    <label for="ce">Olhos</label><select id="ce">${['azul', 'verde', 'mel', 'lilas'].map(v => `<option value="${v}" ${v === st.catEyes ? 'selected' : ''}>${v === 'lilas' ? 'lilás' : v}</option>`).join('')}</select>
    <div class="row" style="margin-top:10px"><button class="btn main">Salvar companhia</button></div></form>

  <div class="card" id="skycard"><h3>Céu e tempo lá fora</h3>
    <p class="muted small">O quarto acompanha o dia de verdade: de dia fica claro e com sol, ao entardecer muda de cor e à noite aparecem a lua e as estrelas. O nascer e o pôr do sol são calculados para a cidade. Hoje: sol de ${hhmm(sunTimes().rise)} a ${hhmm(sunTimes().set)}.</p>
    <label for="city">Cidade</label><select id="city">${PLACES.map(([n]) => `<option ${place()[0] === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
    <label for="skl">Visual do app</label><select id="skl"><option value="auto" ${st.skyLook !== 'noite' ? 'selected' : ''}>Acompanhar o céu (claro de dia)</option><option value="noite" ${st.skyLook === 'noite' ? 'selected' : ''}>Sempre noturno</option></select>
    <label class="check" style="display:flex;gap:10px;align-items:center;margin-top:12px"><input type="checkbox" id="wxon" ${st.consent?.weather !== false ? 'checked' : ''}> Sincronizar o tempo sozinho (chuva, nuvens, sol), pela pesquisa na web do Claude, a cada 30 minutos</label>
    <p class="muted small" id="wxst">${weather() ? `Agora: ${esc(weather().desc)}${weather().temp != null ? `, ${weather().temp}°C` : ''} · atualizado às ${hhmm(new Date(weather().at))}${weather().fonte ? ' · fonte: ' + esc(weather().fonte) : ''}` : 'Ainda sem informação do tempo.'}</p>
    <button class="btn" id="wxnow">Atualizar o tempo agora</button></div>
  <form class="card" id="gen"><h3>Correio e sono</h3>
    <label for="mo">Horário da manhã (Correio das Estrelas)</label><input id="mo" type="time" value="${esc(st.morning)}">
    <label for="sn">Quantas horas de sono costumam ser suficientes para você?</label><input id="sn" type="number" min="4" max="12" step="0.5" value="${st.sleepNeed}">
    <p class="muted small">Usado só para perceber, junto com o diário, noites seguidas com bem menos sono. O app nunca envia alertas à noite.</p>
    <div class="row"><button class="btn main">Salvar</button></div></form>

  <div class="card"><h3>Volumes</h3><p class="muted small">Cada canal tem volume e "silenciar" próprios. Mudanças valem na hora e ficam salvas sozinhas.</p><div id="mix"></div></div>

  <form class="card" id="prof"><h3>Para as histórias bobas</h3>
    <label for="pf">Conte do que você gosta (a IA usa isso para inventar histórias que não têm nada a ver com seus livros)</label>
    <textarea id="pf" style="min-height:90px">${esc(st.profile || '')}</textarea>
    <div class="row" style="margin-top:10px"><button class="btn main">Salvar</button></div></form>

  <form class="card" id="acc"><h3>Acessibilidade</h3>
    <label for="ts">Tamanho do texto</label><select id="ts">${[[.9, 'Menor'], [1, 'Normal'], [1.15, 'Grande'], [1.3, 'Muito grande']].map(([v, l]) => `<option value="${v}" ${Number(st.textScale) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label for="co">Contraste</label><select id="co"><option value="normal">Normal</option><option value="alto" ${st.contrast === 'alto' ? 'selected' : ''}>Alto</option></select>
    <label for="lu">Luminosidade</label><select id="lu"><option value="normal">Normal</option><option value="reduzida" ${st.lum === 'reduzida' ? 'selected' : ''}>Reduzida, para usar no escuro</option></select>
    <label for="mv">Movimento</label><select id="mv"><option value="auto">Seguir o aparelho</option><option value="reduzido" ${st.motion === 'reduzido' ? 'selected' : ''}>Reduzir movimento</option></select>
    <label for="md">Modo das histórias</label><select id="md">${[['ambos', 'Áudio e texto'], ['audio', 'Somente áudio'], ['texto', 'Somente texto']].map(([v, l]) => `<option value="${v}" ${st.mode === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <div class="row" style="margin-top:10px"><button class="btn main">Salvar</button></div></form>

  <div class="card"><h3>Privacidade</h3>
    <p><b>Onde ficam seus dados:</b> ${esc(where)}</p>
    <p class="muted small">Diário, anotações, manuscritos e gravações são privados. Nada é compartilhado automaticamente com ninguém. Cada envio para um serviço externo tem uma permissão separada:</p>
    <p class="small">Serviço de IA agora: <b>${esc(AI.source() || 'nenhum disponível')}</b></p>
    ${CONSENTS.map(([k, t, d]) => `<label class="check"><input type="checkbox" data-consent="${k}" ${st.consent[k] ? 'checked' : ''}><span><b>${t}</b><br><span class="muted small">${d}</span></span></label>`).join('')}
  </div>

  <div class="card"><h3>Backup</h3>
    <p class="muted small">O backup inclui ajustes, anotações, diário, livros (com manuscritos, fichas e bíblias) e histórias. Gravações de voz e capas ficam de fora. As vozes criadas por você têm um backup próprio, em Minhas Vozes. Vozes favoritas, capítulos e posições de leitura entram.</p>
    <div class="row">${P.canDownload() ? '<button class="btn" id="exp">Exportar tudo (.json)</button>' : '<button class="btn" id="expcopy">Copiar backup</button>'}
      <label class="btn" style="margin:0">Importar backup<input type="file" accept=".json,application/json" id="imp" hidden></label></div>
    <hr><h3>Excluir tudo</h3><p class="muted small">Apaga todos os dados do app, aqui e no Claude. Não pode ser desfeito.</p>
    <button class="btn danger" id="wipe">Excluir todos os meus dados</button></div>

  <div class="card"><h3>Ligação com o Health 🌙</h3>
    <p class="muted small">${healthBridgeTexto()}</p>
    ${!P.inClaude ? `<form id="hlth">
    <p class="muted small">Já vem ligada do site novo: cada noite e cochilo que você registrar aqui vai sozinho para a página Sono do Health, sem arquivo, sem digitar nos dois e sem você configurar nada. Os campos aqui embaixo são só para o caso de um dia mudar de endereço — pode deixar como estão.</p>
    <label for="hu">Endereço da ligação</label><input id="hu" type="url" value="${esc(configHealth().url)}" placeholder="https://…">
    <label for="htk">Código de acesso (se tiver)</label><input id="htk" type="password" autocomplete="off" value="${esc(configHealth().token)}">
    <div class="row" style="margin-top:10px"><button class="btn main">Salvar e mandar meu sono agora</button></div></form>` : ''}
  </div>

  ${!P.inClaude ? `<form class="card" id="srv"><h3>Servidor próprio (opcional)</h3>
    <p class="muted small">Para histórias, conversa e transcrição fora do Claude. A chave do serviço fica no servidor, nunca aqui. Veja docs/SERVIDOR.md. Serviços externos podem cobrar.</p>
    ${P.serverInfo ? `<p class="small">Situação: ${P.serverInfo.erro ? 'sem acesso (' + esc(String(P.serverInfo.erro)) + ')' : `IA: ${P.serverInfo.ia ? 'sim' : 'não'}`}</p>` : ''}
    <label for="su">Endereço</label><input id="su" type="url" value="${esc(P.server || '')}" placeholder="https://meu-servidor.exemplo">
    <label for="stk">Código de acesso do servidor</label><input id="stk" type="password" autocomplete="off" value="${esc((() => { try { return localStorage.getItem('mlm.serverToken') || ''; } catch { return ''; } })())}">
    <div class="row" style="margin-top:10px"><button class="btn main">Salvar</button><button class="btn ghost" type="button" id="stest">Testar</button></div></form>` : ''}

  <div class="card soft" id="inst" hidden><h3>Instalar no computador</h3><p class="muted small">Abre o My Little Moon numa janela própria, com ícone, pelo app do Claude no computador.</p><button class="btn main" id="instb">Instalar</button></div>
  <div class="card soft"><h3>Passeio com a gatinha</h3><p class="muted small">Ela mostra de novo como usar cada parte do app.</p><button class="btn" id="tourbtn">Ver o tour de novo</button></div>
  <div class="card soft"><h3>Sobre</h3><p class="small muted">My Little Moon · versão 9.1 · ${P.inClaude ? 'aberto no Claude' : 'modo independente'}. Recursos disponíveis aqui: ${[
    ['dados no Claude', S.source === 'claude'], ['IA', AI.available()], ['vozes do aparelho', nativeSupported()], ['voz do Claude', !!P.caps.tts], ['ditado', !!P.dictation()], ['gravação', P.canRecord()], ['downloads', P.canDownload()]].map(([n, ok]) => `${n}: ${ok ? 'sim' : 'não'}`).join(' · ')}.</p></div>`;

  const inst = P.caps.desktop?.install;
  if (inst) inst.state().then(s => { if (s === 'available' || s === 'installed') { $('#inst', root).hidden = false; const b = $('#instb', root); if (s === 'installed') b.textContent = 'Abrir o app instalado'; b.onclick = () => (s === 'installed' ? inst.open?.() : inst.request())?.catch?.(() => toast('Não foi possível agora.')); } }).catch(() => {});
  const save = async (patch, msg = 'Salvo.') => { await S.saveSettings(patch); toast(msg); };
  $('#tourbtn', root).onclick = () => app.startTour();
  $('#city', root).onchange = async e => { await save({ city: e.target.value, weather: null }); refreshWeather({ force: true }).then(() => app.rerender()); app.rerender(); };
  $('#skl', root).onchange = e => save({ skyLook: e.target.value });
  $('#wxon', root).onchange = async e => { await save({ consent: { ...S.settings().consent, weather: e.target.checked }, weatherAsked: true }, e.target.checked ? 'Sincronização ligada.' : 'Sincronização desligada.'); if (e.target.checked) refreshWeather({ force: true }).then(() => app.rerender()); };
  $('#wxnow', root).onclick = async () => { const b = $('#wxnow', root); if (S.settings().consent?.weather === false) { toast('Ligue a sincronização primeiro.'); return; } b.disabled = true; b.textContent = 'Buscando…';
    if (!(await canSync())) { toast('A pesquisa na web do Claude não está disponível nesta tela.'); b.disabled = false; b.textContent = 'Atualizar o tempo agora'; return; }
    const w = await refreshWeather({ force: true }); toast(w ? `Agora: ${w.desc}.` : 'Não consegui o tempo agora.'); app.rerender(); };
  renderMixer($('#mix', root));
  $('#prof', root).onsubmit = e => { e.preventDefault(); save({ profile: $('#pf', root).value.trim() }); };
  $('#cat', root).onsubmit = async e => { e.preventDefault(); await save({ catName: $('#cn', root).value.trim(), catFur: $('#cf', root).value, catEyes: $('#ce', root).value }); app.rerender(); };
  ['#cf', '#ce'].forEach(s => $(s, root).onchange = () => $('#catprev', root).innerHTML = catSVG({ fur: $('#cf', root).value, eyes: $('#ce', root).value }));
  $('#gen', root).onsubmit = e => { e.preventDefault(); save({ morning: $('#mo', root).value || '07:00', sleepNeed: Number($('#sn', root).value) || 8 }); };
  $('#acc', root).onsubmit = e => { e.preventDefault(); save({ textScale: Number($('#ts', root).value), contrast: $('#co', root).value, motion: $('#mv', root).value, lum: $('#lu', root).value, mode: $('#md', root).value }); };
  root.querySelectorAll('[data-consent]').forEach(c => c.onchange = () => save({ consent: { ...S.settings().consent, [c.dataset.consent]: c.checked } }, c.checked ? 'Permissão concedida.' : 'Permissão retirada.'));
  document.addEventListener('voices', () => location.hash === '#ajustes' && app.rerender(), { once: true });

  const backupName = `my-little-moon-backup-${localDate()}.json`;
  $('#exp', root)?.addEventListener('click', async () => { const data = await S.exportAll(); P.download(backupName, JSON.stringify(data), 'application/json').then(() => toast('Backup pronto.')).catch(() => toast('O download não foi concluído.')); });
  $('#expcopy', root)?.addEventListener('click', async () => { const data = await S.exportAll(); modal({ title: 'Backup', html: '<p class="muted small">Copie todo o texto abaixo e guarde num arquivo .json.</p><textarea readonly style="min-height:240px">' + esc(JSON.stringify(data)) + '</textarea>' }); });
  $('#imp', root).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const json = JSON.parse(await f.text()); if (!await confirmDialog('Importar backup?', 'Os itens do backup serão adicionados; itens com o mesmo identificador serão substituídos pela versão do backup.', 'Importar')) return; const n = await S.importAll(json); toast(`${n} itens importados.`); app.rerender(); }
    catch (err) { toast(err.message || 'Arquivo inválido.'); }
  };
  $('#wipe', root).onclick = async () => {
    const r = await modal({ title: 'Excluir todos os dados?', html: '<p>Anotações, diário, livros, manuscritos importados, histórias e ajustes serão apagados, aqui e no Claude. Para confirmar, escreva <b>apagar</b>.</p><input id="cw" type="text" autocomplete="off">', actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Excluir tudo', kind: 'danger', value: w => w.querySelector('#cw').value.trim().toLowerCase() }] });
    if (r !== 'apagar') { if (r) toast('Nada foi apagado.'); return; }
    for (const b of S.list('books')) if (b.coverRef) await P.deleteBlob(b.coverRef);
    await S.wipe(); try { Object.keys(localStorage).filter(k => k.startsWith('mlm.')).forEach(k => localStorage.removeItem(k)); } catch {}
    toast('Todos os dados foram apagados.'); app.go('inicio');
  };
  $('#hlth', root)?.addEventListener('submit', async e => { e.preventDefault(); const u = $('#hu', root).value.trim(); if (u && !/^https:\/\//.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(u)) { toast('Use um endereço https://'); return; } const r = await salvarConfigHealth(u, $('#htk', root).value.trim()); toast(r.ok ? 'Pronto! Seu sono foi para o Health e as próximas noites vão sozinhas. 🌙' : u ? 'Guardei o endereço. O sono vai sozinho assim que der. 🌙' : 'Ligação desligada.'); app.rerender(); });
  $('#srv', root)?.addEventListener('submit', async e => { e.preventDefault(); const u = $('#su', root).value.trim(); if (u && !/^https:\/\//.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(u)) { toast('Use um endereço https://'); return; } P.setServer(u); try { localStorage.setItem('mlm.serverToken', $('#stk', root).value.trim()); } catch {} if (u) await P.refreshServer(); toast(u ? 'Servidor salvo.' : 'Servidor removido.'); app.rerender(); });
  $('#stest', root)?.addEventListener('click', async () => { try { const r = await fetch(($('#su', root).value.trim()).replace(/\/$/, '') + '/api/health', { headers: { 'x-mlm-token': $('#stk', root).value.trim() } }); const j = await r.json(); toast('Servidor respondeu: ' + Object.entries(j).map(([k, v]) => `${k}: ${v ? 'sim' : 'não'}`).join(', ')); } catch { toast('O servidor não respondeu.'); } });
}
