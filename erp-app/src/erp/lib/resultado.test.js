import { describe, it, expect, vi } from 'vitest'

// o carregamento do banco não entra nos testes: só as contas
vi.mock('./data', () => ({ useData: () => ({}), fetchRows: async () => [], onChange: () => {} }))
vi.mock('./automations', () => ({ getPipelines: async () => ({}) }))

import { resultado, resultadoDaJanela, livro, calcularProjeto, separarFinanceiro, separarComissoesSoltas, comissoesPorParceiro, calcularCarteira, vendasDoPeriodo, cobrancas, periodoDaJanela, metaDoMes, FORMA_ACERTO } from './financeiro'
import { montarMundo, cashSummary, metricValue } from './world'

// Números reais de novembro/2026 (valores de teste: nada disso vai para o banco). Dinheiro em centavos.
const HOJE = '2026-11-30'
const proj = (id, client_id, name, extra = {}) => ({ id, client_id, name, contract_id: null, front: 'sistemas', ...extra })
const item = (project_id, kind, amount_cents, on_date, extra = {}) => ({ id: `v-${project_id}-${kind}-${amount_cents}`, project_id, kind, amount_cents, on_date, ...extra })
const rec = (project_id, amount_cents, received_on, extra = {}) => ({ id: `r-${project_id}-${received_on}-${amount_cents}`, project_id, amount_cents, received_on, ...extra })
const pag = (project_id, amount_cents, paid_on, extra = {}) => ({ id: `p-${project_id}-${paid_on}`, project_id, amount_cents, paid_on, ...extra })
const trinta = (project_id) => ({ project_id, partner_name: 'André', kind: 'percentual', pct: 30, base: 'liquido' })

const base = (extra = {}) => ({
  clients: [{ id: 'cD', name: 'Domingos DG' }, { id: 'cU', name: 'USA' }, { id: 'cA', name: 'Adeilton' }, { id: 'cK', name: 'André' }],
  projects: [], receivables: [], payables: [], contracts: [], commissions: [], settings: {}, ...extra,
})
const vazio = { valores: [], recebimentos: [], parceiros: [], pagamentos: [], abatimentos: [], comandas: [], cartoes: [] }
const mundo = (b, fin, saas = {}) => montarMundo(b, {
  fin: { ...vazio, ...fin },
  saas: { produtos: [], assinaturas: [], recebimentos: [], ...saas },
  caixinhas: { configs: [{ vigente_desde: '2026-11-09', pct_gastar: 40, pct_guardar: 15, pct_caixa: 25, pct_invest: 20 }], repasses: [], movimentos: [], compras: [], reservas: [] },
})

// a conta que explica a diferença tem de fechar sempre
const fecha = (r) => {
  const d = r.diferenca
  expect(r.faturado - d.ajusteDesconto - d.taxa - d.aindaNaoCaiu - d.acertos - d.caiuForaDoPeriodo + d.deVendasDeFora + d.acimaDoCombinado).toBe(r.recebido)
  expect(r.lucro).toBe(r.recebido - r.comissao)
}

describe('DG: R$ 3.700, 30% do André, repasse de R$ 550 na entrada', () => {
  const b = base({ projects: [proj('dg', 'cD', 'DG indoor')] })
  const fin = {
    valores: [item('dg', 'base', 370000, '2026-11-20')],
    recebimentos: [rec('dg', 111000, '2026-11-20', { comissao_cents: 55000 }), rec('dg', 259000, '2026-11-27', { comissao_cents: 0 })],
    parceiros: [trinta('dg')],
    pagamentos: [pag('dg', 55000, '2026-11-20'), pag('dg', 56000, '2026-11-28')],
  }
  const r = resultado(mundo(b, fin), { hoje: HOJE })
  it('faturado, recebido, comissão e lucro', () => {
    expect(r).toMatchObject({ faturado: 370000, recebido: 370000, comissaoPaga: 111000, comissaoAPagar: 0, comissao: 111000, lucro: 259000, lucroPrevisto: 259000, margem: 70 })
    fecha(r)
  })
  it('antes do segundo pagamento: o adiantamento ao parceiro aparece como pago, sem nada a pagar', () => {
    const antes = resultado(mundo(b, { ...fin, recebimentos: [fin.recebimentos[0]], pagamentos: [fin.pagamentos[0]] }), { hoje: '2026-11-21' })
    expect(antes).toMatchObject({ recebido: 111000, comissaoPaga: 55000, comissaoAPagar: 0, lucro: 56000, lucroPrevisto: 259000 })
    expect(antes.diferenca.aindaNaoCaiu).toBe(259000)
    fecha(antes)
  })
  it('sem nenhum pagamento ao parceiro, deve 30% só do que entrou', () => {
    const semPagar = resultado(mundo(b, { ...fin, recebimentos: [fin.recebimentos[0]], pagamentos: [] }), { hoje: HOJE })
    expect(semPagar).toMatchObject({ comissaoPaga: 0, comissaoAPagar: 33300, lucro: 111000 - 33300 })
  })
  it('a frase por parceiro soma pago e a pagar', () => expect(r.parceiros).toEqual([{ nome: 'André', paga: 111000, aPagar: 0 }]))
})

