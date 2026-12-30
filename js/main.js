import { state, ui, session, carregar, salvar } from './state.js';
import { derivarHistorico } from './calc.js';
import { listarMesesComDados } from './calc_diagnostico.js'; // IMPORT ADICIONADO AQUI
import { fmtBRL, toast, isoDate, normalizarNomeCliente, copiarTexto, abrirWhatsApp } from './utils.js';
import { abrirWhatsAppCliente } from './whatsapp.js';
import { sbInit, sbLogin, sbLogout, sbSessaoAtual, sbCarregarPerfil, sbCarregarTudo, aplicarDadosDoBanco } from './supabase.js';

import { renderPainel, renderSemana, gerarRelatorioMatinal } from './views/painel.js';
import { renderAgenda } from './views/agenda.js'; 
import { renderEquipe } from './views/equipe.js';
import { renderClientes } from './views/clientes.js';
import { renderProdutos } from './views/produtos.js';
import { renderLigacoes, abrirModalLigacao } from './views/ligacoes.js';
import { setupConfig, renderConfig, renderTudo } from './views/config.js';
import { renderAnalise } from './views/analise.js';
import { abrirCliente360 } from './views/cliente360.js';
import { resolverModo } from './business-mode.js';

export function parseEscopo(str) {
  if (!str || str === 'ALL') return { tipo: 'all' };
  const p = str.split(':');
  return { tipo: p[0].toLowerCase(), id: p[1] };
}

export function escopoNome(escopoAtual) {
  const e = parseEscopo(escopoAtual);
  if (e.tipo === 'all') return 'Todas as filiais';
  if (e.tipo === 'filial') {
    const f = state.filiais.find(x => x.id === e.id);
    return f ? f.nome : '—';
  }
  const g = state.grupos.find(x => x.id === e.id);
  return g ? g.nome : '—';
}

function popularEscopoSelect() {
  const sel = document.getElementById('escopo-select');
  if (!sel) return;
  let opts = '<option value="ALL">🌐 Todas</option>';
  if (state.grupos && state.grupos.length > 0) {
    opts += '<optgroup label="Grupos">';
    state.grupos.forEach(g => {
      const fs = state.filiais.filter(f => f.grupoId === g.id && f.ativo);
      if (fs.length === 0) return;
      opts += '<option value="GRUPO:' + g.id + '">📁 ' + g.nome + ' (' + fs.length + ')</option>';
    });
    opts += '</optgroup>';
  }
  opts += '<optgroup label="Filiais">';
  if (state.filiais) {
    state.filiais.filter(f => f.ativo).forEach(f => {
      opts += '<option value="FILIAL:' + f.id + '">🏢 ' + f.nome + '</option>';
    });
  }
  opts += '</optgroup>';
  sel.innerHTML = opts;
  sel.value = ui.escopoAtual;
}

function popularModoVendedor() {
  const sel = document.getElementById('modo-vendedor');
  if (!sel) return;
  let opts = '<option value="">👁️ Modo: Filial</option>';
  if (state.vendedores) {
    const ctx = resolverModo(state.filiais,ui.escopoAtual,session.vendedor?.papel);
    const allowed = ctx.modo==='distribuidora'?new Set(ctx.filiais.map(f=>f.id)):null;
    state.vendedores.filter(v => v.ativo && (v.papel === 'vendedor' || v.papel === 'diretor') && (!allowed || allowed.has(v.filialId))).forEach(v => {
      opts += '<option value="' + v.id + '">👤 ' + v.nome + '</option>';
    });
  }
  sel.innerHTML = opts;
  sel.value = ui.modoVendedor;
}

