// Ilustrações em SVG: a gatinha (quatro poses) e o quarto noturno.
// Movimentos lentos e suaves, sem flashes. Tudo vetorial: nítido em qualquer tela.
import { esc } from './ui.js';

const FUR = {
  branco: ['#fefcff', '#ebe5f6', '#c7bedf', '#ffffff'], creme: ['#fdf2e1', '#f0dcbc', '#c9a77a', '#fff8ee'],
  cinza: ['#e2dfec', '#c3bed5', '#8f89a8', '#f1eff7'], preto: ['#4a4566', '#34304d', '#1c192d', '#5c577a'],
};
const EYES = { azul: ['#cfe1ff', '#5f8fe8'], verde: ['#d8f7df', '#4fae79'], mel: ['#ffe7b3', '#d4902f'], lilas: ['#eadcff', '#8c62d9'] };
let seq = 0;

// Cabeça vista de frente. closed: olhos sempre fechados (pose dormindo).
function head(k, c, closed = false) {
  const [base, shade, deep, light] = c;
  const whisk = c === FUR.preto ? '#b8b0d6' : '#cfc6e6';
  const eye = x => `<g transform="translate(${x} 0)">
      <ellipse rx="15.5" ry="17" fill="url(#iris${k})" stroke="${deep}" stroke-width="1.4"/>
      <ellipse class="pupil" rx="6" ry="11.5" fill="#1b1636"/>
      <circle cx="-5" cy="-7" r="4.2" fill="#fff"/><circle cx="5" cy="6" r="2" fill="#fff" opacity=".85"/>
      <ellipse class="lid" rx="16.5" ry="18" fill="${base}"/>
    </g>`;
  return `<g class="headg">
    <g class="ear ear-l"><path d="M-56-14C-66-50-60-74-52-84C-36-74-22-60-14-46Z" fill="url(#fur${k})" stroke="${deep}" stroke-width="2.2" stroke-linejoin="round"/><path d="M-50-24C-56-48-53-64-49-72C-40-64-31-54-26-46Z" fill="#f5b5cc"/><path d="M-46-30l-6-10M-40-34l-4-11" stroke="${light}" stroke-width="1.5" stroke-linecap="round"/></g>
    <g class="ear ear-r"><path d="M56-14C66-50 60-74 52-84C36-74 22-60 14-46Z" fill="url(#fur${k})" stroke="${deep}" stroke-width="2.2" stroke-linejoin="round"/><path d="M50-24C56-48 53-64 49-72C40-64 31-54 26-46Z" fill="#f5b5cc"/><path d="M46-30l6-10M40-34l4-11" stroke="${light}" stroke-width="1.5" stroke-linecap="round"/></g>
    <path d="M0-60C42-60 70-36 72-4C73 12 68 22 62 30L74 34 60 38C50 48 30 56 0 56C-30 56-50 48-60 38L-74 34-62 30C-68 22-73 12-72-4C-70-36-42-60 0-60Z" fill="url(#fur${k})" stroke="${deep}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M-12-50q4 8 0 16M0-54q3 9 0 18M12-50q-4 8 0 16" stroke="${shade}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".7"/>
    <ellipse cx="0" cy="30" rx="30" ry="20" fill="${light}" opacity=".7"/>
    ${closed ? '' : `<g class="eyes-open">${eye(-27)}${eye(27)}</g>`}
    <g class="eyes-closed" fill="none" stroke="${deep}" stroke-width="3" stroke-linecap="round"><path d="M-40 4Q-27 13-14 4"/><path d="M14 4Q27 13 40 4"/></g>
    <g class="eyes-happy" fill="none" stroke="${deep}" stroke-width="3" stroke-linecap="round"><path d="M-40 6Q-27-7-14 6"/><path d="M14 6Q27-7 40 6"/></g>
    <ellipse cx="-46" cy="20" rx="11" ry="6.5" fill="#f6b3cb" opacity=".45"/><ellipse cx="46" cy="20" rx="11" ry="6.5" fill="#f6b3cb" opacity=".45"/>
    <path d="M-6 15Q0 12 6 15Q4 21 0 22.5Q-4 21-6 15Z" fill="#f29ab9"/>
    <path class="mouth" d="M0 22.5Q0 29-7 30.5M0 22.5Q0 29 7 30.5" stroke="#9a88c4" stroke-width="2" fill="none" stroke-linecap="round"/>
    <g stroke="${whisk}" stroke-width="1.3" stroke-linecap="round" opacity=".9"><path d="M-42 22L-94 13M-42 27L-96 29M-42 32L-90 44M42 22L94 13M42 27L96 29M42 32L90 44"/></g>
  </g>`;
}

