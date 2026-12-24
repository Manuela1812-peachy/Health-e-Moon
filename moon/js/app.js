// My Little Moon — ponto de entrada: navegação, barra rápida, escurecimento e tela apagada.
import { P } from './platform.js';
import { S } from './store.js';
import { A } from './audio.js';
import { N } from './narrator.js';
import { V } from './volumes.js';
import { B } from './background.js';
import './voicelab.js';
import { markBed, openNight, watchNapAlarm } from './views/sleep.js';
import { initHealthBridge } from './health-bridge.js';
import { isDayLook, phase, refreshWeather, weather, syncInfo } from './sky.js';
import { startTour, shouldShowTour } from './views/tour.js';
import { $, $$, esc, icon, modal, toast, notice } from './ui.js';
import { moonMark } from './art.js';

import * as home from './views/home.js';
import * as flows from './views/flows.js';
import * as companion from './views/companion.js';
import * as constellation from './views/constellation.js';
import * as library from './views/library.js';
import * as sounds from './views/sounds.js';
import * as diary from './views/diary.js';
import * as settings from './views/settings.js';
import * as voices from './views/voices.js';
import * as myvoices from './views/myvoices.js';

const TABS = [
  ['inicio', 'Início', 'home'], ['companhia', 'Companhia', 'cat'], ['constelacao', 'Constelação', 'star'],
  ['biblioteca', 'Biblioteca', 'book'], ['sons', 'Sons', 'wave'], ['diario', 'Diário', 'journal'], ['ajustes', 'Ajustes', 'gear'],
];
const VIEWS = {
  inicio: home, companhia: companion, constelacao: constellation, correio: constellation,
  biblioteca: library, sons: sounds, diario: diary, ajustes: settings, vozes: voices, 'minhas-vozes': myvoices,
  descansar: flows, 'fim-do-dia': flows, calma: flows, energia: flows, cansada: flows, ouvir: library,
};
const TAB_OF = { vozes: 'ajustes', 'minhas-vozes': 'ajustes', correio: 'constelacao', descansar: 'inicio', 'fim-do-dia': 'inicio', calma: 'inicio', energia: 'inicio', cansada: 'inicio', ouvir: 'biblioteca' };

export const app = {
  state: {}, cleanup: null,
  go(name, state = {}) { app.state = { ...app.state, ...state }; if (location.hash.slice(1) === name) render(); else location.hash = name; },
  rerender: () => render(),
};

// ---------- Aparência a partir dos ajustes ----------
export function applyLook() {
  const st = S.settings(), r = document.documentElement;
  r.style.setProperty('--scale', st.textScale || 1);
  r.dataset.contrast = st.contrast === 'alto' ? 'alto' : 'normal';
  r.dataset.lum = st.lum === 'reduzida' ? 'reduzida' : 'normal';
  if (st.motion === 'reduzido') r.dataset.motion = 'reduzido'; else delete r.dataset.motion;
  r.dataset.sky = isDayLook() ? 'dia' : 'noite';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', r.dataset.sky === 'dia' ? '#efe9fb' : '#17142f');
}
// Vozes e volumes são lidos uma vez na abertura; depois cada controle salva o próprio valor.
// (Na v1, salvar qualquer ajuste reaplicava volumes e voz no meio da narração.)
function bootAudio() {
  const st = S.settings();
  // v3: a voz principal passa a ser a do aparelho. Quem tinha mudado o ritmo mantém o próprio ritmo.
  if (!st.narrMode) S.saveSettings({ narrMode: st.rate !== .88 || st.pauseMs !== 1100 ? 'pessoal' : 'historia', narrator: '' });
  N.configure(S.settings()); N.loop = !!st.loop;
  V.init(); B.init({ toggle: Object.assign(quickPause, { pending: () => !!app.lastPaused }) });
}
app.applyLook = applyLook;