window._popularEscopoSelect = popularEscopoSelect;
window._popularModoVendedor = popularModoVendedor;
window._abrirWhatsApp = abrirWhatsAppCliente;
window._abrirModalLigacao = abrirModalLigacao;
window._abrirCliente360 = abrirCliente360;
let contextoAtual = null;
let chaveFrame = null;
function legadoAtivo(){return !contextoAtual || ['legado','distribuidora'].includes(contextoAtual.modo);}
function mostrarAba(tab) {
  document.querySelectorAll('.sidebar-nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  document.querySelectorAll('.tab-content').forEach(t=>t.classList.toggle('active',t.id==='tab-'+tab));
}
function aplicarContexto(force=false){
  const ctx=resolverModo(state.filiais,ui.escopoAtual,session.vendedor?.papel);
  contextoAtual=ctx;
  if(ctx.modo==='legado')return true; // preserva o perfil e o fluxo pré-existentes
  const isLegacy=ctx.modo==='distribuidora';
  const buttons=document.querySelectorAll('.sidebar-nav button');
  buttons.forEach(b=>b.style.display=b.dataset.tab==='business'?(isLegacy?'none':'flex'):(isLegacy?'flex':'none'));
  const vendor=document.getElementById('modo-vendedor');
  if(vendor)vendor.style.display=isLegacy?'':'none';
  document.querySelectorAll('.topbar-actions').forEach(el=>el.style.display=isLegacy?'':'none');
  const f=document.getElementById('business-frame'),g=document.getElementById('business-group'),bn=document.getElementById('business-nav');
  if(isLegacy){
    if(chaveFrame!==null){f.removeAttribute('src');chaveFrame=null;}
    if(force||document.getElementById('tab-business')?.classList.contains('active'))mostrarAba('painel');
    return true;
  }
  mostrarAba('business');
  if(ctx.modo==='auto_center'){
    bn.textContent='Auto Center';
    g.style.display='none';f.style.display='block';
    const cn=ctx.filiais.map(x=>String(x.cnpj||'').replace(/\D/g,'')).filter(x=>x.length===14);
    const key=ui.escopoAtual+'|'+cn.join(',');
    if(chaveFrame!==key){f.src='autocenter.html?embedded=1&cnpjs='+encodeURIComponent(cn.join(','));chaveFrame=key;}
  }else{
    bn.textContent='Diretoria';f.style.display='none';g.style.display='block';
    if(chaveFrame!==null){f.removeAttribute('src');chaveFrame=null;}
    g.replaceChildren();
    const h=document.createElement('h2');h.textContent='Visão do grupo';g.append(h);
    const text=document.createElement('p');text.textContent='Selecione uma operação. O consolidado financeiro será disponibilizado após validar a cobertura das receitas. Pedidos e ordens de serviço não são somados.';text.style.cssText='margin:12px 0 20px;color:#64748b;max-width:700px';g.append(text);
    for(const x of ctx.filiais){
      const card=document.createElement('div');card.className='card-painel';card.style.cssText='display:flex;flex-direction:row;align-items:center;justify-content:space-between;gap:12px;padding:16px;margin-bottom:10px';
      const left=document.createElement('div'),nome=document.createElement('strong'),tipo=document.createElement('div');nome.textContent=x.nome;tipo.textContent=x.tipo==='auto_center'?'Auto Center':'Distribuidora';tipo.style.cssText='color:#64748b;font-size:12px;margin-top:4px';left.append(nome,tipo);
      const button=document.createElement('button');button.className='btn btn-primary';button.textContent='Abrir operação';button.onclick=()=>{const se=document.getElementById('escopo-select');se.value='FILIAL:'+x.id;se.dispatchEvent(new Event('change'));};
      card.append(left,button);g.append(card);
    }
  }
  return false;
}
window._renderTudo = ()=>{ if(aplicarContexto())renderTudo(); };
window._renderPainel = ()=>{ if(legadoAtivo())renderPainel(); };
window._renderAnalise = ()=>{ if(legadoAtivo())renderAnalise(); };

function mostrarLogin() {
  const tela = document.getElementById('tela-login');
  if (tela) tela.style.display = 'flex';
  const btn = document.getElementById('btn-login');
  const erroEl = document.getElementById('login-erro');

  async function tentarLogin() {
    const email = document.getElementById('login-email').value.trim();
    const senha = document.getElementById('login-senha').value;
    erroEl.style.display = 'none';
    if (!email || !senha) { erroEl.textContent = 'Preencha email e senha.'; erroEl.style.display = 'block'; return; }
    btn.disabled = true; btn.textContent = 'Entrando...';
    const r = await sbLogin(email, senha);
    if (r.erro) { erroEl.textContent = r.erro; erroEl.style.display = 'block'; btn.disabled = false; btn.textContent = 'Entrar'; return; }
    location.reload();
  }
  btn.onclick = tentarLogin;
  document.getElementById('login-senha').onkeypress = e => { if (e.key === 'Enter') tentarLogin(); };
}

function ajustarUIUsuario() {
  const papel = session.vendedor ? session.vendedor.papel : 'vendedor';
  const nomeEl = document.getElementById('user-nome');
  const papelEl = document.getElementById('user-papel');
  if (nomeEl) nomeEl.textContent = session.vendedor ? session.vendedor.nome : '—';
  if (papelEl) papelEl.textContent = papel === 'diretor' ? 'Diretor' : 'Vendedor';
  const btnLogout = document.getElementById('btn-logout');
  if (btnLogout) {
    btnLogout.onclick = async () => { if (!confirm('Sair da conta?')) return; await sbLogout(); location.reload(); };
  }
  if (papel !== 'diretor' && session.vendedor) {
    ui.modoVendedor = session.vendedor.id;
    document.querySelectorAll('.sidebar-nav button').forEach(b => {
      if (['analise', 'config', 'equipe'].includes(b.dataset.tab)) b.style.display = 'none';
    });
    const sm = document.getElementById('modo-vendedor'); if (sm) sm.style.display = 'none';
    const se = document.getElementById('escopo-select'); if (se) se.style.display = 'none';
  }
}

function setupTabs() {
  const sidebar = document.getElementById('sidebar');
  const mobileBtn = document.getElementById('mobile-menu-btn');
  const overlay = document.getElementById('sidebar-overlay');

  if (mobileBtn) {
    mobileBtn.onclick = () => {
      sidebar.classList.add('open');
      if (overlay) overlay.classList.add('show');
    };
  }

  // Fecha o menu ao clicar na cortina escura
  if (overlay) {
    overlay.onclick = () => {
      sidebar.classList.remove('open');
      overlay.classList.remove('show');
    };
  }
  
  document.querySelectorAll('.sidebar-nav button').forEach(b => {
    b.onclick = () => {
      // FECHA O MENU SEMPRE
      sidebar.classList.remove('open');
      if (overlay) overlay.classList.remove('show');

      document.querySelectorAll('.sidebar-nav button').forEach(x => x.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      const t = document.getElementById('tab-' + b.dataset.tab);
      if (t) t.classList.add('active');
      
      if (b.dataset.tab === 'agenda') setTimeout(() => { try { renderAgenda(); } catch (e) { console.error(e); } }, 50); 
      if (b.dataset.tab === 'equipe') setTimeout(() => { try { renderEquipe(); } catch (e) { console.error(e); } }, 50);
      if (b.dataset.tab === 'clientes') setTimeout(() => { try { renderClientes(); } catch (e) { console.error(e); } }, 50);
      if (b.dataset.tab === 'produtos') setTimeout(() => { try { renderProdutos(); } catch (e) { console.error(e); } }, 50);
      if (b.dataset.tab === 'ligacoes') setTimeout(() => { try { renderLigacoes(); } catch (e) { console.error(e); } }, 50);
      if (b.dataset.tab === 'config') setTimeout(() => { try { renderConfig(); } catch (e) { console.error(e); } }, 50);
      if (b.dataset.tab === 'analise') setTimeout(() => { try { renderAnalise(); } catch (e) { console.error(e); } }, 50);
    };
  });
}

function setupFiltros() {
  const agendaBusca = document.getElementById('agenda-busca'); if (agendaBusca) agendaBusca.oninput = () => renderAgenda();
  const agendaTipo = document.getElementById('agenda-filtro-tipo'); if (agendaTipo) agendaTipo.onchange = () => renderAgenda();
  const agendaVend = document.getElementById('agenda-filtro-vendedor'); if (agendaVend) agendaVend.onchange = () => renderAgenda();
  
  const cliBusca = document.getElementById('filtro-cliente-busca'); if (cliBusca) cliBusca.oninput = () => renderClientes();
  const cliVend = document.getElementById('filtro-cliente-vend'); if (cliVend) cliVend.onchange = () => renderClientes();
  const cliCidade = document.getElementById('filtro-cliente-cidade'); if (cliCidade) cliCidade.onchange = () => renderClientes();
  const cliStatus = document.getElementById('filtro-cliente-status'); if (cliStatus) cliStatus.onchange = () => renderClientes();

  const prodBusca = document.getElementById('filtro-produto-busca'); if (prodBusca) prodBusca.oninput = () => renderProdutos();
  const prodCurva = document.getElementById('filtro-produto-curva'); if (prodCurva) prodCurva.onchange = () => renderProdutos();
  const prodFab = document.getElementById('filtro-produto-fabricante'); if (prodFab) prodFab.onchange = () => renderProdutos();

  const ligBusca = document.getElementById('filtro-lig-busca'); if (ligBusca) ligBusca.oninput = () => renderLigacoes();
  const ligVend = document.getElementById('filtro-lig-vendedor'); if (ligVend) ligVend.onchange = () => renderLigacoes();
  const ligCidade = document.getElementById('filtro-lig-cidade'); if (ligCidade) ligCidade.onchange = () => renderLigacoes();
  const ligStatus = document.getElementById('filtro-lig-status'); if (ligStatus) ligStatus.onchange = () => renderLigacoes();

  const analiseVend = document.getElementById('analise-filtro-vendedor'); if (analiseVend) analiseVend.onchange = () => renderAnalise();
  const analisePeriodo = document.getElementById('analise-periodo'); if (analisePeriodo) analisePeriodo.onchange = () => renderAnalise();
}

function setupBotoes() {
  const helpBtn = document.getElementById('help-btn'); if (helpBtn) helpBtn.onclick = () => document.getElementById('help-modal').classList.add('show');
  const helpClose = document.getElementById('help-close'); if (helpClose) helpClose.onclick = () => document.getElementById('help-modal').classList.remove('show');
  
  const escopo = document.getElementById('escopo-select'); 
  if (escopo) escopo.onchange = e => { ui.escopoAtual = e.target.value; if(session.vendedor?.papel==='diretor'){ui.modoVendedor='';popularModoVendedor();} if(aplicarContexto(true)){renderClientes();renderPainel();renderAgenda();} };
  
  const mv = document.getElementById('modo-vendedor'); 
  if (mv) mv.onchange = e => { ui.modoVendedor = e.target.value; renderClientes(); renderPainel(); renderAgenda(); };
  
  const painelMesSel = document.getElementById('painel-mes-select'); 
  if (painelMesSel) {
    const meses = listarMesesComDados();
    painelMesSel.innerHTML = meses.map(m => {
      const [ano, mes] = m.split('-');
      const nomes = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
      return `<option value="${m}">${nomes[parseInt(mes)-1]} / ${ano}</option>`;
    }).join('');
    
    if (!ui.mesPainelSelecionado) {
      const hj = new Date();
      ui.mesPainelSelecionado = hj.getFullYear() + '-' + String(hj.getMonth() + 1).padStart(2, '0');
    }
    painelMesSel.value = ui.mesPainelSelecionado;

    painelMesSel.onchange = e => { 
      ui.mesPainelSelecionado = e.target.value; 
      renderPainel(); 
    };
  }

  const btnMes = document.getElementById('btn-filtro-mes');
  const btnPeriodo = document.getElementById('btn-filtro-periodo');
  if (btnMes && btnPeriodo) {
    btnMes.onclick = () => { ui.cockpitModo = 'mes'; renderPainel(); };
    btnPeriodo.onclick = () => { ui.cockpitModo = 'periodo'; renderPainel(); };
  }

  const dtIni = document.getElementById('painel-data-ini');
  const dtFim = document.getElementById('painel-data-fim');
  if (dtIni) dtIni.onchange = e => { ui.cockpitDataIni = e.target.value; renderPainel(); };
  if (dtFim) dtFim.onchange = e => { ui.cockpitDataFim = e.target.value; renderPainel(); };

  const btnNovaLigTopo = document.getElementById('btn-nova-ligacao-topo'); 
  if (btnNovaLigTopo) btnNovaLigTopo.onclick = () => { if (window._abrirModalLigacao) window._abrirModalLigacao(); };
  
  const btnNovaLigAgenda = document.getElementById('btn-nova-ligacao-agenda'); 
  if (btnNovaLigAgenda) btnNovaLigAgenda.onclick = () => { if (window._abrirModalLigacao) window._abrirModalLigacao(); };

  const btnRelatorio = document.getElementById('btn-relatorio-matinal');
  if (btnRelatorio) btnRelatorio.onclick = () => gerarRelatorioMatinal();

  const sp = document.getElementById('sem-prev');
  if (sp) sp.onclick = () => { ui.semanaRef.setDate(ui.semanaRef.getDate() - 7); renderSemana(); };

  const sn = document.getElementById('sem-next');
  if (sn) sn.onclick = () => { ui.semanaRef.setDate(ui.semanaRef.getDate() + 7); renderSemana(); };

  document.querySelectorAll('#sem-tabs button').forEach(b => {
    b.onclick = () => {
      ui.diaSemanaMobile = parseInt(b.dataset.dia, 10);
      renderSemana();
    };
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    carregar();
    if (!sbInit()) { document.getElementById('tela-login').style.display = 'flex'; document.getElementById('login-erro').textContent = 'Falha ao inicializar Supabase.'; return; }
    const sess = await sbSessaoAtual();
    if (!sess) { mostrarLogin(); return; }
    const perfilOk = await sbCarregarPerfil();
    if (!perfilOk) { document.getElementById('tela-login').style.display = 'flex'; document.getElementById('login-erro').textContent = 'Usuário sem vínculo na tabela vendedores.'; return; }
    
    toast('⏳ Carregando...');
    const dadosBase = await sbCarregarTudo(true).catch(e => { console.error(e); return null; });
    
    if (dadosBase) {
      aplicarDadosDoBanco(dadosBase);
      derivarHistorico();
      ajustarUIUsuario();
      popularEscopoSelect();
      popularModoVendedor();
      setupTabs();
      setupFiltros();
      setupBotoes();
      setupConfig();
      if(aplicarContexto(true))renderPainel();
      toast('✓ Pronto');
      injetarToggleAdmin();
    }

    setTimeout(async () => {
      try {
        const dadosCompletos = await sbCarregarTudo(false);
        aplicarDadosDoBanco(dadosCompletos);
        if (window._renderTudo) window._renderTudo();
      } catch (e) {
        console.error('Erro no carregamento lazy:', e);
      }
    }, 1000);

  } catch (e) {
    console.error('[Alta Fix] Erro fatal:', e);
    alert('Erro ao carregar a tela: ' + e.message);
  }
});
function injetarToggleAdmin() {
  const html = `<label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--af-t2);cursor:pointer;user-select:none;padding:4px 10px;white-space:nowrap;">
    <input type="checkbox" style="cursor:pointer;accent-color:#0B0B0B;" data-toggle-admin>
    <span>Incluir admins</span>
  </label>`;

  const alvos = [];
  const btnMes = document.getElementById('btn-filtro-mes');
  if (btnMes && btnMes.parentElement) alvos.push(btnMes.parentElement);

  const selYoy = document.getElementById('analise-periodo');
  if (selYoy && selYoy.parentElement) alvos.push(selYoy.parentElement);

  const selMom = document.getElementById('mom-mes');
  if (selMom && selMom.parentElement) alvos.push(selMom.parentElement);

  alvos.forEach(el => {
    if (el.querySelector('[data-toggle-admin]')) return;
    el.insertAdjacentHTML('beforeend', html);
  });

  document.querySelectorAll('[data-toggle-admin]').forEach(cb => {
    cb.checked = !!ui.incluirAdministrativos;
    cb.onchange = () => {
      ui.incluirAdministrativos = cb.checked;
      document.querySelectorAll('[data-toggle-admin]').forEach(x => x.checked = cb.checked);
      if (window._renderPainel) window._renderPainel();
      if (window._renderAnalise) window._renderAnalise();
    };
  });
}