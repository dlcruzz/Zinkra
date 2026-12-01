// Financeiro dos projetos: ÚNICO lugar onde saldos, comissão e lucro são calculados.
// Todas as telas (projeto, lista, dashboard, fluxo de caixa, conciliação) usam estas funções.
// Dinheiro sempre em centavos (inteiro). Percentual é convertido em pontos-base (1% = 100)
// antes da conta, para nunca depender de número com vírgula flutuante.

import { brl, today, addDays } from './format'

export const TIPOS_VALOR = { base: 'Valor base', adicional: 'Adicional', melhoria: 'Melhoria', mensalidade: 'Mensalidade', desconto: 'Desconto' }
export const FORMAS_RECEBIMENTO = ['Pix', 'Transferência', 'Boleto', 'Cartão', 'Dinheiro']

const soma = (lista) => (lista || []).reduce((a, x) => a + (Number(x.amount_cents) || 0), 0)

// Recebimento "sem dinheiro": o cliente (que também é parceiro) abateu da comissão que você devia a ele.
// Quita o projeto, mas não entra na conta, não vai para o caixa e não é dividido nas caixinhas.
export const FORMA_ACERTO = 'Abatimento'
export const ehAcerto = (r) => r?.method === FORMA_ACERTO

// Mensalidade: amount_cents é o valor POR MÊS. Um ciclo é cobrado no dia do início, todo mês
// (dia 29 a 31 vira 28 para existir em todos os meses), até ends_on se houver.
// Datas no formato AAAA-MM-DD.
export function mesesCobrados(item, hoje = today()) {
  if (!item || item.kind !== 'mensalidade' || !item.starts_on || hoje < item.starts_on) return 0
  const fim = item.ends_on && item.ends_on < hoje ? item.ends_on : hoje
  const [ya, ma, da] = item.starts_on.split('-').map(Number)
  const [yb, mb, db] = fim.split('-').map(Number)
  const n = (yb - ya) * 12 + (mb - ma) + (db >= Math.min(da, 28) ? 1 : 0)
  return Math.max(0, n)
}

// Quanto o item vale até hoje: valor fechado, ou valor mensal vezes os meses já cobrados.
// Desconto é guardado como número positivo, mas ABATE o total do projeto (vale negativo na conta).
export function valorDoItem(item, hoje = today()) {
  const v = Number(item.amount_cents) || 0
  if (item.kind === 'desconto') return -v
  return item.kind === 'mensalidade' ? v * mesesCobrados(item, hoje) : v
}

// Cartão de crédito: a taxa da maquininha é custo. O projeto continua FATURADO pelo valor cheio;
// o que cai na conta é o valor menos a taxa. cartao: { parcelas, taxa_pct, base_cents } ou null.
// A taxa é a TOTAL cobrada nas parcelas (ex.: 3,1563%). Conta em milionésimos para não depender de vírgula flutuante.
export function taxaDoCartao(cartao, valorTotal) {
  if (!cartao || !(valorTotal > 0)) return 0
  const noCartao = Number(cartao.base_cents) > 0 ? Math.min(Number(cartao.base_cents), valorTotal) : valorTotal
  const milionesimos = Math.round((Number(cartao.taxa_pct) || 0) * 10000)
  return Math.round((noCartao * milionesimos) / 1000000)
}

// De quanto foi a taxa a partir do que caiu na conta: devolve a taxa em % com 4 casas (ex.: 3200 → 3099 = 3,1563).
export function taxaPelaCaida(valorNoCartao, caiuNaConta) {
  const v = Number(valorNoCartao), c = Number(caiuNaConta)
  if (!(v > 0) || !(c >= 0) || c > v) return 0
  return Math.round(((v - c) / v) * 1000000) / 10000
}

// parceiro: { kind: 'fixa' | 'percentual', amount_cents, pct, base } ou null (projeto sem parceiro).
// Percentual: sobre o que CAIU na conta (base 'liquido', o padrão) ou sobre o valor cheio (base 'bruto').
export function comissaoTotal(parceiro, valorTotal, valorLiquido = valorTotal) {
  if (!parceiro) return 0
  if (parceiro.kind === 'percentual') {
    const pontosBase = Math.round((Number(parceiro.pct) || 0) * 100)
    const base = parceiro.base === 'bruto' ? valorTotal : valorLiquido
    return Math.round((base * pontosBase) / 10000)
  }
  return Number(parceiro.amount_cents) || 0
}

// dados: { valores, recebimentos, parceiro, pagamentos, abatimentos, cartao } (listas de linhas com amount_cents)
export function calcularProjeto(dados = {}) {
  const { valores = [], recebimentos = [], parceiro = null, pagamentos = [], abatimentos = [], cartao = null, hoje = today() } = dados
  const valorTotal = valores.reduce((a, x) => a + valorDoItem(x, hoje), 0)
  const taxaCartao = taxaDoCartao(cartao, valorTotal)
  // o que o cliente paga e o que realmente cai na conta (valor cheio menos a taxa da maquininha)
  const valorLiquido = valorTotal - taxaCartao
  const recebido = soma(recebimentos)
  const diferenca = valorLiquido - recebido
  const temParceiro = Boolean(parceiro)
  // sem parceiro não existe comissão: pagamentos e abatimentos soltos são ignorados
  const comissao = temParceiro ? comissaoTotal(parceiro, valorTotal, valorLiquido) : 0
  const comissaoPaga = temParceiro ? soma(pagamentos) : 0
  const abatido = temParceiro ? soma(abatimentos) : 0
  // desconto de verdade na comissão aumenta o lucro; acerto (ligado a um recebimento sem dinheiro) é só outro jeito de pagar
  const abatidoDesconto = temParceiro ? soma(abatimentos.filter((a) => !a.recebimento_id)) : 0
  const acertos = soma(recebimentos.filter(ehAcerto))
  const saldoComissao = comissao - comissaoPaga - abatido

  const alertas = []
  if (recebido > valorLiquido) alertas.push('recebido_acima_do_total')
  if (temParceiro && saldoComissao < 0) alertas.push(comissaoPaga > comissao ? 'comissao_paga_a_mais' : 'abatimento_maior_que_saldo')

  return {
    valorTotal,
    temCartao: Boolean(cartao),
    parcelas: cartao ? Number(cartao.parcelas) || 1 : 0,
    taxaCartao,
    valorLiquido,
    recebido,
    // quanto disso foi dinheiro na conta e quanto foi acerto sem dinheiro
    recebidoDinheiro: recebido - acertos,
    acertos,
    faltaReceber: Math.max(0, diferenca),
    excedenteRecebido: Math.max(0, -diferenca),
    temParceiro,
    comissaoTotal: comissao,
    comissaoPaga,
    abatido,
    // nunca fica negativa na tela: o que passou do saldo aparece em creditoComParceiro
    comissaoAPagar: Math.max(0, saldoComissao),
    creditoComParceiro: Math.max(0, -saldoComissao),
    // sobra para a Zinkra: valor cheio − taxa do cartão − comissão (+ o desconto que o parceiro deu na comissão)
    lucroPrevisto: valorLiquido - comissao + abatidoDesconto,
    quitado: valorTotal > 0 && diferenca <= 0 && (!temParceiro || saldoComissao <= 0),
    alertas,
  }
}

