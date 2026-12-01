// ============================================================
// views/equipe.js — Cards e Ficha do Vendedor (1:1)
// ============================================================

import { state, ui } from '../state.js';
import { fmtBRL, escapeHtml, diffDias, isoDate, toast, abrirWhatsApp, normalizarNomeCliente, copiarTexto } from '../utils.js';
import { calcVendedor, mesRefAtual, filialNoEscopo, getMetaVendedor } from '../calc.js';
import { calcularDiagnosticoMoM } from '../calc_diagnostico.js';
import { sbSalvarNota1a1, sbSalvarPlanoAcao, sbTogglePlanoAcao, sbDeletarPlanoAcao, sbCarregarTudo, aplicarDadosDoBanco } from '../supabase.js';
import { imprimirHTML } from './painel.js';

let chartFichaInstance = null;
const MESES_SHORT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

export function renderEquipe() {
  const container = document.getElementById('equipe-cards-container');
  if (!container) return;

  const ref = mesRefAtual(ui.escopoAtual);
  const a = ref.ano, m = ref.mes;
  const prefix = a + '-' + String(m + 1).padStart(2, '0');
  const hj = isoDate(new Date());

  let vendedores = state.vendedores.filter(v => {
    if (!v.ativo || !filialNoEscopo(v.filialId, ui.escopoAtual)) return false;
    if (v.papel === 'vendedor') return true;
    if (v.papel === 'diretor') {
      const meta = getMetaVendedor(v, a, m);
      return meta.meta > 0;
    }
    return false;
  });

  if (ui.modoVendedor) vendedores = vendedores.filter(v => v.id === ui.modoVendedor);

  if (vendedores.length === 0) {
    container.innerHTML = '<div style="padding:24px; color:#888;">Nenhum vendedor ativo com meta.</div>';
    return;
  }

  const dadosVendedores = vendedores.map(v => {
    const calc = calcVendedor(v, a, m);
    const clientes = state.clientes.filter(c => c.vendedor === v.id);
    const ativos = clientes.filter(c => c.ultimaCompra && diffDias(c.ultimaCompra, hj) < 30).length;
    const emRisco = clientes.filter(c => {
      if (!c.ultimaCompra) return false;
      const d = diffDias(c.ultimaCompra, hj);
      return d >= 30 && d <= 180;
    }).length;
    const ligacoes = (state.ligacoes || []).filter(l => l.vendedor === v.id && l.data && l.data.startsWith(prefix)).length;
    return { v, calc, carteiraTotal: clientes.length, ativos, emRisco, ligacoes };
  });

  dadosVendedores.sort((x, y) => (x.calc.pctMeta || 0) - (y.calc.pctMeta || 0));

  container.innerHTML = dadosVendedores.map(d => {
    const pct = d.calc.pctMeta || 0;
    const isAbaixo = d.calc.faturado < d.calc.ritmoEsperado;
    let statusBadge = '<span class="badge ok">No ritmo</span>';
    if (pct === 0) statusBadge = '<span class="badge neutral">Sem dados</span>';
    else if (isAbaixo) statusBadge = '<span class="badge danger">Abaixo</span>';
    const barraCls = isAbaixo ? 'vermelho' : 'verde';
    const iniciais = d.v.nome.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();

    return `
      <div class="card-vendedor" onclick="window._abrirFichaVendedor('${d.v.id}')" style="cursor:pointer; transition: transform 0.1s;" onmouseover="this.style.transform='scale(1.01)'" onmouseout="this.style.transform='scale(1)'">
        <div class="cv-header">
          <div style="display:flex; align-items:center;"><div class="cv-avatar">${iniciais}</div><div class="cv-nome">${escapeHtml(d.v.nome)}</div></div>
          ${statusBadge}
        </div>
        <div class="cv-fat">${fmtBRL(d.calc.faturado)}</div>
        <div class="cv-meta-txt">${pct.toFixed(0)}% de ${fmtBRL(d.calc.meta)}</div>
        <div class="tabela-barra-bg" style="height:6px; margin-bottom: 24px;">
          <div class="tabela-barra-fill ${barraCls}" style="width: ${Math.min(100, pct)}%"></div>
        </div>
        <div class="cv-stats">
          <div><div class="cv-stat-l">CARTEIRA</div><div class="cv-stat-v">${d.carteiraTotal}</div></div>
          <div><div class="cv-stat-l">ATIVOS</div><div class="cv-stat-v">${d.ativos}</div></div>
          <div><div class="cv-stat-l">EM RISCO</div><div class="cv-stat-v" style="${d.emRisco > 0 ? 'color:var(--af-vermelho)' : ''}">${d.emRisco}</div></div>
          <div><div class="cv-stat-l">LIGAÇÕES</div><div class="cv-stat-v">${d.ligacoes}</div></div>
        </div>
      </div>
    `;
  }).join('');
}

