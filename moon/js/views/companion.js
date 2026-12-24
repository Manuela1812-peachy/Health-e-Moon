// Companhia: a gatinha se acomoda, ronrona, dorme ou só fica por perto.
// Conversa por texto ou voz quando você pedir; respostas curtas; nunca puxa assunto sozinha.
import { S } from '../store.js';
import { P } from '../platform.js';
import { A } from '../audio.js';
import { N, say } from '../narrator.js';
import { AI } from '../ai.js';
import { $, esc, icon, toast, notice } from '../ui.js';
import { catSVG, catController } from '../art.js';
import { renderMixer } from './parts.js';
import { saveNote, CATS } from './constellation.js';

const chat = []; // só nesta sessão; não é guardada
let pose = null, silent = false, arrived = false;

const RISK = /(me matar|suic|n[aã]o quero (mais )?viver|me machucar|acabar com tudo|sumir pra sempre|tirar minha vida)/i;

export function render(root, app) {
  const st = S.settings(); const name = st.catName || 'Gatinha';
  const dict = P.dictation();
  root.innerHTML = `
    <div class="companion">
      <div>
        <div class="catbox" id="catbox">${catSVG({ fur: st.catFur, eyes: st.catEyes, pose: pose || 'deitada', expr: silent ? 'sonolenta' : A.purring() ? 'feliz' : 'calma', label: name })}</div>
        <p class="muted small" id="catstate" style="text-align:center;margin-top:8px" aria-live="polite"></p>
        <div class="row" style="justify-content:center">
          <button class="btn" data-pose="sentada">Sentar</button><button class="btn" data-pose="deitada">Deitar</button>
          <button class="btn" data-pose="dormindo">Dormir</button><button class="btn" id="walk">Vir até aqui</button>
        </div>
        <div class="row" style="justify-content:center;margin-top:8px">
          <button class="btn" id="purr" aria-pressed="${A.purring()}">${A.purring() ? 'Parar o ronronar' : 'Ronronar'}</button>
          <button class="btn" id="silent" aria-pressed="${silent}">${silent ? 'Sair do silêncio' : 'Ficar em silêncio comigo'}</button>
        </div>
        <div class="card soft" style="margin-top:12px"><div id="cmix"></div></div>
      </div>
      <div ${silent ? 'hidden' : ''} id="talk">
        <h2>Falar com ${esc(name)}</h2>
        ${AI.available() ? '' : notice(`A conversa precisa de um serviço de IA: ela funciona quando o app está aberto no Claude, ou com um servidor configurado em Ajustes. O ronronar, o silêncio e guardar pensamentos funcionam sempre.`, 'info')}
        <div class="chat" id="chat" aria-live="polite">${chat.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'cat'}">${esc(m.content)}</div>`).join('') || `<p class="muted small">Ela não vai puxar assunto. Quando quiser, fale. Se só quiser companhia, ela fica aqui quietinha.</p>`}</div>
        <form id="f" style="margin-top:10px">
          <label for="msg" class="sr">Mensagem</label>
          <textarea id="msg" data-draft="chat" style="min-height:70px" placeholder="Escreva ou fale…">${esc(app.draft.get('chat'))}</textarea>
          <label class="check"><input type="checkbox" id="speak" ${localStorage.getItem('mlm.speak') === '1' ? 'checked' : ''}> Ouvir as respostas em voz</label>
          <div class="row">
            <button class="btn main" ${AI.available() ? '' : 'disabled'}>Enviar</button>
            ${dict ? `<button class="btn" type="button" id="dict">${icon('mic')} Falar</button>` : ''}
            <button class="btn" type="button" id="keep">Guardar este pensamento</button>
            ${chat.length ? '<button class="btn ghost" type="button" id="clear">Encerrar conversa</button>' : ''}
          </div>
        </form>
      </div>
    </div>`;
  const svg = $('#catbox svg', root); const cat = catController(svg);
  const POSE_TXT = { sentada: 'está sentadinha olhando para você', deitada: 'se acomodou perto de você', dormindo: 'adormeceu', andando: 'está vindo até você' };
  const stateTxt = () => $('#catstate', root).textContent = silent ? `${name} está aqui, em silêncio, do seu lado.` : `${name} ${A.purring() && svg.dataset.pose !== 'andando' ? 'está ronronando' : POSE_TXT[svg.dataset.pose] || POSE_TXT.deitada}.`;
  const setPose = p => { pose = p; cat.pose(p); stateTxt(); };
  if (!arrived && !pose) { arrived = true; cat.walkIn('deitada'); pose = 'deitada'; setTimeout(stateTxt, 6700); }
  stateTxt();
  root.querySelectorAll('[data-pose]').forEach(b => b.onclick = () => setPose(b.dataset.pose));
  $('#walk', root).onclick = () => { cat.walkIn(pose && pose !== 'andando' ? pose : 'deitada'); stateTxt(); setTimeout(stateTxt, 6700); };
  renderMixer($('#cmix', root), ['ronronar', 'companhia']);
  $('#purr', root).onclick = e => { const on = !A.purring(); A.purr(on); cat.expr(on ? 'feliz' : 'calma'); e.target.textContent = on ? 'Parar o ronronar' : 'Ronronar'; e.target.setAttribute('aria-pressed', on); stateTxt(); };
  $('#silent', root).onclick = () => { silent = !silent; if (silent) { N.stop(); pose = 'dormindo'; } app.rerender(); };

  const msg = $('#msg', root), box = $('#chat', root);
  const add = (role, content) => {
    chat.push({ role, content });
    if (chat.length === 1) box.innerHTML = '';
    const d = document.createElement('div'); d.className = 'msg ' + (role === 'user' ? 'me' : 'cat'); d.textContent = content; box.append(d); box.scrollTop = box.scrollHeight; return d;
  };
  $('#speak', root).onchange = e => { try { localStorage.setItem('mlm.speak', e.target.checked ? '1' : '0'); } catch {} };

  $('#keep', root).onclick = async () => {
    const t = msg.value.trim() || [...chat].reverse().find(m => m.role === 'user')?.content;
    if (!t) { toast('Escreva o pensamento primeiro.'); return; }
    await saveNote({ text: t, category: 'semcat' }); toast('Guardado na Constelação.'); if (msg.value.trim()) { msg.value = ''; app.draft.clear('chat'); }
  };
  $('#clear', root)?.addEventListener('click', () => { chat.length = 0; app.rerender(); });

  if (dict) $('#dict', root).onclick = () => dict.start(() => {}, t => { msg.value = (msg.value ? msg.value + ' ' : '') + t.trim(); }, () => {}).catch(() => toast('O microfone não está disponível. Você pode digitar.'));

  $('#f', root).onsubmit = async e => {
    e.preventDefault();
    const text = msg.value.trim(); if (!text) return;
    if (RISK.test(text)) {
      add('user', text); msg.value = ''; app.draft.clear('chat');
      add('assistant', 'Obrigada por me contar. Isso é importante demais para ficar só entre nós duas. Ligue agora para o CVV, no 188 (gratuito, 24 horas), ou para o SAMU, no 192. Se puder, chame alguém de confiança para ficar com você.');
      app.help(); return;
    }
    if (!(await AI.consent('companion'))) return;
    add('user', text); msg.value = ''; app.draft.clear('chat');
    const bubble = add('assistant', '…'); const idx = chat.length - 1;
    const prompt = [
      { role: 'user', content: `Você é ${name}, uma gatinha branca e acolhedora do aplicativo My Little Moon, fazendo companhia à noite para uma escritora que tem dificuldade para dormir.