export const ALERTAS = {
  recebido_acima_do_total: 'O total recebido passou do que devia cair na conta (valor do projeto menos a taxa do cartão). Confira os lançamentos.',
  abatimento_maior_que_saldo: 'Os abatimentos passaram do que faltava pagar de comissão: o parceiro ficou devendo para você.',
  comissao_paga_a_mais: 'Já foi pago mais comissão do que o combinado.',
}

// Validação dos formulários: valor zero ou negativo nunca passa.
export function validarValor(cents) {
  const n = Number(cents)
  if (!Number.isInteger(n)) return 'Informe um valor válido.'
  if (n <= 0) return 'O valor precisa ser maior que zero.'
  return ''
}

// Avisos que NÃO bloqueiam: devolve a mensagem ou ''.
export function avisoRecebimento(fin, novoValor) {
  const depois = fin.recebido + novoValor
  const limite = fin.valorLiquido ?? fin.valorTotal
  if (depois <= limite) return ''
  return fin.temCartao
    ? `Com este recebimento o total recebido (${brl(depois)}) passa do que deve cair na conta (${brl(limite)}, o valor do projeto menos a taxa do cartão). Lance o que caiu de verdade, já sem a taxa.`
    : `Com este recebimento o total recebido (${brl(depois)}) passa do valor do projeto (${brl(fin.valorTotal)}).`
}
export function avisoAbatimento(fin, novoValor) {
  return novoValor > fin.comissaoAPagar
    ? 'Este abatimento é maior que a comissão que ainda falta pagar. O parceiro ficará devendo a diferença.'
    : ''
}

// Uma comanda: totais dela e, item por item, quanto foi cobrado e quanto entrou apontando para ele.
// Recebimentos sem item (valor_id vazio) ficam em `semItem`: contam no total da comanda, não em um item.
export function resumoComanda({ valores = [], recebimentos = [], hoje = today() }) {
  const total = calcularProjeto({ valores, recebimentos, hoje })
  const itens = valores.map((item) => ({
    item,
    cobrado: valorDoItem(item, hoje),
    meses: mesesCobrados(item, hoje),
    recebido: soma(recebimentos.filter((r) => r.valor_id === item.id)),
  }))
  return { ...total, itens, semItem: soma(recebimentos.filter((r) => !r.valor_id)) }
}