window._abrirFichaVendedor = function(vendedorId) {
  const v = state.vendedores.find(x => x.id === vendedorId);
  if (!v) return;

  const hj = isoDate(new Date());
  const mesRefStr = hj.slice(0, 7);
  const diag = calcularDiagnosticoMoM(v.id, mesRefStr);

  let htmlDiag = '<div style="color:#888; padding:20px;">Sem dados para este mês.</div>';
  let htmlGeo = '<div style="padding:10px; color:#888; font-size:12px; text-align:center;">Sem dados geográficos.</div>';
  let htmlAlertas = '';
  
  if (diag && !diag.semBase) {
    const sumCairam = diag.cairam.reduce((s, c) => s + c.delta, 0);
    const sumCresceram = diag.cresceram.reduce((s, c) => s + c.delta, 0);
    
    if (diag.alertas && diag.alertas.length > 0) {
      htmlAlertas = diag.alertas.filter(a => a.tipo !== 'success').map(a => {
        const bg = a.tipo === 'danger' ? '#FEE2E2' : '#FEF3C7';
        const cor = a.tipo === 'danger' ? '#991b1b' : '#92400e';
        return `<div style="background:${bg}; color:${cor}; padding:10px; border-radius:6px; font-size:11px; font-weight:600; margin-bottom:8px; display:flex; gap:6px;">
          <span>${a.tipo === 'danger' ? '🚨' : '⚠️'}</span> <span>${a.msg}</span>
        </div>`;
      }).join('');
    }

    htmlDiag = `
      <div style="display:flex; gap:12px; align-items:center; margin-bottom:16px;">
        <span class="badge ${diag.variacaoPct >= 0 ? 'ok' : 'danger'}" style="font-size:12px; padding:6px 10px;">
          ${diag.variacaoPct > 0 ? '▲' : '▼'} ${Math.abs(diag.variacaoPct).toFixed(1)}% vs Mês Anterior
        </span>
        <span style="font-size:12px; color:var(--af-t2);">Realizado: <strong>${fmtBRL(diag.totalAt)}</strong></span>
      </div>
      <div style="display:flex; flex-direction:column; gap:8px;">
        <div style="display:flex; justify-content:space-between; background:#FEE2E2; padding:8px 12px; border-radius:4px; border-left:3px solid #dc2626;">
          <span style="font-size:12px; color:#991b1b; font-weight:600;">Perdidos</span>
          <strong style="color:#991b1b;">${fmtBRL(diag.impPerdidos)}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; background:#FEE2E2; padding:8px 12px; border-radius:4px; border-left:3px solid #ef4444;">
          <span style="font-size:12px; color:#991b1b; font-weight:600;">Queda</span>
          <strong style="color:#991b1b;">${fmtBRL(sumCairam)}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; background:#DCFCE7; padding:8px 12px; border-radius:4px; border-left:3px solid #16a34a;">
          <span style="font-size:12px; color:#166534; font-weight:600;">Novos</span>
          <strong style="color:#166534;">${fmtBRL(diag.impNovos)}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; background:#DCFCE7; padding:8px 12px; border-radius:4px; border-left:3px solid #22c55e;">
          <span style="font-size:12px; color:#166534; font-weight:600;">Aumento</span>
          <strong style="color:#166534;">${fmtBRL(sumCresceram)}</strong>
        </div>
      </div>
    `;

    const topQueda = diag.cidadesQueda.slice(0, 2);
    const topCresc = diag.cidadesCrescimento.slice(0, 2);
    
    if (topQueda.length > 0 || topCresc.length > 0) {
        htmlGeo = '';
        if (topCresc.length > 0) {
            htmlGeo += `<div style="font-size:11px; font-weight:700; color:var(--af-verde); margin-bottom:4px;">📈 Cidades em Alta</div>`;
            topCresc.forEach(c => {
                htmlGeo += `<div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px; color:#166534;">
                    <span>${c.nome}</span><strong>+${fmtBRL(c.delta)}</strong>
                </div>`;
            });
        }
        if (topQueda.length > 0) {
            htmlGeo += `<div style="font-size:11px; font-weight:700; color:var(--af-vermelho); margin-top:8px; margin-bottom:4px;">📉 Cidades em Baixa</div>`;
            topQueda.forEach(c => {
                htmlGeo += `<div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px; color:#991b1b;">
                    <span>${c.nome}</span><strong>${fmtBRL(c.delta)}</strong>
                </div>`;
            });
        }
    }
  }

  const notaObj = (state.notas1a1 || []).find(n => n.vendedorId === v.id && n.mes === mesRefStr);
  const notaSalva = notaObj ? (notaObj.texto || '') : '';

  let html = `
    <div class="ficha-header" style="padding: 16px 24px;">
      <div>
        <h2 style="font-size:20px;">${escapeHtml(v.nome)}</h2>
        <p style="font-size:12px;">Ficha de desempenho · Acordo de Performance</p>
      </div>
      <div style="display:flex; gap:12px; align-items:center;">
        <button class="btn btn-sm" style="background:#FAFAFA;" onclick="window._imprimirFicha('${v.id}')">🖨️ Imprimir</button>
        <button class="btn btn-sm" style="background:#25D366; color:#fff; border-color:#25D366;" onclick="window._gerarResumo1a1('${v.id}')">📲 Gerar Resumo</button>
        <button class="btn btn-sm" onclick="document.getElementById('ficha-vendedor-modal').classList.remove('show')">Fechar</button>
      </div>
    </div>

    <div class="ficha-body" style="padding: 20px 24px; display: flex; flex-direction: column; gap: 20px; height: calc(100% - 70px);">
      
      ${htmlAlertas ? `<div style="display:grid; grid-template-columns: 1fr 1fr; gap:12px;">${htmlAlertas}</div>` : ''}

      <div class="ficha-grid-3col">
        
        <!-- COLUNA 1: Resumo + Gráfico -->
        <div style="display:flex; flex-direction:column;">
          <div style="font-size:13px; font-weight:700; color:var(--af-t1); margin-bottom:12px;">📊 Resumo do Mês</div>
          <div style="background:#F8FAFC; border:1px solid #E2E8F0; border-radius:8px; padding:16px; flex:1; display:flex; flex-direction:column;">
            ${htmlDiag}
            <div style="margin-top:auto; border-top:1px dashed #cbd5e1; padding-top:12px;">
              <div style="font-size:11px; font-weight:700; color:#64748b; margin-bottom:8px; text-align:center;">Evolução (6 meses)</div>
              <div style="height: 100px; position:relative;"><canvas id="chart-ficha-evolucao"></canvas></div>
            </div>
          </div>
        </div>

        <!-- COLUNA 2: Geografia + PLANO DE AÇÃO -->
        <div style="display:flex; flex-direction:column; min-height: 0;">
          <div style="background:#fff; border:1px solid #eee; border-radius:8px; padding:12px; margin-bottom:16px; flex-shrink:0;">
             <div style="font-size:12px; font-weight:700; color:var(--af-t1); margin-bottom:8px;">📍 Raio-X Geográfico</div>
             ${htmlGeo}
          </div>
          
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div style="font-size:13px; font-weight:700; color:var(--af-t1);">🎯 Plano de Ação</div>
            <button class="btn btn-sm" style="font-size:10px; padding:2px 6px;" onclick="window._addAcaoManual('${v.id}', '${mesRefStr}')">+ Ação</button>
          </div>
          
          <div id="ficha-sugestoes" style="margin-bottom:12px;"></div>
          
          <div class="ficha-lista" style="flex:1; overflow-y:auto;" id="ficha-lista-acoes">
            <!-- Lista de ações renderizada via JS -->
          </div>
        </div>

        <!-- COLUNA 3: Diário -->
        <div style="display:flex; flex-direction:column;">
          <div style="font-size:13px; font-weight:700; color:var(--af-t1); margin-bottom:12px;">📝 Diário de Bordo 1:1</div>
          <textarea id="ficha-notas-1a1" style="flex:1; min-height: 150px; width:100%; padding:12px; border:1px solid var(--af-borda-forte); border-radius:6px; font-family:inherit; font-size:13px; resize:none;" placeholder="O que foi conversado? Quais os compromissos acordados?">${escapeHtml(notaSalva)}</textarea>
          <button class="btn btn-primary" style="margin-top:12px; width:100%;" onclick="window._salvarNota1a1('${v.id}', '${mesRefStr}')">Salvar Anotações</button>
        </div>

      </div>
    </div>
  `;

  let modal = document.getElementById('ficha-vendedor-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'ficha-vendedor-modal';
    modal.className = 'modal modal-ficha';
    modal.innerHTML = '<div class="modal-content" style="max-width:1200px; height:90vh; display:flex; flex-direction:column; overflow:hidden;"></div>';
    document.body.appendChild(modal);
  }
  modal.querySelector('.modal-content').innerHTML = html;
  modal.classList.add('show');
  modal.onclick = e => { if (e.target.id === 'ficha-vendedor-modal') modal.classList.remove('show'); };

  // Renderiza a lógica do plano de ação
  renderPlanoAcao(v.id, mesRefStr, diag);

  // Renderiza o gráfico
  setTimeout(() => { renderGraficoFicha(v.id, mesRefStr); }, 100);

  // Funções salvas no Window para acesso global nos botões
  window._salvarNota1a1 = async (vId, mesRef) => {
    const txt = document.getElementById('ficha-notas-1a1').value;
    const btn = event.target;
    const txtOriginal = btn.textContent;
    btn.textContent = 'Salvando...'; btn.disabled = true;

    try {
      await sbSalvarNota1a1(vId, mesRef, txt);
      const index = state.notas1a1.findIndex(n => n.vendedorId === vId && n.mes === mesRef);
      if (index >= 0) state.notas1a1[index].texto = txt;
      else state.notas1a1.push({ vendedorId: vId, mes: mesRef, texto: txt });
      toast('✓ Anotações salvas na nuvem!');
      btn.textContent = 'Salvo ✓';
      setTimeout(() => { btn.textContent = txtOriginal; btn.disabled = false; }, 2000);
    } catch (e) {
      toast('❌ Erro ao salvar: ' + e.message);
      btn.textContent = txtOriginal; btn.disabled = false;
    }
  };

  window._gerarResumo1a1 = (vId) => {
    const vendedor = state.vendedores.find(x => x.id === vId);
    const d = calcularDiagnosticoMoM(vId, mesRefStr);
    const nota = document.getElementById('ficha-notas-1a1').value;
    
    if (!d || d.semBase) { toast('⚠ Sem dados suficientes para gerar o resumo.'); return; }

    const mesNome = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'][new Date().getMonth()];
    const metas = (state.metas || []).find(m => m.vendedorId === vId && m.mes === mesRefStr);
    const metaVal = metas ? metas.metaFaturamento : (vendedor.meta || 0);
    const pctMeta = metaVal > 0 ? (d.totalAt / metaVal) * 100 : 0;
    
    const acoes = state.planosAcao.filter(a => a.vendedorId === vId && a.mes === mesRefStr && a.status === 'pendente');

    let txt = `*Resumo 1:1 — ${vendedor.nome}*\n`;
    txt += `_Mês: ${mesNome}/${mesRefStr.split('-')[0]}_\n\n`;
    txt += `📊 *Fechamento Parcial*\n`;
    txt += `Realizado: ${fmtBRL(d.totalAt)}\n`;
    if (metaVal > 0) txt += `Meta: ${fmtBRL(metaVal)} (${pctMeta.toFixed(0)}%)\n`;
    txt += `Projeção: ${fmtBRL(d.fatProjetado)}\n\n`;

    if (acoes.length > 0) {
      txt += `🎯 *Plano de Ação Acordado*\n`;
      acoes.forEach(a => {
        txt += `• ${a.descricao} (Prazo: ${a.prazo ? a.prazo.split('-').reverse().join('/') : '—'})\n`;
      });
      txt += `\n`;
    }

    if (nota.trim()) {
      txt += `📝 *Diário de Bordo*\n${nota}\n\n`;
    }
    txt += `_Gerado pelo Alta Fix_`;
    copiarTexto(txt);
  };

  window._imprimirFicha = (vId) => {
    const vendedor = state.vendedores.find(x => x.id === vId);
    const d = calcularDiagnosticoMoM(vId, mesRefStr);
    const nota = document.getElementById('ficha-notas-1a1').value;
    const mesNome = MESES_SHORT[new Date().getMonth()];
    
    let html = '';
    // Resumo
    html += `<h3>Resumo do Mês (${mesNome})</h3>`;
    html += `<table style="margin-bottom:20px; width: 100%; text-align: center; border: 1px solid #e2e8f0; border-radius: 6px; border-collapse: collapse;">
      <thead><tr style="background: #f8fafc;">
        <th style="text-align: center; padding: 10px; border-bottom: 2px solid #cbd5e1; font-size: 11px;">Mês Anterior</th>
        <th style="text-align: center; padding: 10px; border-bottom: 2px solid #cbd5e1; font-size: 11px;">Realizado Atual</th>
        <th style="text-align: center; padding: 10px; border-bottom: 2px solid #cbd5e1; font-size: 11px;">Projeção</th>
        <th style="text-align: center; padding: 10px; border-bottom: 2px solid #cbd5e1; font-size: 11px;">Variação</th>
      </tr></thead>
      <tbody><tr>
        <td style="text-align: center; font-size: 13px; padding: 12px; font-weight: bold; border-right: 1px solid #e2e8f0;">${fmtBRL(d.totalAnt)}</td>
        <td style="text-align: center; font-size: 13px; padding: 12px; font-weight: bold; border-right: 1px solid #e2e8f0;">${fmtBRL(d.totalAt)}</td>
        <td style="text-align: center; font-size: 13px; padding: 12px; font-weight: bold; color: #64748b; border-right: 1px solid #e2e8f0;">${fmtBRL(d.fatProjetado)}</td>
        <td style="text-align: center; font-size: 13px; padding: 12px; font-weight: bold; color:${d.variacaoPct>=0?'#16a34a':'#dc2626'};">${d.variacaoPct > 0 ? '▲ +' : '▼ '}${d.variacaoPct.toFixed(1)}%</td>
      </tr></tbody>
    </table>`;

    // Geografia
    if (d.cidadesCrescimento.length > 0 || d.cidadesQueda.length > 0) {
      html += `<h3>Raio-X Geográfico</h3><table style="margin-bottom:15px;"><thead><tr><th>Cidade</th><th>Status</th><th class="num">Variação</th></tr></thead><tbody>`;
      d.cidadesCrescimento.slice(0,3).forEach(c => { html += `<tr><td>${c.nome}</td><td style="color:#16a34a;">Em Alta</td><td class="num" style="color:#16a34a;">+${fmtBRL(c.delta)}</td></tr>`; });
      d.cidadesQueda.slice(0,3).forEach(c => { html += `<tr><td>${c.nome}</td><td style="color:#dc2626;">Em Baixa</td><td class="num" style="color:#dc2626;">${fmtBRL(c.delta)}</td></tr>`; });
      html += `</tbody></table>`;
    }

    // Plano de Ação
    const acoes = state.planosAcao.filter(a => a.vendedorId === vId && a.mes === mesRefStr);
    if (acoes.length > 0) {
      html += `<h3>🎯 Plano de Ação</h3><table style="margin-bottom:15px;"><thead><tr><th>Status</th><th>Ação</th><th>Prazo</th></tr></thead><tbody>`;
      acoes.forEach(a => {
        const check = a.status === 'concluido' ? '✅' : '⬜';
        const prazo = a.prazo ? a.prazo.split('-').reverse().join('/') : '—';
        html += `<tr><td style="text-align:center;">${check}</td><td>${escapeHtml(a.descricao)}</td><td>${prazo}</td></tr>`;
      });
      html += `</tbody></table>`;
    }

    // Diário
    if (nota.trim()) {
      html += `<h3 style="margin-top:20px;">📝 Diário de Bordo</h3>`;
      html += `<div style="border:1px solid #ccc; padding:10px; border-radius:4px; background:#f9f9f9; white-space:pre-wrap; font-size:11px;">${escapeHtml(nota)}</div>`;
    }

    imprimirHTML(`Ficha 1:1 - ${vendedor.nome}`, `Mês de Referência: ${mesNome}`, html);
  };
};

