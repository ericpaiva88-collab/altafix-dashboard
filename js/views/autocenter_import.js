// ============================================================
// views/autocenter_import.js — Importação 351 + 324 (Auto Center)
// ============================================================

import { state, ui, session } from '../state.js';
import { toast, escapeHtml, normalizarNomeCliente } from '../utils.js';
import { sbCarregarTudo, aplicarDadosDoBanco } from '../supabase.js';

const MODAL_ID = 'modal-import-autocenter';

// ------------------------------------------------------------
// Abertura do modal
// ------------------------------------------------------------
export function abrirModalImportacaoAutoCenter() {
  const tops = (state.filiais || []).filter(f => f.tipo === 'auto_center' && f.ativo);
  if (tops.length === 0) {
    toast('⚠ Nenhuma filial do Auto Center cadastrada. Rode o SQL da Fase 1.');
    return;
  }

  let modal = document.getElementById(MODAL_ID);
  if (!modal) {
    modal = document.createElement('div');
    modal.id = MODAL_ID;
    modal.className = 'modal';
    modal.innerHTML = '<div class="modal-content" style="max-width:640px; padding:28px;"></div>';
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target.id === MODAL_ID) modal.classList.remove('show'); });
  }

  const mc = modal.querySelector('.modal-content');
  const opts = tops.map(f => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.nome)}</option>`).join('');

  mc.innerHTML = `
    <h2 style="font-size:18px; margin-bottom:8px;">📥 Importar Auto Center (351 + 324)</h2>
    <p style="color:#64748b; font-size:13px; margin-bottom:16px; line-height:1.4;">
      Suba os dois relatórios do MaxData: <strong>351 (Comissão de Serviços)</strong> e <strong>324 (Comissões de Vendedores)</strong>.
      Informe a filial do Auto Center. Os dados de vendas do período coberto pelos arquivos serão substituídos.
    </p>

    <div style="margin-bottom:14px;">
      <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px; color:#334155;">
        Filial do Auto Center <span style="color:#dc2626;">*</span>
      </label>
      <select id="ac-filial-select" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px; font-size:13px;">
        ${opts}
      </select>
    </div>

    <div style="margin-bottom:14px;">
      <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px; color:#334155;">
        351 — Comissão de Serviços <span style="color:#dc2626;">*</span>
      </label>
      <input type="file" id="ac-file-351" accept=".xlsx,.xls" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;">
    </div>

    <div style="margin-bottom:14px;">
      <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px; color:#334155;">
        324 — Comissões de Vendedores <span style="color:#dc2626;">*</span>
      </label>
      <input type="file" id="ac-file-324" accept=".xlsx,.xls" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;">
    </div>

    <div id="ac-status" style="font-size:12px; color:#64748b; min-height:22px; margin-bottom:16px;"></div>

    <div style="display:flex; justify-content:flex-end; gap:8px; border-top:1px solid #eee; padding-top:16px;">
      <button class="btn" id="ac-cancelar">Cancelar</button>
      <button class="btn btn-primary" id="ac-importar">📥 Importar</button>
    </div>
  `;

  modal.classList.add('show');
  document.getElementById('ac-cancelar').onclick = () => modal.classList.remove('show');
  document.getElementById('ac-importar').onclick = () => _executarImportacao(modal);
}

// ------------------------------------------------------------
// Injeta botão na aba Configurações (só aparece se houver filial auto_center)
// ------------------------------------------------------------
export function injetarBotaoAutoCenter() {
  const container = document.getElementById('tab-config');
  if (!container) return;
  if (container.querySelector('#btn-import-autocenter')) return;

  const tops = (state.filiais || []).filter(f => f.tipo === 'auto_center' && f.ativo);
  if (tops.length === 0) return;

  const box = document.createElement('div');
  box.id = 'ac-import-box';
  box.style.cssText = 'margin: 20px 0; padding: 16px; background: #FEF3C7; border: 1px solid #FCD34D; border-radius: 8px;';
  box.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
      <div>
        <h4 style="margin:0 0 4px; font-size:14px;">🏭 Auto Center</h4>
        <p style="margin:0; font-size:12px; color:#92400E;">Importação dos relatórios 351 (Serviços) e 324 (Produtos) do MaxData.</p>
      </div>
      <button class="btn btn-primary" id="btn-import-autocenter">📥 Importar 351 + 324</button>
    </div>
  `;
  container.insertBefore(box, container.firstChild);

  document.getElementById('btn-import-autocenter').onclick = abrirModalImportacaoAutoCenter;
}