// Gatinha. pose: sentada | deitada | dormindo | andando. expr: calma | feliz | sonolenta
export function catSVG({ fur = 'branco', eyes = 'azul', pose = 'deitada', expr = 'calma', sleeping = false, label = 'Gatinha' } = {}) {
  const k = 'c' + (++seq); const c = FUR[fur] || FUR.branco; const [base, shade, deep, light] = c; const ey = EYES[eyes] || EYES.azul;
  if (sleeping) pose = 'dormindo';
  // Patas de quem anda de lado: uma da frente e uma de trás em cada lado da barriga. As do lado de lá
  // (sombreadas) ficam atrás do corpo; as do lado de cá, na frente, sem contorno em cima para se unirem a ele.
  const leg = (x, cls, col, near) => `<g class="leg ${cls}" style="transform-origin:${x + 8}px 192px"><path d="M${x} ${near ? 206 : 190}V249H${x + 17}V${near ? 206 : 190}" fill="${col}" stroke="${deep}" stroke-width="2" stroke-linecap="round"/><ellipse cx="${x + 6}" cy="250" rx="12.5" ry="7" fill="${col}" stroke="${deep}" stroke-width="2"/></g>`;
  return `<svg class="cat" data-pose="${pose}" data-expr="${expr}" viewBox="0 0 400 300" role="img" aria-label="${esc(label)}">
  <defs>
    <radialGradient id="fur${k}" cx="42%" cy="32%" r="75%"><stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${base}"/><stop offset="1" stop-color="${shade}"/></radialGradient>
    <radialGradient id="body${k}" cx="45%" cy="25%" r="80%"><stop offset="0" stop-color="${light}"/><stop offset=".5" stop-color="${base}"/><stop offset="1" stop-color="${shade}"/></radialGradient>
    <radialGradient id="iris${k}" cx="45%" cy="40%" r="60%"><stop offset="0" stop-color="${ey[0]}"/><stop offset="1" stop-color="${ey[1]}"/></radialGradient>
  </defs>

  <g class="pose pose-deitada">
    <ellipse cx="205" cy="266" rx="150" ry="13" fill="#000" opacity=".28"/>
    <path class="tail" d="M302 240C352 246 378 216 364 188C356 172 336 176 340 190C346 206 334 226 300 226Z" fill="url(#body${k})" stroke="${deep}" stroke-width="2.2"/>
    <g class="breath"><path d="M78 250C68 198 122 164 204 162C288 160 334 196 330 246C328 264 302 266 204 266C112 266 82 264 78 250Z" fill="url(#body${k})" stroke="${deep}" stroke-width="2.2"/>
      <path d="M228 176q34 4 58 24" stroke="${shade}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".6"/></g>
    <ellipse cx="150" cy="222" rx="44" ry="30" fill="${light}" opacity=".8"/>
    <g><ellipse cx="128" cy="258" rx="27" ry="12" fill="url(#body${k})" stroke="${deep}" stroke-width="2"/><ellipse cx="184" cy="260" rx="27" ry="12" fill="url(#body${k})" stroke="${deep}" stroke-width="2"/>
      <path d="M118 262v-5M128 263v-6M138 262v-5M174 264v-5M184 265v-6M194 264v-5" stroke="${shade}" stroke-width="1.6" stroke-linecap="round"/></g>
    <g transform="translate(152 160)">${head(k, c)}</g>
  </g>

  <g class="pose pose-sentada">
    <ellipse cx="205" cy="270" rx="108" ry="12" fill="#000" opacity=".28"/>
    <path class="tail" d="M252 264C304 268 324 246 310 222C302 208 286 212 292 226C298 240 282 252 240 254Z" fill="url(#body${k})" stroke="${deep}" stroke-width="2.2"/>
    <g class="breath"><path d="M200 118C158 118 126 160 124 210C122 252 150 268 200 268C250 268 278 252 276 210C274 160 242 118 200 118Z" fill="url(#body${k})" stroke="${deep}" stroke-width="2.2"/>
      <ellipse cx="200" cy="188" rx="36" ry="44" fill="${light}" opacity=".85"/></g>
    <rect x="168" y="196" width="24" height="68" rx="12" fill="url(#body${k})" stroke="${deep}" stroke-width="2"/><rect x="208" y="196" width="24" height="68" rx="12" fill="url(#body${k})" stroke="${deep}" stroke-width="2"/>
    <path d="M174 266v-5M180 267v-6M186 266v-5M214 266v-5M220 267v-6M226 266v-5" stroke="${shade}" stroke-width="1.6" stroke-linecap="round"/>
    <g transform="translate(200 108)">${head(k, c)}</g>
  </g>

  <g class="pose pose-dormindo">
    <ellipse cx="205" cy="272" rx="140" ry="12" fill="#000" opacity=".28"/>
    <g class="breath"><ellipse cx="212" cy="222" rx="118" ry="54" fill="url(#body${k})" stroke="${deep}" stroke-width="2.2"/>
      <path d="M150 182q60-26 140 0" stroke="${shade}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".55"/></g>
    <path d="M322 226C336 262 274 280 204 278C152 277 112 268 104 252C100 242 112 238 120 245C136 258 170 262 210 260C264 258 306 252 322 226Z" fill="url(#body${k})" stroke="${deep}" stroke-width="2.2"/>
    <ellipse cx="170" cy="250" rx="24" ry="10" fill="url(#body${k})" stroke="${deep}" stroke-width="2"/>
    <g transform="translate(128 210) rotate(-16) scale(.88)" class="sleephead">${head(k, c, true)}</g>
    <g class="zzz" aria-hidden="true" fill="#c3b0f0" font-family="Fraunces,Georgia,serif"><text x="168" y="120" font-size="22">z</text><text x="186" y="100" font-size="16">z</text><text x="200" y="84" font-size="12">z</text></g>
  </g>

  <g class="pose pose-andando"><g class="walker">
    <ellipse cx="205" cy="262" rx="105" ry="10" fill="#000" opacity=".25"/>
    <path class="tailw" d="M268 176C300 150 306 108 290 88C284 82 274 86 278 96C290 116 282 146 258 166Z" fill="url(#body${k})" stroke="${deep}" stroke-width="2.2"/>
    ${leg(174, 'l2', shade)}${leg(236, 'l1', shade)}
    <g class="bob"><ellipse cx="212" cy="190" rx="76" ry="38" fill="url(#body${k})" stroke="${deep}" stroke-width="2.2"/>
      <path d="M170 166q40-14 84 2" stroke="${shade}" stroke-width="4" fill="none" stroke-linecap="round" opacity=".6"/></g>
    ${leg(158, 'l4', base, true)}${leg(252, 'l3', base, true)}
    <g class="bob"><g transform="translate(130 146)">
      <path d="M-14-30L-8-66 12-38Z" fill="url(#fur${k})" stroke="${deep}" stroke-width="2"/><path d="M-9-38L-6-58 5-41Z" fill="#f5b5cc"/>
      <path d="M8-34L22-66 32-30Z" fill="url(#fur${k})" stroke="${deep}" stroke-width="2"/>
      <path d="M-40 4C-42-24-20-42 4-42C30-42 46-24 44 2C42 26 24 40 0 40C-20 40-36 28-40 4Z" fill="url(#fur${k})" stroke="${deep}" stroke-width="2.2"/>
      <g class="eyes-open"><ellipse cx="-16" cy="-2" rx="9" ry="11" fill="url(#iris${k})" stroke="${deep}" stroke-width="1.3"/><ellipse cx="-18" cy="-1" rx="3.5" ry="8" fill="#1b1636"/><circle cx="-20" cy="-6" r="2.6" fill="#fff"/><ellipse class="lid" cx="-16" cy="-2" rx="10" ry="12" fill="${base}"/></g>
      <path d="M-40 10q-4 3-2 7q4 1 6-3Z" fill="#f29ab9"/><path d="M-38 18q4 6 10 4" stroke="#9a88c4" stroke-width="1.8" fill="none" stroke-linecap="round"/>
      <path d="M-30 14L-74 6M-30 18L-76 20M-30 22L-70 32" stroke="#cfc6e6" stroke-width="1.2" stroke-linecap="round"/>
      <ellipse cx="-6" cy="16" rx="8" ry="5" fill="#f6b3cb" opacity=".45"/>
    </g></g>
  </g></g>
</svg>`;
}