// ============================================================
// LÓGICA DO PLANO DE AÇÃO
// ============================================================

function renderPlanoAcao(vendedorId, mesRefStr, diag) {
  const sugEl = document.getElementById('ficha-sugestoes');
  const listEl = document.getElementById('ficha-lista-acoes');
  if (!sugEl || !listEl) return;

  // 1. Gerar Sugestões Inteligentes
  let sugestoes = [];
  
  if (diag && !diag.semBase) {
    const topQuedas = [...diag.perdidos, ...diag.cairam].filter(c => c.nome !== 'Outros / Sem Cadastro');
    if (topQuedas.length > 0) {
      const soma = topQuedas.reduce((s, c) => s + Math.abs(c.delta), 0);
      sugestoes.push({ 
        label: `Recuperar Top ${Math.min(5, topQuedas.length)} Quedas`, 
        impact: `R$ ${soma.toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2})}`, 
        desc: `Recuperar os ${Math.min(5, topQuedas.length)} clientes que mais caíram este mês.` 
      });
    }

    if (diag.cidadesQueda.length > 0) {
      const topCid = diag.cidadesQueda[0];
      sugestoes.push({ 
        label: `Visitar ${topCid.nome}`, 
        impact: `R$ ${Math.abs(topCid.delta).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2})}`, 
        desc: `Agendar viagem/visitas para a cidade de ${topCid.nome} que caiu este mês.` 
      });
    }

    if (diag.fatProjetado < diag.meta && diag.meta > 0) {
      const gap = diag.meta - diag.fatProjetado;
      sugestoes.push({ 
        label: `Plano de Recuperação de Meta`, 
        impact: `R$ ${gap.toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2})}`, 
        desc: `Traçar estratégia para cobrir o gap de ${fmtBRL(gap)} até o fim do mês.` 
      });
    }
  }

  sugEl.innerHTML = sugestoes.map((s, i) => `
    <div style="background:#F8FAFC; border:1px solid #E2E8F0; padding:8px 12px; border-radius:6px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center;">
      <div style="font-size:11px; color:#475569;">
        <strong style="color:#0f172a; display:block;">${s.label}</strong>
        Impacto: ${s.impact}
      </div>
      <button class="btn btn-sm" style="padding:2px 8px; font-size:10px; background:#fff;" onclick="window._adicionarAcaoRapida('${vendedorId}', '${mesRefStr}', '${escapeHtml(s.desc)}')">+ Add</button>
    </div>
  `).join('');

  // 2. Renderizar Ações Já Salvas
  const acoes = state.planosAcao
    .filter(a => a.vendedorId === vendedorId && a.mes === mesRefStr)
    .sort((a, b) => a.status === 'pendente' ? -1 : 1); // Pendentes primeiro

  if (acoes.length === 0) {
    listEl.innerHTML = '<div style="padding:16px; text-align:center; color:#888; font-size:12px;">Nenhuma ação cadastrada.</div>';
    return;
  }

  listEl.innerHTML = acoes.map(a => {
    const checked = a.status === 'concluido';
    const isAtrasado = a.prazo && a.prazo < isoDate(new Date()) && !checked;
    
    const corPrazo = isAtrasado ? '#dc2626' : '#64748b';
    const txtPrazo = a.prazo ? a.prazo.split('-').reverse().join('/') : '—';

    return `
      <div class="ficha-lista-item" style="padding: 10px 12px; opacity: ${checked ? '0.6' : '1'};">
        <div style="display:flex; align-items:flex-start; gap:8px; flex:1;">
          <input type="checkbox" style="margin-top:2px; cursor:pointer;" ${checked ? 'checked' : ''} onchange="window._toggleAcao('${a.id}', this.checked)">
          <div style="line-height:1.3;">
            <div class="nome" style="font-size:12px; text-decoration:${checked?'line-through':'none'};">${escapeHtml(a.descricao)}</div>
            <div class="detalhe" style="color:${corPrazo}; font-size:10px; margin-top:2px;">Prazo: ${txtPrazo} ${isAtrasado ? '(Atrasado)' : ''}</div>
          </div>
        </div>
        <button style="background:none; border:none; color:#ccc; cursor:pointer; font-size:14px;" onclick="window._deletarAcao('${a.id}')" title="Excluir">×</button>
      </div>
    `;
  }).join('');
}

