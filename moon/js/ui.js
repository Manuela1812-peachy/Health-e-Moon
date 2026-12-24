// Utilidades de interface: seleção, escape de texto, diálogos, avisos, datas.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export function debounce(fn, ms = 600) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Datas sempre no fuso local do aparelho.
export function localDate(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function parseLocalDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export const fmtDate = ts => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
export const fmtDateTime = ts => new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

// "Noite de" uma data: antes do meio-dia ainda conta como a noite anterior.
export function nightOf(d = new Date()) {
  const x = new Date(d); if (x.getHours() < 12) x.setDate(x.getDate() - 1); return localDate(x);
}
// Último início de manhã (horário do Correio das Estrelas) antes de agora.
export function lastMorning(hhmm = '07:00', now = new Date()) {
  const [h, m] = hhmm.split(':').map(Number);
  const b = new Date(now); b.setHours(h, m || 0, 0, 0);
  if (now < b) b.setDate(b.getDate() - 1);
  return b.getTime();
}

let toastTimer;
export function toast(msg, ms = 3200) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, ms);
}

// Diálogo próprio (alert/confirm/prompt são bloqueados no Claude).
// actions: [{label, value, kind}] — resolve com o value escolhido (ou null ao fechar).
export function modal({ title = '', html = '', node = null, actions = [{ label: 'Fechar', value: null }], onOpen }) {
  return new Promise(resolve => {
    const prev = document.activeElement;
    const wrap = document.createElement('div'); wrap.className = 'modal';
    wrap.innerHTML = `<div role="dialog" aria-modal="true" aria-label="${esc(title)}">${title ? `<h2>${esc(title)}</h2>` : ''}<div class="mb">${html}</div><div class="acts"></div></div>`;
    if (node) wrap.querySelector('.mb').append(node);
    const acts = wrap.querySelector('.acts');
    const close = v => { wrap.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); resolve(v); };
    for (const a of actions) {
      const b = document.createElement('button'); b.className = 'btn ' + (a.kind || ''); b.textContent = a.label;
      b.onclick = () => close(typeof a.value === 'function' ? a.value(wrap) : a.value); acts.append(b);
    }
    const onKey = e => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', e => { if (e.target === wrap) close(null); });
    document.body.append(wrap);
    onOpen?.(wrap);
    (wrap.querySelector('input,textarea,select') || acts.lastElementChild)?.focus();
  });
}
export const confirmDialog = (title, text, ok = 'Confirmar', kind = 'main') =>
  modal({ title, html: `<p>${esc(text)}</p>`, actions: [{ label: 'Cancelar', value: false, kind: 'ghost' }, { label: ok, value: true, kind }] });

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copiado.'); return true; }
  catch { await modal({ title: 'Copiar', html: `<p class="muted small">Seu aparelho não deixou copiar sozinho. Selecione o texto abaixo e copie.</p><textarea readonly style="min-height:200px">${esc(text)}</textarea>` }); return false; }
}

// Ícones simples (traço), usados em vários lugares.
const P = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  cat: 'M5 20c0-5 2-8 7-8s7 3 7 8M7 12l-1-7 4 3M17 12l1-7-4 3M10 15h.01M14 15h.01',
  star: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7',
  wave: 'M2 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0M2 17c2-3 4-3 6 0s4 3 6 0 4-3 6 0',
  journal: 'M6 3h12v18H6zM9 7h6M9 11h6M9 15h4',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-1.7-1L15 3h-4l-.4 2.4a7 7 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 1.7 1L11 21h4l.4-2.4a7 7 0 0 0 1.7-1l2.4 1 2-3.4z',
  timer: 'M12 8v5l3 2M9 2h6M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  play: 'M7 4l13 8-13 8z', pause: 'M7 4h4v16H7zM14 4h4v16h-4z',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  back: 'M11 5l-7 7 7 7M4 12h16', fwd: 'M13 5l7 7-7 7M20 12H4',
  prev: 'M18 5L9 12l9 7zM6 5v14', next: 'M6 5l9 7-9 7zM18 5v14',
  prevch: 'M20 5l-8 7 8 7zM11 5l-8 7 8 7z', nextch: 'M4 5l8 7-8 7zM13 5l8 7-8 7z', stop: 'M6 6h12v12H6z',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  rec: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  alert: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 11v6M12 7h.01',
  heart: 'M12 21s-8-5.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 11-8 11z',
  jar: 'M8 3h8M7 6h10v2a5 5 0 0 1 1 3v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-8a5 5 0 0 1 1-3z',
};
export const icon = (n, label) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><path d="${P[n] || ''}"/></svg>`;

export const notice = (html, kind = '') => `<div class="notice ${kind}" role="note">${icon(kind === 'info' ? 'info' : 'alert')}<div>${html}</div></div>`;

// Grupo de opções de 1 a 5 com palavras (não depende de cor).
export function scale(name, labels, value) {
  return `<div class="pills" role="radiogroup" aria-label="${esc(name)}">${labels.map((l, i) =>
    `<label><input type="radio" name="${esc(name)}" value="${i + 1}" ${Number(value) === i + 1 ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
}
export const radioVal = (root, name) => { const r = root.querySelector(`input[name="${name}"]:checked`); return r ? r.value : ''; };