// Controla as poses e os pequenos movimentos (orelhas, caminhar, deitar, dormir).
export function catController(svg) {
  if (!svg) return { pose() {}, walkIn() {}, destroy() {}, expr() {} };
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduzido';
  let timers = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const twitch = () => {
    if (!svg.isConnected) return;
    if (!reduced() && svg.dataset.pose !== 'dormindo') { const side = Math.random() < .5 ? 'l' : 'r'; svg.classList.add('tw-' + side); later(() => svg.classList.remove('tw-' + side), 450); }
    later(twitch, 5000 + Math.random() * 9000);
  };
  later(twitch, 3000 + Math.random() * 4000);
  let walkT = [];
  const stopWalk = () => { walkT.forEach(clearTimeout); walkT = []; const w = svg.querySelector('.walker'); if (w) { w.style.transition = 'none'; w.style.transform = ''; } };
  const api = {
    pose(p) { stopWalk(); svg.dataset.pose = p; },
    expr(e) { svg.dataset.expr = e; },
    walkIn(then = 'deitada') {
      if (reduced()) { api.pose(then); return; }
      api.pose('andando'); const w = svg.querySelector('.walker');
      w.style.transition = 'none'; w.style.transform = 'translateX(300px)'; w.getBoundingClientRect();
      w.style.transition = 'transform 5s linear'; w.style.transform = 'translateX(0)';
      walkT.push(setTimeout(() => { svg.dataset.pose = 'sentada'; }, 5100), setTimeout(() => { svg.dataset.pose = then; walkT = []; }, 6600));
    },
    destroy() { timers.forEach(clearTimeout); timers = []; walkT.forEach(clearTimeout); },
  };
  return api;
}