window._adicionarAcaoRapida = async (vId, mes, descricao) => {
  try {
    const d = new Date(); d.setMonth(d.getMonth() + 1); d.setDate(0); // Último dia do mês
    const prazoPadrao = isoDate(d);
    
    await sbSalvarPlanoAcao({
      filial_id: state.filiais[0]?.id, vendedor_id: vId, mes, descricao, prazo: prazoPadrao, status: 'pendente'
    });
    
    const dados = await sbCarregarTudo(true);
    aplicarDadosDoBanco(dados);
    
    // Atualiza só a lista na tela
    const diag = calcularDiagnosticoMoM(vId, mes);
    renderPlanoAcao(vId, mes, diag);
    toast('✓ Ação adicionada!');
  } catch (e) { toast('❌ ' + e.message); }
};

window._addAcaoManual = async (vId, mes) => {
  const texto = prompt('Descreva a ação a ser tomada:');
  if (!texto) return;
  const prazoStr = prompt('Qual o prazo? (AAAA-MM-DD)', isoDate(new Date()));
  if (!prazoStr) return;

  try {
    await sbSalvarPlanoAcao({
      filial_id: state.filiais[0]?.id, vendedor_id: vId, mes, descricao: texto, prazo: prazoStr, status: 'pendente'
    });
    const dados = await sbCarregarTudo(true);
    aplicarDadosDoBanco(dados);
    const diag = calcularDiagnosticoMoM(vId, mes);
    renderPlanoAcao(vId, mes, diag);
    toast('✓ Ação adicionada!');
  } catch (e) { toast('❌ ' + e.message); }
};