// ------------------------------------------------------------
// Helpers de parsing
// ------------------------------------------------------------
async function lerArquivoXLSX(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
}

function extrairPeriodoDoArquivo(rows) {
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const line = (rows[i] || []).map(c => String(c || '')).join(' ');
    const m = /(\d{2})\/(\d{2})\/(\d{4})\s+a\s+(\d{2})\/(\d{2})\/(\d{4})/.exec(line);
    if (m) return { ini: `${m[3]}-${m[2]}-${m[1]}`, fim: `${m[6]}-${m[5]}-${m[4]}` };
  }
  return null;
}

function extrairData(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') {
    try {
      const d = XLSX.SSF.parse_date_code(v);
      if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
    } catch (e) { return null; }
  }
  const s = String(v).trim();
  const m1 = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (m1) return `${m1[3]}-${m1[2]}-${m1[1]}`;
  const m2 = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m2) return m2[0].slice(0, 10);
  return null;
}

function numBR(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  return parseFloat(String(v).replace(/\./g, '').replace(',', '.')) || 0;
}

function extrairPessoa(colA, colB, colC) {
  const a = String(colA || '').trim();
  const m = /^[a-zç]+[:\s]+(\d+)\s+(.+)$/i.exec(a);
  if (m) return { codigo: m[1], nomeStr: m[2].trim() };
  if (colB && String(colB).trim()) {
    return { codigo: String(colB).trim(), nomeStr: String(colC || '').trim() };
  }
  return null;
}

function separarNomeFuncao(nomeStr) {
  const m = /^(.+?)\s*\((.+?)\)\s*$/.exec(nomeStr || '');
  if (m) return { nome: m[1].trim(), funcao: m[2].trim() };
  return { nome: (nomeStr || '').trim(), funcao: '' };
}

// ------------------------------------------------------------
// Parse 351 (Comissão de Serviços)
// ------------------------------------------------------------
function parse351(rows) {
  let headerRow = -1;
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const joined = (rows[i] || []).map(c => String(c || '').trim().toLowerCase()).join('|');
    if (joined.includes('abertura') && joined.includes('fechamento') &&
        (joined.includes('núm. os') || joined.includes('num. os') || joined.includes('núm.os'))) {
      headerRow = i; break;
    }
  }
  if (headerRow < 0) throw new Error('Cabeçalho da 351 não encontrado (Abertura / Fechamento / Núm. OS.).');

  const headers = (rows[headerRow] || []).map(c => String(c || '').trim().toLowerCase());
  const idx = (name) => headers.findIndex(h => h === name);
  const idxStarts = (prefix) => headers.findIndex(h => h.startsWith(prefix));

  const idxAbertura = idx('abertura');
  const idxFechamento = idx('fechamento');
  const idxOS = idxStarts('núm. os') >= 0 ? idxStarts('núm. os') : idxStarts('num. os');
  const idxCliente = idx('cliente');
  const idxModelo = idx('modelo');
  const idxPlaca = idx('placa');
  const idxServico = idxStarts('servi');
  const idxQtd = idxStarts('qtd');
  const idxVlrUn = idxStarts('vlr.un');
  const idxVlrTotal = idxStarts('vlr.total');
  const idxVlrCom = idxStarts('vlr.com');

  if (idxAbertura < 0 || idxFechamento < 0 || idxOS < 0 || idxCliente < 0 || idxServico < 0) {
    throw new Error('Colunas essenciais da 351 não encontradas.');
  }

  const linhas = [];
  let tecnicoAtual = null;

  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;

    const colA = String(r[0] || '').trim();
    const lowA = colA.toLowerCase();

    if (lowA.startsWith('técnico') || lowA.startsWith('tecnico')) {
      const p = extrairPessoa(colA, r[1], r[2]);
      if (p) {
        const nf = separarNomeFuncao(p.nomeStr);
        tecnicoAtual = { codigo: p.codigo, nome: nf.nome, funcao: nf.funcao };
      }
      continue;
    }

    if (lowA.startsWith('total')) continue;
    if (lowA.includes('pág.') || lowA.includes('maxdata')) continue;
    if (lowA === 'abertura') continue;

    const abert = extrairData(r[idxAbertura]);
    if (!abert) continue;
    if (!tecnicoAtual) continue;

    const fech = extrairData(r[idxFechamento]) || abert;
    const osNum = String(r[idxOS] || '').trim();
    const cliente = String(r[idxCliente] || '').trim();
    if (!osNum || !cliente) continue;

    const servStr = String(r[idxServico] || '').trim();
    const mServ = /^(\d{2})\.\s*(.+)$/.exec(servStr);
    if (!mServ) continue;
    const codServ = 'SRV-' + mServ[1];
    const descServ = mServ[2].trim();

    linhas.push({
      abertura: abert,
      fechamento: fech,
      osNum,
      cliente,
      modelo: String(r[idxModelo] || '').trim() || null,
      placa: String(r[idxPlaca] || '').trim() || null,
      codServ,
      descServ,
      qtd: numBR(r[idxQtd]),
      vlrTotal: numBR(r[idxVlrTotal]),
      vlrCom: idxVlrCom >= 0 ? numBR(r[idxVlrCom]) : 0,
      tecnico: tecnicoAtual
    });
  }

  return linhas;
}

