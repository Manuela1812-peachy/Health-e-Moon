// Peças compartilhadas: player de narração, escolhas de áudio, respiração e narrações prontas.
import { S } from '../store.js';
import { A, PRESETS } from '../audio.js';
import { N, voiceName, claudeVoiceAvailable, recorded, isMine, systemVoices, allVoices, CLAUDE_VOICES, NARR_MODES, ACTIVITIES, narrationValues, displayText, nativeSupported } from '../narrator.js';
import { V, CHANNELS } from '../volumes.js';
import { AI } from '../ai.js';
import { $, esc, icon, toast, notice } from '../ui.js';

// Narrações originais, prontas e offline (voz do sistema).
export const CALM = [
  { id: 'calm-chuva', title: 'A chuva na janela', paragraphs: [
    'Lá fora, a chuva começou devagar. Primeiro, umas poucas gotas no vidro, como alguém batendo de leve só para avisar que chegou.',
    'Depois ela se acomodou. Um som contínuo, macio, que não pede nada. A chuva não tem pressa de ir embora e também não tem pressa de chegar a lugar nenhum.',
    'Aqui dentro, o quarto está morno. A luz do abajur é pequena e cor-de-rosa. O cobertor tem o peso certo, aquele peso que segura sem apertar.',
    'Você não precisa fazer nada com essa chuva. Não precisa contá-la, nem descrevê-la, nem guardar este momento. Ela continua sozinha.',
    'A gatinha se enrola no pé da cama. Ela ouve a chuva também, com uma orelha virada para a janela, e decide que está tudo bem.',
    'Cada gota que escorre no vidro encontra outra no caminho, e as duas descem juntas, devagar. Não há nada para resolver agora.',
    'Os pensamentos podem passar como as gotas: aparecem, escorrem, vão embora. Os que importam estão guardados no pote ao lado da cama. Amanhã eles ainda estarão lá.',
    'A chuva fica um pouco mais baixa. Os ombros também. A respiração encontra o próprio ritmo, sem você precisar escolher.',
    'E se o sono vier, ele vem. E se não vier, tudo bem também. Você está descansando do mesmo jeito, aqui, ouvindo a chuva.',
  ] },
  { id: 'calm-cabana', title: 'A cabana na neve', paragraphs: [
    'Existe uma cabana pequena no alto de uma colina coberta de neve. Ninguém precisa de você lá. Ela existe só para descansar.',
    'A porta é de madeira escura e range baixinho quando abre. Lá dentro, a lareira já está acesa, como se alguém soubesse que você vinha.',
    'Há uma poltrona funda perto do fogo, com uma manta de lã dobrada no braço. Você se senta, e a poltrona parece ter sido feita no seu formato.',
    'O fogo estala de vez em quando. Um estalo, depois o silêncio quente, depois outro estalo, mais longe. A madeira vai virando brasa sem pressa.',
    'Pela janela, a neve cai em flocos grandes e lentos. Ela cobre o caminho, cobre as árvores, cobre o mundo lá fora com um silêncio branco.',
    'Nada lá fora precisa da sua atenção agora. A neve está cuidando de tudo, apagando as pegadas do dia.',
    'Suas mãos estão mornas. Seus pés, embaixo da manta, também. O calor sobe devagar, dos pés para as pernas, das pernas para o peito.',
    'A gatinha aparece e se deita no tapete, bem perto do fogo. Ela fecha os olhos primeiro. Talvez você possa fechar também.',
    'A lareira continua acesa. A neve continua caindo. E a cabana continua aqui, guardando você até de manhã.',
  ] },
  { id: 'calm-farol', title: 'O farol tranquilo', paragraphs: [
    'Numa ilha bem pequena, há um farol que nunca tem pressa. Ele gira devagar, iluminando o mar com uma luz calma.',
    'As ondas chegam à pedra e voltam. Chegam e voltam. É o único trabalho delas, e elas fazem isso há muito tempo, sem cansar.',
    'No alto do farol, há um quarto redondo com uma cama perto da janela. Daqui dá para ver a luz passando sobre a água, uma vez, e depois outra.',
    'O faroleiro foi dormir cedo. O farol sabe girar sozinho. Ninguém precisa ficar acordado para que a luz continue.',
    'Isso também vale para você. As suas coisas continuam existindo enquanto você descansa. Elas sabem esperar.',
    'O mar respira junto com a ilha: a onda sobe, a onda desce. Se quiser, sua respiração pode acompanhar, sem esforço, sem contar.',
    'Ao longe, um barco pequeno passa com a lanterna acesa, tranquilo, indo para casa.',
    'A luz do farol passa outra vez, mais suave. O quarto fica escuro e depois claro e depois escuro de novo, como um piscar lento.',
    'E o farol continua girando, cuidando do mar, enquanto você fica aqui, quietinha, deixando a noite fazer o resto.',
  ] },
];
export const RELAX = { id: 'calm-relaxamento', title: 'Relaxamento muscular suave', paragraphs: [
  'Vamos soltar o corpo aos poucos. Você pode só ouvir, sem fazer nada, se preferir. Não existe jeito certo.',
  'Comece pelos pés. Perceba os seus pés onde eles estão. Se quiser, aperte os dedos de leve por um instante... e solte.',
  'Agora as pernas. Deixe que fiquem pesadas, apoiadas na cama. Elas carregaram você o dia inteiro. Podem descansar.',
  'A barriga pode ficar macia. Não precisa segurar nada. A respiração entra e sai do jeito que quiser.',
  'As mãos. Se quiser, feche as mãos devagar... e abra, deixando os dedos soltos, um pouco separados.',
  'Os ombros costumam guardar muita coisa. Suba os ombros um pouquinho em direção às orelhas, se for confortável... e deixe cair.',
  'O rosto. A testa pode ficar lisa. Os olhos, pesados. A mandíbula, solta, com os dentes um pouco afastados.',
  'Agora o corpo inteiro está um pouco mais pesado e um pouco mais quente. Você não precisa fazer mais nada.',
  'Fique aqui o tempo que quiser. Se pensamentos aparecerem, tudo bem. Eles podem esperar no pote até amanhã.',
] };