describe('USA: R$ 3.200 no cartão (3,99%), caiu R$ 3.072,32', () => {
  const w = mundo(base({ projects: [proj('usa', 'cU', 'USA Marketing')] }), {
    valores: [item('usa', 'base', 320000, '2026-11-17')],
    recebimentos: [rec('usa', 307232, '2026-11-18', { method: 'Cartão' })],
    parceiros: [trinta('usa')],
    cartoes: [{ project_id: 'usa', parcelas: 1, taxa_pct: 3.99, base_cents: 320000 }],
  })
  const r = resultado(w, { hoje: HOJE })
  it('a taxa sai uma vez só: recebido já vem sem ela', () => {
    expect(r).toMatchObject({ faturado: 320000, taxa: 12768, recebido: 307232, comissao: 92170, comissaoAPagar: 92170, lucro: 215062, lucroPrevisto: 215062 })
    expect(r.diferenca.aindaNaoCaiu).toBe(0)
    fecha(r)
  })
})

describe('desconto e mensalidade', () => {
  it('desconto abate o faturado e o que falta', () => {
    const r = resultado(mundo(base({ projects: [proj('x', 'cA', 'X')] }), {
      valores: [item('x', 'base', 100000, '2026-11-01'), item('x', 'desconto', 10000, '2026-11-02')],
      recebimentos: [rec('x', 90000, '2026-11-03')],
    }), { hoje: HOJE })
    expect(r).toMatchObject({ faturado: 90000, recebido: 90000, lucro: 90000 })
    expect(r.diferenca.aindaNaoCaiu).toBe(0)
    fecha(r)
  })
  it('desconto dado depois do período aparece na explicação', () => {
    const w = mundo(base({ projects: [proj('x', 'cA', 'X')] }), { valores: [item('x', 'base', 100000, '2026-09-01'), item('x', 'desconto', 10000, '2026-11-25')] })
    const semana = resultado(w, { de: '2026-11-24', hoje: HOJE })
    expect(semana.faturado).toBe(-10000)
    fecha(semana)
  })
  it('mensalidade entra uma vez por mês cobrado', () => {
    const w = mundo(base({ projects: [proj('m', 'cA', 'Plano')] }), { valores: [item('m', 'mensalidade', 45000, '2026-09-05', { starts_on: '2026-09-05' })] })
    expect(resultado(w, { hoje: HOJE }).faturado).toBe(45000 * 3)
    expect(resultado(w, { de: '2026-11-01', hoje: HOJE }).faturado).toBe(45000)
  })
})

describe('períodos: o que caiu agora pode ser de venda antiga', () => {
  const w = mundo(base({ projects: [proj('a', 'cA', 'A')] }), {
    valores: [item('a', 'base', 100000, '2026-10-01'), item('a', 'adicional', 40000, '2026-11-29')],
    recebimentos: [rec('a', 30000, '2026-10-02'), rec('a', 70000, '2026-11-28')],
  })
  const { atual, anterior } = resultadoDaJanela(w, 'semana', HOJE)
  it('separa a venda da semana do dinheiro da semana', () => {
    expect(atual).toMatchObject({ faturado: 40000, recebido: 70000, margem: null })
    expect(atual.diferenca).toMatchObject({ aindaNaoCaiu: 40000, deVendasDeFora: 70000 })
    fecha(atual)
  })
  it('compara com a semana anterior', () => expect(anterior).toMatchObject({ faturado: 0, recebido: 0 }))
  it('a explicação fecha em todas as janelas', () => {
    for (const id of ['semana', 'quinzena', 'mes', 'tri', 'sem', 'ano', 'tudo']) {
      const j = resultadoDaJanela(w, id, HOJE)
      fecha(j.atual)
      if (j.anterior) fecha(j.anterior)
    }
  })
})