// ------------------------------------------------------------
// Parse 324 (Comissões de Vendedores — Detalhado)
// ------------------------------------------------------------
function parse324(rows) {
  let headerRow = -1;
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const joined = (rows[i] || []).map(c => String(c || '').trim().toLowerCase()).join('|');
    if (joined.includes('cliente') && joined.includes('venda') &&
        joined.includes('produto') && (joined.includes('vlr. total') || joined.includes('vlr.total'))) {
      headerRow = i; break;
    }
  }
  if (headerRow < 0) throw new Error('Cabeçalho da 324 não encontrado (Cliente / Venda / Produto / Vlr. Total).');

  const headers = (rows[headerRow] || []).map(c => String(c || '').trim().toLowerCase());
  const findStarts = (prefix) => headers.findIndex(h => h.startsWith(prefix));
  const idxExact = (name) => headers.findIndex(h => h === name);

  const idxCliente = idxExact('cliente');
  const idxVenda = idxExact('venda');
  const idxProduto = idxExact('produto');
  const idxDesc = idxProduto >= 0 ? idxProduto + 1 : -1;
  const idxQtde = findStarts('qtde') >= 0 ? findStarts('qtde') : findStarts('qtd');
  const idxVlrTotal = findStarts('vlr. total') >= 0 ? findStarts('vlr. total') : findStarts('vlr.total');
  const idxDescPct = findStarts('desc.');
  const idxVlrDesc = findStarts('vlr. desc');
  const idxTotalComDesc = findStarts('total c/desc');
  const idxVlrCom = findStarts('v. comiss');
  const idxOperacao = findStarts('operaç') >= 0 ? findStarts('operaç') : findStarts('operacao');

  if (idxCliente < 0 || idxVenda < 0 || idxProduto < 0) {
    throw new Error('Colunas essenciais da 324 não encontradas.');
  }

  const linhas = [];
  let vendedorAtual = null;

  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;

    const colA = String(r[0] || '').trim();
    const lowA = colA.toLowerCase();

    if (lowA.startsWith('vendedor')) {
      const p = extrairPessoa(colA, r[1], r[2]);
      if (p) {
        const nf = separarNomeFuncao(p.nomeStr);
        vendedorAtual = { codigo: p.codigo, nome: nf.nome, funcao: nf.funcao };
      }
      continue;
    }

    if (lowA.startsWith('total venda')) continue;
    if (lowA.includes('pág.') || lowA.includes('maxdata')) continue;
    if (lowA === 'cliente') continue;

    if (!vendedorAtual) continue;

    const cliente = String(r[idxCliente] || '').trim();
    const venda = String(r[idxVenda] || '').trim();
    const codigoProd = String(r[idxProduto] || '').trim();
    const descProd = idxDesc >= 0 ? String(r[idxDesc] || '').trim() : '';
    if (!cliente || !venda) continue;

    linhas.push({
      cliente,
      venda,
      codigoProd,
      descProd,
      qtd: numBR(r[idxQtde]),
      vlrTotal: numBR(r[idxVlrTotal]),
      descPct: idxDescPct >= 0 ? numBR(r[idxDescPct]) : 0,
      vlrDesc: idxVlrDesc >= 0 ? numBR(r[idxVlrDesc]) : 0,
      totalComDesc: idxTotalComDesc >= 0 ? numBR(r[idxTotalComDesc]) : numBR(r[idxVlrTotal]),
      vlrCom: idxVlrCom >= 0 ? numBR(r[idxVlrCom]) : 0,
      operacao: idxOperacao >= 0 ? String(r[idxOperacao] || '').trim() : '',
      vendedor: vendedorAtual
    });
  }

  return linhas;
}