// ---------- Escolhas de áudio rápidas ----------
export function audioChoices(app, { story = true } = {}) {
  const html = `<div class="row" style="margin-bottom:8px">${PRESETS.map((p, i) => `<button class="btn" data-preset="${i}">${esc(p.name)}</button>`).join('')}</div>
    <div class="row"><button class="btn" data-calm="0">Narração: ${esc(CALM[0].title)}</button><button class="btn" data-calm="1">Narração: ${esc(CALM[1].title)}</button><button class="btn" data-calm="2">Narração: ${esc(CALM[2].title)}</button>
    ${story ? '<button class="btn" data-go="biblioteca">Ouvir uma história salva</button>' : ''}<button class="btn ghost" data-go="sons">Mais sons</button></div>`;
  const bind = root => {
    root.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { A.applyMix(PRESETS[b.dataset.preset].levels); toast(PRESETS[b.dataset.preset].name + ' tocando.'); });
    root.querySelectorAll('[data-calm]').forEach(b => b.onclick = () => playNarration(app, CALM[b.dataset.calm]));
    root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => app.go(b.dataset.go, b.dataset.go === 'biblioteca' ? { libTab: 'acervo' } : {}));
  };
  return { html, bind };
}

// Uma das narrações prontas do app, do começo ou de onde parou.
export function playReady(app, it, activity, resume) { const at = resume ? lastPos(it.id) : { p: 0, s: 0 }; playNarration(app, { ...it, activity, startParagraph: at.p, startSeg: at.s }); }

// Começa uma narração (pronta, história ou manuscrito) e abre o player.
export function playNarration(app, { id, title, paragraphs, startParagraph = 0, startSeg = 0, kind = 'calm', activity = 'historia', chapters, complete = true, rateFactor = 1, pauseFactor = 1, loop = false }) {
  N.load({ meta: { id, title, kind }, paragraphs, chapters, startParagraph, startSeg, complete, activity, rateFactor, pauseFactor, loop });
  if (S.settings().mode !== 'texto') AI.voiceOk().then(ok => ok && N.play());
  app.go('ouvir');
}

