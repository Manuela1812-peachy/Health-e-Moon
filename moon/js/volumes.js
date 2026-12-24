// Mesa de volumes: um lugar só para todos os canais, com salvamento automático.
// Canais: narração, voz da companhia, ronronar, música e sons ambientes.
// Cada som ambiente também tem volume e "silenciar" próprios (em audio.js).
import { S } from './store.js';
import { A } from './audio.js';
import { N, companionVoice } from './narrator.js';
import { debounce } from './ui.js';

export const CHANNELS = [
  ['narracao', 'Narração'], ['companhia', 'Voz da companhia'], ['ronronar', 'Ronronar'], ['musica', 'Música'], ['ambiente', 'Sons ambientes'],
];
const DEF = { narracao: 1, companhia: .9, ronronar: .8, musica: .6, ambiente: .7 };

export const V = {
  get(ch) {
    if (ch === 'narracao') return { vol: N.volume, muted: N.muted };
    if (ch === 'companhia') return { vol: companionVoice.volume, muted: companionVoice.muted };
    return { vol: A.bus[ch].vol, muted: A.bus[ch].muted };
  },
  set(ch, v) {
    if (ch === 'narracao') N.setVolume(v);
    else if (ch === 'companhia') companionVoice.volume = v;
    else A.setBusVolume(ch, v);
    save();
  },
  mute(ch, m) {
    if (ch === 'narracao') N.setMuted(m);
    else if (ch === 'companhia') companionVoice.muted = m;
    else A.setBusMuted(ch, m);
    save();
  },
  // Lê os ajustes (convertendo os da v1) e aplica a todos os canais.
  init() {
    const st = S.settings(); const vols = st.volumes || {};
    const get = (ch, legacy) => ({ vol: vols[ch]?.vol ?? legacy ?? DEF[ch], muted: !!vols[ch]?.muted });
    const n = get('narracao', st.voiceVolume); N.volume = n.vol; N.muted = n.muted;
    const c = get('companhia'); companionVoice.volume = c.vol; companionVoice.muted = c.muted;
    const buses = { ambiente: get('ambiente', st.ambientVolume), musica: get('musica'), ronronar: get('ronronar') };
    A.restore({ buses, levels: st.levels || {}, soundMuted: st.soundMuted || {} });
  },
  snapshot() {
    return {
      volumes: Object.fromEntries(CHANNELS.map(([ch]) => [ch, V.get(ch)])),
      levels: Object.fromEntries(Object.entries(A.levels).filter(([k]) => k !== 'ronronar')),
      soundMuted: { ...A.soundMuted },
    };
  },
};
let last = '';
const save = debounce(() => {
  const snap = V.snapshot(); const key = JSON.stringify(snap);
  if (key === last) return; last = key;
  S.saveSettings(snap);
}, 700);
V.save = save;
A.on(t => { if (t === 'volumes') save(); });
