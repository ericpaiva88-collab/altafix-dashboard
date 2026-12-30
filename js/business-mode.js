export function resolverModo(filiais, escopo, papel) {
  if (papel !== 'diretor') {
    return { modo: 'legado', filiais: [] };
  }

  const ativas = (filiais || []).filter(f => f.ativo);
  const [tipo, id] = String(escopo || 'ALL').split(':');

  const fs = tipo === 'ALL' ? ativas
    : tipo === 'FILIAL' ? ativas.filter(f => String(f.id) === id)
    : tipo === 'GRUPO' ? ativas.filter(f => String(f.grupoId) === id)
    : [];

  if (!fs.length) return { modo: 'diretoria', filiais: [] };

  const ac = fs.filter(f => f.tipo === 'auto_center');

  if (!ac.length) return { modo: 'distribuidora', filiais: fs };
  if (ac.length === fs.length) return { modo: 'auto_center', filiais: fs };

  return { modo: 'diretoria', filiais: fs };
}