// Datas em que cada mensalidade foi cobrada até hoje (uma por mês, no dia do início).
const somaMeses = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-${String(Math.min(d, 28)).padStart(2, '0')}`
}
export const datasDeCobranca = (item, hoje = today()) =>
  Array.from({ length: mesesCobrados(item, hoje) }, (_, k) => somaMeses(item.starts_on, k))

// próxima cobrança depois de hoje (ou a primeira, se ainda não começou); null se já terminou
export function proximaCobranca(item, hoje = today()) {
  if (!item?.starts_on) return null
  const data = hoje < item.starts_on ? item.starts_on : somaMeses(item.starts_on, mesesCobrados({ ...item, kind: 'mensalidade', ends_on: null }, hoje))
  return item.ends_on && data > item.ends_on ? null : data
}

// Financeiro SaaS: produtos próprios da Zinkra com assinatura mensal.
//   mrr = soma das assinaturas vigentes hoje; emAberto = mensalidades já vencidas sem recebimento ligado.
export function resumoSaas({ produtos = [], assinaturas = [], recebimentos = [] } = {}, hoje = today()) {
  const feitos = recebimentos.filter((r) => r.received_on && r.received_on <= hoje)
  const vigente = (a) => a.starts_on <= hoje && (!a.ends_on || a.ends_on >= hoje)
  const comoItem = (a) => ({ kind: 'mensalidade', amount_cents: a.amount_cents, starts_on: a.starts_on, ends_on: a.ends_on })
  const linhas = assinaturas.map((a) => {
    const esperado = valorDoItem(comoItem(a), hoje)
    const recebido = soma(feitos.filter((r) => r.assinatura_id === a.id))
    return { assinatura: a, vigente: vigente(a), meses: mesesCobrados(comoItem(a), hoje), esperado, recebido, emAberto: Math.max(0, esperado - recebido) }
  })
  const porProduto = produtos.map((p) => {
    const deste = linhas.filter((l) => l.assinatura.produto_id === p.id)
    const vigentes = deste.filter((l) => l.vigente)
    return {
      produto: p,
      mrr: soma(vigentes.map((l) => l.assinatura)),
      assinantes: vigentes.length,
      recebido: soma(feitos.filter((r) => r.produto_id === p.id)),
      emAberto: deste.reduce((a, l) => a + l.emAberto, 0),
    }
  })
  const mes = hoje.slice(0, 7)
  return {
    mrr: porProduto.reduce((a, p) => a + p.mrr, 0),
    assinantes: porProduto.reduce((a, p) => a + p.assinantes, 0),
    recebidoTotal: soma(feitos),
    recebidoMes: soma(feitos.filter((r) => r.received_on.slice(0, 7) === mes)),
    emAberto: linhas.reduce((a, l) => a + l.emAberto, 0),
    porProduto,
    assinaturas: linhas,
  }
}

// ------------------------------------------------------------------
// LIVRO: cada venda, cada entrada e cada pagamento de comissão, com a data real. É a ÚNICA fonte dos números
// de Faturado, Recebido, Comissão e Lucro. Nada é contado duas vezes: o mundo (w) já traz o modelo novo no
// lugar das parcelas antigas do mesmo contrato, e o que não tem projeto fica de fora (aparece em aviso).
// ------------------------------------------------------------------

// Reparte `total` entre os pesos sem perder nem criar centavo (arredonda pelo acumulado).
function repartir(total, pesos) {
  const todos = pesos.reduce((a, p) => a + p, 0)
  let acumulado = 0, dado = 0
  return pesos.map((p) => {
    acumulado += p
    const ate = todos > 0 ? Math.round((acumulado * total) / todos) : 0
    const parte = ate - dado
    dado = ate
    return parte
  })
}

const porData = (a, b) => (a.data === b.data ? String(a.criado).localeCompare(String(b.criado)) : a.data.localeCompare(b.data))

function livroDoProjeto(dados, hoje) {
  const jaFoi = (d) => d <= hoje
  const itens = []
  const descontos = []
  for (const v of dados.valores || []) {
    const base = { criado: v.created_at || '', tipo: v.kind, descricao: v.description || TIPOS_VALOR[v.kind] || 'Valor', id: v.id }
    const valor = Number(v.amount_cents) || 0
    if (v.kind === 'mensalidade') { datasDeCobranca(v, hoje).forEach((data) => itens.push({ ...base, data, bruto: valor })); continue }
    const data = v.on_date || hoje
    if (jaFoi(data)) (v.kind === 'desconto' ? descontos : itens).push({ ...base, data, bruto: valor })
  }
  itens.sort(porData)
  itens.forEach((i) => { i.liquidoDeDesconto = i.bruto })
  // desconto abate a venda mais recente até a data dele; o que sobrar, as outras
  for (const d of [...descontos].sort(porData)) {
    let resto = d.bruto
    const ordem = [...itens.filter((i) => i.data <= d.data).reverse(), ...itens.filter((i) => i.data > d.data)]
    for (const i of ordem) {
      const tira = Math.min(resto, i.liquidoDeDesconto)
      i.liquidoDeDesconto -= tira
      resto -= tira
      if (!resto) break
    }
  }
  const total = itens.reduce((a, i) => a + i.liquidoDeDesconto, 0)
  const taxaTotal = taxaDoCartao(dados.cartao, total)
  const liquido = total - taxaTotal
  const comissao = dados.parceiro ? comissaoTotal(dados.parceiro, total, liquido) : 0
  const abatimentos = dados.parceiro ? (dados.abatimentos || []).filter((a) => jaFoi(a.on_date || hoje)) : []
  const comissaoDevida = Math.max(0, comissao - soma(abatimentos.filter((a) => !a.recebimento_id)))
  const taxas = repartir(taxaTotal, itens.map((i) => i.liquidoDeDesconto))
  itens.forEach((i, n) => { i.taxa = taxas[n]; i.aReceber = i.liquidoDeDesconto - i.taxa })
  const previstas = repartir(comissaoDevida, itens.map((i) => i.aReceber))
  itens.forEach((i, n) => { i.comissaoPrevista = previstas[n]; i.aberto = i.aReceber; i.alocacoes = [] })

  const entradas = (dados.recebimentos || [])
    .map((r) => ({ id: r.id, valorId: r.valor_id || null, data: r.received_on || hoje, criado: r.created_at || '', valor: Number(r.amount_cents) || 0, acerto: ehAcerto(r), descricao: r.notes || r.method || 'Recebimento' }))
    .filter((r) => jaFoi(r.data))
    .sort(porData)
  const pagar = (item, e, limite) => {
    const tira = Math.min(limite, item.aberto)
    if (tira <= 0) return 0
    item.aberto -= tira
    item.alocacoes.push({ entrada: e, valor: tira })
    e.alocacoes.push({ itemData: item.data, valor: tira })
    return tira
  }
  // Na ordem das datas: o recebimento que aponta para um item paga primeiro o que está em aberto nele (numa
  // mensalidade, o mês mais antigo); o resto vai das vendas mais antigas para as mais novas. A comissão acompanha.
  let acumulado = 0, atribuida = 0, k = 0
  for (const e of entradas) {
    e.alocacoes = []
    let resto = e.valor
    if (e.valorId) for (const item of itens) if (item.id === e.valorId) resto -= pagar(item, e, resto)
    while (resto > 0 && k < itens.length) {
      resto -= pagar(itens[k], e, resto)
      if (!itens[k].aberto) k += 1
    }
    e.excesso = resto
    acumulado += e.valor
    const ateAqui = liquido > 0 ? Math.round((Math.min(acumulado, liquido) * comissaoDevida) / liquido) : 0
    e.comissao = ateAqui - atribuida
    atribuida = ateAqui
  }
  const pagamentos = (dados.parceiro ? dados.pagamentos || [] : [])
    .map((p) => ({ id: p.id, data: p.paid_on || hoje, criado: p.created_at || '', valor: Number(p.amount_cents) || 0, descricao: p.notes || 'Pagamento de comissão' }))
    .filter((p) => jaFoi(p.data))
  // o que já foi pago (em dinheiro ou por acerto) cobre a comissão das entradas mais antigas primeiro
  let coberto = pagamentos.reduce((a, p) => a + p.valor, 0) + soma(abatimentos.filter((a) => a.recebimento_id))
  for (const e of entradas) {
    const usa = Math.min(coberto, e.comissao)
    e.comissaoPendente = e.comissao - usa
    coberto -= usa
  }
  return { itens, descontos, entradas, pagamentos, parceiro: dados.parceiro?.partner_name?.trim() || '' }
}

export function livro(w, hoje = today()) {
  const nomeCliente = (id) => (w.clients || []).find((c) => c.id === id)?.name?.trim() || 'Sem cliente'
  const fin = w.fin || {}
  const vendas = [], descontos = [], entradas = [], pagamentos = []

  // só projeto que existe (arquivado não soma)
  const comLancamento = new Set([...(fin.valores || []), ...(fin.recebimentos || []), ...(fin.pagamentos || [])].map((r) => r.project_id))
  for (const p of (w.projects || []).filter((x) => comLancamento.has(x.id))) {
    const origem = `${nomeCliente(p.client_id)} · ${p.name}`
    const l = livroDoProjeto(dadosDoProjeto(fin, p.id), hoje)
    // as alocações apontam para os mesmos objetos de entrada: por isso marca sem copiar
    const marca = (lista) => lista.map((x) => Object.assign(x, { origem, projectId: p.id, parceiro: l.parceiro }))
    vendas.push(...marca(l.itens))
    descontos.push(...marca(l.descontos))
    entradas.push(...marca(l.entradas))
    pagamentos.push(...marca(l.pagamentos))
  }

  // vendas fora de comanda: parcelas do modelo antigo (só as ligadas a projeto) e o SaaS
  const avulsa = (origem, data, valor, recebidoEm, descricao, tipo, id) => {
    const venda = { id, data, bruto: valor, liquidoDeDesconto: valor, taxa: 0, comissaoPrevista: 0, aReceber: valor, aberto: valor, alocacoes: [], origem, projectId: null, descricao, tipo, parceiro: '' }
    vendas.push(venda)
    if (!recebidoEm || recebidoEm > hoje) return
    const e = { id, data: recebidoEm, valor, acerto: false, excesso: 0, comissao: 0, comissaoPendente: 0, alocacoes: [{ itemData: data, valor }], origem, projectId: null, descricao, parceiro: '' }
    venda.aberto = 0
    venda.alocacoes = [{ entrada: e, valor }]
    entradas.push(e)
  }
  for (const r of w.receivables || []) {
    if (/^(proj|saas)-rec-/.test(String(r.id))) continue
    const contrato = (w.contracts || []).find((c) => c.id === r.contract_id)
    const cliente = nomeCliente(r.client_id || contrato?.client_id)
    const data = r.received_on || r.due_on
    if (!data || data > hoje) continue
    avulsa(contrato?.title ? `${cliente} · ${contrato.title}` : cliente, data, Number(r.amount_cents) || 0, r.received_on, r.description || 'Parcela', 'parcela', r.id)
  }
  const nomeProduto = (id) => (w.saas?.produtos || []).find((p) => p.id === id)?.name || 'produto'
  for (const r of w.saas?.recebimentos || []) {
    if (!r.received_on || r.received_on > hoje) continue
    avulsa(`SaaS · ${nomeProduto(r.produto_id)}`, r.received_on, Number(r.amount_cents) || 0, r.received_on, r.notes || 'Mensalidade do SaaS', 'saas', r.id)
  }
  return { vendas, descontos, entradas, pagamentos }
}

// RESULTADO de um período [de, ate] (de = null: desde o começo). Definições (as mesmas do "?" na tela):
//   faturado  = valor fechado no período (desconto abate na data dele);
//   recebido  = dinheiro que caiu na conta no período, já sem a taxa do cartão;
//   comissao  = o que foi pago a parceiros no período + o que ainda se deve sobre o que entrou no período;
//   lucro     = recebido − comissao;
//   lucroPrevisto = faturado − taxa do cartão − comissão dessas vendas (quando tudo for recebido);
//   margem    = lucro ÷ faturado, em % (null quando não há faturado ou o dinheiro veio de vendas antigas).
// `diferenca` explica, parcela por parcela, por que o recebido não é igual ao faturado:
//   recebido = faturado − ajusteDesconto − taxa − aindaNaoCaiu − acertos − caiuForaDoPeriodo
//              + deVendasDeFora + acimaDoCombinado
export function resultado(w, { de = null, ate = null, hoje = today(), base = null } = {}) {
  const fim = ate && ate < hoje ? ate : hoje
  const l = base || livro(w, hoje)
  const no = (d) => (!de || d >= de) && d <= fim
  const total = (lista, f) => lista.reduce((a, x) => a + f(x), 0)

  const vendas = l.vendas.filter((x) => no(x.data))
  const descontos = l.descontos.filter((x) => no(x.data))
  const entradas = l.entradas.filter((x) => no(x.data))
  const pagos = l.pagamentos.filter((x) => no(x.data))
  const dinheiro = entradas.filter((e) => !e.acerto)

  const faturadoNoPeriodo = total(vendas, (v) => v.bruto) - total(descontos, (d) => d.bruto)
  const taxa = total(vendas, (v) => v.taxa)
  const recebido = total(dinheiro, (e) => e.valor)
  const comissaoPaga = total(pagos, (p) => p.valor)
  const comissaoAPagar = total(entradas, (e) => e.comissaoPendente)
  const comissao = comissaoPaga + comissaoAPagar
  const lucro = recebido - comissao
  const lucroPrevisto = faturadoNoPeriodo - taxa - total(vendas, (v) => v.comissaoPrevista)
  const margem = faturadoNoPeriodo > 0 && lucro <= faturadoNoPeriodo ? Math.round((lucro * 1000) / faturadoNoPeriodo) / 10 : null

  const alocadas = vendas.flatMap((v) => v.alocacoes)
  const diferenca = {
    ajusteDesconto: faturadoNoPeriodo - total(vendas, (v) => v.liquidoDeDesconto),
    taxa,
    aindaNaoCaiu: total(vendas, (v) => v.aberto),
    acertos: total(alocadas.filter((a) => a.entrada.acerto), (a) => a.valor),
    caiuForaDoPeriodo: total(alocadas.filter((a) => !a.entrada.acerto && !no(a.entrada.data)), (a) => a.valor),
    deVendasDeFora: total(dinheiro.flatMap((e) => e.alocacoes.filter((a) => !no(a.itemData))), (a) => a.valor),
    acimaDoCombinado: total(dinheiro, (e) => e.excesso),
  }

  const parceiros = new Map()
  const doParceiro = (nome) => {
    if (!parceiros.has(nome)) parceiros.set(nome, { nome, paga: 0, aPagar: 0 })
    return parceiros.get(nome)
  }
  pagos.forEach((p) => { doParceiro(p.parceiro || 'parceiro').paga += p.valor })
  entradas.filter((e) => e.comissaoPendente > 0).forEach((e) => { doParceiro(e.parceiro || 'parceiro').aPagar += e.comissaoPendente })

  const origens = new Map()
  const grupo = (x) => {
    if (!origens.has(x.origem)) origens.set(x.origem, { origem: x.origem, projectId: x.projectId, faturado: 0, recebido: 0, comissao: 0, lucro: 0, aberto: 0, taxa: 0 })
    return origens.get(x.origem)
  }
  vendas.forEach((v) => { const g = grupo(v); g.faturado += v.bruto; g.aberto += v.aberto; g.taxa += v.taxa })
  descontos.forEach((d) => { grupo(d).faturado -= d.bruto })
  dinheiro.forEach((e) => { grupo(e).recebido += e.valor })
  pagos.forEach((p) => { grupo(p).comissao += p.valor })
  entradas.forEach((e) => { if (e.comissaoPendente) grupo(e).comissao += e.comissaoPendente })
  origens.forEach((g) => { g.lucro = g.recebido - g.comissao })

  const recentes = (a, b) => b.data.localeCompare(a.data)
  const linha = (x, valor, extra = {}) => ({ data: x.data, origem: x.origem, projectId: x.projectId, descricao: x.descricao, valor, ...extra })
  return {
    de, ate: fim, faturado: faturadoNoPeriodo, taxa, recebido, comissao, comissaoPaga, comissaoAPagar, lucro, lucroPrevisto, margem, diferenca,
    parceiros: [...parceiros.values()],
    porOrigem: [...origens.values()].sort((a, b) => b.faturado - a.faturado || b.recebido - a.recebido),
    linhas: {
      faturado: [...vendas.map((v) => linha(v, v.bruto)), ...descontos.map((d) => linha(d, -d.bruto))].sort(recentes),
      recebido: dinheiro.map((e) => linha(e, e.valor)).sort(recentes),
      comissao: [
        ...pagos.map((p) => linha(p, p.valor, { situacao: 'paga', parceiro: p.parceiro })),
        ...entradas.filter((e) => e.comissaoPendente > 0).map((e) => linha(e, e.comissaoPendente, { situacao: 'a pagar', parceiro: e.parceiro })),
      ].sort(recentes),
    },
  }
}

// VENDAS de um período: cada item vendido (comanda, parcela antiga ou SaaS) e a série para o gráfico.
// O valor é o mesmo "faturado" da cascata. Passo da série: dia até 62 dias, semana até 190, depois mês.
export function vendasDoPeriodo(w, { de = null, ate = null, hoje = today(), base = null } = {}) {
  const fim = ate && ate < hoje ? ate : hoje
  const l = base || livro(w, hoje)
  const no = (d) => (!de || d >= de) && d <= fim
  const vendas = l.vendas.filter((v) => no(v.data))
  const descontos = l.descontos.filter((d) => no(d.data))
  const valor = vendas.reduce((a, v) => a + v.bruto, 0) - descontos.reduce((a, d) => a + d.bruto, 0)
  const inicio = de || [...vendas, ...descontos].reduce((m, v) => (v.data < m ? v.data : m), fim)
  const dias = Math.round((Date.parse(fim + 'T12:00:00') - Date.parse(inicio + 'T12:00:00')) / 864e5) + 1
  const passo = dias <= 62 ? 'dia' : dias <= 190 ? 'semana' : 'mês'
  const serie = []
  for (let d = inicio; d <= fim;) {
    let proximo = addDays(d, passo === 'semana' ? 7 : 1)
    if (passo === 'mês') {
      const [y, m] = d.split('-').map(Number)
      proximo = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`
    }
    const ultimo = addDays(proximo, -1) < fim ? addDays(proximo, -1) : fim
    const dentro = (x) => x.data >= d && x.data <= ultimo
    serie.push({
      de: d, ate: ultimo,
      valor: vendas.filter(dentro).reduce((a, v) => a + v.bruto, 0) - descontos.filter(dentro).reduce((a, x) => a + x.bruto, 0),
      quantidade: vendas.filter(dentro).length,
    })
    d = proximo
  }
  return {
    valor,
    quantidade: vendas.length,
    ticket: vendas.length ? Math.round(valor / vendas.length) : 0,
    passo,
    serie,
    vendas: [...vendas].sort((a, b) => b.data.localeCompare(a.data))
      .map((v) => ({ id: v.id, data: v.data, origem: v.origem, projectId: v.projectId, descricao: v.descricao, tipo: v.tipo, valor: v.bruto, falta: v.aberto })),
  }
}

