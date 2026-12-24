// Diário do sono e do humor: registros opcionais, histórico, exportação. Sem pontuações nem metas.
import { S } from '../store.js';
import { P } from '../platform.js';
import { diarySection, bindDiarySection } from './sleep.js';
import { $, esc, icon, toast, notice, uid, modal, confirmDialog, copyText, scale, radioVal, nightOf, parseLocalDate, localDate } from '../ui.js';

const F = [
  ['energy', 'Energia', ['Muito baixa', 'Baixa', 'Normal', 'Alta', 'Muito alta']],
  ['anxiety', 'Ansiedade', ['Nenhuma', 'Leve', 'Moderada', 'Forte', 'Muito forte']],
  ['racing', 'Pensamentos acelerados', ['Nada', 'Pouco', 'Às vezes', 'Bastante', 'Muito']],
  ['mood', 'Humor', ['Muito baixo', 'Baixo', 'Estável', 'Elevado', 'Muito elevado']],
  ['sleepWish', 'Vontade de dormir', ['Nenhuma', 'Pouca', 'Alguma', 'Bastante', 'Muita']],
];
const label = (k, v) => v ? F.find(f => f[0] === k)[2][v - 1] : '—';
const byDate = () => S.list('diary').sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt);

// Observação não diagnóstica, a partir do que a própria usuária registrou.
export function sleepConcern() {
  const need = S.settings().sleepNeed || 8;
  const cutoff = localDate(new Date(Date.now() - 7 * 864e5));
  const recent = byDate().filter(e => (e.date || '') >= cutoff && e.hours !== null && e.hours !== undefined && e.hours !== '');
  const nights = new Map(); for (const e of recent) if (!nights.has(e.date)) nights.set(e.date, e);
  const last = [...nights.values()].slice(0, 4);
  const shortHigh = last.filter(e => Number(e.hours) < Math.min(5, need - 2.5) && (Number(e.energy) >= 4 || Number(e.mood) >= 4 || Number(e.racing) >= 4));
  if (shortHigh.length >= 2) return 'Nas últimas noites você registrou pouco sono junto com energia, humor ou pensamentos acelerados em alta. Isso não é um diagnóstico, mas merece atenção: considere falar com sua psiquiatra ou equipe de saúde em breve. Se sentir que está em risco agora, procure atendimento urgente.';
  return '';
}

