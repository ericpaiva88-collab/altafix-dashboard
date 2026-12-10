// ============================================================
// utils.js — Helpers (formatadores, WhatsApp, Modais, etc)
// ============================================================

export function normalizarNomeCliente(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function parseValorBR(str) {
  if (typeof str === 'number') return str;
  if (!str) return 0;
  const s = String(str).replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.');
  return parseFloat(s) || 0;
}

export function fmtBRL(v) {
  if (v == null || isNaN(v)) return 'R$ 0,00';
  return 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtNum(v, casas = 0) {
  if (v == null || isNaN(v)) return '0';
  return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
}

export function fmtPct(v, casas = 1) {
  if (v == null || isNaN(v)) return '0%';
  return Number(v).toFixed(casas) + '%';
}

export function isoDate(date) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

export function fmtDataBR(iso) {
  if (!iso) return '—';
  const p = iso.split('-');
  if (p.length !== 3) return iso;
  return p[2] + '/' + p[1] + '/' + p[0];
}

export function diffDias(inicio, fim) {
  if (!inicio || !fim) return 0;
  const d1 = new Date(inicio + 'T12:00:00');
  const d2 = new Date(fim + 'T12:00:00');
  return Math.round((d2 - d1) / 86400000);
}

export function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function inicioSemana(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Segunda-feira
  return new Date(d.setDate(diff));
}

export function copiarTexto(texto) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(texto).then(() => {
      toast('✓ Copiado para a área de transferência!');
    }).catch(() => {
      toast('❌ Erro ao copiar.');
    });
  } else {
    const el = document.createElement('textarea');
    el.value = texto;
    document.body.appendChild(el);
    el.select();
    document.execCommand('copy');
    document.body.removeChild(el);
    toast('✓ Copiado!');
  }
}

export function abrirWhatsApp(telefone, mensagem) {
  if (!telefone) { toast('⚠ Telefone não cadastrado.'); return; }
  let num = String(telefone).replace(/\D/g, '');
  if (num.length <= 11) num = '55' + num; // DDI Brasil
  const url = `https://wa.me/${num}?text=${encodeURIComponent(mensagem || '')}`;
  window.open(url, '_blank');
}

export function toast(msg, duracao = 3000) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  
  if (window._toastTimer) clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => {
    el.classList.remove('show');
  }, duracao);
}

// A função que estava faltando e quebrou o sistema
export function ehProdutoValido(p) {
  if (!p) return false;
  if (!p.codigo && !p.descricao) return false;
  if (p.curva === 'X') return false; 
  return true;
}

// ============================================================
// SISTEMA DE MODAIS (Substitui alert, confirm e prompt)
// ============================================================

function criarModalBase() {
  let overlay = document.getElementById('global-modal');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'global-modal';
    overlay.className = 'modal-overlay';
    overlay.innerHTML = '<div class="modal-box"></div>';
    document.body.appendChild(overlay);
  }
  return overlay;
}

export function uiAlert(mensagem, titulo = 'Aviso') {
  return new Promise((resolve) => {
    const overlay = criarModalBase();
    const box = overlay.querySelector('.modal-box');
    
    box.innerHTML = `
      <div class="modal-title">${titulo}</div>
      <div class="modal-desc">${mensagem}</div>
      <div class="modal-actions">
        <button class="btn btn-primary" id="btn-alert-ok">OK</button>
      </div>
    `;
    
    overlay.classList.add('show');
    const btn = box.querySelector('#btn-alert-ok');
    btn.focus();
    
    btn.onclick = () => {
      overlay.classList.remove('show');
      resolve();
    };
  });
}

export function uiConfirm(mensagem, titulo = 'Confirmação') {
  return new Promise((resolve) => {
    const overlay = criarModalBase();
    const box = overlay.querySelector('.modal-box');
    
    box.innerHTML = `
      <div class="modal-title">${titulo}</div>
      <div class="modal-desc">${mensagem}</div>
      <div class="modal-actions">
        <button class="btn" id="btn-confirm-cancel">Cancelar</button>
        <button class="btn btn-primary" id="btn-confirm-ok">Confirmar</button>
      </div>
    `;
    
    overlay.classList.add('show');
    const btnOk = box.querySelector('#btn-confirm-ok');
    const btnCancel = box.querySelector('#btn-confirm-cancel');
    btnOk.focus();
    
    btnOk.onclick = () => {
      overlay.classList.remove('show');
      resolve(true);
    };
    btnCancel.onclick = () => {
      overlay.classList.remove('show');
      resolve(false);
    };
  });
}

export function uiPrompt(mensagem, valorPadrao = '', titulo = 'Entrada') {
  return new Promise((resolve) => {
    const overlay = criarModalBase();
    const box = overlay.querySelector('.modal-box');
    
    box.innerHTML = `
      <div class="modal-title">${titulo}</div>
      <div class="modal-desc" style="margin-bottom:12px;">${mensagem}</div>
      <input type="text" class="modal-input" id="input-prompt" value="${escapeHtml(valorPadrao)}">
      <div class="modal-actions">
        <button class="btn" id="btn-prompt-cancel">Cancelar</button>
        <button class="btn btn-primary" id="btn-prompt-ok">OK</button>
      </div>
    `;
    
    overlay.classList.add('show');
    const input = box.querySelector('#input-prompt');
    const btnOk = box.querySelector('#btn-prompt-ok');
    const btnCancel = box.querySelector('#btn-prompt-cancel');
    
    input.focus();
    input.select();
    
    btnOk.onclick = () => {
      overlay.classList.remove('show');
      resolve(input.value);
    };
    btnCancel.onclick = () => {
      overlay.classList.remove('show');
      resolve(null);
    };
    input.onkeypress = (e) => {
      if (e.key === 'Enter') {
        overlay.classList.remove('show');
        resolve(input.value);
      }
    };
  });
}