window._toggleAcao = async (id, checked) => {
  try {
    const novoStatus = checked ? 'concluido' : 'pendente';
    await sbTogglePlanoAcao(id, novoStatus);
    const acao = state.planosAcao.find(a => a.id === id);
    if (acao) acao.status = novoStatus;
    
    // Re-renderiza a lista
    const selVend = document.getElementById('ficha-vendedor-modal');
    // Hack simples para re-renderizar a ação visualmente sem recarregar tudo
    event.target.closest('.ficha-lista-item').style.opacity = checked ? '0.6' : '1';
    event.target.closest('.ficha-lista-item').querySelector('.nome').style.textDecoration = checked ? 'line-through' : 'none';
  } catch (e) { toast('❌ ' + e.message); }
};

window._deletarAcao = async (id) => {
  if (!confirm('Excluir esta ação?')) return;
  try {
    await sbDeletarPlanoAcao(id);
    state.planosAcao = state.planosAcao.filter(a => a.id !== id);
    
    const dados = await sbCarregarTudo(true);
    aplicarDadosDoBanco(dados);
    
    // Re-renderiza a Ficha toda para atualizar a lista
    const btnFechar = document.querySelector('#ficha-vendedor-modal .btn-sm');
    // Simples hack: recarrega a janela por baixo dos panos (ou podemos apenas chamar a função de render)
    // Vamos recarregar os dados da ficha:
    const vId = state.planosAcao[0]?.vendedorId || document.querySelector('.ficha-header h2').innerText; 
    // Melhor abordagem: achar o vendedor pelo id que está na ficha aberta. 
    // Como não passamos o ID, vamos apenas remover o elemento da DOM
    event.target.closest('.ficha-lista-item').remove();
    toast('✓ Ação excluída.');
  } catch (e) { toast('❌ ' + e.message); }
};