// ---------- Escurecimento progressivo e tela apagada ----------
const dim = { on: false };
app.startDim = function (minutes = 8) {
  const d = $('#dim'); dim.on = true;
  d.style.transition = 'none'; d.style.opacity = getComputedStyle(d).opacity; d.offsetWidth;
  d.style.transition = `opacity ${minutes * 60}s linear`; d.style.opacity = '.86';
  document.documentElement.style.transition = `--glow ${minutes * 60}s`;
  let t0 = Date.now(); clearInterval(dim.iv);
  dim.iv = setInterval(() => { const k = Math.min(1, (Date.now() - t0) / (minutes * 60000)); document.documentElement.style.setProperty('--glow', String(1 - k * .85)); if (k > .5) document.body.classList.add('sleepy'); if (k >= 1) clearInterval(dim.iv); }, 5000);
  document.body.classList.add('dimming'); updateQuick();
  toast('A tela vai escurecer devagar. Toque na lua para clarear.');
};
app.stopDim = function () {
  const d = $('#dim'); clearInterval(dim.iv); dim.on = false; d.style.transition = 'opacity 1.5s'; d.style.opacity = '0';
  document.documentElement.style.setProperty('--glow', '1'); document.body.classList.remove('dimming', 'sleepy'); updateQuick();
};
app.darkScreen = function (msg = 'Tela apagada. O áudio continua.') {
  const d = $('#dark'); d.classList.add('on', 'show'); $('#darkmsg').textContent = msg; d.focus();
  clearTimeout(dim.dt); dim.dt = setTimeout(() => d.classList.remove('show'), 5000);
  // Enquanto algo toca, pede para o aparelho não bloquear: a voz continua com a tela preta.
  if (S.settings().stayAwake !== false && (N.speaking || A.anyOn())) B.stayAwake(true).then(ok => { if (!ok && d.classList.contains('on')) $('#darkmsg').textContent = msg + ' Este aparelho não deixou manter a tela acesa: se ele bloquear, a voz pode parar.'; });
  else B.stayAwake(false);
};
app.endNight = async function () {
  app.stopDim();
  if (!openNight()) await markBed(Date.now(), true);
  const hh = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  app.darkScreen(`Boa noite. Registrei que você foi dormir às ${hh}. Seus projetos estarão esperando por você amanhã.`);
  N.stop(); A.cancelTimer(); await A.fadeOut(20); B.stayAwake(false);
};

