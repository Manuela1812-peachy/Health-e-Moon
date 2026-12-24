// Registro do sono: da noite e de dia (cochilos). Os dois funcionam igual: hora em que foi dormir,
// despertares no meio (com "Voltei a dormir"), hora em que acordou de vez, quanto dormiu e quanto
// ficou acordada no meio. Noite: um registro por noite (id = data da noite), e as horas vão para o diário.
// Cochilo: id 'nap-<hora>', kind 'nap', com despertador opcional. Tudo conta pelos toques e pode ser corrigido.
import { S } from '../store.js';
import { healthBridgeTexto } from '../health-bridge.js';
import { $, esc, toast, modal, confirmDialog, nightOf, parseLocalDate } from '../ui.js';

const H = ts => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
export const fmtDur = min => { if (min == null || isNaN(min)) return '—'; min = Math.round(min); const h = Math.floor(min / 60), m = min % 60; return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`; };

const isNap = s => s?.kind === 'nap';
// Cochilos antigos (v3.1) guardavam start/end: lidos como bed/wake.
const norm = s => isNap(s) && s.bed == null ? { ...s, bed: s.start, wake: s.end ?? null, awakenings: s.awakenings || [] } : s;
const all = () => S.list('sleep').map(norm);
const nights = () => all().filter(s => !isNap(s));
export const naps = () => all().filter(isNap).sort((a, b) => b.bed - a.bed);
export function openNight() { return nights().find(s => s.bed && !s.wake && Date.now() - s.bed < 18 * 3600e3) || null; }
export function lastNight() { return nights().sort((a, b) => (b.bed || 0) - (a.bed || 0))[0] || null; }
export const openNap = () => naps().find(n => !n.wake && Date.now() - n.bed < 8 * 3600e3) || null;
const current = () => openNap() || openNight();
const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const napsOn = (key = dayKey(Date.now())) => naps().filter(n => n.wake && dayKey(n.bed) === key);
export const napMin = n => summary(n)?.asleep ?? null;
// Último sono terminado (noite ou cochilo) e desde quando está acordada.
export function lastSession() { return all().filter(s => s.bed && s.wake).sort((a, b) => b.wake - a.wake)[0] || null; }
export function lastWake() { return lastSession()?.wake || null; }

// Tempo dormido = (acordou − foi dormir) − tempo acordada no meio.
export function summary(s) {
  if (!s?.bed || !s?.wake) return null;
  const awake = (s.awakenings || []).reduce((t, a) => t + (a.back && a.back > a.at ? a.back - a.at : 0), 0);
  const inBed = (s.wake - s.bed) / 60000;
  return { inBed, asleep: Math.max(0, inBed - awake / 60000), awakeMin: awake / 60000, count: (s.awakenings || []).length };
}

async function syncDiary(night, sm) {
  const d = S.list('diary').find(e => e.date === night && e.source !== 'verificacao');
  if (!d || d.hoursAuto === false) return;
  if (sm) return;
  if (d.source === 'sono' && !d.note && !['energy', 'anxiety', 'racing', 'mood', 'sleepWish'].some(k => d[k])) await S.del('diary', d.id);
  else await S.put('diary', { ...d, hours: null, hoursAuto: false });
}
export async function deleteNight(id) { const s = S.get('sleep', id); await S.del('sleep', id); if (!isNap(s)) await syncDiary(id, null); }
async function saveNight(s) {
  if (isNap(s)) { const { start, end, ...rest } = s; await S.put('sleep', rest); return; }
  await S.put('sleep', s);
  // Leva as horas dormidas para o diário daquela noite (sem apagar o que já estava lá).
  const sm = summary(s); if (!sm) return syncDiary(s.id, null);
  const hours = Math.round(sm.asleep / 30) / 2;
  const d = S.list('diary').find(e => e.date === s.id && e.source !== 'verificacao');
  if (d) { if (d.hoursAuto !== false) await S.put('diary', { ...d, hours, hoursAuto: true }); }
  else await S.put('diary', { id: 'sono-' + s.id, date: s.id, hours, hoursAuto: true, note: '', source: 'sono' });
}

export async function markBed(at = Date.now(), quiet = false) {
  // Já dormindo (noite ou cochilo): não apaga o que já foi registrado.
  const open = current();
  if (open && open.bed <= at) {
    const aw = open.awakenings || []; const last = aw[aw.length - 1];
    if (last && !last.back) { await markBack(at); return; }
    if (!quiet) toast(`Você já está ${isNap(open) ? 'cochilando' : 'dormindo'} desde ${H(open.bed)}.`);
    return;
  }
  const h0 = new Date(at).getHours(); const ln = lastNight();
  // Sono que começa de dia (5h–18h), poucas horas depois de acordar da noite, é sono de dia.
  if (h0 >= 5 && h0 < 18 && ln?.wake && at > ln.wake && at - ln.wake < 20 * 3600e3) {
    await saveNight({ id: 'nap-' + at, kind: 'nap', bed: at, wake: null, awakenings: [], alarmAt: null });
    if (!quiet) toast(`Registrei que você foi dormir às ${H(at)} (sono de dia).`); return;
  }
  const night = nightOf(new Date(at));
  const cur = S.get('sleep', night);
  // A noite desta data já terminou (acordou de vez) e este é um sono novo, mais tarde:
  // de dia vira sono de dia; à noite, o sono anterior (de dia) é guardado como cochilo e a noite começa agora.
  if (cur?.bed && cur.wake && at > cur.wake) {
    const h = new Date(at).getHours();
    if (h >= 5 && h < 18) { await saveNight({ id: 'nap-' + at, kind: 'nap', bed: at, wake: null, awakenings: [], alarmAt: null }); if (!quiet) toast(`Registrei que você foi dormir às ${H(at)} (sono de dia).`); return; }
    await saveNight({ ...cur, id: 'nap-' + cur.bed, kind: 'nap' }); await deleteNight(night);
  }
  const base = cur?.wake && at > cur.wake ? null : cur;
  await saveNight({ ...(base || {}), id: night, bed: at, wake: base?.wake && base.wake > at ? base.wake : null, awakenings: (base?.awakenings || []).filter(a => a.at > at) });
  if (!quiet) toast(`Registrei que você foi dormir às ${H(at)}.`);
}
export async function markAwake(at = Date.now()) {
  const s = current(); if (!s) return;
  await saveNight({ ...s, awakenings: [...(s.awakenings || []), { at, back: null }] });
  toast(`Despertar registrado às ${H(at)}. Quando for voltar a dormir, toque em "Voltei a dormir".`);
  return at;
}
export async function markBack(at = Date.now()) {
  const s = current(); if (!s) return;
  const aw = [...(s.awakenings || [])]; const last = aw[aw.length - 1];
  if (last && !last.back) aw[aw.length - 1] = { ...last, back: at };
  await saveNight({ ...s, awakenings: aw, rang: null });
  toast(isNap(s) ? 'Bom resto de cochilo.' : 'Boa noite de novo.');
}
export async function markWake(at = Date.now()) {
  const s = current() || lastNight(); if (!s) return; stopRing();
  const aw = (s.awakenings || []).map(a => a.back ? a : { ...a, back: a.at }); // despertar sem "voltei" conta como breve
  const wake = Math.max(at, s.bed + 60000);
  await saveNight({ ...s, wake, awakenings: aw });
  const sm = summary({ ...s, wake, awakenings: aw });
  toast(isNap(s) ? `Você cochilou ${fmtDur(sm.asleep)}.` : `Bom dia! Você dormiu cerca de ${fmtDur(sm.asleep)}.`);
}
export const markNapEnd = markWake;

// ---------- Despertador do cochilo ----------
let ac = null, alarmIv = null, ringing = null;
function audioCtx() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume().catch(() => {}); } catch {} return ac; }
function chime() {
  const c = audioCtx(); if (!c) return;
  [659.25, 783.99, 987.77].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * .45;
    o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .02); g.gain.exponentialRampToValueAtTime(.0005, t + 2.4);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + 2.5); });
}
function stopRing() { clearInterval(ringing); ringing = null; }
async function ring(n) {
  if (ringing) return; let k = 0; chime(); try { navigator.vibrate?.([300, 200, 300]); } catch {}
  ringing = setInterval(() => { if (++k > 30) return stopRing(); chime(); }, 4000); // toca por até 2 minutos
  await saveNight({ ...n, rang: Date.now() });
  const r = await modal({ title: 'Hora de acordar do cochilo', html: `<p>Faz ${fmtDur((Date.now() - n.bed) / 60000)} que você foi cochilar. Com calma: espreguice, beba um pouco de água.</p>`,
    actions: [{ label: 'Mais 10 minutos', value: 'mais', kind: 'ghost' }, { label: 'Acordei', value: 'ok', kind: 'main' }] });
  stopRing();
  const cur = openNap(); if (!cur || cur.id !== n.id) return;
  if (r === 'mais') await saveNight({ ...cur, alarmAt: Date.now() + 10 * 60000, rang: null });
  else await markWake();
  window.dispatchEvent(new CustomEvent('mlm-sleep'));
}
export function watchNapAlarm() {
  clearInterval(alarmIv);
  // Converte cochilos da v3.1 para o formato completo.
  for (const s of S.list('sleep')) if (isNap(s) && s.bed == null && s.start) saveNight(norm(s));
  alarmIv = setInterval(() => { const n = openNap(); if (n?.alarmAt && !n.rang && Date.now() >= n.alarmAt) ring(n); }, 5000);
}
export async function markNapStart(minutes = null, at = Date.now()) {
  if (minutes) audioCtx(); // libera o som a partir do toque, para o despertador poder tocar depois
  await saveNight({ id: 'nap-' + at, kind: 'nap', bed: at, wake: null, awakenings: [], alarmAt: minutes ? at + minutes * 60000 : null });
  toast(minutes ? `Bom cochilo. Eu te chamo às ${H(at + minutes * 60000)}, se o app estiver aberto.` : `Cochilo registrado às ${H(at)}.`);
}
async function napDialog() {
  const r = await modal({ title: 'Vou cochilar', html: `<p class="muted small">Quer que eu te chame? O despertador toca com o app aberto (de preferência com a tela acesa, em "Apagar a tela").</p>
    <div class="pills">${[['', 'Sem despertador'], [15, '15 min'], [20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 hora'], [90, '1h30']].map(([v, l], i) => `<label><input type="radio" name="napm" value="${v}" ${i === 2 ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <p class="muted small" style="margin-top:10px">Cochilos curtos (até uns 30 min) costumam deixar menos grogue.</p>`,
    actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Começar o cochilo', kind: 'main', value: w => ({ m: +w.querySelector('[name=napm]:checked')?.value || 0 }) }] });
  if (r) await markNapStart(r.m || null);
}
async function pastNapDialog() {
  const r = await modal({ title: 'Cochilei mais cedo', html: `<div class="row"><div style="flex:1"><label for="nps">Comecei</label><input id="nps" type="time"></div><div style="flex:1"><label for="npe">Acordei</label><input id="npe" type="time"></div></div>`,
    actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Salvar', kind: 'main', value: w => [w.querySelector('#nps').value, w.querySelector('#npe').value] }] });
  if (!r || !r[0] || !r[1]) { if (r) toast('Informe as duas horas.'); return; }
  const t = hm => { const [h, m] = hm.split(':').map(Number); const d = new Date(); d.setHours(h, m, 0, 0); return d.getTime(); };
  let a = t(r[0]), b = t(r[1]); if (b <= a) a -= 864e5; if (b > Date.now() + 60000) { a -= 864e5; b -= 864e5; }
  await saveNight({ id: 'nap-' + a, kind: 'nap', bed: a, wake: b, awakenings: [], alarmAt: null });
  toast(`Cochilo de ${fmtDur((b - a) / 60000)} registrado.`);
}

// ---------- Cartões da tela inicial ----------
// Durante o sono (noite ou cochilo): o mesmo cartão, com tempos que se atualizam sozinhos.
function sleepingCard(s, day) {
  const nap = isNap(s); const h = new Date().getHours();
  const morning = !nap && Date.now() - s.bed > 3 * 3600e3 && (h >= 5 || day);
  const aw = s.awakenings || []; const last = aw[aw.length - 1];
  const awakeSince = last && !last.back ? last.at : null;
  const awakeIn = aw.reduce((t, a) => t + ((a.back || Date.now()) - a.at), 0);
  const asleepSoFar = Math.max(0, Date.now() - s.bed - awakeIn);
  const word = nap ? 'cochilo' : 'noite';
  return `<div class="card sleepcard ${nap ? 'napcard' : ''}" style="border-color:var(--lilac2)"><b>${morning ? 'Bom dia! Que horas você acordou?' : nap ? `Cochilando desde ${H(s.bed)}.` : `Você foi dormir às ${H(s.bed)}.`}</b>
    <p class="sl-live" style="margin:6px 0 0">Faz <b data-since="${s.bed}">${fmtDur((Date.now() - s.bed) / 60000)}</b> que você foi ${nap ? 'cochilar' : 'dormir'}.${awakeSince ? ` Você está acordada há <b data-since="${awakeSince}">${fmtDur((Date.now() - awakeSince) / 60000)}</b>.` : ''}</p>
    <p class="muted small" style="margin:2px 0 0">Dormiu até agora: cerca de ${fmtDur(asleepSoFar / 60000)}${awakeIn > 60000 ? ` · acordada no meio: ${fmtDur(awakeIn / 60000)}` : ''}.${nap && s.alarmAt ? ` Despertador às <b>${H(s.alarmAt)}</b>.` : ''}</p>
    ${!last ? `<p class="muted small" style="margin:4px 0 8px">Nenhum despertar ${nap ? 'neste cochilo' : 'registrado'}.</p>`
      : `<p style="margin:6px 0 2px"><b>Última vez que você acordou: ${H(last.at)}</b>${last.back && last.back !== last.at ? ` · voltou a dormir às ${H(last.back)}` : !last.back ? ' · ainda acordada' : ''}</p>
        <p class="muted small" style="margin:0 0 8px">Despertares ${nap ? 'neste cochilo' : 'nesta noite'}: ${aw.length}${aw.length > 1 ? ' (' + aw.map(a => H(a.at)).join(', ') + ')' : ''}.</p>`}
    <div class="row">${morning ? `<button class="btn main" data-sl="wake">Acordei agora</button><button class="btn" data-sl="wakeat">Acordei mais cedo…</button>` : ''}
    ${awakeSince ? '<button class="btn main" data-sl="back">Voltei a dormir</button>' : `<button class="btn" data-sl="awake">Acordei no meio ${nap ? 'do cochilo' : 'da noite'}</button>`}
    <button class="btn" data-sl="recent">Acordei há pouco…</button>
    ${morning ? '' : `<button class="btn ${nap ? 'main' : ''}" data-sl="wake">${nap ? 'Acordei do cochilo' : 'Acordei de vez'}</button>`}
    ${nap && s.alarmAt ? '<button class="btn ghost" data-sl="napnoalarm">Tirar o despertador</button>' : ''}
    <button class="btn ghost" data-sl="fix" data-night="${esc(s.id)}">Corrigir ou apagar</button></div></div>`;
}
// Acordada: quanto dormiu no último sono, despertares, tempo acordada no meio, e há quanto tempo está acordada.
const rng = aw => (aw || []).map(a => a.back && a.back !== a.at ? `${H(a.at)}–${H(a.back)}` : H(a.at)).join(', ');
function awakeCard(day) {
  const ls = lastSession(); const sm = summary(ls);
  const recent = sm && Date.now() - ls.wake < 30 * 3600e3;
  const today = napsOn(); const tot = today.reduce((t, x) => t + (napMin(x) || 0), 0);
  const ln = lastNight(); const lnSm = summary(ln);
  return `<div class="card sleepcard">
    ${recent ? `<b>Você está acordada há <span data-since="${ls.wake}">${fmtDur((Date.now() - ls.wake) / 60000)}</span>.</b>
      <p style="margin:6px 0 0">${isNap(ls) ? 'Último cochilo' : 'Noite passada'}: dormiu <b>${fmtDur(sm.asleep)}</b> (de ${H(ls.bed)} a ${H(ls.wake)}).</p>
      <p class="muted small" style="margin:2px 0 0">${sm.count ? `Acordou ${sm.count} ${sm.count === 1 ? 'vez' : 'vezes'} no meio (${rng(ls.awakenings)}) e ficou acordada ${fmtDur(sm.awakeMin)}.` : 'Sem despertares no meio.'}</p>
      ${isNap(ls) && lnSm && Date.now() - ln.wake < 30 * 3600e3 ? `<p class="small" style="margin:6px 0 0">Noite passada: dormiu <b>${fmtDur(lnSm.asleep)}</b> (de ${H(ln.bed)} a ${H(ln.wake)})${lnSm.count ? `; acordou ${lnSm.count} ${lnSm.count === 1 ? 'vez' : 'vezes'} no meio (${rng(ln.awakenings)}) e ficou acordada ${fmtDur(lnSm.awakeMin)}` : ', sem despertares'}.</p>` : ''}`
      : `<b>Registro do sono</b><p class="muted small" style="margin:4px 0 0">Toque quando for dormir ou cochilar. Eu conto o tempo dormindo, os despertares no meio e quanto tempo você ficou acordada.</p>`}
    ${today.length ? `<p class="muted small" style="margin:2px 0 0">Cochilos hoje: ${today.length} · ${fmtDur(tot)} (${today.map(x => `${H(x.bed)}–${H(x.wake)}`).join(', ')}).</p>` : ''}
    <div class="row" style="margin-top:8px">${day ? `<button class="btn main" data-sl="nap">Vou cochilar</button><button class="btn" data-sl="bed">Vou dormir (sono principal)</button><button class="btn ghost" data-sl="napat">Cochilei mais cedo…</button>`
      : `<button class="btn main" data-sl="bed">Vou dormir agora</button><button class="btn" data-sl="nap">Vou cochilar</button>`}
      <button class="btn ghost" data-sl="bedat">Fui dormir mais cedo…</button>
      ${recent ? `<button class="btn ghost" data-sl="fix" data-night="${esc(ls.id)}">Corrigir ou apagar</button>` : ''}</div></div>`;
}
export function homeCard(day = false) { const s = current(); return s ? sleepingCard(s, day) : awakeCard(day); }

async function askTime(title, def = Date.now()) {
  const d = new Date(def); const v = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const r = await modal({ title, html: `<label for="tt">Horário</label><input id="tt" type="time" value="${v}">`, actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Salvar', kind: 'main', value: w => w.querySelector('#tt').value }] });
  if (!r) return null;
  const [hh, mm] = r.split(':').map(Number); const t = new Date(); t.setHours(hh, mm, 0, 0);
  if (t.getTime() > Date.now() + 60000) t.setDate(t.getDate() - 1); // horário "no futuro" é de ontem
  return t.getTime();
}
// "Acordei há pouco": quanto tempo faz e se foi no meio do sono ou de vez.
async function recentDialog() {
  const s = current(); if (!s) return; const nap = isNap(s);
  const r = await modal({ title: 'Acordei há pouco', html: `<label>Faz quanto tempo?</label>
    <div class="pills">${[5, 10, 15, 30, 45, 60].map((m, i) => `<label><input type="radio" name="ago" value="${m}" ${i === 1 ? 'checked' : ''}><span>${m} min</span></label>`).join('')}</div>
    <label for="agot">Ou o horário</label><input id="agot" type="time">
    <p class="muted small" style="margin-top:10px">Foi um despertar no meio ${nap ? 'do cochilo' : 'da noite'} (vai tentar dormir de novo) ou você acordou de vez?</p>`,
    actions: [{ label: 'Cancelar', value: null, kind: 'ghost' },
      { label: nap ? 'No meio do cochilo' : 'No meio da noite', value: w => ({ kind: 'noite', ago: +w.querySelector('[name=ago]:checked')?.value || 10, time: w.querySelector('#agot').value }) },
      { label: 'Acordei de vez', kind: 'main', value: w => ({ kind: 'vez', ago: +w.querySelector('[name=ago]:checked')?.value || 10, time: w.querySelector('#agot').value }) }] });
  if (!r) return;
  let at = Date.now() - r.ago * 60000;
  if (r.time) { const [h, m] = r.time.split(':').map(Number); const t = new Date(); t.setHours(h, m, 0, 0); if (t.getTime() > Date.now() + 60000) t.setDate(t.getDate() - 1); at = t.getTime(); }
  if (at <= s.bed) { toast(`Esse horário é antes da hora em que você foi ${nap ? 'cochilar' : 'dormir'}.`); return; }
  if (r.kind === 'vez') await markWake(at); else await markAwake(at);
}
// Apagar um registro errado: o sono inteiro, um despertar ou a hora de acordar.
async function fixDialog(id) {
  const s = norm(S.get('sleep', id)); if (!s) return; const nap = isNap(s);
  const aw = s.awakenings || [];
  const r = await modal({ title: 'Corrigir ou apagar', html: `<p class="muted small">Toque no que foi registrado errado.</p>
    <ul class="list">
      <li class="item row" style="justify-content:space-between"><span>Foi ${nap ? 'cochilar' : 'dormir'} às <b>${H(s.bed)}</b></span><button class="btn danger" data-x="night">${nap ? 'Apagar o cochilo' : 'Apagar a noite toda'}</button></li>
      ${aw.map((a, i) => `<li class="item row" style="justify-content:space-between"><span>Acordou às <b>${H(a.at)}</b>${a.back && a.back !== a.at ? ` e voltou às <b>${H(a.back)}</b>` : ''}</span><button class="btn danger" data-x="aw${i}">Apagar</button></li>`).join('')}
      ${s.wake ? `<li class="item row" style="justify-content:space-between"><span>Acordou de vez às <b>${H(s.wake)}</b></span><button class="btn danger" data-x="wake">Apagar</button></li>` : ''}
    </ul>${nap ? '' : '<p class="small muted">Para mudar um horário, use "Corrigir" no Diário.</p>'}`,
    onOpen: w => w.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { w.dataset.pick = b.dataset.x; w.querySelector('.acts .btn:last-child').click(); }),
    actions: [{ label: 'Fechar', value: w => w.dataset.pick || null, kind: 'ghost' }] });
  if (!r) return;
  if (r === 'night') { if (!(await confirmDialog(nap ? 'Apagar este cochilo?' : 'Apagar esta noite?', `O registro de ${H(s.bed)} e tudo dele serão apagados.`, 'Apagar', 'danger'))) return; stopRing(); await deleteNight(id); toast(nap ? 'Cochilo apagado.' : 'Noite apagada.'); return; }
  if (r === 'wake') { await saveNight({ ...s, wake: null }); toast('Hora de acordar apagada.'); return; }
  const i = Number(r.slice(2)); await saveNight({ ...s, awakenings: aw.filter((_, k) => k !== i) }); toast('Despertar apagado.');
}
// Atualiza os "faz quanto tempo" sem redesenhar a tela.
export function tickSince(root) {
  root.querySelectorAll('[data-since]').forEach(el => { el.textContent = fmtDur((Date.now() - Number(el.dataset.since)) / 60000); });
}
export function bindHomeCard(root, rerender) {
  root.querySelectorAll('[data-sl]').forEach(b => b.onclick = async () => {
    const a = b.dataset.sl;
    if (a === 'bed') await markBed();
    if (a === 'bedat') { const t = await askTime('Que horas você foi dormir?'); if (t) await markBed(t); }
    if (a === 'awake') await markAwake();
    if (a === 'recent') await recentDialog();
    if (a === 'fix') await fixDialog(b.dataset.night);
    if (a === 'back') await markBack();
    if (a === 'wake') await markWake();
    if (a === 'wakeat') { const t = await askTime('Que horas você acordou?'); if (t) await markWake(t); }
    if (a === 'nap') await napDialog();
    if (a === 'napat') await pastNapDialog();
    if (a === 'napnoalarm') { const n = openNap(); if (n) await saveNight({ ...n, alarmAt: null }); }
    rerender();
  });
}

const toInput = ts => { if (!ts) return ''; const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function fromInput(night, hhmm, afterTs) {
  if (!hhmm) return null; const [h, m] = hhmm.split(':').map(Number);
  const base = parseLocalDate(night); const t = new Date(base); t.setHours(h, m, 0, 0);
  if (h < 12) t.setDate(t.getDate() + 1); // madrugada/manhã = dia seguinte à data da noite
  if (afterTs && t.getTime() < afterTs) t.setDate(t.getDate() + 1);
  return t.getTime();
}
export function diarySection() {
  const nights = S.list('sleep').filter(s => s.bed && s.kind !== 'nap').sort((a, b) => b.bed - a.bed).slice(0, 21);
  const nl = naps().filter(n => n.wake).slice(0, 21);
  return `<div class="card"><h3>Registro do sono</h3><p class="muted small">Hora em que foi dormir, despertares e hora em que acordou. Toque em uma noite para corrigir.</p>
    <div class="row" style="margin-bottom:10px"><button class="btn" id="slnew">Adicionar uma noite</button></div>
    <p class="muted small">${healthBridgeTexto()}</p>
    ${nights.length ? `<ul class="list">${nights.map(s => { const sm = summary(s); return `<li class="item"><b>Noite de ${parseLocalDate(s.id).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })}</b>
      <div class="small">Dormiu às ${H(s.bed)} · ${s.wake ? `acordou às ${H(s.wake)}` : 'ainda sem hora de acordar'} · despertares: ${(s.awakenings || []).length}${(s.awakenings || []).length ? ' (' + s.awakenings.map(a => H(a.at) + (a.back ? '–' + H(a.back) : '')).join(', ') + ')' : ''}</div>
      ${sm ? `<div class="small"><b>Sono: ${fmtDur(sm.asleep)}</b> · na cama: ${fmtDur(sm.inBed)}${sm.awakeMin ? ` · acordada à noite: ${fmtDur(sm.awakeMin)}` : ''}</div>` : ''}
      <div class="acts"><button class="btn" data-sle="${esc(s.id)}">Corrigir</button><button class="btn danger" data-sld="${esc(s.id)}">Apagar</button></div></li>`; }).join('')}</ul>` : '<p class="empty">Nenhuma noite registrada ainda.</p>'}
    <h3 style="margin-top:18px">Cochilos</h3>
    ${nl.length ? `<ul class="list">${nl.map(n => `<li class="item row" style="justify-content:space-between"><span><b>${new Date(n.bed).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })}</b> · ${H(n.bed)}–${H(n.wake)} · dormiu ${fmtDur(summary(n).asleep)}${(n.awakenings || []).length ? ` · ${n.awakenings.length} ${n.awakenings.length === 1 ? 'despertar' : 'despertares'} (${fmtDur(summary(n).awakeMin)} acordada)` : ''}</span><button class="btn danger" data-npd="${esc(n.id)}">Apagar</button></li>`).join('')}</ul>` : '<p class="empty">Nenhum cochilo registrado.</p>'}</div>`;
}
async function editNight(id) {
  const s = id ? S.get('sleep', id) : { id: nightOf(), awakenings: [] };
  const rows = aw => aw.map((a, i) => `<div class="row" data-aw="${i}" style="margin:4px 0"><label style="margin:0">Acordou</label><input type="time" class="awat" value="${toInput(a.at)}" style="width:auto"><label style="margin:0">voltou a dormir</label><input type="time" class="awbk" value="${toInput(a.back)}" style="width:auto"><button type="button" class="btn ghost awdel">✕</button></div>`).join('');
  const r = await modal({ title: 'Corrigir noite', html: `<label for="sn">Noite de</label><input id="sn" type="date" value="${esc(s.id)}">
    <label for="sb">Foi dormir</label><input id="sb" type="time" value="${toInput(s.bed)}">
    <label>Despertares durante a noite</label><div id="aws">${rows(s.awakenings || [])}</div><button type="button" class="btn ghost" id="awadd">Adicionar despertar</button>
    <label for="sw">Acordou</label><input id="sw" type="time" value="${toInput(s.wake)}">`,
    onOpen: w => {
      w.querySelector('#awadd').onclick = () => { w.querySelector('#aws').insertAdjacentHTML('beforeend', rows([{ at: null, back: null }])); };
      w.querySelector('#aws').addEventListener('click', e => { if (e.target.classList.contains('awdel')) e.target.closest('[data-aw]').remove(); });
    },
    actions: [{ label: 'Cancelar', value: null, kind: 'ghost' }, { label: 'Salvar', kind: 'main', value: w => ({
      night: w.querySelector('#sn').value, bed: w.querySelector('#sb').value, wake: w.querySelector('#sw').value,
      aws: [...w.querySelectorAll('[data-aw]')].map(x => [x.querySelector('.awat').value, x.querySelector('.awbk').value]).filter(x => x[0]) }) }] });
  if (!r || !r.night || !r.bed) { if (r) toast('Informe pelo menos a hora em que foi dormir.'); return; }
  const bed = fromInput(r.night, r.bed);
  const awakenings = r.aws.map(([a, b]) => { const at = fromInput(r.night, a, bed); return { at, back: b ? fromInput(r.night, b, at) : at }; }).sort((x, y) => x.at - y.at);
  const wake = r.wake ? fromInput(r.night, r.wake, bed) : null;
  if (id && id !== r.night) await S.del('sleep', id);
  await saveNight({ id: r.night, bed, wake, awakenings });
  toast('Noite salva.');
}
export function bindDiarySection(root, rerender) {
  root.querySelectorAll('[data-npd]').forEach(b => b.onclick = async () => { if (await confirmDialog('Apagar este cochilo?', 'O registro será apagado.', 'Apagar', 'danger')) { await S.del('sleep', b.dataset.npd); rerender(); } });
  $('#slnew', root)?.addEventListener('click', () => editNight(null).then(rerender));
  root.querySelectorAll('[data-sle]').forEach(b => b.onclick = () => editNight(b.dataset.sle).then(rerender));
  root.querySelectorAll('[data-sld]').forEach(b => b.onclick = async () => { if (await confirmDialog('Apagar esta noite?', 'O registro de horários desta noite será apagado.', 'Apagar', 'danger')) { await deleteNight(b.dataset.sld); rerender(); } });
}