describe('nada é contado duas vezes', () => {
  // o mesmo dinheiro registrado de todas as formas que o sistema permite
  const b = base({
    projects: [proj('dg', 'cD', 'DG', { contract_id: 'k1' }), proj('velho', 'cA', 'Teste', { archived_at: '2026-11-01' })].filter((p) => !p.archived_at),
    contracts: [{ id: 'k1', client_id: 'cD', title: 'DG' }],
    receivables: [{ id: 'parcela', contract_id: 'k1', client_id: 'cD', amount_cents: 370000, due_on: '2026-11-20', received_on: '2026-11-20' }],
    payables: [
      { id: 'solta', category: 'Ferramentas e assinaturas', description: 'Comissão André DG', amount_cents: 94000, due_on: '2026-11-19', paid_on: '2026-11-19' },
      { id: 'claude', category: 'Ferramentas e assinaturas', description: 'Claude', amount_cents: 11800, due_on: '2026-11-07', paid_on: '2026-11-07' },
    ],
  })
  const fin = {
    valores: [item('dg', 'base', 370000, '2026-11-20'), item('velho', 'base', 999900, '2026-11-01')],
    recebimentos: [rec('dg', 370000, '2026-11-20'), rec('velho', 999900, '2026-11-01')],
    parceiros: [trinta('dg')],
    pagamentos: [pag('dg', 111000, '2026-11-20')],
  }
  const w = mundo(b, fin)
  const r = resultado(w, { hoje: HOJE })
  it('parcela antiga trocada pela comanda, comissão solta e projeto arquivado não somam', () => {
    expect(r).toMatchObject({ faturado: 370000, recebido: 370000, comissao: 111000, lucro: 259000 })
  })
  it('cada lançamento aparece uma única vez no livro', () => {
    const l = livro(w, HOJE)
    for (const lista of [l.vendas, l.entradas, l.pagamentos]) expect(new Set(lista.map((x) => x.id)).size).toBe(lista.length)
  })
  it('a soma por origem é igual ao total (se algo entrar em dobro, quebra aqui)', () => {
    const t = (c) => r.porOrigem.reduce((a, o) => a + o[c], 0)
    expect([t('faturado'), t('recebido'), t('comissao'), t('lucro')]).toEqual([r.faturado, r.recebido, r.comissao, r.lucro])
    for (const c of ['faturado', 'recebido', 'comissao']) expect(r.linhas[c].reduce((a, x) => a + x.valor, 0)).toBe(r[c])
  })
  it('o caixa conta a comissão do projeto e a despesa, uma vez cada', () => {
    expect(cashSummary(w, HOJE).cash).toBe(370000 - 111000 - 11800)
    expect(w.comissoesSoltas.map((p) => p.id)).toEqual(['solta'])
  })
  it('a meta de faturamento usa o mesmo número da Visão geral', () => expect(metricValue(w, 'faturamento', null, '2026-11-01', HOJE)).toBe(370000))
})

describe('o que não tem cliente fica fora e vira aviso', () => {
  const b = base({ projects: [proj('s', null, 'Sem dono'), proj('a', 'cA', 'A')] })
  const w = mundo(b, { valores: [item('s', 'base', 50000, '2026-11-01'), item('a', 'base', 10000, '2026-11-01')] })
  it('só o projeto com cliente entra', () => expect(resultado(w, { hoje: HOJE }).faturado).toBe(10000))
  it('o aviso traz o valor', () => expect(w.semCliente.map((x) => [x.projeto.id, x.valor])).toEqual([['s', 50000]]))
  it('projeto sem cliente e sem valor não gera aviso', () => expect(separarFinanceiro(vazio, b.projects).semCliente).toEqual([]))
  it('comissão antiga ligada a contrato de projeto continua valendo', () => {
    const p = { id: '1', category: 'Comissões', description: 'x', commission_id: 'c1' }
    const ok = separarComissoesSoltas([p], [{ id: 'c1', contract_id: 'k' }], [{ contract_id: 'k' }])
    expect(ok.soltas).toEqual([])
    expect(separarComissoesSoltas([p], [], []).soltas).toHaveLength(1)
  })
})

