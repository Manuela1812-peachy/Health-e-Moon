// Central de vozes: vozes reais do aparelho, ritmo, voz por atividade e testes neste aparelho.
import { S } from '../store.js';
import { P } from '../platform.js';
import { A } from '../audio.js';
import { AI } from '../ai.js';
import { N, systemVoices, CLAUDE_VOICES, claudeVoiceAvailable, nativeSupported, langName, voiceName, resolveVoice, isClaude, isMine, spokenVoice, ACTIVITIES, NARR_MODES, stopSay, checkVoices, errorText, probe } from '../narrator.js';
import { B, isIOS, isPWA } from '../background.js';
import { $, esc, icon, toast, modal, notice, copyText, fmtDateTime } from '../ui.js';
import { voiceOptions, modePills, setMode, tweak } from './parts.js';

const f = { lang: null, gender: '', fav: false, off: false };
const SAMPLE = { pt: 'Boa noite. Respire fundo… eu fico aqui com você, sem pressa nenhuma.', en: 'Good night. Take a slow breath. There is no hurry at all.', es: 'Buenas noches. Respira despacio. No hay ninguna prisa.', fr: 'Bonne nuit. Respirez doucement. Rien ne presse.', it: 'Buona notte. Respira piano. Non c’è nessuna fretta.', de: 'Gute Nacht. Atme ganz ruhig. Es gibt keine Eile.' };
const num = (v, d = 2) => Number(v).toFixed(d).replace('.', ',');

export function deviceLabel() {
  const u = navigator.userAgent, dev = /iPhone/.test(u) ? 'iPhone' : isIOS ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Outro aparelho';
  const br = /Edg/.test(u) ? 'Edge' : /CriOS|Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'navegador';
  return `${dev} · ${P.inClaude ? 'dentro do Claude' : isPWA() ? 'app instalado' : br}`;
}

