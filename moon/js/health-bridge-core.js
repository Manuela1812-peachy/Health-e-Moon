// Ligação automática com o Health (9.2.0, 2026-12-24).
// Pedido dela: nada de enviar arquivo toda vez. Sempre que ela
// registra, corrige ou apaga uma noite/cochilo aqui no My Little
// Moon, o sono inteiro (só noites e cochilos) é mandado sozinho
// para o endereço da ligação, e a página Sono do Health guarda e
// analisa. Se a internet falhar, fica pendente e tenta de novo
// sozinho. Nada daqui é apagado nem mudado.
//
// Dentro do Claude, conexões para outros endereços são bloqueadas
// (ver platform.js), então aqui o envio não é tentado e a tela diz
// isso com carinho. Fora do Claude (publicado num site), basta
// configurar o endereço uma única vez em Ajustes.

export function registroParaHealth(s) {
  if (!s || typeof s !== 'object' || !s.id) return null;
  // Cochilos antigos guardavam start/end em vez de bed/wake.
  const bed = typeof s.bed === 'number' ? s.bed
    : typeof s.start === 'number' ? s.start : null;
  if (bed == null) return null;
  const wake = typeof s.wake === 'number' ? s.wake
    : typeof s.end === 'number' ? s.end : null;
  const awakenings = Array.isArray(s.awakenings)
    ? s.awakenings
        .filter(a => a && typeof a.at === 'number')
        .map(a => ({ at: a.at, back: typeof a.back === 'number' ? a.back : null }))
    : [];
  return {
    id: String(s.id),
    kind: s.kind === 'nap' ? 'nap' : 'noite',
    bed,
    wake,
    awakenings,
    updatedAt: typeof s.updatedAt === 'number' ? s.updatedAt : 0,
  };
}

export function pacoteSono(sleep, agora = Date.now()) {
  return {
    app: 'my-little-moon-sono',
    formato: 2,
    origem: 'automatico',
    exportadoEm: new Date(agora).toISOString(),
    sleep: (sleep || []).map(registroParaHealth).filter(Boolean),
  };
}

export function createHealthBridge(deps) {
  const {
    getSleep, getConfig, fetchFn, storage, inClaude,
    now = () => Date.now(),
    setTimeoutFn = (fn, ms) => setTimeout(fn, ms),
    clearTimeoutFn = id => clearTimeout(id),
    onStatus = () => {},
  } = deps;

  let timer = null;
  let enviando = false;
  let tentativas = 0;
  let ultimoEnvio = Number(storage?.getItem('mlm.healthLastSent') || 0) || 0;
  let pendente = storage?.getItem('mlm.healthPending') === '1';

  const estado = () => {
    if (inClaude) return 'claude';
    const { url } = getConfig() || {};
    if (!url) return 'sem-endereco';
    if (pendente) return 'pendente';
    return ultimoEnvio ? 'enviado' : 'pronto';
  };
  const avisa = () => { try { onStatus(estado(), { ultimoEnvio, pendente }); } catch {} };

  function marcaPendente(v) {
    pendente = v;
    try {
      if (v) storage?.setItem('mlm.healthPending', '1');
      else storage?.removeItem('mlm.healthPending');
    } catch {}
  }

  function agenda(ms = 1500) {
    if (timer) clearTimeoutFn(timer);
    timer = setTimeoutFn(() => { timer = null; void enviaAgora(); }, ms);
  }

  async function enviaAgora() {
    if (inClaude) { avisa(); return { ok: false, motivo: 'claude' }; }
    const { url, token } = getConfig() || {};
    if (!url) { avisa(); return { ok: false, motivo: 'sem-endereco' }; }
    if (enviando) { agenda(2000); return { ok: false, motivo: 'ja-enviando' }; }
    enviando = true;
    try {
      const pacote = pacoteSono(getSleep(), now());
      const r = await fetchFn(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { 'x-mlm-token': token } : {}),
        },
        body: JSON.stringify(pacote),
      });
      if (!r || (r.ok === false)) throw new Error('resposta ' + (r?.status ?? 'sem'));
      ultimoEnvio = now();
      tentativas = 0;
      marcaPendente(false);
      try { storage?.setItem('mlm.healthLastSent', String(ultimoEnvio)); } catch {}
      avisa();
      return { ok: true, quantos: pacote.sleep.length, pacote };
    } catch (e) {
      tentativas += 1;
      marcaPendente(true);
      avisa();
      // Tenta de novo sozinho: 30s, 1min, 2min... até 15min.
      agenda(Math.min(15 * 60000, 30000 * 2 ** Math.min(tentativas - 1, 5)));
      return { ok: false, motivo: 'falhou', erro: e };
    } finally {
      enviando = false;
    }
  }

  return {
    estado,
    ultimoEnvio: () => ultimoEnvio,
    pendente: () => pendente,
    // Chamado sempre que uma noite/cochilo muda aqui no Moon.
    sonoMudou() { marcaPendente(true); avisa(); agenda(1500); },
    enviaAgora,
    // Ao abrir o Moon: manda tudo uma vez (o Health só atualiza o
    // que mudou, pelo id) e retoma o que ficou pendente.
    comeca() { avisa(); agenda(3000); },
  };
}

export function textoEstadoHealth(estado) {
  switch (estado) {
    case 'enviado':
    case 'pronto':
      return '🌙 Ligação com o Health ligada: cada noite que você registrar aqui vai para lá sozinha, sem arquivo e sem digitar nos dois.';
    case 'pendente':
      return '🌙 Seu sono vai para o Health sozinho assim que der. Nada para você fazer, tá?';
    case 'sem-endereco':
      return '🌙 Ligação com o Health: cada noite e cochilo que você registrar aqui vai para lá sozinho, sem arquivo.';
    case 'claude':
    default:
      return '🌙 Seu sono vai para o Health sozinho. Nada de arquivo, tá? É só registrar aqui do jeitinho de sempre.';
  }
}