// ------------------------------------------------------------
// Garantir vendedores / técnicos existirem
// ------------------------------------------------------------
async function garantirVendedores(linhas351, linhas324, filialId) {
  const pessoas = new Map();
  // Vendedores primeiro: quem vende e executa fica com o papel de vendedor
  linhas324.forEach(l => {
    const v = l.vendedor;
    if (v && v.codigo && !pessoas.has(v.codigo)) {
      pessoas.set(v.codigo, { nome: v.nome, papel: 'vendedor' });
    }
  });
  linhas351.forEach(l => {
    const t = l.tecnico;
    if (t && t.codigo && !pessoas.has(t.codigo)) {
      pessoas.set(t.codigo, { nome: t.nome, papel: 'tecnico' });
    }
  });
  const { data: existentes } = await session.sb
    .from('vendedores')
    .select('id, codigo_externo, nome, ativo')
    .eq('filial_id', filialId);

  const mapa = {};
  (existentes || []).forEach(v => {
    if (v.codigo_externo) mapa[v.codigo_externo] = v.id;
  });

  const porNome = {};
  (existentes || []).forEach(v => {
    if (v.ativo) porNome[normalizarNomeCliente(v.nome)] = v.id;
  });

  const paraInserir = [];
  const repetidos = []; // mesmo nome com outro código
  const nomesNovos = new Set();
  for (const [codigo, info] of pessoas.entries()) {
    const nome = normalizarNomeCliente(info.nome);
    // Cadastro ativo com o mesmo código tem prioridade
    const atual = (existentes || []).find(v => v.codigo_externo === codigo && v.ativo);
    if (atual) continue;
    if (porNome[nome]) { mapa[codigo] = porNome[nome]; continue; }
    if (mapa[codigo]) continue;
    if (nomesNovos.has(nome)) { repetidos.push({ codigo, nome }); continue; }
    nomesNovos.add(nome);
    paraInserir.push({
      nome: info.nome,
      filial_id: filialId,
      papel: info.papel,
      ativo: true,
      codigo_externo: codigo,
      meta: 0,
      meta_ticket: 0
    });
  }

  if (paraInserir.length > 0) {
    const ins = await session.sb.from('vendedores').insert(paraInserir);
    if (ins.error) throw new Error('Erro ao criar vendedores: ' + ins.error.message);
    const { data: novos } = await session.sb
      .from('vendedores')
      .select('id, codigo_externo, nome')
      .eq('filial_id', filialId);
    (novos || []).forEach(v => {
      if (v.codigo_externo && !mapa[v.codigo_externo]) mapa[v.codigo_externo] = v.id;
      if (!porNome[normalizarNomeCliente(v.nome)]) porNome[normalizarNomeCliente(v.nome)] = v.id;
    });
  }
  repetidos.forEach(r => { mapa[r.codigo] = porNome[r.nome]; });

  return mapa;
}