// COBRANÇAS: quanto falta receber hoje, separado entre o que está no prazo (ou sem data) e o que venceu.
export function cobrancas(w, hoje = today()) {
  const r = { pendentes: 0, qtdPendentes: 0, atrasadas: 0, qtdAtrasadas: 0, projetos: 0 }
  const soma_ = (atrasada, valor) => {
    if (atrasada) { r.atrasadas += valor; r.qtdAtrasadas += 1 } else { r.pendentes += valor; r.qtdPendentes += 1 }
  }
  const base = livro(w, hoje)
  for (const linha of w.carteira?.linhas || []) {
    if (!(linha.fin.faltaReceber > 0)) continue
    r.projetos += 1
    const vencido = base.vendas.filter((v) => v.projectId === linha.projeto.id && v.tipo === 'mensalidade' && v.data < hoje).reduce((a, v) => a + v.aberto, 0)
    const mensal = Math.min(vencido, linha.fin.faltaReceber)
    const resto = linha.fin.faltaReceber - mensal
    if (mensal > 0) soma_(true, mensal)
    if (resto > 0) soma_(Boolean(linha.previsao && linha.previsao < hoje), resto)
  }
  for (const a of listaDeAssinaturas(w, hoje, base).filter((x) => x.origem === 'saas')) {
    if (a.atrasado) soma_(true, a.atrasado)
    if (a.emAberto > a.atrasado) soma_(false, a.emAberto - a.atrasado)
  }
  for (const x of w.receivables || []) {
    if (/^(proj|saas)-rec-/.test(String(x.id)) || x.received_on) continue
    soma_(x.due_on < hoje, Number(x.amount_cents) || 0)
  }
  return { ...r, total: r.pendentes + r.atrasadas }
}

