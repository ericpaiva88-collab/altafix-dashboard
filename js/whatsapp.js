// ============================================================
// whatsapp.js — Mensagem de abordagem por vendedor + situação do cliente
//
// Como funciona:
//  1) Descobre QUEM está enviando (vendedor logado; se for diretor, o "Modo: vendedor"
//     escolhido; senão o responsável pela carteira do cliente).
//  2) Descobre a SITUAÇÃO do cliente (retorno agendado, retorno atrasado, recompra,
//     reativar, sumido, pós-venda ou genérica).
//  3) Monta o texto com saudação pelo horário, nome do contato (ou do cliente) e
//     abre o WhatsApp já preenchido — o vendedor ainda pode editar antes de enviar.
//
// Para mudar o texto das mensagens, edite só o bloco TEMPLATES logo abaixo.
// Placeholders: {abertura}  {apresentacao}  {dias}
// ============================================================

import { state, ui, session } from './state.js';
import { diffDias, isoDate, abrirWhatsApp } from './utils.js';
import { criarIndiceClientes, resolverClienteDaLigacao, compararLigacoesRecentePrimeiro } from './calc.js';

// REGRA: só afirmar o que o sistema realmente sabe (houve contato antes, dias desde o último
// pedido). Nunca presumir que o cliente pediu, pediu cotação, combinou ou recebeu algo.
const TEMPLATES = {
  retorno: [
    '{abertura} {apresentacao}.\n\nEstou passando pra retomar nosso contato e saber como estão as coisas por aí. Está precisando de alguma peça no momento? Se estiver, me manda a lista que eu faço a cotação e te passo valores e prazo de entrega.',
    '{abertura} {apresentacao}.\n\nPassando pra saber como vão as coisas e se posso te ajudar com algum item agora. É só me mandar o que precisa que eu faço a cotação rapidinho.'
  ],
  retornoAtrasado: [
    '{abertura} {apresentacao}.\n\nFaz um tempinho desde o nosso último contato e queria saber como estão as coisas por aí. Precisa de alguma peça no momento? Me manda a lista que eu faço a cotação e te respondo ainda hoje.',
    '{abertura} {apresentacao}.\n\nPassando pra retomar nosso contato. Se estiver precisando de algum item, me passa o que é que eu te mando valores e disponibilidade.'
  ],
  recompra: [
    '{abertura} {apresentacao}.\n\nJá faz um tempo desde o seu último pedido e quis saber se está precisando repor alguma coisa. Se quiser, me manda a lista que eu monto o pedido e te passo valores e prazo.',
    '{abertura} {apresentacao}.\n\nPassando pra saber como estão as coisas e se já é hora de repor alguma peça. Me diz o que precisa que eu faço a cotação rapidinho.'
  ],
  reativar: [
    '{abertura} {apresentacao}.\n\nFaz uns {dias} dias desde o seu último pedido e quis saber como estão as coisas por aí. Está precisando de algum item? Se me passar a lista, eu faço a cotação e te respondo ainda hoje.'
  ],
  sumido: [
    '{abertura} {apresentacao}.\n\nFaz bastante tempo desde o seu último pedido ({dias} dias) e queria saber como você está. Se tiver algo que eu possa melhorar no nosso atendimento, me conta; e se estiver precisando de alguma peça, me manda a lista que eu te passo as condições.'
  ],
  lento: [
    '{abertura} {apresentacao}.\n\nQuero retomar nossa parceria. Se você me disser o que mais usa hoje, eu te mando valores e disponibilidade ainda hoje.'
  ],
  posVenda: [
    '{abertura} {apresentacao}.\n\nPassando pra saber se está tudo certo com o seu último pedido. Qualquer coisa que precisar, me chama por aqui.'
  ],
  generico: [
    '{abertura} {apresentacao}.\n\nPassando pra me colocar à disposição. Se estiver precisando de algum item, me manda a lista que eu faço a cotação pra você e informo o prazo de entrega.'
  ]
};