describe('desconto da comissão: o André abate R$ 300 em vez de pagar', () => {
  const b = base({ projects: [proj('king', 'cK', 'TVs'), proj('adeilton', 'cA', 'Indoor')] })
  const fin = {
    valores: [item('king', 'adicional', 30000, '2026-11-07'), item('adeilton', 'base', 470000, '2026-10-12')],
    recebimentos: [rec('king', 30000, '2026-11-09', { method: FORMA_ACERTO }), rec('adeilton', 470000, '2026-11-13')],
    parceiros: [{ project_id: 'adeilton', partner_name: 'André', kind: 'fixa', amount_cents: 104000 }],
    pagamentos: [pag('adeilton', 50000, '2026-10-23')],
    abatimentos: [{ id: 'ab', project_id: 'adeilton', amount_cents: 30000, on_date: '2026-11-09', recebimento_id: 'r-king' }],
  }
  const w = mundo(b, fin)
  const r = resultado(w, { hoje: HOJE })
  it('não entra como dinheiro, mas quita o projeto e reduz a comissão a pagar', () => {
    expect(r).toMatchObject({ faturado: 500000, recebido: 470000, comissaoPaga: 50000, comissaoAPagar: 24000, lucro: 470000 - 74000 })
    expect(r.diferenca).toMatchObject({ acertos: 30000, aindaNaoCaiu: 0 })
    fecha(r)
  })
  it('o lucro previsto é igual ao lucro quando tudo se acerta (sem somar os R$ 300 duas vezes)', () => {
    expect(r.lucroPrevisto).toBe(500000 - 104000)
    const totais = calcularCarteira(w.fin, b.projects).totais
    expect(totais.lucroPrevisto).toBe(500000 - 104000)
  })
  it('na tela do projeto: recebido separado do acerto', () => {
    const k = calcularProjeto({ valores: [fin.valores[0]], recebimentos: [fin.recebimentos[0]] })
    expect(k).toMatchObject({ recebido: 30000, recebidoDinheiro: 0, acertos: 30000, faltaReceber: 0 })
  })
  it('não vai para o caixa nem para as caixinhas', () => {
    expect(cashSummary(w, HOJE).cash).toBe(470000 - 50000)
    expect(w.caixinhas.entradas.map((e) => e.origem_id)).toEqual(['r-adeilton-2026-11-13-470000'])
  })
})

describe('parceiro cadastrado e parceiro só pelo nome são a mesma pessoa', () => {
  it('uma linha só na tela de Parceiros', () => {
    const projetos = [proj('a', 'cA', 'A'), proj('b', 'cD', 'B')]
    const f = { ...vazio, valores: [item('a', 'base', 100000, '2026-11-01'), item('b', 'base', 100000, '2026-11-01')],
      parceiros: [{ project_id: 'a', partner_id: 'id1', partner_name: 'André ', kind: 'fixa', amount_cents: 100 }, { project_id: 'b', partner_id: null, partner_name: 'André', kind: 'fixa', amount_cents: 200 }] }
    const lista = comissoesPorParceiro({ fin: f, carteira: calcularCarteira(f, projetos) })
    expect(lista).toHaveLength(1)
    expect(lista[0]).toMatchObject({ parceiroId: 'id1', combinado: 300 })
  })
})

describe('recorrente por mês', () => {
  it('soma assinatura do SaaS e mensalidade de comanda', () => {
    const w = mundo(base({ projects: [proj('m', 'cA', 'Plano')] }),
      { valores: [item('m', 'mensalidade', 45000, '2026-09-05', { starts_on: '2026-09-05' })] },
      { produtos: [{ id: 's', name: 'Corte' }], assinaturas: [{ id: 'a', produto_id: 's', amount_cents: 4000, starts_on: '2026-10-24' }] })
    expect(cashSummary(w, HOJE).mrr).toBe(49000)
  })
})