// ---------- Vozes: lista para <select>, atividade e ajustes rápidos ----------
export function voiceOptions(sel, { auto = 'Automática (melhor voz em português)' } = {}) {
  const favs = new Set(S.settings().favVoices || []), sys = systemVoices(), used = new Set();
  const opt = v => { used.add(v.id); return `<option value="${esc(v.id)}" ${v.id === sel ? 'selected' : ''}>${esc(v.name)}${v.lang ? ` · ${esc(v.lang)}` : ''}${v.local === false ? ' · on-line' : ''}</option>`; };
  const g = (l, vs) => { vs = vs.filter(v => !used.has(v.id)); return vs.length ? `<optgroup label="${l}">${vs.map(opt).join('')}</optgroup>` : ''; };
  return `<option value="" ${sel ? '' : 'selected'}>${esc(auto)}</option>`
    + g('Minhas vozes', recorded.voices()) + g('Favoritas', allVoices().filter(v => favs.has(v.id))) + g('Português, neste aparelho', sys.filter(v => v.base === 'pt' && v.local)) + g('Português, on-line', sys.filter(v => v.base === 'pt'))
    + g('Outros idiomas', sys) + g('Vozes do Claude (precisam de internet)', claudeVoiceAvailable() ? CLAUDE_VOICES : []);
}
export const modePills = name => { const cur = S.settings().narrMode || 'historia'; return `<div class="pills" role="radiogroup" aria-label="Modo de narração">${Object.entries(NARR_MODES).map(([k, m]) => `<label><input type="radio" name="${name}" value="${k}" ${k === cur ? 'checked' : ''}><span>${m.name}</span></label>`).join('')}</div>`; };
export const modeName = () => (NARR_MODES[S.settings().narrMode] || NARR_MODES.historia).name;
// Trocar para "personalizado" parte sempre dos valores que estavam em uso.
export function setMode(k) { return S.saveSettings(k === 'pessoal' ? { ...narrationValues(S.settings()), narrMode: k } : { narrMode: k }); }
export function tweak(patch) { return S.saveSettings({ ...narrationValues(S.settings()), ...patch, narrMode: 'pessoal' }); }
export const fmtLeft = s => { const m = Math.round(s / 60); return s < 45 ? 'menos de 1 min' : m < 60 ? `${Math.max(1, m)} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
export const noVoiceNotice = () => nativeSupported() && systemVoices().length ? (systemVoices().some(v => v.base === 'pt') ? '' : notice('Este aparelho não mostrou nenhuma voz em português ao app. A leitura pode sair com sotaque. Veja como baixar vozes na Central de vozes.', 'info'))
  : notice(nativeSupported() ? 'O aparelho ainda não mostrou a lista de vozes. Vou tentar a voz padrão do sistema.' : 'Este navegador não oferece vozes do aparelho. O texto continua na tela.', 'info');

// ---------- Player ----------
export function renderPlayer(root, app) {
  const st = S.settings();
  if (!N.paragraphs?.length) {
    root.innerHTML = `<h2>Ouvir</h2><p class="empty">Nada tocando agora.</p>${audioChoices(app).html}`;
    audioChoices(app).bind(root); return;
  }
  const mode = st.mode, act = ACTIVITIES.find(a => a[0] === N.activity)?.[1] || '';
  root.innerHTML = `
    <button class="btn ghost" id="back">${icon('back')} Voltar</button>
    <h2 style="margin-top:12px" id="ptitle">${esc(N.meta?.title || 'Narração')}</h2>
    <p class="muted" id="pchap"></p>
    <div class="player">
      <div id="perr" aria-live="polite"></div>
      ${mode !== 'audio' ? '<div class="reading" id="reading" aria-live="off"></div>' : ''}
      ${mode !== 'texto' ? `<label class="sr" for="pbar">Posição na leitura</label><input id="pbar" class="seek" type="range" min="0" max="1000" step="1" value="0">` : ''}
      <div class="ptime small muted"><span id="ppct"></span><span id="pleft"></span></div>
      <p class="small" id="pstate" aria-live="polite"></p>
      ${mode !== 'texto' ? `<div class="controls">
        <button id="pcprev" aria-label="Capítulo anterior">${icon('prevch')}</button>
        <button id="pprev" aria-label="Voltar um parágrafo">${icon('prev')}</button>
        <button id="pplay" class="play" aria-label="Reproduzir ou pausar"></button>
        <button id="pnext" aria-label="Avançar um parágrafo">${icon('next')}</button>
        <button id="pcnext" aria-label="Próximo capítulo">${icon('nextch')}</button>
      </div>
      <div class="row pacts"><button class="btn" id="pstop">${icon('stop')} Parar</button><button class="btn" id="ptimer">${icon('timer')} Temporizador</button><button class="btn" id="pdark">${icon('moon')} Apagar a tela</button></div>
      ${N.chapters.length > 1 ? `<label for="pchs">Ir para o capítulo</label><select id="pchs">${N.chapters.map((c, i) => `<option value="${i}">${esc(c.title || 'Capítulo ' + (i + 1))}</option>`).join('')}</select>` : ''}
      <hr><h3>Voz e ritmo</h3><div id="pvn">${noVoiceNotice()}</div>
      <label for="pvoice">Voz <span class="small" id="pvname"></span></label><select id="pvoice">${voiceOptions(N.voice, { auto: `A de sempre em "${act}"` })}</select>
      <div class="row" style="margin-top:8px"><button class="btn ghost" id="pkeep" hidden>Usar sempre em "${esc(act)}"</button><a class="btn ghost" href="#vozes">Central de vozes</a></div>
      ${N.meta?.id && !N.meta.posOffset ? `<div id="pmine"></div>` : ''}
      <label>Modo</label>${modePills('pmode')}
      <label for="prate">Velocidade: <span id="pratev"></span></label><input id="prate" type="range" min="0.5" max="1.5" step="0.05">
      <hr><h3>Volumes</h3><div id="pmix"></div>` : '<p class="muted small">Modo somente texto: a narração está desligada (mude em Ajustes).</p>'}
      <div class="row" style="margin-top:12px"><button class="btn" id="ploop" aria-pressed="${N.loop}">${N.loop ? 'Looping ligado' : 'Repetir em looping'}</button><button class="btn" id="psounds">${icon('wave')} Sons</button></div>
    </div>`;
  const q = s => $(s, root), reading = q('#reading'); let shown = '', dragging = false;
  // Mostra só o trecho atual do livro: textos com milhares de parágrafos continuam leves.
  const paint = force => {
    if (!reading) return; const p = N.paragraph, c = N.chapter; let a = N.chapters[c].p, b = N.chapters[c + 1]?.p ?? N.paragraphs.length;
    if (b - a > 240) { a += Math.floor((p - a) / 200) * 200; b = Math.min(b, a + 200); }
    const key = a + '-' + b; if (key === shown && !force) return; shown = key;
    reading.innerHTML = N.paragraphs.slice(a, b).map((t, i) => `<p data-p="${a + i}">${esc(displayText(t))}</p>`).join('');
  };
  const upd = (type, data) => {
    if (type === 'error') { q('#perr').innerHTML = notice(esc(data)); }
    if (type === 'text') { q('#ptitle').textContent = N.meta?.title || 'Narração'; }
    if (type === 'config' && q('#prate')) { q('#prate').value = N.rate; q('#pratev').textContent = N.rate.toFixed(2).replace('.', ',') + '×'; const r = root.querySelector(`[name=pmode][value="${S.settings().narrMode}"]`); if (r) r.checked = true; q('#pvname').textContent = '(' + voiceName(N.resolveVoice()) + ')'; q('#pkeep').hidden = !N.voice; }
    const pr = N.progress(), total = Math.max(1, N.paragraphs.length), cur = N.paragraph;
    if (q('#pbar') && !dragging) { q('#pbar').value = Math.round(pr * 1000); q('#pbar').setAttribute('aria-valuetext', Math.round(pr * 100) + '%'); }
    q('#ppct').textContent = Math.floor(pr * 100) + '%';
    q('#pleft').textContent = N.state === 'ended' ? '' : N.complete ? `Faltam ${N.remaining() < 45 ? '' : 'cerca de '}${fmtLeft(N.remaining())}` : 'A história ainda está sendo escrita';
    if (type === 'tick') { q('#pstate').textContent = N.resting ? 'Pausa programada. Já continuo.' : 'Narrando…'; return; }
    const c = N.chapter, many = N.chapters.length > 1;
    q('#pchap').textContent = many ? `${N.chapters[c].title || 'Capítulo ' + (c + 1)} · ${c + 1} de ${N.chapters.length} · ${fmtLeft(N.chapterRemaining())} neste capítulo` : '';
    if (q('#pchs')) q('#pchs').value = c;
    if (q('#pcprev')) { q('#pcprev').disabled = q('#pcnext').disabled = !many; if (many) q('#pcnext').disabled = c >= N.chapters.length - 1; }
    const TXT = { playing: 'Narrando…', paused: 'Pausado. Guardei o lugar.', waiting: 'Escrevendo o próximo trecho…', ended: 'Fim. Boa noite.', idle: 'Pronto para começar.' };
    q('#pstate').textContent = `${TXT[N.state] || ''} Parágrafo ${Math.min(cur + 1, total)} de ${total}${N.complete ? '' : '+'}.${N.sleepAtChapter ? ' Vou parar no final deste capítulo.' : ''}`;
    const pb = q('#pplay'); if (pb) pb.innerHTML = icon(N.speaking ? 'pause' : 'play');
    if (reading) {
      paint(type === 'text'); reading.querySelector('p.on')?.classList.remove('on');
      const el = reading.querySelector(`[data-p="${cur}"]`);
      if (el) { el.classList.add('on'); if (type === 'pos') reading.scrollTo({ top: el.offsetTop - reading.offsetTop - reading.clientHeight / 2 + el.offsetHeight / 2, behavior: 'smooth' }); }
    }
  };
  const off = N.on(upd); upd('config'); upd('pos');
  q('#back').onclick = () => history.length > 1 ? history.back() : app.go('inicio');
  const onVoices = () => { if (q('#pvoice')) { q('#pvoice').innerHTML = voiceOptions(N.voice, { auto: `A de sempre em "${act}"` }); q('#pvn').innerHTML = noVoiceNotice(); upd('config'); } };
  document.addEventListener('voices', onVoices); window.addEventListener('mlm-cap', onVoices);
  if (mode !== 'texto') {
    q('#pplay').onclick = async () => { if (!N.speaking && !(await AI.voiceOk())) return; q('#perr').innerHTML = ''; N.toggle(); };
    q('#pprev').onclick = () => N.prev(); q('#pnext').onclick = () => N.next();
    q('#pcprev').onclick = () => N.prevChapter(); q('#pcnext').onclick = () => N.nextChapter();
    q('#pstop').onclick = () => { N.stop(); toast('Narração parada. O lugar ficou guardado.'); };
    if (q('#pchs')) q('#pchs').onchange = e => N.goto(N.chapters[e.target.value].p);
    const bar = q('#pbar'); bar.oninput = () => { dragging = true; q('#ppct').textContent = Math.round(bar.value / 10) + '%'; };
    bar.onchange = () => { dragging = false; N.seek(Math.min(.999, bar.value / 1000)); };
    q('#pvoice').onchange = async e => { const id = e.target.value; if (!(await AI.voiceOk(id))) { e.target.value = N.voice; return; } q('#perr').innerHTML = ''; N.setVoice(id); };
    q('#pkeep').onclick = async () => { await S.saveSettings({ activityVoices: { ...S.settings().activityVoices, [N.activity]: N.voice } }); toast(`Voz guardada para "${act}".`); q('#pkeep').hidden = true; };
    root.querySelectorAll('[name=pmode]').forEach(r => r.onchange = () => setMode(r.value));
    q('#prate').oninput = e => q('#pratev').textContent = Number(e.target.value).toFixed(2).replace('.', ',') + '×';
    q('#prate').onchange = e => tweak({ rate: Number(e.target.value) });
    if (q('#pmine')) { const has = S.list('voices').length; q('#pmine').innerHTML = `<button class="btn" style="margin-top:8px" id="pgen">${has ? 'Gerar com uma das minhas vozes' : 'Criar uma voz minha'}</button>`; q('#pgen').onclick = () => { const c = N.chapters[N.chapter]; N.pause(); app.go('minhas-vozes', { vz: has ? { view: 'new', content: { id: N.meta.id, title: N.meta.title, activity: N.activity, chapter: N.chapters.length > 1 ? N.chapter : null }, from: c } : null }); }; }
    renderMixer(q('#pmix'), ['narracao', 'ambiente', 'musica', 'ronronar']);
    q('#ptimer').onclick = () => app.timerDialog(); q('#pdark').onclick = () => app.darkScreen();
  }
  q('#ploop').onclick = e => { N.setLoop(!N.loop); S.saveSettings({ loop: N.loop }); e.currentTarget.setAttribute('aria-pressed', N.loop); e.currentTarget.textContent = N.loop ? 'Looping ligado' : 'Repetir em looping'; };
  if (reading) reading.onclick = e => { const p = e.target.closest('[data-p]'); if (p && mode !== 'texto') N.goto(Number(p.dataset.p)); };
  q('#psounds').onclick = () => app.go('sons');
  return () => { off(); document.removeEventListener('voices', onVoices); window.removeEventListener('mlm-cap', onVoices); };
}

// ---------- Mesa de volumes (ajuste em tempo real, salvo automaticamente) ----------
export function renderMixer(el, channels = CHANNELS.map(c => c[0])) {
  const label = ch => CHANNELS.find(c => c[0] === ch)[1];
  el.innerHTML = channels.map(ch => { const { vol, muted } = V.get(ch); return `<div class="mixrow" data-ch="${ch}">
    <label for="mx-${ch}">${label(ch)}</label>
    <input id="mx-${ch}" type="range" min="0" max="1" step="0.02" value="${vol}" aria-valuetext="${Math.round(vol * 100)}%">
    <button type="button" class="btn ghost mute" aria-pressed="${muted}">${muted ? 'Sem som' : 'Silenciar'}</button></div>`; }).join('');
  el.querySelectorAll('.mixrow').forEach(row => {
    const ch = row.dataset.ch, r = row.querySelector('input'), m = row.querySelector('.mute');
    r.oninput = () => { V.set(ch, Number(r.value)); r.setAttribute('aria-valuetext', Math.round(r.value * 100) + '%'); };
    m.onclick = () => { const on = m.getAttribute('aria-pressed') !== 'true'; V.mute(ch, on); m.setAttribute('aria-pressed', on); m.textContent = on ? 'Sem som' : 'Silenciar'; };
  });
}

// ---------- Respiração confortável (sem retenção obrigatória) ----------
export function breathing(el) {
  let on = true, t;
  const step = phase => {
    if (!on) return;
    el.className = 'breathe ' + phase; el.textContent = phase === 'in' ? 'inspire devagar' : 'solte o ar';
    t = setTimeout(() => step(phase === 'in' ? 'out' : 'in'), phase === 'in' ? 4000 : 6000);
  };
  step('in');
  return () => { on = false; clearTimeout(t); };
}

// ---------- Posição da leitura ----------
// A cada trecho a posição vai para este aparelho na hora; a cópia nos seus dados é gravada com
// menos frequência e sempre ao pausar, parar ou sair do app.
export const localPos = { get: id => { try { return JSON.parse(localStorage.getItem('mlm.pos.' + id)); } catch { return null; } }, set: (id, v) => { try { v ? localStorage.setItem('mlm.pos.' + id, JSON.stringify(v)) : localStorage.removeItem('mlm.pos.' + id); } catch {} } };
export function lastPos(id, saved = { p: 0, s: 0, t: 0 }) { const l = localPos.get(id); return l && l.t >= (saved.t || 0) ? l : saved; }
export const storyPos = s => lastPos(s.id, { p: s.position || 0, s: s.positionSeg || 0, t: s.posAt || 0 });
export const bookPos = b => lastPos(b.id, { p: b.readPos || 0, s: b.readSeg || 0, t: b.posAt || 0 });
let lastSaved = { id: null, k: '', t: 0 };
function savePos(type) {
  const m = N.meta; if (!m?.id || !N.segs.length) return;
  const ended = type === 'ended' || N.state === 'ended', p = ended ? 0 : Math.max(0, N.paragraph - (m.posOffset || 0)), s = ended ? 0 : N.segInParagraph, now = Date.now();
  localPos.set(m.id, { p, s, t: now });
  const k = m.id + p + '.' + s, force = type !== 'pos';
  if (k === lastSaved.k && !(ended && type === 'ended') || !force && now - lastSaved.t < 15000 && m.id === lastSaved.id) return;
  lastSaved = { id: m.id, k, t: now };
  if (m.kind === 'story') { const x = S.get('stories', m.id); if (x) S.put('stories', { ...x, position: p, positionSeg: s, posAt: now, lastPlayedAt: now, done: ended || x.done }); }
  if (m.kind === 'book') { const b = S.get('books', m.id); if (b) S.put('books', { ...b, readPos: p, readSeg: s, posAt: now }); }
}
N.on(type => {
  if (type === 'pos' || type === 'ended') savePos(type);
  if (type === 'state' && (N.state === 'paused' || N.state === 'idle' && lastSaved.id === N.meta?.id)) savePos('state');
  if (type === 'state' && N.state === 'playing' && N.meta?.id && S.settings().lastHeard?.id !== N.meta.id) S.saveSettings({ lastHeard: { id: N.meta.id, kind: N.meta.kind, title: N.meta.title } });
});
addEventListener('pagehide', () => savePos('leave'));
document.addEventListener('visibilitychange', () => { if (document.hidden) savePos('leave'); });
export { voiceName };