export function render(root, app) {
  const entries = byDate(); const concern = sleepConcern();
  const editing = app.state.diaryEdit ? S.get('diary', app.state.diaryEdit) : null;
  const e0 = editing || {};
  const last14 = [...new Map(entries.filter(e => e.hours !== null && e.hours !== '' && e.hours !== undefined).map(e => [e.date, e])).values()].slice(0, 14).reverse();
  root.innerHTML = `<h1>Diário do sono e do humor</h1>
    <p class="muted">Tudo é opcional. Não há notas, metas nem sequências. Só você vê.</p>
    ${concern ? notice(esc(concern)) : ''}
    ${diarySection()}
    <form class="card" id="f"><h3>${editing ? 'Editar registro' : 'Novo registro'}</h3>
      <label for="d">Noite de</label><input id="d" type="date" value="${esc(e0.date || nightOf())}">
      <label for="h">Horas dormidas</label><input id="h" type="number" min="0" max="24" step="0.5" inputmode="decimal" value="${e0.hours ?? ''}">
      ${F.map(([k, l, ls]) => `<label>${l}</label>${scale(k, ls, e0[k])}`).join('')}
      <label for="n">Anotação (opcional)</label><textarea id="n" data-draft="diario" style="min-height:80px">${esc(e0.note ?? app.draft.get('diario'))}</textarea>
      <div class="row" style="margin-top:12px"><button class="btn main">${editing ? 'Salvar alterações' : 'Guardar'}</button>${editing ? '<button type="button" class="btn ghost" id="cancel">Cancelar</button>' : ''}<button type="button" class="btn ghost" id="clr">Limpar escolhas</button></div>
    </form>
    ${last14.length ? `<div class="card"><h3>Horas dormidas</h3><div class="bars" role="img" aria-label="Horas dormidas nas últimas ${last14.length} noites registradas">${last14.map(e => `<div><span>${Number(e.hours)}</span><i style="height:${Math.min(100, Number(e.hours) / 12 * 100)}%"></i><span>${parseLocalDate(e.date).getDate()}</span></div>`).join('')}</div></div>` : ''}
    <div class="card soft"><h3>Para levar à consulta</h3><p class="muted small">Exportar não envia nada a ninguém: o arquivo fica com você.</p>
      <div class="row">${P.canDownload() ? '<button class="btn" id="csv">Planilha (.csv)</button><button class="btn" id="rep">Relatório (.md)</button><button class="btn" id="json">Dados (.json)</button>' : ''}<button class="btn" id="copy">Copiar relatório</button></div></div>
    <h2>Histórico</h2>
    ${entries.length ? `<ul class="list">${entries.map(e => `<li class="item"><b>Noite de ${parseLocalDate(e.date).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })}</b>${e.source === 'verificacao' ? ' <span class="chip">verificação de energia</span>' : ''}${e.hoursAuto ? ' <span class="chip">horas do registro do sono</span>' : ''}
      <div class="small">Sono: ${e.hours ?? '—'} h · ${F.map(([k, l]) => `${l}: ${label(k, e[k])}`).join(' · ')}</div>${e.note ? `<div class="txt small muted" style="margin-top:4px">${esc(e.note)}</div>` : ''}
      <div class="acts"><button class="btn" data-e="${esc(e.id)}">Editar</button><button class="btn danger" data-d="${esc(e.id)}">Apagar</button></div></li>`).join('')}</ul>` : '<p class="empty">Nenhum registro ainda.</p>'}
    <p class="small" style="margin-top:14px"><button class="btn ghost" id="help">Preciso de ajuda agora</button></p>`;
  const f = $('#f', root);
  f.onsubmit = async ev => {
    ev.preventDefault();
    const hv = $('#h', f).value;
    const o = { ...(editing || { id: uid() }), date: $('#d', f).value || nightOf(), hours: hv === '' ? null : Number(hv), note: $('#n', f).value.trim(), hoursAuto: false };
    for (const [k] of F) o[k] = Number(radioVal(f, k)) || null;
    await S.put('diary', o); app.draft.clear('diario'); app.state.diaryEdit = null; toast('Guardado.'); app.rerender();
  };
  $('#cancel', root)?.addEventListener('click', () => { app.state.diaryEdit = null; app.rerender(); });
  $('#clr', root).onclick = () => f.querySelectorAll('input[type=radio]').forEach(r => r.checked = false);
  root.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { app.state.diaryEdit = b.dataset.e; app.rerender(); });
  root.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { if (await confirmDialog('Apagar registro?', 'Este registro do diário será apagado.', 'Apagar', 'danger')) { await S.del('diary', b.dataset.d); app.rerender(); } });
  $('#help', root).onclick = app.help;
  bindDiarySection(root, () => app.rerender());

  const csv = () => { const head = ['noite', 'horas', ...F.map(f => f[1]), 'anotacao']; const q = s => `"${String(s ?? '').replace(/"/g, '""')}"`;
    return [head.join(';'), ...byDate().map(e => [e.date, e.hours ?? '', ...F.map(([k]) => label(k, e[k]) === '—' ? '' : label(k, e[k])), e.note].map(q).join(';'))].join('\n'); };
  const report = () => `# Diário do sono e do humor\n\nGerado em ${new Date().toLocaleString('pt-BR')} pelo My Little Moon. Registros feitos pela própria usuária; não é um diagnóstico.\n\n| Noite | Horas | ${F.map(f => f[1]).join(' | ')} |\n|---|---|${F.map(() => '---').join('|')}|\n${byDate().map(e => `| ${e.date} | ${e.hours ?? '—'} | ${F.map(([k]) => label(k, e[k])).join(' | ')} |`).join('\n')}\n\n## Anotações\n\n${byDate().filter(e => e.note).map(e => `- **${e.date}:** ${e.note}`).join('\n') || 'Nenhuma.'}\n`;
  const dl = (n, d, m) => P.download(n, d, m).catch(() => toast('O download não foi concluído.'));
  $('#csv', root)?.addEventListener('click', () => dl(`diario-sono-${localDate()}.csv`, '\ufeff' + csv(), 'text/csv;charset=utf-8'));
  $('#rep', root)?.addEventListener('click', () => dl(`diario-sono-${localDate()}.md`, report(), 'text/markdown;charset=utf-8'));
  $('#json', root)?.addEventListener('click', () => dl(`diario-sono-${localDate()}.json`, JSON.stringify(byDate(), null, 2), 'application/json'));
  $('#copy', root).onclick = () => copyText(report());
}