const FECHAMENTO = '\n\nAbraço!';

// ---------- helpers de texto ----------
const MINUSCULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
const RE_EMPRESA = /\b(LTDA|EIRELI|EPP|MEI|ME|S\/?A|CIA|COMERCIO|COMERCIAL|AUTO|AUTOMOTIVA|AUTOMOTIVO|PECAS|CENTER|MECANICA|OFICINA|TRANSPORTES?|DISTRIBUIDORA|SERVICOS?|VEICULOS|MOTORS|MOTOS?|BORRACHARIA|ELETRICA|ELETRO|AGRO|CONSTRUCOES|CONSTRUTORA)\b/;
const RE_SUFIXO_SOCIETARIO = /\b(LTDA|EIRELI|EPP|MEI|ME|S\/?A)\b\.?/gi;

function semAcento(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function titulo(str) {
  return String(str || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => (i > 0 && MINUSCULAS.has(p)) ? p : p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

function primeiroNome(str) {
  const p = String(str || '').trim().split(/\s+/)[0] || '';
  return titulo(p);
}

// "Seu Ismael", "Dona Maria", "Sr. João" → mantém o tratamento + nome; senão só o primeiro nome
const TRATAMENTOS = new Set(['seu', 'sr', 'sr.', 'sra', 'sra.', 'dona', 'dr', 'dr.', 'dra', 'dra.', 'doutor', 'doutora']);
function nomeDoContato(str) {
  const partes = String(str || '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '';
  if (TRATAMENTOS.has(partes[0].toLowerCase()) && partes[1]) return titulo(partes[0] + ' ' + partes[1]);
  return titulo(partes[0]);
}

function saudacao() {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
}

// "JOSE ISMAEL GONZAGA BATISTA 16349075234" → pessoa física (CPF no fim)
// "AUTO CENTER BRASIL LTDA" → empresa
function ehEmpresa(nome) {
  const n = semAcento(nome).toUpperCase();
  if (/\s[\d.\-\/]{11,}$/.test(n)) return false;
  return RE_EMPRESA.test(n);
}

function nomeEmpresaAmigavel(nome) {
  let n = String(nome || '').trim()
    .replace(/^[\d.\-\/]+\s+/, '')
    .replace(/\s+[\d.\-\/]{11,}$/, '')
    .replace(/&/g, ' ')
    .replace(RE_SUFIXO_SOCIETARIO, ' ')
    .replace(/\bCIA\b\.?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return titulo(n);
}

// Como cumprimentar: contato cadastrado > nome da pessoa > "pessoal da Empresa"
function nomeParaSaudacao(nomeCliente, contato) {
  const c = nomeDoContato(contato);
  if (c && c.length > 1) return c;

  const cru = String(nomeCliente || '').trim().replace(/^[\d.\-\/]+\s+/, '');
  if (!cru) return '';

  if (!ehEmpresa(cru)) {
    const pn = primeiroNome(cru.replace(/\s+[\d.\-\/]{11,}$/, ''));
    return pn.length > 1 ? pn : '';
  }
  const emp = nomeEmpresaAmigavel(cru);
  return (emp && emp.length <= 28) ? 'pessoal da ' + emp : '';
}

// ---------- quem está enviando ----------
function nomeDoVendedor(nomePassado, cli) {
  let v = null;
  if (session.vendedor && session.vendedor.papel !== 'diretor') {
    v = session.vendedor.nome;
  } else if (ui.modoVendedor) {
    const vm = state.vendedores.find(x => x.id === ui.modoVendedor);
    if (vm) v = vm.nome;
  }
  if (!v && nomePassado && nomePassado !== '—') v = nomePassado;
  if (!v && cli) {
    const vr = state.vendedores.find(x => x.id === cli.vendedor);
    if (vr) v = vr.nome;
  }
  return v ? primeiroNome(v) : '';
}

// ---------- em que situação o cliente está ----------
function situacaoDoCliente(nomeCliente) {
  const idx = criarIndiceClientes(state.clientes);
  const cli = resolverClienteDaLigacao({ empresa: nomeCliente }, idx);
  const hj = isoDate(new Date());

  let contato = '';
  let ligRecente = null;

  if (cli) {
    const ligsDoCliente = (state.ligacoes || [])
      .filter(l => resolverClienteDaLigacao(l, idx) === cli)
      .sort(compararLigacoesRecentePrimeiro);
    ligRecente = ligsDoCliente[0] || null;
    const comContato = ligsDoCliente.find(l => l.contato && String(l.contato).trim());
    if (comContato) contato = comContato.contato;
  }

  // 1) Retorno combinado (hoje ou atrasado) e o cliente ainda não comprou depois
  if (ligRecente && ligRecente.proximo && ligRecente.proximo <= hj
      && ligRecente.status !== 'venda' && ligRecente.status !== 'sem_interesse'
      && !(cli && cli.ultimaCompra && cli.ultimaCompra >= ligRecente.proximo)) {
    const atraso = diffDias(ligRecente.proximo, hj);
    return { cli, contato, tipo: atraso >= 15 ? 'retornoAtrasado' : 'retorno', dias: atraso };
  }

  // 2) Situação pela compra (mesmos limites da fila da Agenda)
  if (cli && cli.ultimaCompra) {
    const dias = diffDias(cli.ultimaCompra, hj);
    const ciclo = Math.max(1, cli.intervaloMedio || 30);
    const fator = dias / ciclo;
    const tolSumido = ciclo <= 10 ? 5 : 4;
    const tolReativar = ciclo <= 10 ? 3 : 2;

    if (dias <= 7) return { cli, contato, tipo: 'posVenda', dias };
    if (dias >= 180) return { cli, contato, tipo: 'lento', dias };
    if (fator >= tolSumido) return { cli, contato, tipo: 'sumido', dias };
    if (fator >= tolReativar) return { cli, contato, tipo: 'reativar', dias };
    if (fator >= 0.8) return { cli, contato, tipo: 'recompra', dias };
  }

  return { cli, contato, tipo: 'generico', dias: 0 };
}

// Mesmo cliente no mesmo dia = mesmo texto (não muda se clicar 2x); clientes diferentes variam.
function escolherVariante(lista, semente) {
  let h = 0;
  for (let i = 0; i < semente.length; i++) h = (h * 31 + semente.charCodeAt(i)) >>> 0;
  return lista[h % lista.length];
}

export function montarMensagemWhats(nomeCliente, nomeVendedorPassado) {
  const sit = situacaoDoCliente(nomeCliente);
  const vendedor = nomeDoVendedor(nomeVendedorPassado, sit.cli);
  const nome = nomeParaSaudacao(sit.cli ? sit.cli.nome : nomeCliente, sit.contato);

  const abertura = nome ? `${saudacao()}, ${nome}!` : `${saudacao()}!`;
  const apresentacao = vendedor ? `Aqui é ${vendedor}, da Alta Fix` : 'Aqui é da Alta Fix';

  const lista = TEMPLATES[sit.tipo] || TEMPLATES.generico;
  const modelo = escolherVariante(lista, String(nomeCliente || '') + isoDate(new Date()));

  return modelo
    .replace('{abertura}', abertura)
    .replace('{apresentacao}', apresentacao)
    .replace(/\{dias\}/g, String(sit.dias || ''))
    + FECHAMENTO;
}

// Mantém a mesma assinatura que os botões "Zap" já usam: (telefone, nomeCliente, nomeVendedor)
export function abrirWhatsAppCliente(telefone, nomeCliente, nomeVendedor) {
  abrirWhatsApp(telefone, montarMensagemWhats(nomeCliente, nomeVendedor));
}
