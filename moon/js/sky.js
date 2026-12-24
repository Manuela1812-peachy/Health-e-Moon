// Céu de verdade: fase do dia pelo nascer e pôr do sol da cidade (calculado no aparelho, sem internet)
// e o tempo atual dessa cidade (chuva, nuvens, sol…), buscado pelo Claude com pesquisa na web.
// Ninguém escolhe o tempo à mão enquanto a sincronização funciona: o quarto mostra o que está lá fora.
import { P } from './platform.js';
import { S } from './store.js';

export const PLACES = [
  ['Porto Alegre, RS', -30.0346, -51.2177], ['São Paulo, SP', -23.5505, -46.6333], ['Rio de Janeiro, RJ', -22.9068, -43.1729],
  ['Curitiba, PR', -25.4284, -49.2733], ['Florianópolis, SC', -27.5954, -48.548], ['Belo Horizonte, MG', -19.9167, -43.9345],
  ['Brasília, DF', -15.7939, -47.8828], ['Salvador, BA', -12.9777, -38.5016], ['Recife, PE', -8.0476, -34.877], ['Fortaleza, CE', -3.7319, -38.5267],
  ['Belém, PA', -1.4558, -48.4902], ['Manaus, AM', -3.119, -60.0217], ['Goiânia, GO', -16.6869, -49.2648], ['Lisboa, Portugal', 38.7223, -9.1393],
];
export const CONDS = { limpo: 'Céu limpo', parcial: 'Sol entre nuvens', nublado: 'Nublado', garoa: 'Garoa', chuva: 'Chuva', tempestade: 'Tempestade', neblina: 'Neblina' };
export const place = () => { const n = S.settings().city || PLACES[0][0]; return PLACES.find(p => p[0] === n) || PLACES[0]; };

// ---------- Sol (algoritmo da NOAA, precisão de poucos minutos) ----------
const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
export function sunTimes(date = new Date(), lat = place()[1], lon = place()[2]) {
  const d0 = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const N = Math.round((Date.UTC(d0.getFullYear(), d0.getMonth(), d0.getDate()) - Date.UTC(d0.getFullYear(), 0, 0)) / 864e5);
  const g = 2 * Math.PI / 365 * (N - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = z => deg(Math.acos(Math.cos(rad(z)) / (Math.cos(rad(lat)) * Math.cos(decl)) - Math.tan(rad(lat)) * Math.tan(decl)));
  const utcMin = h => 720 - 4 * (lon + h) - eq; // minutos UTC
  const at = m => new Date(Date.UTC(d0.getFullYear(), d0.getMonth(), d0.getDate()) + m * 60000);
  const H = ha(90.833), C = ha(96); // nascer/pôr e crepúsculo civil
  return { dawn: at(utcMin(C)), rise: at(utcMin(H)), set: at(utcMin(-H)), dusk: at(utcMin(-C)) };
}
// noite | amanhecer | dia | entardecer
export function phase(now = new Date()) {
  const t = sunTimes(now); const n = now.getTime();
  if (n < t.dawn || n >= t.dusk) return 'noite';
  if (n < t.rise.getTime() + 30 * 60000) return 'amanhecer';
  if (n >= t.set.getTime() - 45 * 60000) return 'entardecer';
  return 'dia';
}
export const isDayLook = (now = new Date()) => S.settings().skyLook !== 'noite' && phase(now) !== 'noite';
export const hhmm = d => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

// ---------- Tempo de verdade ----------
const FRESH = 30 * 60000;
// Situação da sincronização, para a tela explicar quando não dá.
export const syncInfo = { state: 'esperando', msg: '' };
export const weatherOn = () => S.settings().consent?.weather !== false; // automático, a menos que seja desligado em Ajustes
export const syncText = () => ({ esperando: 'buscando o tempo…', buscando: 'buscando o tempo…', desligado: 'sincronização do tempo desligada em Ajustes', indisponivel: 'a pesquisa na web do Claude não está disponível nesta tela', limite: 'limite de uso do Claude atingido; tento de novo mais tarde', negado: 'o Claude não recebeu permissão para pesquisar', erro: 'não consegui o tempo agora; tento de novo em alguns minutos', ok: '' })[syncInfo.state] || '';
export const weather = () => { const w = S.settings().weather; return w && w.city === place()[0] && Date.now() - w.at < 3 * 3600e3 ? w : null; };
let busy = null, lastTry = 0;
export async function canSync() { const s = P.caps.sample || await P.ensureCap('sample', 8000); if (!s) return false; try { return !!(await s.limits())?.webSearch; } catch { return false; } }
// Busca o tempo atual (no máximo a cada 45 min, e não insiste se falhar).
export async function refreshWeather({ force = false } = {}) {
  const st = S.settings(); const cur = weather();
  if (busy) return busy;
  if (!force && cur && Date.now() - cur.at < FRESH) return cur;
  if (!force && Date.now() - lastTry < 5 * 60000) return cur;
  if (!weatherOn()) { syncInfo.state = 'desligado'; return cur; }
  lastTry = Date.now();
  busy = (async () => {
    try {
      if (!(await canSync())) { syncInfo.state = 'indisponivel'; window.dispatchEvent(new CustomEvent('mlm-sky')); return cur; }
      syncInfo.state = 'buscando';
      const city = place()[0]; const now = new Date();
      const v = await P.caps.sample.json(`Pesquise na web o tempo AGORA em ${city} (hora local ${hhmm(now)} de ${now.toLocaleDateString('pt-BR')}), de preferência a mesma informação que o Google Clima mostra (dados do weather.com); se não achar, use Climatempo, INMET ou MetSul. Responda APENAS com JSON:
{"cond":"limpo"|"parcial"|"nublado"|"garoa"|"chuva"|"tempestade"|"neblina","temp":número em °C ou null,"desc":"descrição curta em português, ex.: Chuva fraca e céu encoberto","fonte":"nome do site","url":"https://..."}
Use a observação atual, não a previsão do dia.`, { webSearch: true, modelTier: 'quick' });
      if (!v || !CONDS[v.cond]) { syncInfo.state = 'erro'; return cur; }
      syncInfo.state = 'ok';
      const w = { city, cond: v.cond, temp: typeof v.temp === 'number' ? Math.round(v.temp) : null, desc: String(v.desc || CONDS[v.cond]).slice(0, 80), fonte: String(v.fonte || '').slice(0, 40), url: /^https:\/\//.test(v.url || '') ? v.url : '', at: Date.now() };
      await S.saveSettings({ weather: w });
      window.dispatchEvent(new CustomEvent('mlm-sky'));
      return w;
    } catch (e) { syncInfo.state = e?.code === 'rate_limited' ? 'limite' : e?.code === 'not_granted' ? 'negado' : 'erro'; window.dispatchEvent(new CustomEvent('mlm-sky')); return cur; } finally { busy = null; }
  })();
  return busy;
}
