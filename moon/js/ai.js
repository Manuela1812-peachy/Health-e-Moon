// Inteligência artificial: histórias, organização das anotações e conversa com a companhia.
// Fontes possíveis, nesta ordem:
//  1) Claude, quando o app está aberto no Claude (usa o seu acesso ao Claude; sem chave, sem cobrança extra do app).
//  2) Servidor próprio configurado em Ajustes (modo independente). A chave fica no servidor, nunca no app.
// Sem nenhuma das duas, as funções de IA ficam indisponíveis e o app diz isso — nada é simulado.
import { P } from './platform.js';
import { S } from './store.js';
import { modal, esc } from './ui.js';
import { N, resolveVoice, isClaude } from './narrator.js';

export const AI = {};
AI.available = () => !!(P.caps.sample || P.server);
AI.source = () => P.caps.sample ? 'Claude' : P.server ? 'seu servidor' : null;

const WHAT = {
  stories: { t: 'Histórias com IA', d: 'Para criar uma história, o app envia ao {src}: o universo escolhido, o resumo, as fichas, a bíblia e trechos relevantes do manuscrito, além do seu pedido especial. Os textos originais nunca são alterados.' },
  organize: { t: 'Organizar anotações com IA', d: 'Para sugerir categorias, o app envia ao {src} o texto das anotações desta noite. A IA só sugere uma categoria; ela não desenvolve ideias e não muda o que você escreveu.' },
  companion: { t: 'Conversar com a companhia', d: 'Para responder, o app envia ao {src} as mensagens desta conversa. A conversa não fica guardada depois que você sai da tela, a menos que você peça para guardar um pensamento.' },
  claudeVoice: { t: 'Voz do Claude', d: 'Para narrar com a voz do Claude, o texto da história é enviado ao Claude para ser falado. As vozes do seu aparelho funcionam sem enviar nada.' },
  covers: { t: 'Capas com IA', d: 'Para desenhar uma capa, o app envia ao {src} o título, os personagens, o texto escolhido como base (sinopse, resumo ou um trecho do manuscrito) e a sua descrição.' },
  recordings: { t: 'Gravações de voz', d: 'Gravações ficam guardadas só neste aparelho. Você pode apagar cada uma a qualquer momento. Nada é enviado para fora.' },
};

// Consentimento separado por recurso. Pode ser retirado em Ajustes.
AI.consent = async function (kind) {
  const st = S.settings();
  if (st.consent[kind]) return true;
  const w = WHAT[kind];
  const ok = await modal({
    title: w.t,
    html: `<p>${esc(w.d.replace('{src}', AI.source() || 'serviço de IA'))}</p><p class="muted small">Você pode retirar essa permissão em Ajustes › Privacidade a qualquer momento.</p>`,
    actions: [{ label: 'Agora não', value: false, kind: 'ghost' }, { label: 'Permitir', value: true, kind: 'main' }],
  });
  if (ok) await S.saveSettings({ consent: { ...st.consent, [kind]: true } });
  return !!ok;
};

// Só a voz do Claude envia texto para fora; as vozes do aparelho não pedem permissão.
AI.voiceOk = async (id = N.resolveVoice()) => isClaude(id) ? AI.consent('claudeVoice') : true;
AI.voiceOkFor = activity => AI.voiceOk(resolveVoice('', activity));

// prompt: texto ou lista de mensagens [{role, content}] terminando em 'user'.
AI.ask = async function (prompt, { tier = 'default', onText, signal, tools, json = false } = {}) {
  if (P.caps.sample) {
    const s = P.caps.sample;
    if (json) return await s.json(prompt, { modelTier: tier, signal });
    const r = await s(prompt, { modelTier: tier, onText, signal, tools, cache: false });
    return r.text;
  }
  if (P.server) {
    const messages = typeof prompt === 'string' ? [{ role: 'user', content: prompt }] : prompt;
    const r = await P.serverFetch('/api/chat', {
      method: 'POST', headers: { 'content-type': 'application/json' }, signal,
      body: JSON.stringify({ messages, tier, json }),
    });
    if (!r.ok) throw { code: 'server', message: 'O servidor respondeu ' + r.status };
    const data = await r.json();
    if (json) return typeof data.text === 'string' ? JSON.parse(data.text.replace(/^```json|```$/g, '')) : data.json;
    onText?.({ text: data.text, delta: data.text });
    return data.text;
  }
  throw { code: 'no_ai', message: 'Nenhum serviço de IA disponível.' };
};

AI.errorText = e => {
  const c = e?.code;
  if (c === 'not_granted') return 'A permissão para usar o Claude foi negada nesta página.';
  if (c === 'rate_limited') return 'O limite de uso do Claude foi atingido por agora. Tente mais tarde ou escolha uma história pronta.';
  if (c === 'no_ai') return 'A IA não está disponível aqui. Abra o app no Claude ou configure um servidor em Ajustes.';
  if (e?.name === 'AbortError') return 'Cancelado.';
  return 'A IA não respondeu (' + (e?.message || c || 'erro') + ').';
};