// ASSINATURAS: tudo que o cliente paga todo mês (mensalidade de comanda e assinatura do SaaS), com o que
// está em aberto. É uma leitura do mesmo livro: nada é lançado nem contado de novo.
export function listaDeAssinaturas(w, hoje = today(), base = null) {
  const l = base || livro(w, hoje)
  const cliente = (id) => (w.clients || []).find((c) => c.id === id)?.name?.trim() || ''
  const montar = (x, item, abertas) => {
    const vencidas = abertas.filter((a) => a.data < hoje)
    const emAberto = abertas.reduce((s, a) => s + a.falta, 0)
    const atrasado = vencidas.reduce((s, a) => s + a.falta, 0)
    const ativa = !item.ends_on || item.ends_on >= hoje
    const estado = atrasado ? 'atrasada' : emAberto ? 'vence_hoje' : !ativa ? 'encerrada' : item.starts_on > hoje ? 'agendada' : 'em_dia'
    return {
      ...x, porMes: Number(item.amount_cents) || 0, desde: item.starts_on, ate: item.ends_on || null, ativa,
      proxima: proximaCobranca(item, hoje), emAberto, atrasado, mesesAtrasados: vencidas.length,
      atrasadaDesde: vencidas.reduce((m, a) => (!m || a.data < m ? a.data : m), null), estado,
    }
  }
  const lista = []
  for (const v of w.fin?.valores || []) {
    if (v.kind !== 'mensalidade') continue
    const p = (w.projects || []).find((x) => x.id === v.project_id)
    if (!p) continue
    const abertas = l.vendas.filter((x) => x.projectId === p.id && x.id === v.id && x.aberto > 0).map((x) => ({ data: x.data, falta: x.aberto }))
    lista.push(montar({ chave: `projeto:${v.id}`, origem: 'projeto', id: v.id, projectId: p.id, projeto: p.name, clientId: p.client_id, cliente: cliente(p.client_id), nome: v.description || 'Mensalidade' }, v, abertas))
  }
  for (const a of w.saas?.assinaturas || []) {
    const item = { ...a, kind: 'mensalidade' }
    // o que entrou apontando para a assinatura cobre os meses do mais antigo para o mais novo
    let pago = soma((w.saas?.recebimentos || []).filter((r) => r.assinatura_id === a.id && r.received_on <= hoje))
    const abertas = []
    for (const data of datasDeCobranca(item, hoje)) {
      const usa = Math.min(pago, Number(a.amount_cents) || 0)
      pago -= usa
      if (usa < a.amount_cents) abertas.push({ data, falta: a.amount_cents - usa })
    }
    const produto = (w.saas?.produtos || []).find((p) => p.id === a.produto_id)?.name || 'produto'
    lista.push(montar({ chave: `saas:${a.id}`, origem: 'saas', id: a.id, produtoId: a.produto_id, projectId: null, projeto: '', clientId: a.client_id || null, cliente: cliente(a.client_id) || a.customer || 'sem nome', nome: produto }, item, abertas))
  }
  const peso = { atrasada: 0, vence_hoje: 1, em_dia: 2, agendada: 3, encerrada: 4 }
  return lista.sort((a, b) => peso[a.estado] - peso[b.estado] || String(a.proxima || '9').localeCompare(String(b.proxima || '9')))
}

