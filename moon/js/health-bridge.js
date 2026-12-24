// Fiação da ligação automática com o Health no My Little Moon
// (9.2.0): escuta as mudanças da coleção sleep e manda o sono
// sozinho. A lógica mora em health-bridge-core.js (testável).
//
// No site novo (Health e Moon morando juntos fora do Muse e do
// Claude), a ligação já vem pronta: o endereço é a função do
// próprio site e a chavinha já vai aqui dentro — ela não
// configura nem copia código nenhum. Se um dia ela preencher
// outro endereço em Ajustes, vale o que ela preencheu. De
// reserva, o pacote do sono também fica numa caixinha
// compartilhada do aparelho (localStorage, mesmo endereço),
// para a página Sono do Health ler mesmo se a função do site
// estiver fora do ar.
import { S } from './store.js';
import { P } from './platform.js';
import { createHealthBridge, pacoteSono, textoEstadoHealth } from './health-bridge-core.js';

const guarda = {
  getItem(k) { try { return localStorage.getItem(k); } catch { return null; } },
  setItem(k, v) { try { localStorage.setItem(k, v); } catch {} },
  removeItem(k) { try { localStorage.removeItem(k); } catch {} },
};

let ponte = null;

export function initHealthBridge() {
  if (ponte) return ponte;
  ponte = createHealthBridge({
    getSleep: () => S.list('sleep'),
    getConfig: () => ({
      url: (guarda.getItem('mlm.healthBridgeUrl') || '').trim() || 'daisy-local',
      token: (guarda.getItem('mlm.healthBridgeToken') || '').trim(),
    }),
    fetchFn: (url, opts) => {
      try {
        if (opts?.body) guarda.setItem('daisy-sono-pacote', opts.body);
      } catch {}
      // GitHub Pages não tem servidor: Health e Moon moram no mesmo
      // endereço, então a caixinha do aparelho é a ligação automática.
      if (url === 'daisy-local') return Promise.resolve({ ok: true, status: 200 });
      return fetch(url, opts);
    },
    storage: guarda,
    inClaude: P.inClaude,
  });
  // Registrou, corrigiu ou apagou uma noite/cochilo: manda sozinho.
  const guardaNaCaixinha = () => {
    try {
      guarda.setItem('daisy-sono-pacote', JSON.stringify(pacoteSono(S.list('sleep'))));
    } catch {}
  };
  guardaNaCaixinha();
  S.on(col => { if (col === 'sleep') { guardaNaCaixinha(); ponte.sonoMudou(); } });
  window.addEventListener('online', () => { if (ponte.pendente()) void ponte.enviaAgora(); });
  ponte.comeca();
  return ponte;
}

export function healthBridgeEstado() {
  return ponte ? ponte.estado() : (P.inClaude ? 'claude' : 'sem-endereco');
}

export function healthBridgeTexto() {
  return textoEstadoHealth(healthBridgeEstado());
}

export function enviarSonoAgora() {
  return initHealthBridge().enviaAgora();
}

export function salvarConfigHealth(url, token) {
  if (url) guarda.setItem('mlm.healthBridgeUrl', url);
  else guarda.removeItem('mlm.healthBridgeUrl');
  if (token) guarda.setItem('mlm.healthBridgeToken', token);
  else guarda.removeItem('mlm.healthBridgeToken');
  return enviarSonoAgora();
}

export function configHealth() {
  return {
    url: guarda.getItem('mlm.healthBridgeUrl') || '',
    token: guarda.getItem('mlm.healthBridgeToken') || '',
  };
}
