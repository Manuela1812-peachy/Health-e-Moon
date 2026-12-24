// Tour da primeira vez: a gatinha passeia pelo app, destaca cada parte e explica como usar.
// Aparece uma vez sozinho; pode ser visto de novo em Ajustes.
import { S } from '../store.js';
import { P } from '../platform.js';
import { N, say, stopSay, nativeSupported } from '../narrator.js';
import { AI } from '../ai.js';
import { esc } from '../ui.js';
import { catSVG } from '../art.js';

const STEPS = name => [
  { go: 'inicio', sel: '.scene', t: `Oi! Eu sou ${name}. Este é o nosso quarto. Vou te mostrar como tudo funciona — é rapidinho, e você pode pular quando quiser.` },
  { go: 'inicio', sel: '.sleepcard', t: 'Aqui você marca quando vai dormir ou cochilar, se acordou no meio e a hora em que acordou de vez. Eu mostro há quanto tempo você está acordada, quanto dormiu e quanto ficou acordada no meio. As horas da noite vão sozinhas para o diário.' },
  { go: 'inicio', sel: '.options', t: 'Quando estiver acordada, toque no motivo. Cada opção leva a um cantinho diferente: descansar, guardar ideias, ficar calma, ver sua energia…' },
  { go: 'inicio', sel: '.quick', t: 'Esta barrinha está sempre aqui: o temporizador, pausar tudo e a lua — que escurece a tela, apaga a tela ou encerra a noite (e já anota a hora em que você foi dormir).' },
  { go: 'constelacao', sel: '#cap', t: 'Cabeça cheia? Escreva aqui e toque em "Guardar estrela". Cada pensamento vira uma estrela no céu e fica salvo na hora.' },
  { go: 'constelacao', sel: '#jar', t: 'Quando terminar, guarde tudo no pote. Você não precisa ficar acordada para não perder as ideias: de manhã elas chegam no Correio das Estrelas.' },
  { go: 'companhia', sel: '#catbox', t: 'Aqui eu fico com você. Posso ronronar, sentar, deitar, dormir, ficar em silêncio do seu lado… e conversar, se você quiser. Eu nunca puxo assunto sozinha.' },
  { go: 'biblioteca', sel: '.shelf', t: 'Esta é a sua estante. Toque num livro para importar o manuscrito, a sinopse, a grade de capítulos e as fichas, e para escolher ou criar uma capa.' },
  { go: 'biblioteca', sel: '#story', t: 'Em "Criar uma história" você escolhe: a história original, capítulos desenvolvidos, cenas inéditas, histórias para dormir, bobas, inventadas, fatos curiosos ou aprender algo — com duração, velocidade e looping.' },
  { go: 'sons', sel: '#list', t: 'Sons para dormir: chuva, lareira, mar, floresta, música… Você mistura, ajusta o volume de cada um e salva suas misturas favoritas.' },
  { go: 'diario', sel: '.card', t: 'No diário ficam o registro do sono e como você se sentiu. Tudo é opcional, sem notas nem metas, e dá para exportar para levar à consulta.' },
  { go: 'ajustes', sel: '#vozcard', t: 'Em Ajustes fica a Central de vozes, com as vozes do seu aparelho. Lá você também me dá um nome, mexe nos volumes, na privacidade e no backup. É aqui também que você me chama para repetir este passeio.' },
  { go: 'inicio', sel: null, t: 'Pronto! Agora é só usar. Dormir não significa abandonar seus projetos: eles vão estar esperando por você amanhã. Boa noite.' },
];

export function shouldShowTour() { return !S.settings().onboarded; }