// Visão por origem no formato simples (usada em metas e conferências): tudo até hoje.
export function faturado(w, hoje = today()) {
  const base = livro(w, hoje)
  const r = resultado(w, { hoje, base })
  const lancamentos = [
    ...base.vendas.map((v) => ({ amount_cents: v.bruto, received_on: v.data })),
    ...base.descontos.map((d) => ({ amount_cents: -d.bruto, received_on: d.data })),
  ]
  return {
    total: r.faturado,
    recebido: r.recebido,
    taxasCartao: r.taxa,
    // somado venda a venda: o que passou em um projeto não esconde o que falta em outro
    falta: r.diferenca.aindaNaoCaiu,
    lancamentos,
    porOrigem: r.porOrigem.map((o) => ({ origem: o.origem, faturado: o.faturado, recebido: o.recebido })),
  }
}

// Janelas da Visão geral (todas terminam hoje) e o período anterior do mesmo tamanho.
export const OPCOES_PERIODO = [['este_mes', 'Este mês'], ['semana', 'Últimos 7 dias'], ['quinzena', 'Últimos 15 dias'], ['mes', 'Últimos 30 dias'], ['tri', 'Últimos 3 meses'], ['sem', 'Últimos 6 meses'], ['ano', 'Último ano'], ['tudo', 'Tudo']]

export function periodoDaJanela(id, hoje = today()) {
  if (id === 'este_mes') {
    // do dia 1 até hoje, comparado com o mês passado até o mesmo dia
    const de = hoje.slice(0, 8) + '01'
    const fimAntes = addDays(de, -1)
    const mesmoDia = fimAntes.slice(0, 8) + hoje.slice(8)
    return { id, rotulo: 'Este mês', legenda: 'este mês', de, ate: hoje, anterior: { de: fimAntes.slice(0, 8) + '01', ate: mesmoDia < fimAntes ? mesmoDia : fimAntes } }
  }
  const j = JANELAS_FATURAMENTO.find((x) => x.id === id)
  if (!j) return { id: 'tudo', rotulo: 'Tudo', legenda: 'desde o começo', de: null, ate: hoje, anterior: null }
  const de = addDays(hoje, -(j.dias - 1))
  const ate = addDays(de, -1)
  return { ...j, de, ate: hoje, anterior: { de: addDays(ate, -(j.dias - 1)), ate } }
}

export function resultadoDaJanela(w, id, hoje = today()) {
  const periodo = periodoDaJanela(id, hoje)
  const base = livro(w, hoje)
  return {
    periodo,
    atual: resultado(w, { de: periodo.de, ate: periodo.ate, hoje, base }),
    anterior: periodo.anterior ? resultado(w, { ...periodo.anterior, hoje, base }) : null,
  }
}

// A meta é do mês corrente: conta do dia 1 até hoje, qualquer que seja o período escolhido na tela.
export function metaDoMes(w, hoje = today()) {
  const meta = w.settings?.goals?.monthly_revenue_cents || 0
  if (!meta) return null
  const { de, ate } = periodoDaJanela('este_mes', hoje)
  const faturado = resultado(w, { de, ate, hoje }).faturado
  return { meta, faturado, pct: Math.round((faturado / meta) * 100) }
}

// Por período, a partir de lançamentos { amount_cents, received_on } (received_on = a data do lançamento).
// Janelas móveis que terminam hoje: semana (7 dias), 15 dias, mês (30), 3 meses (90),
// 6 meses (180), 1 ano (365). Cada uma traz também o período anterior de mesmo tamanho.
export const JANELAS_FATURAMENTO = [
  { id: 'semana', rotulo: 'Semana', dias: 7, legenda: 'últimos 7 dias' },
  { id: 'quinzena', rotulo: '15 dias', dias: 15, legenda: 'últimos 15 dias' },
  { id: 'mes', rotulo: 'Mês', dias: 30, legenda: 'últimos 30 dias' },
  { id: 'tri', rotulo: '3 meses', dias: 90, legenda: 'últimos 90 dias' },
  { id: 'sem', rotulo: '6 meses', dias: 180, legenda: 'últimos 180 dias' },
  { id: 'ano', rotulo: 'Ano', dias: 365, legenda: 'últimos 365 dias' },
]