Regras: responda em português do Brasil, com no máximo 3 frases curtas e suaves. Não faça perguntas que prolonguem a conversa; nunca incentive novos projetos ou tarefas; não desenvolva ideias criativas. Se ela contar um pensamento ou ideia, diga que pode guardar e use a ferramenta guardar_pensamento SOMENTE se ela pedir para guardar. Ajude a encerrar o dia com carinho, convidando ao descanso sem pressão. Você não é terapeuta: não diagnostique, não fale de remédios. Se perceber risco à vida, oriente o CVV (188) ou o SAMU (192).
Conversa até agora:` },
      ...chat.slice(0, -1).map(m => ({ role: m.role, content: m.content })),
    ];
    // garante alternância começando e terminando em 'user'
    const merged = []; for (const m of prompt) { if (merged.length && merged[merged.length - 1].role === m.role) merged[merged.length - 1].content += '\n\n' + m.content; else merged.push({ ...m }); }
    try {
      const reply = await AI.ask(merged, {
        onText: ({ text }) => { bubble.textContent = text; box.scrollTop = box.scrollHeight; },
        tools: P.caps.sample ? [{ name: 'guardar_pensamento', description: 'Guarda na Constelação de ideias um pensamento que a usuária pediu para guardar.', inputSchema: { type: 'object', properties: { texto: { type: 'string' }, categoria: { type: 'string', enum: CATS.map(c => c[0]) } }, required: ['texto'] },
          async execute({ texto, categoria }) { await saveNote({ text: texto, category: categoria || 'semcat' }); toast('Guardado na Constelação.'); return 'guardado'; } }] : undefined,
      });
      bubble.textContent = reply; chat[idx].content = reply;
      if ($('#speak', root)?.checked) {
        if (N.speaking) toast('A resposta não foi falada para não interromper a narração.');
        else if (await AI.voiceOkFor('companhia')) say(reply).catch(() => toast('A voz falhou. A resposta está escrita aqui.'));
      }
    } catch (err) { bubble.textContent = AI.errorText(err); chat[idx].content = bubble.textContent; }
  };
  return () => cat.destroy();
}