export function render(root, app) {
  root.innerHTML = `<button class="btn ghost" id="back">${icon('back')} Voltar</button>
    <h1 style="margin-top:14px">Central de vozes</h1>
    <div class="card voicenow"><p class="muted small" style="margin:0">Quem lê para você agora</p><h2 id="vnow" style="margin:.2em 0 .5em"></h2><button class="btn main" id="vplay">${icon('play')} Ouvir</button><div id="vwarn" style="margin-top:12px"></div></div>
    <div class="card"><h3>Ritmo</h3>${modePills('vmode')}<p class="muted small" id="mhint" style="margin:8px 0"></p>
      ${[['rate', 'Velocidade da fala', .5, 1.5, .05], ['pitch', 'Tom da voz', .5, 1.5, .05], ['pauseMs', 'Pausa entre parágrafos', 0, 6, .2], ['chapterPauseMs', 'Pausa entre capítulos', 0, 20, .5]].map(([k, l, a, b, s]) => `<label for="r-${k}">${l}: <span id="o-${k}"></span></label><input id="r-${k}" data-k="${k}" type="range" min="${a}" max="${b}" step="${s}">`).join('')}
      <label for="r-vol">Volume da narração: <span id="o-vol"></span></label><input id="r-vol" type="range" min="0" max="1" step="0.02">
      <label for="sc">Pausas programadas</label><select id="sc">${[[0, 'Nenhuma'], [3, 'A cada 3 minutos'], [5, 'A cada 5 minutos'], [10, 'A cada 10 minutos'], [15, 'A cada 15 minutos']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <div id="scl"><label for="ss">Duração de cada pausa</label><select id="ss">${[10, 20, 30, 60].map(v => `<option value="${v}">${v} segundos</option>`).join('')}</select></div>
      <p class="muted small" style="margin-top:8px">Tudo é salvo sozinho. Num texto seu, escreva [pausa 10] para um silêncio de 10 segundos.</p></div>
    <div class="card"><h3>Uma voz para cada momento</h3>${ACTIVITIES.map(([k, l]) => `<label for="a-${k}">${l}</label><select id="a-${k}" data-act="${k}"></select>`).join('')}</div>
    <div class="card voicenow"><h3>Minhas Vozes</h3><p class="muted small">Crie vozes a partir de vídeos e gravações autorizadas, de graça, e ouça seus textos com elas.</p><a class="btn main" href="#minhas-vozes">Abrir Minhas Vozes</a></div>
    <h2>Vozes do aparelho</h2>
    <div class="card soft"><div class="grid"><div><label for="fl" style="margin-top:0">Idioma</label><select id="fl"></select></div><div><label for="fg" style="margin-top:0">Voz</label><select id="fg"><option value="">Todas</option><option value="feminina">Femininas</option><option value="masculina">Masculinas</option><option value="?">Não informado</option></select></div></div>
      <div class="row"><label class="check"><input type="checkbox" id="ff"> Só favoritas</label><label class="check"><input type="checkbox" id="fo"> Só as que funcionam offline</label></div>
      <p class="muted small" id="vcount" aria-live="polite" style="margin:0"></p></div>
    <ul class="list" id="vlist"></ul>
    <div id="cl"></div>
    <details style="margin-top:14px"><summary>Como ter mais vozes</summary>
      <p><b>iPhone e iPad:</b> Ajustes › Acessibilidade › Conteúdo Falado (ou Ler e Falar) › Vozes › Português. Atenção: a Apple costuma mostrar aos aplicativos web só as vozes que já vêm no sistema. Uma voz aprimorada baixada pode não aparecer aqui, mesmo funcionando no resto do iPhone.</p>
      <p><b>Windows:</b> Configurações › Hora e idioma › Fala › Adicionar vozes. No Edge aparecem também vozes naturais on-line, sem custo, que precisam de internet.</p>
      <p>Depois de baixar, volte aqui. Eu procuro de novo sozinha. <button class="btn" id="rescan" style="margin-top:8px">Procurar agora</button></p></details>
    <div class="card" id="tests"><h3>Testes neste aparelho</h3><p class="muted small">${esc(deviceLabel())}. Só um teste no próprio aparelho diz o que funciona nele.</p>
      <div class="row"><button class="btn main" id="tgo">Testar a voz</button><button class="btn" id="tlock">Testar com a tela bloqueada</button></div>
      <div id="tout" aria-live="polite" style="margin-top:12px"></div>
      <label for="ka">Manter ativo em segundo plano</label><select id="ka"><option value="auto">Automático (${isIOS ? 'desligado' : 'ligado'} neste aparelho)</option><option value="sim">Ligado</option><option value="nao">Desligado</option></select>
      <label class="check"><input type="checkbox" id="sa"> Em "Apagar a tela", manter a tela acesa e preta para a voz não parar</label></div>`;
  const q = s => $(s, root), st = () => S.settings();
  q('#back').onclick = () => history.length > 1 ? history.back() : app.go('ajustes');

  // ---------- Ouvir uma voz ----------
  let playing = null;
  const mark = () => root.querySelectorAll('[data-hear]').forEach(b => { b.textContent = b.dataset.hear === playing ? 'Parar' : 'Ouvir'; });
  const hear = async id => {
    if (playing === id) { playing = null; stopSay(); mark(); return; }
    if (!(await AI.voiceOk(id))) return;
    playing = id; mark(); const v = systemVoices().find(x => x.id === id);
    try { await N.preview(id, SAMPLE[isClaude(id) || !v ? 'pt' : v.base] || SAMPLE.pt); } catch (e) { toast(errorText(e), 6000); }
    if (playing === id) { playing = null; mark(); }
  };
  q('#vplay').onclick = () => hear(resolveVoice(st().narrator));

  // ---------- Cartões ----------
  const now = () => {
    const id = resolveVoice(st().narrator), sys = systemVoices(), pt = sys.filter(v => v.base === 'pt');
    q('#vnow').textContent = voiceName(id);
    q('#vwarn').innerHTML = !nativeSupported() ? notice('Este navegador não oferece as vozes do aparelho.', 'info') : !sys.length ? notice('O aparelho ainda não mostrou a lista de vozes. Toque em Ouvir para tentar a voz padrão.', 'info')
      : !pt.length ? notice('Não apareceu nenhuma voz em português neste aparelho. Veja "Como ter mais vozes", mais abaixo.')
      : pt.every(v => v.quality === 'simples') ? notice(`As vozes em português que este aparelho mostrou aos aplicativos web são as mais simples. Se soarem robóticas, a limitação é do sistema.${claudeVoiceAvailable() ? ' A voz do Claude continua disponível no fim desta lista.' : ''}`, 'info') : '';
  };
  const show = () => {
    const s = st(); const r = root.querySelector(`[name=vmode][value="${s.narrMode}"]`); if (r) r.checked = true;
    q('#mhint').textContent = NARR_MODES[s.narrMode]?.hint || '';
    for (const k of ['rate', 'pitch', 'pauseMs', 'chapterPauseMs']) { const ms = /Ms$/.test(k), v = ms ? N[k] / 1000 : N[k]; q('#r-' + k).value = v; q('#o-' + k).textContent = ms ? num(v, 1) + ' s' : k === 'rate' ? num(v) + '×' : v < .97 ? 'mais grave' : v > 1.03 ? 'mais agudo' : 'normal'; }
    q('#r-vol').value = N.volume; q('#o-vol').textContent = Math.round(N.volume * 100) + '%';
    q('#sc').value = s.schedEvery; q('#ss').value = s.schedSecs; q('#scl').hidden = !Number(s.schedEvery);
    q('#ka').value = s.keepAlive || 'auto'; q('#sa').checked = s.stayAwake !== false;
  };
  root.querySelectorAll('[name=vmode]').forEach(r => r.onchange = () => { setMode(r.value); show(); });
  root.querySelectorAll('[data-k]').forEach(r => r.onchange = () => { const ms = /Ms$/.test(r.dataset.k); tweak({ [r.dataset.k]: ms ? Math.round(r.value * 1000) : Number(r.value) }); show(); });
  root.querySelectorAll('[data-k]').forEach(r => r.oninput = () => { const k = r.dataset.k; q('#o-' + k).textContent = /Ms$/.test(k) ? num(r.value, 1) + ' s' : num(r.value) + (k === 'rate' ? '×' : ''); });
  q('#r-vol').oninput = e => { q('#o-vol').textContent = Math.round(e.target.value * 100) + '%'; };
  q('#r-vol').onchange = async e => { (await import('../volumes.js')).V.set('narracao', Number(e.target.value)); };
  q('#sc').onchange = e => { S.saveSettings({ schedEvery: Number(e.target.value) }); show(); };
  q('#ss').onchange = e => S.saveSettings({ schedSecs: Number(e.target.value) });
  q('#ka').onchange = e => S.saveSettings({ keepAlive: e.target.value });
  q('#sa').onchange = e => S.saveSettings({ stayAwake: e.target.checked });

  const acts = () => root.querySelectorAll('[data-act]').forEach(s => { s.innerHTML = voiceOptions(st().activityVoices?.[s.dataset.act] || '', { auto: 'A voz principal' }); s.onchange = async () => { if (!(await AI.voiceOk(s.value))) { acts(); return; } await S.saveSettings({ activityVoices: { ...st().activityVoices, [s.dataset.act]: s.value } }); toast('Voz guardada.'); }; });

  // ---------- Lista ----------
  const chips = v => [langName(v.lang), v.local ? 'funciona offline' : 'precisa de internet', v.quality === 'aprimorada' ? 'qualidade aprimorada' : v.quality === 'simples' ? 'voz simples' : '', v.gender || ''].filter(Boolean).map(t => `<span class="chip">${esc(t)}</span>`).join(' ');
  const item = (v, main, favs) => `<li class="item"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><b>${esc(v.name)}</b><button class="fav" data-fav="${esc(v.id)}" aria-pressed="${favs.has(v.id)}" aria-label="Favoritar ${esc(v.name)}">${favs.has(v.id) ? '★' : '☆'}</button></div>
    <div class="row" style="gap:6px">${v.lang ? chips(v) : '<span class="chip">precisa de internet</span>'}</div>
    <div class="acts"><button class="btn" data-hear="${esc(v.id)}">Ouvir</button>${v.id === main ? '<span class="chip picked">Voz principal</span>' : `<button class="btn main" data-use="${esc(v.id)}">Usar como principal</button>`}</div></li>`;
  const list = () => {
    const all = systemVoices(), favs = new Set(st().favVoices || []), main = resolveVoice(st().narrator);
    const bases = [...new Set(all.map(v => v.base))].sort((a, b) => (b === 'pt') - (a === 'pt') || langName(a).localeCompare(langName(b)));
    if (f.lang === null && bases.length) f.lang = bases.includes('pt') ? 'pt' : ''; if (f.lang && !bases.includes(f.lang)) f.lang = '';
    q('#fl').innerHTML = `<option value="">Todos os idiomas</option>${bases.map(b => `<option value="${esc(b)}" ${b === f.lang ? 'selected' : ''}>${esc(langName(b))}</option>`).join('')}`;
    const vs = all.filter(v => (!f.lang || v.base === f.lang) && (!f.gender || (f.gender === '?' ? !v.gender : v.gender === f.gender)) && (!f.fav || favs.has(v.id)) && (!f.off || v.local));
    q('#vcount').textContent = `${vs.length} de ${all.length} vozes que este aparelho mostrou. O gênero é deduzido do nome da voz.`;
    q('#vlist').innerHTML = vs.map(v => item(v, main, favs)).join('') || `<li class="empty">${all.length ? 'Nenhuma voz com esses filtros.' : 'Nenhuma voz na lista ainda.'}</li>`;
    q('#cl').innerHTML = claudeVoiceAvailable() ? `<h2 style="margin-top:20px">Vozes do Claude</h2><p class="muted small">Uma opção a mais, só quando o app está aberto no Claude. O texto é enviado ao Claude para ser lido, precisa de internet e segue os limites do seu plano. O volume e o tom seguem os do aparelho.</p><ul class="list">${CLAUDE_VOICES.map(v => item(v, main, favs)).join('')}</ul>` : '';
    mark();
  };
  const all = () => { now(); show(); acts(); list(); };
  q('#fl').onchange = e => { f.lang = e.target.value; list(); }; q('#fg').value = f.gender; q('#ff').checked = f.fav; q('#fo').checked = f.off;
  q('#fg').onchange = e => { f.gender = e.target.value; list(); }; q('#ff').onchange = e => { f.fav = e.target.checked; list(); }; q('#fo').onchange = e => { f.off = e.target.checked; list(); };
  const click = async e => {
    const h = e.target.closest('[data-hear]'), u = e.target.closest('[data-use]'), v = e.target.closest('[data-fav]');
    if (h) hear(h.dataset.hear);
    if (u) { if (!(await AI.voiceOk(u.dataset.use))) return; await S.saveSettings({ narrator: u.dataset.use }); N.retune(true); toast('Esta é a sua voz principal agora.'); now(); list(); }
    if (v) { const set = new Set(st().favVoices || []), id = v.dataset.fav; set.has(id) ? set.delete(id) : set.add(id); await S.saveSettings({ favVoices: [...set] }); acts(); list(); }
  };
  q('#vlist').onclick = click; q('#cl').onclick = click;
  q('#rescan').onclick = () => { checkVoices(); all(); toast(`${systemVoices().length} vozes encontradas.`); };
  const onVoices = e => { const a = e.detail?.added || []; all(); if (a.length) toast(a.length === 1 ? `Voz nova encontrada: ${a[0].name}` : `${a.length} vozes novas encontradas.`); };
  document.addEventListener('voices', onVoices); window.addEventListener('mlm-cap', onVoices);
  all();

  // ---------- Testes reais, neste aparelho ----------
  const store = (k, v) => { const key = deviceLabel(), d = st().deviceTests || {}; return S.saveSettings({ deviceTests: { ...d, [key]: { ...(d[key] || {}), [k]: v } } }).then(results); };
  const results = () => {
    const d = (st().deviceTests || {})[deviceLabel()]; if (!d) return;
    const lines = [...(d.auto?.items || []), ...(d.lock ? [d.lock] : [])]; if (!q('#tout')) return;
    q('#tout').innerHTML = `${d.auto ? `<p class="small muted">Voz testada: ${esc(d.auto.voice)}, em ${fmtDateTime(d.auto.at)}</p>` : ''}<ul class="tests">${lines.map(l => `<li><b class="${l.ok === null ? '' : l.ok ? 'ok' : 'bad'}">${l.ok === null ? 'Falta' : l.ok ? 'Passou' : 'Falhou'}</b><span>${esc(l.t)}</span></li>`).join('')}</ul><button class="btn ghost" id="tcopy">Copiar resultados</button>`;
    q('#tcopy').onclick = () => copyText(`My Little Moon, testes em ${deviceLabel()}\n${navigator.userAgent}\n${lines.map(l => `[${l.ok === null ? 'falta' : l.ok ? 'passou' : 'falhou'}] ${l.t}`).join('\n')}`);
  };
  results();
  q('#tgo').onclick = async e => {
    const btn = e.currentTarget, id = spokenVoice(resolveVoice(st().narrator)), items = [], add = (ok, t) => items.push({ ok, t }); if (isClaude(id)) { toast('Escolha uma voz do aparelho como principal para testar.'); return; }
    N.pause(); btn.disabled = true; const step = t => { q('#tout').innerHTML = `<p>${esc(t)}</p>`; }, wait = ms => new Promise(r => setTimeout(r, ms));
    const sys = systemVoices(), pt = sys.filter(v => v.base === 'pt'), T = 'Esta é uma frase tranquila para testar a sua voz esta noite.';
    add(sys.length > 0, `${sys.length} vozes detectadas, ${pt.length} em português, ${sys.filter(v => v.local).length} offline.`);
    step('Lendo uma frase em português…'); const r = await probe(id, T, { rate: 1 }); add(r.ok, r.ok ? 'A voz leu uma frase inteira.' : 'A voz não leu a frase: ' + r.error);
    if (r.ok) {
      add(r.words > 0, r.words ? 'A voz informa cada palavra: continuar recomeça na palavra exata.' : 'A voz não informa cada palavra: continuar recomeça no começo da frase atual.');
      step('Testando a velocidade…'); const a = await probe(id, T, { rate: .7 }), b = await probe(id, T, { rate: 1.4 }); add(a.ms > b.ms * 1.2, `Velocidade: ${num(a.ms / 1000, 1)} s devagar e ${num(b.ms / 1000, 1)} s rápido.`);
      step('Testando pausar e continuar…'); const p = await probe(id, T, { rate: 1, stopAfter: 1200 }); await wait(500); const quiet = !speechSynthesis.speaking, c = await probe(id, T.slice(p.at || 0), { rate: 1 }); add(quiet && c.ok, 'Pausar e continuar.');
      step('Testando a voz com chuva ao fundo…'); const had = A.isOn('chuva'); if (!had) A.start('chuva', .5); const t0 = A.ctx.currentTime, m = await probe(id, T, { rate: 1 }); const ran = A.ctx.currentTime - t0 > 1 && A.ctx.state === 'running'; if (!had) A.stop('chuva'); add(m.ok && ran, 'Voz e chuva ao mesmo tempo.');
      step('Agora uma frase alta e outra baixinha…'); await probe(id, 'Esta frase está alta.', { volume: 1 }); await probe(id, 'E esta está bem baixinha.', { volume: .2 });
      const v = await modal({ title: 'A segunda frase saiu mais baixa?', actions: [{ label: 'Não', value: 'n', kind: 'ghost' }, { label: 'Sim', value: 's', kind: 'main' }] }); add(v ? v === 's' : null, v === 's' ? 'O volume da narração funciona.' : v ? 'Este aparelho ignora o volume da narração. Use os botões de volume.' : 'Volume da narração.');
      const loc = sys.find(x => x.id === id)?.local; add(navigator.onLine ? null : true, navigator.onLine ? `Sem internet: ligue o modo avião e repita o teste.${loc === false ? ' Esta voz precisa de internet.' : ''}` : 'A voz funcionou sem internet.');
    }
    btn.disabled = false; store('auto', { at: Date.now(), voice: voiceName(id), items });
  };
  q('#tlock').onclick = async () => {
    const go = await modal({ title: 'Teste da tela bloqueada', html: `<p>Vou contar em voz alta. Quando a contagem começar, bloqueie a tela e espere uns 30 segundos. Depois desbloqueie e volte para cá.</p><p class="muted small">Se a voz parar quando a tela apagar, use "Apagar a tela" dentro do app: ela fica preta, sem bloquear.</p>`, actions: [{ label: 'Agora não', value: null, kind: 'ghost' }, { label: 'Começar', value: 1, kind: 'main' }] });
    if (!go || !(await AI.voiceOk())) return;
    N.load({ meta: { title: 'Teste da tela bloqueada' }, paragraphs: ['Pode bloquear a tela agora.', ...Array.from({ length: 80 }, (_, i) => `Trecho ${i + 1}.`)], activity: 'historia' }); N.play();
    q('#tout').innerHTML = '<p>Contando… bloqueie a tela agora.</p>'; const log = []; let hid = 0;
    const off = N.on(t => { if (t === 'pos') log.push(Date.now()); });
    const vis = () => {
      if (document.hidden) { hid = Date.now(); return; } if (!hid) return; const back = Date.now(), dur = (back - hid) / 1000; if (dur < 10) { q('#tout').innerHTML = `<p>Foram só ${Math.round(dur)} segundos. Bloqueie de novo e espere uns 30.</p>`; hid = 0; return; }
      document.removeEventListener('visibilitychange', vis); off(); N.stop();
      const inside = log.filter(t => t > hid + 500 && t < back - 500), last = inside.length ? (inside[inside.length - 1] - hid) / 1000 : 0, ok = dur - last < 8;
      store('lock', { ok, t: ok ? `Tela bloqueada: a voz continuou pelos ${Math.round(dur)} segundos do teste.` : `Tela bloqueada: a voz parou ${last ? `depois de uns ${Math.round(last)} segundos` : 'assim que a tela apagou'}. Use "Apagar a tela".` });
    };
    document.addEventListener('visibilitychange', vis); setTimeout(() => { document.removeEventListener('visibilitychange', vis); off(); }, 6e5);
  };
  return () => { document.removeEventListener('voices', onVoices); window.removeEventListener('mlm-cap', onVoices); if (playing) stopSay(); };
}