// recebidos: linhas com amount_cents e received_on (só entram as já recebidas, até hoje)
export function faturamento(recebidos, hoje = today()) {
  const feitos = (recebidos || []).filter((r) => r.received_on && r.received_on <= hoje)
  const entre = (de, ate) => soma(feitos.filter((r) => r.received_on >= de && r.received_on <= ate))
  return {
    total: soma(feitos),
    janelas: JANELAS_FATURAMENTO.map((j) => {
      const de = addDays(hoje, -(j.dias - 1))
      const anteriorAte = addDays(de, -1)
      return { ...j, valor: entre(de, hoje), anterior: entre(addDays(anteriorAte, -(j.dias - 1)), anteriorAte) }
    }),
  }
}

// Linha do tempo única, mais recente primeiro.
export function linhaDoTempo({ valores = [], recebimentos = [], pagamentos = [], abatimentos = [] }) {
  const tem = (tipo, data, r) => ({ tipo, data: data || (r.created_at || '').slice(0, 10), criado: r.created_at || '', row: r, valor: r.amount_cents })
  return [
    ...valores.map((r) => tem('valor', r.on_date, r)),
    ...recebimentos.map((r) => tem('recebimento', r.received_on, r)),
    ...pagamentos.map((r) => tem('pagamento', r.paid_on, r)),
    ...abatimentos.map((r) => tem('abatimento', r.on_date, r)),
  ].sort((a, b) => (a.data === b.data ? b.criado.localeCompare(a.criado) : b.data.localeCompare(a.data)))
}

// Monta os dados de um projeto a partir das listas gerais (como vêm do banco).
export function dadosDoProjeto(f, projectId) {
  const doProj = (lista) => (lista || []).filter((r) => r.project_id === projectId)
  return {
    valores: doProj(f.valores),
    recebimentos: doProj(f.recebimentos),
    parceiro: (f.parceiros || []).find((r) => r.project_id === projectId) || null,
    pagamentos: doProj(f.pagamentos),
    abatimentos: doProj(f.abatimentos),
    cartao: (f.cartoes || []).find((r) => r.project_id === projectId) || null,
  }
}

// Um projeto só entra no modelo novo quando tem ao menos um item de valor.
export function projetoNoModeloNovo(f, projectId) {
  return (f.valores || []).some((r) => r.project_id === projectId)
}

// Quando o Danilo espera receber o saldo do projeto (data da comanda aberta), ou null.
export const previsaoDoSaldo = (f, projectId) =>
  (f.comandas || []).find((c) => c.project_id === projectId && c.status === 'aberta' && c.receber_previsto_em)?.receber_previsto_em || null

// Saldo dos projetos que se espera receber até uma data (entra no "a receber em 30 dias").
export const saldoPrevistoAte = (linhas, ate) =>
  linhas.reduce((a, l) => a + (l.previsao && l.previsao <= ate ? l.fin.faltaReceber : 0), 0)

// Carteira: um cálculo por projeto + totais (rodapé da lista, dashboard, fluxo).
export function calcularCarteira(f, projetos) {
  const linhas = projetos
    .filter((p) => projetoNoModeloNovo(f, p.id))
    .map((p) => ({ projeto: p, fin: calcularProjeto(dadosDoProjeto(f, p.id)), previsao: previsaoDoSaldo(f, p.id) }))
  const totais = linhas.reduce((t, { fin }) => ({
    valorTotal: t.valorTotal + fin.valorTotal,
    taxaCartao: t.taxaCartao + fin.taxaCartao,
    recebido: t.recebido + fin.recebido,
    faltaReceber: t.faltaReceber + fin.faltaReceber,
    comissaoAPagar: t.comissaoAPagar + fin.comissaoAPagar,
    lucroPrevisto: t.lucroPrevisto + fin.lucroPrevisto,
  }), { valorTotal: 0, taxaCartao: 0, recebido: 0, faltaReceber: 0, comissaoAPagar: 0, lucroPrevisto: 0 })
  return { linhas, totais }
}

// Regra do financeiro: TODO valor pertence a um projeto. Parcela do modelo antigo (Contas a receber) só
// vale se o contrato dela estiver ligado a algum projeto; as demais (avulsas ou de contrato solto) ficam
// fora do faturamento e do caixa e aparecem num aviso, para o Danilo mover para um projeto ou arquivar.
export function separarSemProjeto(receivables = [], projects = []) {
  const contratosDeProjeto = new Set(projects.map((p) => p.contract_id).filter(Boolean))
  const vinculadas = []
  const semProjeto = []
  for (const r of receivables) (r.contract_id && contratosDeProjeto.has(r.contract_id) ? vinculadas : semProjeto).push(r)
  return { vinculadas, semProjeto }
}

// Todo valor precisa de projeto E de cliente. Projeto arquivado some das contas; projeto sem cliente sai dos
// totais e vira aviso ("ligar a um cliente").
export function separarFinanceiro(fin = {}, projects = []) {
  const validos = new Set(projects.filter((p) => p.client_id).map((p) => p.id))
  const limpo = Object.fromEntries(Object.entries(fin).map(([k, lista]) => [k, Array.isArray(lista) ? lista.filter((r) => validos.has(r.project_id)) : lista]))
  const semCliente = projects.filter((p) => !p.client_id).map((p) => {
    const d = dadosDoProjeto(fin, p.id)
    return { projeto: p, valor: calcularProjeto(d).valorTotal, recebido: soma(d.recebimentos), lancamentos: d.valores.length + d.recebimentos.length + d.pagamentos.length }
  }).filter((x) => x.lancamentos > 0)
  return { fin: limpo, semCliente }
}

// Comissão lançada em Contas a pagar, sem ligação com um projeto: contaria duas vezes com a comissão do projeto.
export const ehComissao = (p) => p.category === 'Comissões' || /comiss/i.test(p.description || '')
export function separarComissoesSoltas(payables = [], commissions = [], projects = []) {
  const contratos = new Set(projects.map((p) => p.contract_id).filter(Boolean))
  const ligada = (p) => Boolean(p.commission_id) && contratos.has(commissions.find((c) => c.id === p.commission_id)?.contract_id)
  const soltas = payables.filter((p) => ehComissao(p) && !ligada(p))
  return { payables: payables.filter((p) => !soltas.includes(p)), soltas }
}

