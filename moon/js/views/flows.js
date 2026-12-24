// Caminhos da tela inicial: descansar, fim do dia, calma, energia e cansaço.
import { S } from '../store.js';
import { A } from '../audio.js';
import { $, esc, icon, toast, notice, uid, scale, radioVal, nightOf } from '../ui.js';
import { audioChoices, playNarration, breathing, RELAX } from './parts.js';
import { saveNote, CATS } from './constellation.js';
import { sleepConcern } from './diary.js';

const back = '<button class="btn ghost" data-go="inicio">' + icon('back') + ' Início</button>';

export function render(root, app, name) {
  const fn = { descansar, 'fim-do-dia': fimDoDia, calma, energia, cansada }[name];
  const cleanup = fn(root, app);
  root.querySelectorAll('[data-go]').forEach(b => b.onclick ||= () => app.go(b.dataset.go));
  return cleanup;
}

// ---------- Não consigo dormir ----------
function descansar(root, app) {
  const ac = audioChoices(app);
  root.innerHTML = `${back}
    <h1 style="margin-top:14px">Sem pressa nenhuma</h1>
    <p class="muted">Você não precisa dormir agora. Pode só descansar. Escolha o que parecer bom, ou nada.</p>
    <div class="card"><h3>Respiração confortável</h3><p class="muted small">Sem segurar o ar. Pare quando quiser.</p>
      <div id="br" class="breathe">toque em começar</div><div class="row" style="justify-content:center"><button class="btn" id="brgo">Começar</button></div></div>
    <div class="card"><h3>Relaxamento muscular</h3><p class="muted small">Narrado devagar. Você pode só ouvir.</p><button class="btn main" id="relax">Ouvir o relaxamento</button></div>
    <div class="card"><h3>Só ouvir</h3>${ac.html}</div>
    <div class="card soft"><h3>Escurecer a tela</h3><p class="muted small">A tela escurece aos poucos, a gatinha adormece e as estrelas perdem o brilho.</p>
      <div class="row"><button class="btn" id="dim">Escurecer aos poucos</button><button class="btn" id="dark">Apagar a tela agora</button></div></div>`;
  ac.bind(root);
  let stop = null;
  $('#brgo', root).onclick = e => { if (stop) { stop(); stop = null; e.target.textContent = 'Começar'; $('#br', root).className = 'breathe'; $('#br', root).textContent = 'quando quiser'; } else { stop = breathing($('#br', root)); e.target.textContent = 'Parar'; } };
  $('#relax', root).onclick = () => playNarration(app, RELAX);
  $('#dim', root).onclick = () => app.startDim(8);
  $('#dark', root).onclick = () => app.darkScreen();
  return () => stop?.();
}

// ---------- Não quero que o dia acabe ----------
function fimDoDia(root, app) {
  const d = app.draft;
  root.innerHTML = `${back}
    <h1 style="margin-top:14px">Vamos guardar o dia com carinho</h1>
    <p class="muted">Nada aqui abre editores nem pede trabalho novo. É só para registrar e soltar.</p>
    <div class="card"><label for="parei">Onde você parou?</label>
      <textarea id="parei" data-draft="parei" placeholder="Ex.: terminei a cena da patinação, falta a conversa no corredor.">${esc(d.get('parei'))}</textarea>
      <label for="ideias">Ideias e próximos passos (uma por linha)</label>
      <textarea id="ideias" data-draft="ideias">${esc(d.get('ideias'))}</textarea>
      <label for="amanha">Para amanhã (uma por linha)</label>
      <textarea id="amanha" data-draft="amanha">${esc(d.get('amanha'))}</textarea>
      <div class="row" style="margin-top:12px"><button class="btn main" id="close">Encerrar o dia</button></div>
    </div>
    <div id="after"></div>`;
  $('#close', root).onclick = async () => {
    const parei = $('#parei', root).value.trim();
    const lines = id => $(id, root).value.split('\n').map(s => s.trim()).filter(Boolean);
    const tasks = [];
    if (parei) tasks.push(saveNote({ text: parei, category: 'projetos', kind: 'ondeparei' }));
    for (const l of lines('#ideias')) tasks.push(saveNote({ text: l, category: 'projetos' }));
    for (const l of lines('#amanha')) tasks.push(saveNote({ text: l, category: 'amanha' }));
    await Promise.all(tasks);
    ['parei', 'ideias', 'amanha'].forEach(d.clear);
    const ac = audioChoices(app);
    $('#after', root).innerHTML = `<div class="card soft"><p class="jarmsg">O dia de hoje terminou bem o suficiente.<br>Tudo o que você escreveu está guardado no pote.</p>
      <p class="muted" style="text-align:center">Agora, se quiser, algo para ouvir com a tela apagada:</p>${ac.html}
      <div class="row" style="margin-top:10px"><button class="btn" id="dark2">Apagar a tela</button></div></div>`;
    ac.bind(root); $('#dark2', root).onclick = () => app.darkScreen();
    root.querySelector('.card').hidden = true;
    toast(tasks.length ? 'Guardado. Amanhã aparece no Correio das Estrelas.' : 'Dia encerrado.');
  };
}

