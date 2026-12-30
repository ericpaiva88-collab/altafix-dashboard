// Regras de escopo da aba Clientes. O filtro de tela complementa, mas não substitui, o RLS.
export const idCarteira = value => value == null ? '' : String(value).trim();

export function contextoCarteira(perfil, modoVendedor) {
  if (!perfil) return { vendedorId: '', bloqueado: true, fixo: true };
  if (perfil.papel !== 'diretor') {
    const vendedorId = idCarteira(perfil.id);
    return { vendedorId, bloqueado: !vendedorId, fixo: true };
  }
  const vendedorId = idCarteira(modoVendedor);
  return { vendedorId, bloqueado: false, fixo: !!vendedorId };
}

export function restringirCarteira(clientes, contexto, vendedorLocal = '') {
  if (contexto.bloqueado) return [];
  const id = contexto.vendedorId || idCarteira(vendedorLocal);
  return (Array.isArray(clientes) ? clientes : []).filter(c =>
    c && (!id || idCarteira(c.vendedor) === id));
}

export function chaveHistoricoCliente(filialId, nomeNormalizado) {
  return JSON.stringify([idCarteira(filialId), String(nomeNormalizado || '')]);
}

export function mesesCarteira(agora = new Date()) {
  const anterior = new Date(agora.getFullYear(), agora.getMonth() - 1, 1);
  const chave = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  return { atual: chave(agora), anterior: chave(anterior) };
}

export function cidadeCarteira(valor) {
  const cidade = String(valor ?? '').trim();
  return cidade === '_' ? '' : cidade;
}