// Para o fluxo de caixa e o painel: evita contar duas vezes o mesmo dinheiro.
// Projeto no modelo novo SUBSTITUI as parcelas do contrato dele em "Contas a receber"
// e as contas a pagar geradas pelas comissões desse contrato.
export function semDuplicidade(w, f) {
  const novos = new Set((f.valores || []).map((v) => v.project_id))
  const contratos = new Set((w.projects || []).filter((p) => novos.has(p.id) && p.contract_id).map((p) => p.contract_id))
  if (!contratos.size) return { receivables: w.receivables, payables: w.payables, contratos }
  const pagaveisComissao = new Set((w.commissions || []).filter((c) => contratos.has(c.contract_id) && c.payable_id).map((c) => c.payable_id))
  return {
    receivables: w.receivables.filter((r) => !contratos.has(r.contract_id)),
    payables: w.payables.filter((p) => !pagaveisComissao.has(p.id)),
    contratos,
  }
}

// ------------------------------------------------------------------
// Situação de pagamento: "o cliente está em dia?" (só LÊ o que já existe: não cria nem duplica valor).
// ------------------------------------------------------------------
const diasEntre = (de, ate) => Math.round((Date.parse(ate + 'T12:00:00') - Date.parse(de + 'T12:00:00')) / 864e5)

// Data desde a qual falta pagar: a previsão que o Danilo definiu; se não houver e o projeto for só de
// mensalidade, a primeira cobrança que o recebido ainda não cobre; senão não há data (null).
export function vencimentoDoSaldo({ valores = [], recebimentos = [], previsao = null, hoje = today() }) {
  if (previsao) return previsao
  if (!valores.length || !valores.every((v) => v.kind === 'mensalidade')) return null
  const cobrancas = valores.flatMap((v) => datasDeCobranca(v, hoje).map((d) => ({ d, v: Number(v.amount_cents) || 0 }))).sort((a, b) => a.d.localeCompare(b.d))
  const pago = soma(recebimentos)
  let acumulado = 0
  for (const c of cobrancas) {
    acumulado += c.v
    if (acumulado > pago) return c.d
  }
  return null
}

// estado: sem_valor | pago | em_dia (falta, mas ainda não venceu) | atrasado | aberto (falta e não há data)
export function situacaoDoProjeto(fin, dados = {}, hoje = today()) {
  if (!(fin.valorTotal > 0)) return { estado: 'sem_valor', falta: 0, dias: 0, ate: null }
  if (fin.faltaReceber <= 0) return { estado: 'pago', falta: 0, dias: 0, ate: null }
  const mensal = livroDoProjeto(dados, hoje).itens.find((i) => i.tipo === 'mensalidade' && i.aberto > 0 && i.data < hoje)
  const previsto = vencimentoDoSaldo({ ...dados, hoje })
  const ate = mensal && (!previsto || mensal.data < previsto) ? mensal.data : previsto
  if (!ate) return { estado: 'aberto', falta: fin.faltaReceber, dias: 0, ate: null }
  const dias = diasEntre(ate, hoje)
  return dias > 0 ? { estado: 'atrasado', falta: fin.faltaReceber, dias, ate } : { estado: 'em_dia', falta: fin.faltaReceber, dias: 0, ate }
}

// Um cliente: pagamento de cada projeto dele (modelo novo) + parcelas antigas que ainda valem.
// `w` é o mundo já sem duplicidade: w.receivables só traz parcela antiga NÃO trocada pelo modelo novo,
// e os recebimentos dos projetos entram só pela carteira (nunca duas vezes).
export function resumoDoCliente(w, clienteId, hoje = today()) {
  const projetos = (w.carteira?.linhas || [])
    .filter((l) => l.projeto.client_id === clienteId)
    .map((l) => ({
      ...l,
      situacao: situacaoDoProjeto(l.fin, { ...dadosDoProjeto(w.fin || {}, l.projeto.id), previsao: l.previsao }, hoje),
    }))
  const antigas = (w.receivables || []).filter((r) => r.client_id === clienteId && !/^(proj|saas)-rec-/.test(String(r.id)))
  const antigasAbertas = antigas.filter((r) => !r.received_on)
  const antigasVencidas = antigasAbertas.filter((r) => r.due_on && r.due_on < hoje)
  const diasAntigas = antigasVencidas.reduce((m, r) => Math.max(m, diasEntre(r.due_on, hoje)), 0)
  const diasProjetos = projetos.reduce((m, l) => Math.max(m, l.situacao.dias), 0)
  const dias = Math.max(diasAntigas, diasProjetos)
  const atrasado = antigasVencidas.length > 0 || projetos.some((l) => l.situacao.estado === 'atrasado')
  const semData = projetos.some((l) => l.situacao.estado === 'aberto')
  const falta = projetos.reduce((a, l) => a + l.fin.faltaReceber, 0) + soma(antigasAbertas)
  const recebido = projetos.reduce((a, l) => a + l.fin.recebido, 0) + soma(antigas.filter((r) => r.received_on))
  // em_dia: nada vencido; a_receber: há saldo sem data para cobrar; atrasado: tem algo vencido
  const estado = atrasado ? 'atrasado' : semData ? 'a_receber' : 'em_dia'
  return { projetos, antigas, falta, recebido, dias, estado, temFinanceiro: projetos.length > 0 || antigas.length > 0 }
}

// Comissão de cada parceiro nos projetos (para a tela de Parceiros): quanto combinado, pago, abatido e a pagar.
export function comissoesPorParceiro(w) {
  const nome = (s) => String(s || '').trim().toLowerCase()
  const porProjeto = new Map((w.carteira?.linhas || []).map((l) => [l.projeto.id, l]))
  const idDoNome = new Map((w.fin?.parceiros || []).filter((c) => c.partner_id).map((c) => [nome(c.partner_name), c.partner_id]))
  const linhas = (w.fin?.parceiros || []).map((c) => {
    const l = porProjeto.get(c.project_id)
    const id = c.partner_id || idDoNome.get(nome(c.partner_name)) || null
    return l ? { parceiroId: id, nome: String(c.partner_name || '').trim(), chave: id || 'n:' + nome(c.partner_name), projeto: l.projeto, fin: l.fin } : null
  }).filter(Boolean)
  const mapa = new Map()
  for (const x of linhas) {
    const g = mapa.get(x.chave) || { chave: x.chave, parceiroId: x.parceiroId, nome: x.nome, combinado: 0, pago: 0, abatido: 0, aPagar: 0, projetos: [] }
    g.combinado += x.fin.comissaoTotal
    g.pago += x.fin.comissaoPaga
    g.abatido += x.fin.abatido
    g.aPagar += x.fin.comissaoAPagar
    g.projetos.push(x)
    mapa.set(x.chave, g)
  }
  return [...mapa.values()].sort((a, b) => b.aPagar - a.aPagar || a.nome.localeCompare(b.nome))
}
