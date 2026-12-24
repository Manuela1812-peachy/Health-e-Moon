// Tela inicial: "Por que ainda estamos acordadas?"
import { S } from '../store.js';
import { esc, lastMorning, icon, toast } from '../ui.js';
import { roomSVG, catController } from '../art.js';
import { mailNotes, tonightNotes } from './constellation.js';
import { homeCard, bindHomeCard, tickSince } from './sleep.js';
import { phase, weather, place, CONDS, isDayLook, sunTimes, hhmm, refreshWeather, syncText } from '../sky.js';

const DAY_OPTIONS = [
  ['cochilo', 'Quero cochilar', 'Um cochilo com despertador suave, se quiser.'],
  ['descansar', 'Preciso descansar um pouco', 'Relaxamento, áudio e descanso sem pressão.'],
  ['cansada', 'Estou cansada à tarde', 'Pausar as atividades e passar para o áudio.'],
  ['calma', 'Estou ansiosa', 'Companhia calma, anotações se quiser e exercícios suaves.'],
  ['constelacao', 'Minha cabeça está cheia de ideias', 'Guardar na Constelação para não perder.'],
];
const OPTIONS = [
  ['descansar', 'Não consigo dormir', 'Relaxamento, áudio e descanso sem pressão.'],
  ['fim-do-dia', 'Não quero que o dia acabe', 'Guardar onde parei, preparar amanhã e encerrar o dia.'],
  ['constelacao', 'Minha cabeça está cheia de ideias', 'Abrir a Constelação de ideias.'],
  ['calma', 'Estou ansiosa', 'Companhia calma, anotações se quiser e exercícios suaves.'],
  ['energia', 'Não estou sentindo sono', 'Verificar energia e necessidade de sono.'],
  ['cansada', 'Estou cansada, mas não quero dormir', 'Pausar as atividades e passar para o áudio.'],
];

export function render(root, app) {
  const st = S.settings();
  const mail = mailNotes(); const tonight = tonightNotes();
  const now = new Date(); const h = now.getHours();
  const isMorning = Date.now() - lastMorning(st.morning) < 6 * 3600e3 && h >= 5 && h < 14;
  const ph = phase(now), w = weather(), day = isDayLook(now), sun = sunTimes(now);
  const skyLine = `<p class="skyline muted small"><b>${esc(place()[0].split(',')[0])}</b> · ${w ? `${esc(w.desc)}${w.temp != null ? ` · ${w.temp}°C` : ''} · atualizado às ${hhmm(new Date(w.at))}${w.fonte ? ` (${w.url ? `<a href="${esc(w.url)}" target="_blank" rel="noopener">${esc(w.fonte)}</a>` : esc(w.fonte)})` : ''}` : esc(syncText())} · sol ${hhmm(sun.rise)}–${hhmm(sun.set)}</p>
`;
  const opts = day ? DAY_OPTIONS : OPTIONS;
  root.innerHTML = `
    <div class="hero">
      <div><div class="scene">${roomSVG({ fur: st.catFur, eyes: st.catEyes, sleeping: h >= 23 || h < 5, jarStars: tonight.length, phase: ph, cond: w?.cond || 'limpo' })}</div>${skyLine}</div>
      <div>
        ${mail.length && isMorning ? `<a class="mailnote" href="#correio">${icon('star')}<span>Correio das Estrelas: ${mail.length} ${mail.length === 1 ? 'registro guardado' : 'registros guardados'}</span></a>` : ''}
        ${homeCard(day)}
        <p class="question">${day ? 'Que tal uma pausa?' : 'Por que ainda estamos acordadas?'}</p>
        <div class="options">${opts.map(([id, t, d]) => `<button class="opt" data-go="${id}"><b>${esc(t)}</b><small>${esc(d)}</small></button>`).join('')}</div>
      </div>
    </div>
    <p class="muted small" style="margin-top:16px">Dormir não significa abandonar seus projetos. Eles estarão esperando por você amanhã.</p>`;
  root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => b.dataset.go === 'cochilo' ? root.querySelector('[data-sl=nap]')?.click() : app.go(b.dataset.go));
  bindHomeCard(root, () => app.rerender());
  const cat = catController(root.querySelector('.scene .cat'));
  const iv = setInterval(() => tickSince(root), 30000);
  return () => { cat.destroy(); clearInterval(iv); };
}