// ---------- Estou ansiosa ----------
function calma(root, app) {
  const st = S.settings();
  root.innerHTML = `${back}
    <h1 style="margin-top:14px">Estou aqui com você</h1>
    <div class="card"><p>${esc(st.catName || 'A gatinha')} se acomodou do seu lado. Ninguém precisa de nada agora.</p>
      <div class="row"><button class="btn" id="purr">${A.purring() ? 'Parar o ronronar' : 'Ouvir o ronronar'}</button><button class="btn" data-go="companhia">Conversar com ela</button></div></div>
    <div class="card"><h3>Escrever o que preocupa (opcional)</h3><p class="muted small">Fica guardado em "preocupações e sentimentos". Você pode apagar quando quiser.</p>
      <textarea id="worry" data-draft="worry">${esc(app.draft.get('worry'))}</textarea><button class="btn main" id="wsave" style="margin-top:8px">Guardar</button></div>
    <div class="card"><h3>Respiração confortável</h3><div id="br" class="breathe">quando quiser</div><div class="row" style="justify-content:center"><button class="btn" id="brgo">Começar</button></div></div>
    <div class="card"><h3>5 · 4 · 3 · 2 · 1</h3><p class="muted small">Um exercício suave de perceber o lugar onde você está.</p><p id="g" class="txt" style="font-size:1.15rem;min-height:3em">Toque em próximo para começar.</p><button class="btn" id="gnext">Próximo</button></div>
    <p class="small"><button class="btn ghost" id="h">Preciso de ajuda agora</button></p>`;
  const steps = ['Olhe em volta e note 5 coisas que você consegue ver.', 'Perceba 4 coisas que você consegue tocar: o cobertor, o travesseiro, suas mãos…', 'Escute 3 sons, perto ou longe.', 'Note 2 cheiros, ou lembre de dois cheiros de que você gosta.', 'Perceba 1 sabor, ou só a sua boca descansando.', 'Pronto. Você está aqui, e está tudo bem por agora.'];
  let gi = -1; $('#gnext', root).onclick = () => { gi = (gi + 1) % steps.length; $('#g', root).textContent = steps[gi]; };
  $('#purr', root).onclick = e => { const on = !A.purring(); A.purr(on); e.target.textContent = on ? 'Parar o ronronar' : 'Ouvir o ronronar'; };
  $('#wsave', root).onclick = async () => { const t = $('#worry', root).value.trim(); if (!t) return; await saveNote({ text: t, category: 'preocupacoes' }); app.draft.clear('worry'); $('#worry', root).value = ''; toast('Guardado com cuidado.'); };
  let stop = null; $('#brgo', root).onclick = e => { if (stop) { stop(); stop = null; e.target.textContent = 'Começar'; } else { stop = breathing($('#br', root)); e.target.textContent = 'Parar'; } };
  $('#h', root).onclick = app.help;
  return () => stop?.();
}

