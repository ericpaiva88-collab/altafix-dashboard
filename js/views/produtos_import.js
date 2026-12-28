// ============================================================
// views/produtos_import.js — Importação do relatório 331
// ============================================================

import { state, ui, session } from '../state.js';
import { toast } from '../utils.js';

const MODAL_ID = 'modal-import-produtos-331';

export function abrirModalImportacao331() {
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
  mc.innerHTML = `
    <h2 style="font-size:18px; margin-bottom:8px;">📥 Importar 331 — Listagem de Produtos</h2>
    <p style="color:#64748b; font-size:13px; margin-bottom:16px; line-height:1.4;">
      Suba o arquivo <strong>331 com código interno</strong> (obrigatório).
      Opcionalmente suba também o <strong>331 com código de fabricante</strong>
      para preencher o código de fabricante em cada produto.
    </p>

    <div style="margin-bottom:14px;">
      <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px; color:#334155;">
        331 — Código Interno <span style="color:#dc2626;">*</span>
      </label>
      <input type="file" id="pi-file-int" accept=".xlsx,.xls" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;">
    </div>

    <div style="margin-bottom:14px;">
      <label style="display:block; font-size:12px; font-weight:600; margin-bottom:4px; color:#334155;">
        331 — Código de Fabricante <span style="color:#94a3b8; font-weight:normal;">(opcional)</span>
      </label>
      <input type="file" id="pi-file-fab" accept=".xlsx,.xls" style="width:100%; padding:8px; border:1px solid #cbd5e1; border-radius:6px;">
    </div>

    <div id="pi-status" style="font-size:12px; color:#64748b; min-height:22px; margin-bottom:16px;"></div>

    <div style="display:flex; justify-content:flex-end; gap:8px; border-top:1px solid #eee; padding-top:16px;">
      <button class="btn" id="pi-cancelar">Cancelar</button>
      <button class="btn btn-primary" id="pi-importar">📥 Importar</button>
    </div>
  `;

  modal.classList.add('show');

  document.getElementById('pi-cancelar').onclick = () => modal.classList.remove('show');
  document.getElementById('pi-importar').onclick = () => _executarImportacao(modal);
}