function renderGraficoFicha(vendedorId, mesRefStr) {
  const ctx = document.getElementById('chart-ficha-evolucao');
  if (!ctx || typeof Chart === 'undefined') return;
  if (chartFichaInstance) chartFichaInstance.destroy();

  const labels = [], dataFat = [];
  const [anoAtual, mesAtual] = mesRefStr.split('-').map(Number);
  const baseDate = new Date(anoAtual, mesAtual - 1, 1);

  for (let i = 5; i >= 0; i--) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth() - i, 1);
    const mA = d.getFullYear();
    const mM = String(d.getMonth() + 1).padStart(2, '0');
    labels.push(MESES_SHORT[d.getMonth()]);
    let f = 0;
    state.lancamentos.forEach(l => { if (l.vendedor === vendedorId && l.data.indexOf(mA + '-' + mM) === 0) f += (l.valor || 0); });
    dataFat.push(f);
  }

  chartFichaInstance = new Chart(ctx, {
    type: 'line',
    data: { labels, datasets: [{ data: dataFat, borderColor: '#0B0B0B', backgroundColor: 'rgba(11,11,11,0.05)', borderWidth: 2, pointRadius: 3, fill: true, tension: 0.3 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { display: true, grid: { display: false }, ticks: { font: { size: 9 } } }, y: { display: false, beginAtZero: true } } }
  });
}

function obterTelefoneCliente(nomeCliente) {
  const norm = normalizarNomeCliente(nomeCliente);
  const ligs = state.ligacoes.filter(l => normalizarNomeCliente(l.empresa) === norm && l.telefone);
  if (ligs.length > 0) {
    ligs.sort((a, b) => (b.data || '').localeCompare(a.data || ''));
    return ligs[0].telefone;
  }
  return null;
}