// Quarto: janela com lua e estrelas, luzinhas, estante, cama, criado-mudo com o pote e a gatinha.
// Céu da janela conforme a fase do dia e o tempo lá fora.
const SKY = {
  noite: ['#0f0d30', '#2a2468', '#4a3a86'], amanhecer: ['#6f86d6', '#f2b8c8', '#ffd9b0'],
  dia: ['#7fb2ec', '#a9cdf2', '#d9ebfb'], entardecer: ['#5b5bb0', '#e99ab8', '#ffc796'],
};
const GREY = { noite: ['#1a1a2e', '#2b2b45', '#3a3a58'], amanhecer: ['#8a8fa8', '#a9a9be', '#c4c2d2'], dia: ['#9aa6b8', '#b7c0cd', '#d0d6de'], entardecer: ['#7b7896', '#a39bb2', '#c2b7c4'] };
function windowSky(ph, cond) {
  const overcast = ['nublado', 'chuva', 'tempestade', 'garoa', 'neblina'].includes(cond);
  const c = (overcast ? GREY : SKY)[ph] || SKY.noite;
  const night = ph === 'noite', clouds = { limpo: 0, parcial: 3, nublado: 6, garoa: 6, chuva: 7, tempestade: 8, neblina: 4 }[cond] ?? 0;
  const cloudFill = night ? (overcast ? '#3b3a5c' : '#4a4380') : overcast ? '#e4e6ee' : '#ffffff';
  const cl = Array.from({ length: clouds }, (_, i) => { const x = 30 + (i * 67) % 330, y = 40 + (i * 41) % (overcast ? 150 : 90), s = .8 + (i % 3) * .3;
    return `<g class="cloud" style="animation-delay:${-i * 9}s"><g transform="translate(${x} ${y}) scale(${s})" opacity="${overcast ? .95 : .85}"><ellipse cx="0" cy="0" rx="34" ry="14" fill="${cloudFill}"/><ellipse cx="-16" cy="-8" rx="18" ry="14" fill="${cloudFill}"/><ellipse cx="12" cy="-12" rx="20" ry="16" fill="${cloudFill}"/></g></g>`; }).join('');
  const rainN = { garoa: 26, chuva: 60, tempestade: 90 }[cond] || 0;
  const rain = Array.from({ length: rainN }, (_, i) => `<line class="rain" style="animation-delay:${-(i * 0.137) % 1}s;animation-duration:${cond === 'garoa' ? 1.6 : .8}s" x1="${40 + (i * 53) % 340}" y1="${(i * 29) % 280}" x2="${36 + (i * 53) % 340}" y2="${(i * 29) % 280 + (cond === 'garoa' ? 8 : 16)}" stroke="${night ? '#9fb3e8' : '#eef4ff'}" stroke-width="${cond === 'garoa' ? 1 : 1.6}" opacity=".7"/>`).join('');
  const sunX = ph === 'amanhecer' ? 90 : ph === 'entardecer' ? 330 : 300, sunY = ph === 'dia' ? 70 : 170;
  return { c, night, overcast, html: `
    ${night && !overcast ? '%STARS%' : ''}
    ${night ? `<g opacity="${overcast ? .25 : 1}"><circle class="moonglow" cx="300" cy="118" r="78" fill="url(#mglow)"/><path d="M308 76a44 44 0 1 0 24 80 36 36 0 1 1-24-80z" fill="#fbf1d6"/><circle cx="292" cy="112" r="4" fill="#efe2bf"/><circle cx="300" cy="136" r="2.6" fill="#efe2bf"/></g>`
      : `<g opacity="${overcast ? .18 : 1}"><circle cx="${sunX}" cy="${sunY}" r="40" fill="url(#sglow)" opacity=".55"/><circle cx="${sunX}" cy="${sunY}" r="15" fill="${ph === 'dia' ? '#fff8d8' : '#ffe0b0'}" opacity=".9"/></g>`}
    ${cl}${rain}
    ${cond === 'tempestade' ? '<rect class="flash" x="40" y="0" width="340" height="300" fill="#fff"/>' : ''}
    ${cond === 'neblina' ? `<rect x="40" y="0" width="340" height="300" fill="${night ? '#6c6a8a' : '#eef0f5'}" opacity=".55"/>` : ''}` };
}