describe('painel: vendas do período', () => {
  const w = mundo(base({ projects: [proj('a', 'cA', 'A'), proj('b', 'cD', 'B')] }), {
    valores: [item('a', 'base', 100000, '2026-11-04'), item('a', 'adicional', 20000, '2026-11-04'), item('b', 'base', 50000, '2026-11-20'), item('b', 'desconto', 5000, '2026-11-21'), item('a', 'melhoria', 7000, '2026-10-10')],
  })
  const p = periodoDaJanela('este_mes', HOJE)
  const v = vendasDoPeriodo(w, { de: p.de, ate: p.ate, hoje: HOJE })
  it('este mês vai do dia 1 até hoje e compara com o mês passado', () => {
    expect([p.de, p.ate, p.anterior.de, p.anterior.ate]).toEqual(['2026-11-01', '2026-11-30', '2026-10-01', '2026-10-30'])
    expect(periodoDaJanela('este_mes', '2026-03-31').anterior).toEqual({ de: '2026-02-01', ate: '2026-02-28' })
  })
  it('o valor é o mesmo faturado da cascata', () => {
    expect(v.valor).toBe(165000)
    expect(v.valor).toBe(resultado(w, { de: p.de, ate: p.ate, hoje: HOJE }).faturado)
    expect(v.quantidade).toBe(3)
  })
  it('um ponto por dia, somando o mesmo total', () => {
    expect(v.passo).toBe('dia')
    expect(v.serie).toHaveLength(30)
    expect(v.serie.reduce((a, s) => a + s.valor, 0)).toBe(165000)
    expect(v.serie.find((s) => s.de === '2026-11-04')).toMatchObject({ valor: 120000, quantidade: 2 })
  })
  it('períodos longos juntam por semana ou por mês sem perder valor', () => {
    for (const de of ['2026-07-01', '2025-12-01']) {
      const longo = vendasDoPeriodo(w, { de, ate: HOJE, hoje: HOJE })
      expect(longo.serie.reduce((a, s) => a + s.valor, 0)).toBe(172000)
      expect(longo.serie.at(-1).ate).toBe(HOJE)
    }
    expect(vendasDoPeriodo(w, { de: '2025-12-01', ate: HOJE, hoje: HOJE }).passo).toBe('mês')
  })
  it('sem nada vendido, a série continua de pé', () => {
    const vazioW = mundo(base(), {})
    expect(vendasDoPeriodo(vazioW, { hoje: HOJE })).toMatchObject({ valor: 0, quantidade: 0, ticket: 0 })
  })
})

describe('painel: cobranças', () => {
  const w = mundo(base({ projects: [proj('a', 'cA', 'A'), proj('b', 'cD', 'B')] }), {
    valores: [item('a', 'base', 100000, '2026-11-01'), item('b', 'base', 50000, '2026-11-01')],
    recebimentos: [rec('a', 40000, '2026-11-02')],
    comandas: [{ project_id: 'a', status: 'aberta', receber_previsto_em: '2026-11-10' }],
  })
  it('separa o vencido do que está no prazo ou sem data', () => {
    expect(cobrancas(w, HOJE)).toMatchObject({ atrasadas: 60000, qtdAtrasadas: 1, pendentes: 50000, qtdPendentes: 1, total: 110000, projetos: 2 })
  })
})

describe('meta do mês', () => {
  const comMeta = (meta) => ({
    projects: [{ id: 'p', client_id: 'c', name: 'Projeto' }], clients: [], receivables: [], payables: [], settings: { goals: { monthly_revenue_cents: meta } },
    fin: { valores: [
      { id: 'a', project_id: 'p', kind: 'base', amount_cents: 500000, on_date: '2026-11-20' },
      { id: 'b', project_id: 'p', kind: 'adicional', amount_cents: 25000, on_date: '2026-12-01' },
    ], recebimentos: [], parceiros: [], pagamentos: [], abatimentos: [], comandas: [], cartoes: [] },
  })
  it('conta só o que foi vendido no mês corrente, não os últimos 30 dias', () => {
    expect(metaDoMes(comMeta(100000), '2026-12-01')).toEqual({ meta: 100000, faturado: 25000, pct: 25 })
  })
  it('começa o mês em zero', () => expect(metaDoMes(comMeta(100000), '2027-01-01')).toMatchObject({ faturado: 0, pct: 0 }))
  it('sem meta cadastrada não mostra nada', () => expect(metaDoMes(comMeta(0), '2026-12-01')).toBeNull())
})