export function startTour(app) {
  if (document.getElementById('tour')) return;
  const st = S.settings(); const name = st.catName ? st.catName : 'a sua gatinha (depois você me dá um nome em Ajustes)';
  const steps = STEPS(name); let i = 0, speakOn = false, alive = true;
  const wrap = document.createElement('div'); wrap.id = 'tour';
  wrap.innerHTML = `<div class="tour-hole" aria-hidden="true"></div>
    <div class="tour-box" role="dialog" aria-modal="true" aria-label="Tour do My Little Moon" tabindex="-1">
      <div class="tour-cat" aria-hidden="true">${catSVG({ fur: st.catFur, eyes: st.catEyes, pose: 'sentada', expr: 'feliz', label: '' })}</div>
      <div class="tour-body"><p class="tour-txt" aria-live="polite"></p><p class="small muted tour-n"></p>
        <div class="row"><button class="btn ghost" data-t="skip">Pular</button><button class="btn" data-t="prev">Voltar</button><button class="btn main" data-t="next">Próximo</button>
        ${P.caps.tts || nativeSupported() ? '<button class="btn ghost" data-t="voice" aria-pressed="false">Ouvir</button>' : ''}</div></div>
    </div>`;
  document.body.append(wrap);
  const hole = wrap.querySelector('.tour-hole'), box = wrap.querySelector('.tour-box');
  let target = null;
  const place = () => {
    if (target && !target.isConnected && steps[i]?.sel) target = document.querySelector('#conteudo ' + steps[i].sel) || document.querySelector(steps[i].sel); // a tela foi redesenhada
    if (!target || !target.isConnected) { hole.style.display = 'none'; wrap.classList.add('nohole'); return; }
    const r = target.getBoundingClientRect(); const pad = 8;
    wrap.classList.remove('nohole'); hole.style.display = 'block';
    Object.assign(hole.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: Math.min(r.height + pad * 2, innerHeight * .55) + 'px' });
    // a caixa da gatinha fica do lado oposto ao destaque
    box.classList.toggle('top', r.top + r.height / 2 > innerHeight * .55);
  };
  const show = async () => {
    const s = steps[i];
    if ((location.hash.slice(1) || 'inicio') !== s.go) app.go(s.go);
    await new Promise(r => setTimeout(r, 380));
    if (!alive) return;
    target = s.sel ? document.querySelector('#conteudo ' + s.sel) || document.querySelector(s.sel) : null;
    if (target && !target.closest('.quick')) target.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    setTimeout(place, 350); place();
    wrap.querySelector('.tour-txt').textContent = s.t;
    wrap.querySelector('.tour-n').textContent = `${i + 1} de ${steps.length}`;
    wrap.querySelector('[data-t=prev]').disabled = i === 0;
    wrap.querySelector('[data-t=next]').textContent = i === steps.length - 1 ? 'Começar' : 'Próximo';
    box.focus();
    if (speakOn) { N.pause(); say(s.t).catch(() => {}); }
  };
  const end = async () => {
    alive = false; wrap.remove(); if (speakOn) stopSay(); removeEventListener('resize', place); removeEventListener('scroll', place, true); document.removeEventListener('keydown', key);
    if (!S.settings().onboarded) await S.saveSettings({ onboarded: true });
    app.go('inicio');
  };
  const key = e => { if (e.key === 'Escape') end(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft' && i) { i--; show(); } };
  const next = () => { if (i < steps.length - 1) { i++; show(); } else end(); };
  wrap.addEventListener('click', async e => {
    const a = e.target.closest('[data-t]')?.dataset.t; if (!a) return;
    if (a === 'next') next();
    if (a === 'prev' && i) { i--; show(); }
    if (a === 'skip') end();
    if (a === 'voice') {
      if (!speakOn && !(await AI.voiceOkFor('companhia'))) return;
      speakOn = !speakOn; e.target.setAttribute('aria-pressed', speakOn); e.target.textContent = speakOn ? 'Silenciar' : 'Ouvir';
      if (speakOn) say(steps[i].t).catch(() => {}); else stopSay();
    }
  });
  addEventListener('resize', place); addEventListener('scroll', place, true); document.addEventListener('keydown', key);
  show();
}