export function roomSVG({ fur, eyes, sleeping = false, jarStars = 0, phase: ph = 'noite', cond = 'limpo', label } = {}) {
  const W = windowSky(ph, cond); const day = !W.night;
  label = label || `Quarto com a gatinha na cama. Pela janela: ${ph === 'noite' ? 'noite' : ph === 'dia' ? 'dia' : ph}${cond && cond !== 'limpo' ? ', ' + ({ parcial: 'sol entre nuvens', nublado: 'nublado', garoa: 'garoa', chuva: 'chuva', tempestade: 'tempestade', neblina: 'neblina' }[cond] || cond) : ''}.`;
  const stars = [[70, 52], [130, 88], [196, 40], [252, 96], [304, 58], [96, 130], [222, 140], [338, 120], [164, 112], [280, 30], [56, 96]];
  const jar = Array.from({ length: Math.min(jarStars, 16) }, (_, i) => `<circle class="twinkle" style="animation-delay:${i * .7}s" cx="${600 + (i * 37) % 42}" cy="${306 - Math.floor(i / 4) * 9 - (i * 13) % 7}" r="3.2" fill="#fff4cf"/>`).join('');
  const bulbs = Array.from({ length: 11 }, (_, i) => { const x = 420 + i * 28, y = 34 + Math.sin(i / 10 * Math.PI) * 26; return `<circle class="bulb" style="animation-delay:${i * .55}s" cx="${x}" cy="${y}" r="9" fill="url(#bulb)"/><circle cx="${x}" cy="${y}" r="2.6" fill="${['#ffe3a3', '#f9c4d8', '#d6c6ff'][i % 3]}"/>`; }).join('');
  const books = [['#f4bcd3', 16, 54], ['#8fa8e8', 12, 60], ['#c3b0f0', 18, 50], ['#f2c27a', 10, 58], ['#9fd3c7', 14, 52], ['#e9a6c6', 12, 56]];
  let bx = 486; const spines = books.map(([col, w, h]) => { const s = `<rect x="${bx}" y="${176 - h}" width="${w}" height="${h}" rx="2" fill="${col}" opacity=".9"/>`; bx += w + 3; return s; }).join('');
  return `<svg viewBox="0 0 720 450" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${day ? (W.overcast ? '#8f86b8' : '#b6a8e6') : '#2d2660'}"/><stop offset="1" stop-color="${day ? (W.overcast ? '#6f6799' : '#9888d0') : '#1b173e'}"/></linearGradient>
    <radialGradient id="sglow"><stop offset="0" stop-color="#fff6c8" stop-opacity=".9"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></radialGradient>
    <pattern id="paper" width="36" height="36" patternUnits="userSpaceOnUse"><path d="M18 12l1.6 3.4 3.6.4-2.7 2.4.8 3.6L18 20l-3.3 1.8.8-3.6-2.7-2.4 3.6-.4z" fill="#c3b0f0" opacity=".08"/><circle cx="4" cy="30" r="1.2" fill="#f4bcd3" opacity=".1"/></pattern>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${W.c[0]}"/><stop offset=".7" stop-color="${W.c[1]}"/><stop offset="1" stop-color="${W.c[2]}"/></linearGradient>
    <radialGradient id="mglow"><stop offset="0" stop-color="#fbf1d6" stop-opacity=".75"/><stop offset="1" stop-color="#fbf1d6" stop-opacity="0"/></radialGradient>
    <radialGradient id="lamp"><stop offset="0" stop-color="#ffd2b0" stop-opacity=".55"/><stop offset=".5" stop-color="#f4bcd3" stop-opacity=".18"/><stop offset="1" stop-color="#f4bcd3" stop-opacity="0"/></radialGradient>
    <radialGradient id="bulb"><stop offset="0" stop-color="#ffe9b8" stop-opacity=".9"/><stop offset="1" stop-color="#ffe9b8" stop-opacity="0"/></radialGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${day ? '#fff1c4' : '#dcd2ff'}" stop-opacity="${day && !W.overcast ? .35 : W.overcast ? .08 : .22}"/><stop offset="1" stop-color="#dcd2ff" stop-opacity="0"/></linearGradient>
    <linearGradient id="curt" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a73cf"/><stop offset=".25" stop-color="#ad98ea"/><stop offset=".5" stop-color="#8a73cf"/><stop offset=".75" stop-color="#ad98ea"/><stop offset="1" stop-color="#7b65c2"/></linearGradient>
    <linearGradient id="quilt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7c6da"/><stop offset="1" stop-color="#d993b6"/></linearGradient>
    <pattern id="quiltp" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0h22M0 0v22" stroke="#fbe0ea" stroke-width="1.2" opacity=".6"/></pattern>
    <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3c86"/><stop offset="1" stop-color="#342a66"/></linearGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .5 0"/></filter>
    <clipPath id="win"><path d="M40 300V130a170 115 0 0 1 340 0v170z"/></clipPath>
  </defs>
  <rect width="720" height="450" fill="url(#wall)"/><rect width="720" height="340" fill="url(#paper)"/>
  <g clip-path="url(#win)">
    <rect x="40" y="0" width="340" height="300" fill="url(#sky)"/>
    ${W.html.replace('%STARS%', stars.map(([x, y], i) => `<circle class="twinkle" style="animation-delay:${i * .9}s" cx="${x}" cy="${y}" r="${i % 3 ? 1.6 : 2.4}" fill="#fff"/>`).join(''))}
    <path d="M40 262q50-30 100-8t96-6 90 4 54 10v40H40z" fill="${day ? '#7c9a8a' : '#1c1846'}"/>
    <path d="M60 300v-26h14v-10l9-8 9 8v36M250 300v-30h22v30M300 300v-18h16v18" fill="${day ? '#8a7fb0' : '#16133a'}"/>
    ${day ? '' : '<rect x="66" y="280" width="5" height="6" fill="#f2c27a" opacity=".6"/><rect x="257" y="282" width="5" height="6" fill="#f2c27a" opacity=".5"/>'}
    ${['chuva', 'tempestade', 'garoa'].includes(cond) ? Array.from({ length: 14 }, (_, i) => `<circle cx="${50 + (i * 47) % 320}" cy="${30 + (i * 71) % 250}" r="${2 + i % 3}" fill="#fff" opacity=".28"/>`).join('') : ''}
  </g>
  <path d="M40 300V130a170 115 0 0 1 340 0v170z" fill="none" stroke="#9b88dc" stroke-width="9"/>
  <path d="M210 16v284M40 208h340" stroke="#9b88dc" stroke-width="5"/>
  <rect x="30" y="296" width="360" height="12" rx="4" fill="#a896e4"/>
  <polygon points="70,308 380,308 540,450 150,450" fill="url(#beam)"/>
  <g class="curtain" style="transform-origin:30px 10px"><path d="M16 10c44 70 52 190 14 300H12z" fill="url(#curt)"/></g>
  <g class="curtain" style="transform-origin:404px 10px;animation-delay:-5s"><path d="M404 10c-44 70-52 190-14 300h18z" fill="url(#curt)"/></g>
  <rect x="8" y="4" width="412" height="10" rx="5" fill="#6d5bb8"/>
  <path d="M410 34q140 60 290 0" stroke="#5c4f9e" stroke-width="2" fill="none"/><g opacity="${day && !W.overcast ? .45 : 1}">${bulbs}</g>
  <rect x="476" y="176" width="110" height="8" rx="3" fill="#6d5bb8"/>${spines}
  <path d="M560 140l8-22 10 22z" fill="#9fd3c7" opacity=".8"/><rect x="561" y="140" width="16" height="36" rx="3" fill="#c3b0f0" opacity=".5"/>
  <rect y="338" width="720" height="112" fill="${day ? '#6a5aa6' : '#17133a'}"/>
  <path d="M0 370h720M0 404h720M0 438h720" stroke="${day ? '#7b6bb8' : '#221c4e'}" stroke-width="2"/>
  <ellipse cx="370" cy="408" rx="230" ry="30" fill="#2f2766"/><ellipse cx="370" cy="408" rx="196" ry="22" fill="none" stroke="#f4bcd3" stroke-width="3" opacity=".35" stroke-dasharray="10 8"/>
  <circle cx="640" cy="196" r="150" fill="url(#lamp)" opacity="${day && !W.overcast ? .25 : 1}"/>
  <path d="M612 182h56l-12-46h-32z" fill="#f7c9da"/><path d="M612 182h56" stroke="#e3a8c2" stroke-width="3"/>
  <rect x="636" y="182" width="8" height="66" fill="#8b78cf"/>
  <rect x="556" y="246" width="158" height="112" rx="10" fill="url(#wood)"/><rect x="570" y="292" width="130" height="4" fill="#2a2456"/><circle cx="635" cy="324" r="4" fill="#c3b0f0"/>
  <g aria-label="Pote de pensamentos">
    <ellipse cx="619" cy="320" rx="36" ry="8" fill="#000" opacity=".25"/>
    <rect x="592" y="232" width="56" height="11" rx="4" fill="#c3b0f0"/>
    <path d="M594 243h52v6c8 8 9 20 9 30v15a10 10 0 0 1-10 10h-50a10 10 0 0 1-10-10v-15c0-10 1-22 9-30z" fill="#e9e1ff22" stroke="#d6c9ff" stroke-width="3"/>
    <path d="M600 260q-4 16 0 34" stroke="#fff" stroke-width="3" opacity=".25" fill="none" stroke-linecap="round"/>
    ${jar}
  </g>
  <rect x="136" y="226" width="48" height="168" rx="16" fill="#6656b0"/><rect x="146" y="240" width="28" height="60" rx="10" fill="#7a69c4"/>
  <rect x="160" y="290" width="384" height="96" rx="20" fill="#8b78cf"/>
  <path d="M178 300h356v62a22 22 0 0 1-22 22H178z" fill="url(#quilt)"/><path d="M178 300h356v62a22 22 0 0 1-22 22H178z" fill="url(#quiltp)"/>
  <path d="M178 302h356" stroke="#fde3ee" stroke-width="10" stroke-linecap="round"/>
  <ellipse cx="236" cy="290" rx="54" ry="20" fill="#fbf2f8"/><path d="M196 290q40-14 80 0" stroke="#e7d7ef" stroke-width="2" fill="none"/>
  <svg x="262" y="128" width="260" height="195" viewBox="0 0 400 300">${catSVG({ fur, eyes, pose: sleeping ? 'dormindo' : 'deitada', expr: 'calma', label: '' }).replace(/^<svg[^>]*>/, '<g class="cat" data-pose="' + (sleeping ? 'dormindo' : 'deitada') + '" data-expr="calma">').replace(/<\/svg>$/, '</g>')}</svg>
  <rect width="720" height="450" filter="url(#grain)" opacity=".05"/>
</svg>`;
}

export const moonMark = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" fill="#fbf1d6"/><circle cx="18" cy="5" r="1.2" fill="#c3b0f0"/></svg>`;
