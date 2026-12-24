// Tela bloqueada, segundo plano, controles do sistema e volta de interrupções.
// Nada aqui GARANTE a voz com a tela bloqueada: isso depende do sistema. O que o app faz:
//  1) Media Session: título, capítulo e botões na tela bloqueada, quando o sistema mostra.
//  2) "Âncora": um áudio inaudível em laço enquanto algo toca, que ajuda Windows e Android a não
//     suspender a página. No iPhone/iPad fica desligada por padrão, porque a voz do sistema e
//     outros áudios disputam a mesma sessão; dá para ligar e comparar no teste da Central de vozes.
//  3) Tela acesa e preta: com "Apagar a tela", o app pede ao aparelho para não bloquear.
//  4) Ao voltar para o app, religa os sons e confere a narração.
import { S } from './store.js';
import { A } from './audio.js';
import { N } from './narrator.js';

export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isPWA = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const B = { wake: null, wakeError: '', session: 'mediaSession' in navigator, anchorOn: false };
B.keepAlive = () => { const k = S.settings().keepAlive; return k === 'auto' || k === undefined ? !isIOS : k === 'sim'; };

let el = null;
function anchor() {
  if (el) return el;
  const sr = 8000, n = sr * 12, b = new DataView(new ArrayBuffer(44 + n * 2)); const w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) b.setInt16(44 + i * 2, i % 2 ? 1 : -1, true); // menor nível possível: não se ouve
  el = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); el.loop = true; return el;
}
function sync() {
  const busy = N.speaking || A.anyOn(), want = busy && B.keepAlive();
  if (want && !B.anchorOn) { B.anchorOn = true; anchor().play().catch(() => { B.anchorOn = false; }); }
  else if (!want && B.anchorOn) { B.anchorOn = false; el?.pause(); }
  if (B.session) {
    try {
      navigator.mediaSession.playbackState = busy ? 'playing' : N.active ? 'paused' : 'none';
      if ((busy || N.active) && 'MediaMetadata' in window) {
        const ch = N.chapters[N.chapter]?.title, title = N.active ? N.meta?.title || 'Narração' : 'Sons para dormir', k = title + ch;
        if (B.key !== k) { B.key = k; navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'My Little Moon', album: N.active && ch ? ch : '', artwork: ['192', '512'].map(s => ({ src: new URL(`icons/icon-${s}.png`, document.baseURI).href, sizes: `${s}x${s}`, type: 'image/png' })) }); }
      }
    } catch {}
  }
}
// Mantém a tela acesa (e preta) para a voz não parar em aparelhos que a suspendem ao bloquear.
B.stayAwake = async on => {
  if (!on) { try { await B.wake?.release(); } catch {} B.wake = null; return false; }
  if (!('wakeLock' in navigator)) { B.wakeError = 'não oferecido por este navegador'; return false; }
  try { B.wake = await navigator.wakeLock.request('screen'); B.wakeError = ''; B.wake.addEventListener('release', () => { B.wake = null; }); return true; }
  catch (e) { B.wakeError = e.name || 'recusado'; return false; }
};
B.init = ({ toggle }) => {
  if (B.session) {
    const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch {} };
    set('play', () => { if (!(N.speaking || A.anyOn())) N.active && !toggle.pending() ? N.play() : toggle(); });
    set('pause', () => { if (N.speaking || A.anyOn()) toggle(); });
    set('stop', () => { N.stop(); A.stopAll(); });
    set('nexttrack', () => N.next()); set('previoustrack', () => N.prev());
  }
  N.on(t => { if (t !== 'tick') sync(); }); A.on(t => { if (t === 'change') sync(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (A.ctx && A.anyOn() && A.ctx.state !== 'running') A.ctx.resume().catch(() => {});
    if (B.anchorOn && el?.paused) el.play().catch(() => {});
    if (document.getElementById('dark')?.classList.contains('on') && S.settings().stayAwake !== false && (N.speaking || A.anyOn())) B.stayAwake(true);
  });
};