// ---------- Temporizador ----------
app.timerDialog = async function () {
  const st = S.settings(), left = A.timerLeft(), on = left || N.sleepAtChapter, chap = N.active || N.segs.length > 0;
  const opts = [5, 10, 15, 20, 30, 45, 60, 90];
  const html = `${left ? `<p>Faltam <b>${Math.ceil(left / 60)} min</b>.</p>` : N.sleepAtChapter ? '<p>Vai parar <b>no final deste capítulo</b>.</p>' : ''}
    <label>Parar depois de</label><div class="pills" id="tmp">${opts.map(m => `<label><input type="radio" name="tm" value="${m}" ${m === st.timerMinutes ? 'checked' : ''}><span>${m} min</span></label>`).join('')}
      ${chap ? `<label><input type="radio" name="tm" value="cap"><span>Final do capítulo${N.chapters.length > 1 || N.complete ? ` (~${Math.max(1, Math.round(N.chapterRemaining() / 60))} min)` : ''}</span></label>` : ''}
      <label><input type="radio" name="tm" value="0"><span>Sem temporizador</span></label></div>
    <label for="tmc">Outro tempo (minutos)</label><input id="tmc" type="number" min="1" max="600" inputmode="numeric">
    <label>Quando terminar, parar</label><div class="pills">${[['tudo', 'Narração e sons'], ['narracao', 'Só a narração']].map(([v, l]) => `<label><input type="radio" name="ts" value="${v}" ${v === (st.timerScope || 'tudo') ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <label for="tf">Diminuir o volume nos últimos</label><select id="tf">${[1, 3, 5, 10, 15].map(m => `<option value="${m}" ${m === st.fadeMinutes ? 'selected' : ''}>${m} min</option>`).join('')}</select>`;
  const r = await modal({ title: 'Temporizador para dormir', html, actions: [
    ...(on ? [{ label: 'Cancelar temporizador', value: 'cancel', kind: 'ghost' }] : []),
    { label: 'Fechar', value: null, kind: 'ghost' },
    { label: 'Iniciar', kind: 'main', value: w => ({ m: Number(w.querySelector('#tmc').value) || w.querySelector('input[name=tm]:checked')?.value || 30, f: Number(w.querySelector('#tf').value), scope: w.querySelector('input[name=ts]:checked').value }) },
  ] });
  if (!r) return updateQuick();
  A.cancelTimer(); N.sleepAtChapter = null;
  if (r === 'cancel' || r.m === '0') toast('Sem temporizador.');
  else if (r.m === 'cap') { N.sleepAtChapter = { scope: r.scope }; S.saveSettings({ timerScope: r.scope }); toast('Vou parar no final deste capítulo.'); N.emit('config'); }
  else { const m = Math.min(600, Math.max(1, Number(r.m))); A.startTimer(m, r.f, r.scope); S.saveSettings({ timerMinutes: m, fadeMinutes: r.f, timerScope: r.scope }); toast(`Temporizador: ${m} minutos.`); }
  updateQuick();
};

app.help = () => modal({
  title: 'Preciso de ajuda agora',
  html: `<p>Se você está em perigo ou sente que pode se machucar, procure atendimento urgente:</p>
  <p><b>SAMU: 192</b> — <a href="tel:192">ligar 192</a><br>Ou vá ao pronto-socorro ou à UPA mais próxima.</p>
  <p><b>CVV (apoio emocional, 24 horas, gratuito): 188</b> — <a href="tel:188">ligar 188</a><br>Também há chat em cvv.org.br.</p>
  <p>Se você tem acompanhamento, sua psiquiatra ou equipe de saúde também pode ajudar.</p>
  <p class="muted small">O My Little Moon não substitui atendimento médico nem faz diagnósticos.</p>`,
});

// ---------- Barra rápida ----------
function updateQuick() {
  const q = $('.quick'); if (!q) return;
  const left = A.timerLeft();
  $('#qtimer span', q).textContent = left ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}` : 'Timer';
  if (N.sleepAtChapter) $('#qtimer span', q).textContent = 'Fim do cap.';
  const playing = A.anyOn() || N.speaking;
  $('#qplay', q).innerHTML = icon(playing ? 'pause' : 'play') + `<span class="sr">${playing ? 'Pausar tudo' : 'Continuar'}</span>`;
  $('#qplay', q).disabled = !playing && !app.lastPaused;
  $('#qnow', q).textContent = N.active ? (N.meta?.title || 'Narração') : A.anyOn() ? 'Sons tocando' : '';
  $('#qmoon span', q).textContent = dim.on ? 'Clarear' : 'Noite';
}
app.updateQuick = updateQuick;
function quickPause() {
  const playing = A.anyOn() || N.speaking;
  if (playing) {
    app.lastPaused = { sounds: Object.fromEntries(A.playingSounds().map(k => [k, A.levels[k]])), narr: N.speaking, purr: A.purring() };
    A.stopAll(.8); if (app.lastPaused.narr) N.pause();
  } else if (app.lastPaused) {
    A.applyMix(app.lastPaused.sounds); if (app.lastPaused.purr) A.purr(true); if (app.lastPaused.narr) N.play(); app.lastPaused = null;
  }
  updateQuick();
}
async function moonMenu() {
  if (dim.on) { app.stopDim(); return; }
  const r = await modal({ title: 'Hora de descansar', html: '<p class="muted">Nada precisa ser concluído agora.</p>', actions: [
    { label: 'Escurecer aos poucos', value: 'dim' }, { label: 'Apagar a tela (só áudio)', value: 'dark' },
    ...(openNight() ? [] : [{ label: 'Vou dormir (registrar a hora)', value: 'bed' }]),
    { label: 'Encerrar a noite', value: 'end', kind: 'main' }, { label: 'Voltar', value: null, kind: 'ghost' }] });
  if (r === 'bed') { await markBed(); if (location.hash === '#inicio' || !location.hash) render(); return; }
  if (r === 'dim') app.startDim(8); else if (r === 'dark') app.darkScreen(); else if (r === 'end') app.endNight();
}

// ---------- Renderização ----------
function shell() {
  document.body.innerHTML = `
  <a class="sr" href="#conteudo">Pular para o conteúdo</a>
  <header class="top"><div class="brand">${moonMark}<span>My Little Moon</span></div><button class="help" id="help">Ajuda agora</button></header>
  <main id="conteudo" tabindex="-1"></main>
  <div class="quick" role="toolbar" aria-label="Acesso rápido">
    <button id="qtimer" aria-label="Temporizador">${icon('timer')}<span>Timer</span></button>
    <button id="qplay"></button>
    <span class="now" id="qnow"></span>
    <button id="qmoon" aria-label="Escurecer, apagar a tela ou encerrar">${icon('moon')}<span>Noite</span></button>
  </div>
  <nav class="tabs" aria-label="Navegação">${TABS.map(([id, label, ic]) => `<a href="#${id}" data-tab="${id}">${icon(ic)}<span>${label}</span></a>`).join('')}</nav>
  <div id="dim" aria-hidden="true"></div>
  <div id="dark" tabindex="-1" role="dialog" aria-label="Tela apagada"><div><p id="darkmsg"></p>
    <div class="ctl"><button id="dkplay">Pausar ou continuar</button><button id="dktimer">Temporizador</button><button id="dkexit">Acender a tela</button></div>
    <p class="small">Toque para ver os controles.</p></div></div>`;
  $('#help').onclick = app.help;
  // Tocar numa aba sempre leva ao começo daquela seção.
  $$('nav.tabs a').forEach(a => a.addEventListener('click', () => { for (const k of ['vz', 'chaptersFor', 'bookId', 'storyFor', 'diaryEdit', 'peek']) delete app.state[k]; if (location.hash.slice(1) === a.dataset.tab) render(); }));
  $('#qtimer').onclick = app.timerDialog;
  $('#qplay').onclick = quickPause;
  $('#qmoon').onclick = moonMenu;
  const dk = $('#dark');
  dk.onclick = e => { if (e.target.closest('button')) return; dk.classList.add('show'); clearTimeout(dim.dt); dim.dt = setTimeout(() => dk.classList.remove('show'), 5000); };
  $('#dkplay').onclick = () => { quickPause(); dk.classList.add('show'); };
  $('#dktimer').onclick = () => app.timerDialog();
  $('#dkexit').onclick = () => { dk.classList.remove('on', 'show'); B.stayAwake(false); if (!A.timer?.fading && !A.fading) A.restoreMaster(); };
  A.on(t => { if (t.startsWith('timer') || t === 'change') updateQuick(); if (t === 'timer-end') sleepEnd(A.anyOn()); });
  N.on((t, d) => {
    if (t === 'tick') return; updateQuick();
    if (t === 'notice') toast(d, 6000);
    if (t === 'chapter-stop') { if (d.scope === 'tudo' && A.anyOn()) A.fadeOut(20).then(() => sleepEnd(false)); else sleepEnd(A.anyOn()); }
  });
  // Rascunhos: campos com data-draft são guardados enquanto você digita.
  document.addEventListener('input', e => { const k = e.target?.dataset?.draft; if (k) { try { localStorage.setItem('mlm.draft.' + k, e.target.value); } catch {} } });
}
function sleepEnd(sounds) { app.darkScreen(sounds ? 'A narração terminou. Os sons continuam. Boa noite.' : 'O temporizador terminou. Boa noite.'); if (!sounds) B.stayAwake(false); updateQuick(); }
export const draft = { get: k => { try { return localStorage.getItem('mlm.draft.' + k) || ''; } catch { return ''; } }, clear: k => { try { localStorage.removeItem('mlm.draft.' + k); } catch {} } };
app.draft = draft;

function render() {
  const name = location.hash.slice(1) || 'inicio';
  const view = VIEWS[name] || home; const tab = TAB_OF[name] || (VIEWS[name] ? name : 'inicio');
  $$('nav.tabs a').forEach(a => a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  try { app.cleanup?.(); } catch {}
  const main = $('#conteudo'); main.innerHTML = '';
  const root = document.createElement('section'); root.className = 'view'; main.append(root);
  if (S.warning) root.insertAdjacentHTML('beforebegin', notice(esc(S.warning), 'info'));
  try { app.cleanup = view.render(root, app, name) || null; }
  catch (e) { console.error(e); root.innerHTML = notice('Algo deu errado nesta tela: ' + esc(e.message)); }
  window.scrollTo(0, 0);
  updateQuick();
}

async function boot() {
  shell();
  $('#conteudo').innerHTML = `<p class="empty">Acendendo a lua…</p>`;
  await P.init();
  await S.init();
  initHealthBridge(); // sono vai sozinho para o Health (9.2.0)
  await library.seedIfNeeded();
  applyLook(); bootAudio();
  S.on(col => { if (col === 'settings') { applyLook(); N.configure(S.settings()); } });
  window.addEventListener('hashchange', render);
  render();
  app.startTour = () => startTour(app);
  if (shouldShowTour()) setTimeout(() => startTour(app), 900); // primeira vez: a gatinha mostra o app
  setInterval(updateQuick, 1000);
  // Céu: troca dia/noite na hora certa e mantém o tempo lá fora atualizado.
  watchNapAlarm();
  const skySig = () => phase() + (weather()?.cond || '') + (weather()?.at || '') + syncInfo.state;
  let sig = skySig();
  const skyTick = () => {
    applyLook(); const now = skySig();
    const calm = !document.querySelector('.modal') && !document.getElementById('tour') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
    if (now !== sig && calm && (location.hash.slice(1) || 'inicio') === 'inicio') { sig = now; render(); } else if (now !== sig && calm) sig = now;
  };
  setInterval(() => { skyTick(); refreshWeather(); }, 60000);
  window.addEventListener('mlm-sky', skyTick);
  window.addEventListener('mlm-sleep', () => { if ((location.hash.slice(1) || 'inicio') === 'inicio') render(); });
  setTimeout(() => refreshWeather(), 1500);
}
boot();