// ---------- Não estou sentindo sono ----------
function energia(root, app) {
  const concern = sleepConcern();
  root.innerHTML = `${back}
    <h1 style="margin-top:14px">Vamos ver como você está</h1>
    <p class="muted">São só perguntas para você se observar. Nada aqui é diagnóstico.</p>
    ${concern ? notice(esc(concern)) : ''}
    <form class="card" id="f">
      <label>Como está sua energia agora?</label>${scale('energia', ['Muito baixa', 'Baixa', 'Normal', 'Alta', 'Muito alta'])}
      <label for="horas">Quantas horas você dormiu na última noite?</label><input id="horas" type="number" min="0" max="24" step="0.5" inputmode="decimal">
      <label>Nas últimas noites, você dormiu menos do que costuma?</label>${scale('menos', ['Não', 'Um pouco', 'Bem menos', 'Não sei'])}
      <label>Você está se sentindo descansada mesmo dormindo pouco (como se precisasse de menos sono)?</label>${scale('necessidade', ['Não', 'Talvez', 'Sim'])}
      <label>Os pensamentos estão acelerados, ou surgiram muitos projetos novos de repente?</label>${scale('acelerados', ['Nada', 'Pouco', 'Às vezes', 'Bastante', 'Muito'])}
      <label>Seu corpo está cansado?</label>${scale('cansaco', ['Sim', 'Um pouco', 'Não'])}
      <div class="row" style="margin-top:14px"><button class="btn main">Ver o que pode ajudar</button></div>
    </form><div id="res"></div>`;
  $('#f', root).onsubmit = e => {
    e.preventDefault();
    const f = $('#f', root);
    const v = { energia: +radioVal(f, 'energia') || 0, horas: $('#horas', f).value === '' ? null : +$('#horas', f).value, menos: +radioVal(f, 'menos') || 0, nec: +radioVal(f, 'necessidade') || 0, acel: +radioVal(f, 'acelerados') || 0, cans: +radioVal(f, 'cansaco') || 0 };
    const pouco = (v.menos === 2 || v.menos === 3) || (v.horas !== null && v.horas < 5);
    const sinais = pouco && v.nec === 3 && (v.energia >= 4 || v.acel >= 4);
    const cansada = v.cans === 1 || v.cans === 2;
    let html = '';
    if (sinais || concern) {
      html += notice(`<b>Vale prestar atenção, com calma.</b><br>Você contou que tem dormido pouco e, mesmo assim, sente energia alta ou pensamentos acelerados, sem sentir tanta falta do sono. Isso pode ser só uma fase, mas noites seguidas assim merecem um olhar de quem cuida de você. Considere falar com sua psiquiatra ou equipe de saúde, por exemplo amanhã cedo.<br><br>Se você se sentir fora de controle ou em risco agora, procure atendimento urgente (SAMU 192) ou o CVV (188).`);
    }
    if (cansada) html += `<div class="card"><h3>Seu corpo está cansado</h3><p>Mesmo sem sono, deitar no escuro com algo calmo já é descanso.</p><div class="row"><button class="btn main" data-go="descansar">Descansar sem pressão</button><button class="btn" data-go="cansada">Pausar o que estou fazendo</button></div></div>`;
    else html += `<div class="card"><h3>Tudo bem não ter sono agora</h3><p>Que tal algo tranquilo, longe de telas brilhantes? Um som suave, uma narração, a tela escurecendo devagar.</p><div class="row"><button class="btn main" data-go="descansar">Algo calmo</button><button class="btn" data-go="constelacao">Guardar ideias para amanhã</button></div></div>`;
    html += `<div class="card soft"><p class="small muted">Quer guardar estas respostas no diário? Só você vê, e pode exportar para levar à consulta.</p><button class="btn" id="tosave">Guardar no diário</button></div>`;
    const res = $('#res', root); res.innerHTML = html;
    res.querySelectorAll('[data-go]').forEach(b => b.onclick = () => app.go(b.dataset.go));
    $('#tosave', res).onclick = async () => {
      await S.put('diary', { id: uid(), date: nightOf(), hours: v.horas, energy: v.energia || null, racing: v.acel || null, sleepWish: null, note: `Verificação de energia: dormiu menos nas últimas noites: ${['', 'não', 'um pouco', 'bem menos', 'não sei'][v.menos] || '—'}; sente menos necessidade de sono: ${['', 'não', 'talvez', 'sim'][v.nec] || '—'}.`, source: 'verificacao' });
      toast('Guardado no diário.'); $('#tosave', res).disabled = true;
    };
    res.scrollIntoView({ behavior: 'smooth' });
  };
}

// ---------- Cansada, mas não quero dormir ----------
function cansada(root, app) {
  const ac = audioChoices(app);
  root.innerHTML = `${back}
    <h1 style="margin-top:14px">Vamos pausar com gentileza</h1>
    <div class="card"><h3>1. Guardar onde você parou</h3><p class="muted small">Assim nada se perde quando você largar o que está fazendo.</p>
      <textarea id="parei" data-draft="parei2" placeholder="O que você estava fazendo e onde parou?">${esc(app.draft.get('parei2'))}</textarea>
      <button class="btn main" id="save" style="margin-top:8px">Guardar e soltar</button></div>
    <div class="card"><h3>2. Algo para ouvir</h3>${ac.html}</div>
    <div class="card soft"><h3>3. Apagar a tela</h3><p class="muted small">O áudio continua. Toque na tela preta para ver os controles.</p><button class="btn" id="dark">Apagar a tela</button></div>`;
  ac.bind(root);
  $('#save', root).onclick = async () => { const t = $('#parei', root).value.trim(); if (t) await saveNote({ text: t, category: 'projetos', kind: 'ondeparei' }); app.draft.clear('parei2'); toast(t ? 'Guardado. Pode soltar agora.' : 'Tudo bem, nada para guardar.'); };
  $('#dark', root).onclick = () => app.darkScreen();
}
export { CATS };