// ------------------------------------------------------------
// Garantir clientes existirem
// ------------------------------------------------------------
async function garantirClientes(linhas351, linhas324, filialId) {
  const nomes = new Set();
  linhas351.forEach(l => nomes.add(l.cliente));
  linhas324.forEach(l => nomes.add(l.cliente));

  const { data: existentes } = await session.sb
    .from('clientes')
    .select('id, nome')
    .eq('filial_id', filialId);

  const existentesByNorm = {};
  (existentes || []).forEach(c => {
    existentesByNorm[normalizarNomeCliente(c.nome)] = c;
  });

  const paraInserir = [];
  for (const nome of nomes) {
    const norm = normalizarNomeCliente(nome);
    if (existentesByNorm[norm]) continue;
    if (norm === 'CONSUMIDOR') continue;
    paraInserir.push({
      filial_id: filialId,
      nome: nome,
      codigo: null,
      is_consumidor: false,
      valor_total: 0,
      num_compras: 0,
      intervalo_medio: 30,
      valor_medio_mensal: 0
    });
  }

  if (paraInserir.length > 0) {
    const ins = await session.sb.from('clientes').insert(paraInserir);
    if (ins.error) console.warn('[AutoCenter Import] Erro ao criar clientes:', ins.error);
  }
}

// ------------------------------------------------------------
// Garantir serviços (SRV-XX) existirem em produtos_cadastro
// ------------------------------------------------------------
async function garantirServicos(linhas351) {
  const porCodigo = {};
  linhas351.forEach(l => {
    if (!porCodigo[l.codServ]) porCodigo[l.codServ] = l.descServ;
  });
  const codigos = Object.keys(porCodigo);
  if (codigos.length === 0) return;

  const { data: existentes } = await session.sb
    .from('produtos_cadastro')
    .select('codigo_interno')
    .in('codigo_interno', codigos);

  const existSet = new Set((existentes || []).map(p => p.codigo_interno));
  const novos = [];
  codigos.forEach(cod => {
    if (existSet.has(cod)) return;
    novos.push({
      codigo_interno: cod,
      descricao: porCodigo[cod],
      grupo: 'SERVIÇOS',
      tipo: 'servico',
      ativo: true
    });
  });

  if (novos.length > 0) {
    const r = await session.sb.from('produtos_cadastro').upsert(novos, { onConflict: 'codigo_interno' });
    if (r.error) console.warn('[AutoCenter Import] Erro ao criar serviços:', r.error);
  }
}

// ------------------------------------------------------------
// Classificação de produto (peca / pneu / servico)
// ------------------------------------------------------------
async function classificarProdutos(linhas324) {
  const codigos = new Set();
  linhas324.forEach(l => { if (l.codigoProd) codigos.add(l.codigoProd); });

  const mapa = {};
  if (codigos.size > 0) {
    const arr = [...codigos];
    for (let i = 0; i < arr.length; i += 500) {
      const lote = arr.slice(i, i + 500);
      const { data } = await session.sb
        .from('produtos_cadastro')
        .select('codigo_interno, descricao, grupo')
        .in('codigo_interno', lote);
      (data || []).forEach(p => { mapa[p.codigo_interno] = p; });
    }
  }

  linhas324.forEach(l => {
    const meta = mapa[l.codigoProd];
    const descFonte = (meta && meta.descricao) || l.descProd || '';
    const grupoUp = ((meta && meta.grupo) || '').toUpperCase();
    const descUp = descFonte.toUpperCase();
    let tipo = 'peca';
    if (grupoUp.indexOf('PNEU') >= 0 || descUp.indexOf('PNEU ') === 0) tipo = 'pneu';
    l.tipoReceita = tipo;
  });
}