async function fetchAllPaginado(buildQuery) {
  const PAGE = 1000;
  let all = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery().range(from, from + PAGE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

async function _executarImportacao(modal) {
  const fileInt = document.getElementById('pi-file-int')?.files?.[0];
  const fileFab = document.getElementById('pi-file-fab')?.files?.[0];
  const statusEl = document.getElementById('pi-status');
  const btn = document.getElementById('pi-importar');

  if (!fileInt) {
    statusEl.textContent = '⚠ Selecione o arquivo 331 com código interno.';
    statusEl.style.color = '#dc2626';
    return;
  }
  if (typeof XLSX === 'undefined') {
    statusEl.textContent = '❌ SheetJS (XLSX) não carregado na página.';
    statusEl.style.color = '#dc2626';
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Importando...';
  statusEl.textContent = 'Lendo arquivos...';
  statusEl.style.color = '#64748b';

  try {
    const rowsInt = await _lerArquivoXLSX(fileInt);
    const produtosInt = _parse331(rowsInt);
    if (produtosInt.length === 0) throw new Error('Nenhum produto encontrado no arquivo de código interno.');

    let produtosFinal = produtosInt.map(p => ({
      codigo_interno: p.codigo,
      codigo_fabricante: null,
      descricao: p.descricao,
      unidade: p.unidade,
      fabricante: p.fabricante,
      grupo: p.grupo,
      ativo: true
    }));

    let resumo = `Interno: ${produtosInt.length} linhas.`;

    if (fileFab) {
      statusEl.textContent = 'Cruzando com o arquivo de código de fabricante...';
      const rowsFab = await _lerArquivoXLSX(fileFab);
      const produtosFab = _parse331(rowsFab);
      if (produtosFab.length === 0) throw new Error('Nenhum produto encontrado no arquivo de código de fabricante.');

      const { resultado, matched, unmatched } = _cruzarInternoFab(produtosInt, produtosFab);
      produtosFinal = resultado;
      resumo += ` | Fabricante: ${produtosFab.length} linhas · casados ${matched} · sem código de fabricante ${unmatched}.`;
    }

    statusEl.textContent = `Gravando ${produtosFinal.length} produtos...`;
    const agora = new Date().toISOString();
    for (let i = 0; i < produtosFinal.length; i += 500) {
      const batch = produtosFinal.slice(i, i + 500).map(p => ({ ...p, atualizado_em: agora }));
      const { error } = await session.sb
        .from('produtos_cadastro')
        .upsert(batch, { onConflict: 'codigo_interno' });
      if (error) throw error;
    }

    statusEl.textContent = 'Verificando produtos que saíram do catálogo...';
    const codigosAtuais = new Set(produtosFinal.map(p => p.codigo_interno));

    const ativosRows = await fetchAllPaginado(() =>
      session.sb
        .from('produtos_cadastro')
        .select('codigo_interno')
        .eq('ativo', true)
        .order('codigo_interno', { ascending: true })
    );

    const paraInativar = (ativosRows || [])
      .map(a => a.codigo_interno)
      // Serviços do auto center (SRV-) não vêm no 331 e não devem ser inativados
      .filter(c => !codigosAtuais.has(c) && !String(c).startsWith('SRV-'));

    for (let i = 0; i < paraInativar.length; i += 200) {
      const batch = paraInativar.slice(i, i + 200);
      await session.sb
        .from('produtos_cadastro')
        .update({ ativo: false, atualizado_em: agora })
        .in('codigo_interno', batch);
    }

    statusEl.textContent = `✅ Concluído. ${produtosFinal.length} ativos · ${paraInativar.length} inativados. ${resumo}`;
    statusEl.style.color = '#16a34a';
    toast(`✅ 331 importado: ${produtosFinal.length} produtos.`);

    // Limpa todos os caches da aba Produtos
    state._produtosCacheCadastro = null;
    state._produtosCacheMeta = null;
    state._produtosCountAtivos = null;
    state._produtosCacheVendas = {};

    btn.textContent = '✓ Concluído';
    setTimeout(() => {
      modal.classList.remove('show');
      if (window._renderProdutos) window._renderProdutos();
    }, 1500);
  } catch (err) {
    console.error('[Import 331]', err);
    statusEl.textContent = '❌ ' + (err.message || 'Erro ao importar.');
    statusEl.style.color = '#dc2626';
    btn.disabled = false;
    btn.textContent = '📥 Importar';
  }
}

async function _lerArquivoXLSX(file) {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
}

function _normHeader(s) {
  return String(s || '').trim().toLowerCase().replace(/[:\s]+$/g, '').replace(/\s+/g, ' ');
}

function _parse331(rows) {
  let headerRow = -1;
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const joined = (rows[i] || []).map(c => _normHeader(c)).join('|');
    const temCod = joined.includes('cód.int') || joined.includes('cod.int') || joined.includes('cód.fab') || joined.includes('cod.fab');
    if (temCod && joined.includes('produto')) { headerRow = i; break; }
  }
  if (headerRow < 0) throw new Error('Cabeçalho não encontrado (Cód.Int./Cód.Fab. + Produto).');

  const headers = (rows[headerRow] || []).map(c => _normHeader(c));

  const idxCodigo = headers.findIndex(h =>
    h.startsWith('cód.int') || h.startsWith('cod.int') ||
    h.startsWith('cód.fab') || h.startsWith('cod.fab'));
  const idxProduto = headers.findIndex(h => h === 'produto' || h.startsWith('produto '));
  const idxUN = headers.findIndex(h => h === 'un' || h.startsWith('un ') || h.startsWith('un:'));
  const idxFabricante = headers.findIndex(h => h === 'fabricante' || h.startsWith('fabricante'));
  const idxGrupo = headers.findIndex(h => h === 'grupo' || h.startsWith('grupo'));

  if (idxCodigo < 0 || idxProduto < 0) throw new Error('Colunas essenciais não encontradas.');

  const produtos = [];
  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.length === 0) continue;

    const codigo = String(r[idxCodigo] || '').trim();
    const descricao = String(r[idxProduto] || '').trim();
    if (!codigo || !descricao) continue;

    const lc = descricao.toLowerCase();
    const codLc = codigo.toLowerCase();
    if (lc.includes('produto:') || lc.includes('maxdata') || lc.includes('pág.:') || lc.includes('pag.:')) continue;
    if (codLc.startsWith('cód') || codLc.startsWith('cod.')) continue;

    produtos.push({
      codigo,
      descricao,
      unidade: idxUN >= 0 ? (String(r[idxUN] || '').trim() || null) : null,
      fabricante: idxFabricante >= 0 ? (String(r[idxFabricante] || '').trim() || null) : null,
      grupo: idxGrupo >= 0 ? (String(r[idxGrupo] || '').trim() || null) : null
    });
  }
  return produtos;
}

function _cruzarInternoFab(prodInt, prodFab) {
  const mapaDesc = new Map();
  prodInt.forEach((p, i) => {
    const k = p.descricao;
    if (!mapaDesc.has(k)) mapaDesc.set(k, []);
    mapaDesc.get(k).push({ ...p, _idx: i });
  });

  const resultado = [];
  const usados = new Set();
  let matched = 0;

  prodFab.forEach(pf => {
    const lista = mapaDesc.get(pf.descricao) || [];
    const match = lista.find(x => !usados.has(x._idx));
    if (match) {
      usados.add(match._idx);
      resultado.push({
        codigo_interno: match.codigo,
        codigo_fabricante: pf.codigo,
        descricao: match.descricao,
        unidade: match.unidade,
        fabricante: match.fabricante,
        grupo: match.grupo,
        ativo: true
      });
      matched++;
    }
  });

  prodInt.forEach((pi, i) => {
    if (!usados.has(i)) {
      resultado.push({
        codigo_interno: pi.codigo,
        codigo_fabricante: null,
        descricao: pi.descricao,
        unidade: pi.unidade,
        fabricante: pi.fabricante,
        grupo: pi.grupo,
        ativo: true
      });
    }
  });

  return { resultado, matched, unmatched: resultado.length - matched };
}