// ------------------------------------------------------------
// Execução da importação
// ------------------------------------------------------------
async function _executarImportacao(modal) {
  const file351 = document.getElementById('ac-file-351')?.files?.[0];
  const file324 = document.getElementById('ac-file-324')?.files?.[0];
  const filialId = document.getElementById('ac-filial-select')?.value;
  const statusEl = document.getElementById('ac-status');
  const btn = document.getElementById('ac-importar');

  if (!file351 || !file324 || !filialId) {
    statusEl.textContent = '⚠ Selecione a filial e os dois arquivos (351 e 324).';
    statusEl.style.color = '#dc2626';
    return;
  }
  if (typeof XLSX === 'undefined') {
    statusEl.textContent = '❌ SheetJS (XLSX) não carregado.';
    statusEl.style.color = '#dc2626';
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Importando...';
  statusEl.textContent = 'Lendo arquivos...';
  statusEl.style.color = '#64748b';

  try {
    const rows351 = await lerArquivoXLSX(file351);
    const rows324 = await lerArquivoXLSX(file324);

    const per351 = extrairPeriodoDoArquivo(rows351);
    const per324 = extrairPeriodoDoArquivo(rows324);
    if (!per351 || !per324) throw new Error('Não foi possível extrair o período do cabeçalho dos arquivos.');

    statusEl.textContent = 'Processando 351 (serviços)...';
    const linhas351 = parse351(rows351);
    if (linhas351.length === 0) throw new Error('Nenhuma linha extraída do 351.');

    statusEl.textContent = 'Processando 324 (produtos)...';
    const linhas324 = parse324(rows324);
    if (linhas324.length === 0) throw new Error('Nenhuma linha extraída do 324.');

    statusEl.textContent = 'Classificando produtos (peça/pneu)...';
    await classificarProdutos(linhas324);

    // Mapa de OS → dados (do 351)
    const osMap = {};
    linhas351.forEach(l => {
      if (!osMap[l.osNum]) {
        osMap[l.osNum] = {
          abertura: l.abertura,
          fechamento: l.fechamento,
          modelo: l.modelo,
          placa: l.placa
        };
      }
    });

    // O 324 não traz a data da venda. Para vendas sem OS no 351, usa a data de
    // abertura da OS com número mais próximo (a numeração é sequencial).
    const osOrdenadas = Object.keys(osMap)
      .map(n => ({ n: Number(n), data: osMap[n].abertura }))
      .filter(o => o.n && o.data)
      .sort((a, b) => a.n - b.n);
    const dataEstimada = (venda) => {
      const n = Number(venda);
      if (!n || osOrdenadas.length === 0) return null;
      let perto = osOrdenadas[0];
      for (const o of osOrdenadas) {
        if (Math.abs(o.n - n) < Math.abs(perto.n - n)) perto = o;
      }
      if (perto.data < per324.ini) return per324.ini;
      if (perto.data > per324.fim) return per324.fim;
      return perto.data;
    };

    statusEl.textContent = 'Criando vendedores/técnicos...';
    const vendMap = await garantirVendedores(linhas351, linhas324, filialId);

    statusEl.textContent = 'Criando clientes...';
    await garantirClientes(linhas351, linhas324, filialId);

    statusEl.textContent = 'Garantindo serviços SRV...';
    await garantirServicos(linhas351);

    // Montar payload vendas_itens
    const payload = [];

    linhas351.forEach(l => {
      const vendId = vendMap[l.tecnico.codigo];
      if (!vendId) return;
      payload.push({
        filial_id: filialId,
        periodo_ini: l.fechamento,
        periodo_fim: l.fechamento,
        cliente_norm: normalizarNomeCliente(l.cliente),
        produto_codigo: l.codServ,
        vendedor_id: vendId,
        produto_descricao: l.descServ,
        valor: l.vlrTotal,
        qtd: l.qtd,
        os_numero: l.osNum,
        os_abertura: l.abertura,
        os_fechamento: l.fechamento,
        veiculo_modelo: l.modelo,
        veiculo_placa: l.placa,
        tipo_receita: 'servico',
        fonte_relatorio: '351',
        comissao_valor: l.vlrCom,
        desconto_pct: null,
        desconto_valor: null,
        operacao: null
      });
    });

    linhas324.forEach(l => {
      const vendId = vendMap[l.vendedor.codigo];
      if (!vendId) return;
      const osInfo = osMap[l.venda];
      const estimada = osInfo ? null : dataEstimada(l.venda);
      const perIni = osInfo ? osInfo.abertura : (estimada || per324.ini);
      const perFim = osInfo ? osInfo.fechamento : (estimada || per324.fim);
      payload.push({
        filial_id: filialId,
        periodo_ini: perIni,
        periodo_fim: perFim,
        cliente_norm: normalizarNomeCliente(l.cliente),
        produto_codigo: l.codigoProd,
        vendedor_id: vendId,
        produto_descricao: l.descProd,
        valor: l.totalComDesc,
        qtd: l.qtd,
        os_numero: l.venda,
        os_abertura: osInfo ? osInfo.abertura : null,
        os_fechamento: osInfo ? osInfo.fechamento : null,
        veiculo_modelo: osInfo ? osInfo.modelo : null,
        veiculo_placa: osInfo ? osInfo.placa : null,
        tipo_receita: l.tipoReceita || 'peca',
        fonte_relatorio: '324',
        comissao_valor: l.vlrCom,
        desconto_pct: l.descPct,
        desconto_valor: l.vlrDesc,
        operacao: l.operacao || null
      });
    });

    if (payload.length === 0) throw new Error('Nenhuma linha pôde ser montada (vendedor/técnico não encontrado?).');

    // Período de substituição: união dos dois arquivos
    const minIni = per351.ini < per324.ini ? per351.ini : per324.ini;
    const maxFim = per351.fim > per324.fim ? per351.fim : per324.fim;

    statusEl.textContent = `Apagando período ${minIni} a ${maxFim} da filial selecionada...`;
    const delItens = await session.sb
      .from('vendas_itens').delete()
      .eq('filial_id', filialId)
      .gte('periodo_fim', minIni)
      .lte('periodo_fim', maxFim);
    if (delItens.error) throw delItens.error;

    const delLanc = await session.sb
      .from('lancamentos').delete()
      .eq('filial_id', filialId)
      .gte('data', minIni)
      .lte('data', maxFim);
    if (delLanc.error) throw delLanc.error;

    statusEl.textContent = `Inserindo ${payload.length} linhas em vendas_itens...`;
    for (let i = 0; i < payload.length; i += 500) {
      const batch = payload.slice(i, i + 500);
      const r = await session.sb.from('vendas_itens').insert(batch);
      if (r.error) throw r.error;
    }

    // Agregar lancamentos (para o Cockpit funcionar)
    const lancMap = {};
    payload.forEach(row => {
      const key = row.vendedor_id + '|' + row.periodo_fim;
      if (!lancMap[key]) {
        lancMap[key] = {
          filial_id: filialId,
          vendedor_id: row.vendedor_id,
          data: row.periodo_fim,
          valor: 0,
          osSet: new Set()
        };
      }
      lancMap[key].valor += row.valor;
      if (row.os_numero) lancMap[key].osSet.add(row.os_numero);
    });

    const lancPayload = Object.values(lancMap).map(l => ({
      filial_id: l.filial_id,
      vendedor_id: l.vendedor_id,
      data: l.data,
      valor: l.valor,
      pedidos: l.osSet.size,
      desconto: 0,
      obs: null
    }));

    statusEl.textContent = `Inserindo ${lancPayload.length} lançamentos...`;
    for (let i = 0; i < lancPayload.length; i += 500) {
      const batch = lancPayload.slice(i, i + 500);
      const r = await session.sb.from('lancamentos').insert(batch);
      if (r.error) throw r.error;
    }

    statusEl.textContent = 'Recarregando dados do sistema...';
    const dados = await sbCarregarTudo();
    aplicarDadosDoBanco(dados);

    state._produtosCacheVendas = {};
    state._produtosCacheMeta = {};
    state._produtosCountAtivos = null;

    statusEl.textContent = `✅ Concluído. ${linhas351.length} serviços + ${linhas324.length} produtos (${payload.length} linhas).`;
    statusEl.style.color = '#16a34a';
    toast(`✅ Auto Center importado: ${payload.length} linhas.`);

    if (window._popularEscopoSelect) window._popularEscopoSelect();
    if (window._popularModoVendedor) window._popularModoVendedor();

    btn.textContent = '✓ Concluído';
    setTimeout(() => {
      modal.classList.remove('show');
      if (window._renderPainel) window._renderPainel();
      if (window._renderProdutos) window._renderProdutos();
      if (window._renderTudo) window._renderTudo();
    }, 1500);
  } catch (err) {
    console.error('[AutoCenter Import]', err);
    statusEl.textContent = '❌ ' + (err.message || 'Erro desconhecido.');
    statusEl.style.color = '#dc2626';
    btn.disabled = false;
    btn.textContent = '📥 Importar';
  }
}