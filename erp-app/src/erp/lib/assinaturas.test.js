import { describe, it, expect, vi } from 'vitest'

vi.mock('./data', () => ({ useData: () => ({}), fetchRows: async () => [], onChange: () => {} }))
vi.mock('./automations', () => ({ getPipelines: async () => ({}) }))

import { listaDeAssinaturas, cobrancas, resultado, proximaCobranca, calcularProjeto, situacaoDoProjeto, dadosDoProjeto } from './financeiro'
import { montarMundo, cashSummary } from './world'
import { proximaRenovacao, situacaoDoServico, servicosQuePedemAcao, textoDoPrazo } from './servicos'

const HOJE = '2026-12-01'
const vazio = { valores: [], recebimentos: [], parceiros: [], pagamentos: [], abatimentos: [], comandas: [], cartoes: [] }
const mundo = (fin, saas = {}) => montarMundo({
  clients: [{ id: 'cA', name: 'Cliente A' }, { id: 'cB', name: 'Cliente B' }],
  projects: [{ id: 'p', client_id: 'cA', name: 'Projeto A' }], receivables: [], payables: [], contracts: [], commissions: [], settings: {},
}, { fin: { ...vazio, ...fin }, saas: { produtos: [], assinaturas: [], recebimentos: [], ...saas }, caixinhas: { configs: [], repasses: [], movimentos: [], compras: [], reservas: [] } })
const hosting = (extra = {}) => ({ id: 'h', project_id: 'p', kind: 'mensalidade', amount_cents: 9000, description: 'Hospedagem', starts_on: '2026-10-10', on_date: '2026-10-10', ...extra })
const base = { id: 'b', project_id: 'p', kind: 'base', amount_cents: 500000, on_date: '2026-10-01' }

describe('próxima cobrança', () => {
  it('é o mesmo dia do mês seguinte', () => expect(proximaCobranca(hosting(), HOJE)).toBe('2026-12-10'))
  it('se ainda não começou, é a primeira', () => expect(proximaCobranca(hosting({ starts_on: '2026-12-20' }), HOJE)).toBe('2026-12-20'))
  it('no dia da cobrança, a próxima é a do mês que vem', () => expect(proximaCobranca(hosting({ starts_on: '2026-11-01' }), HOJE)).toBe('2027-01-01'))
  it('depois do fim não há próxima', () => expect(proximaCobranca(hosting({ ends_on: '2026-11-30' }), HOJE)).toBeNull())
})

describe('assinatura do cliente (mensalidade da comanda)', () => {
  it('o recebimento que aponta para ela paga a mensalidade, mesmo com o valor base em aberto', () => {
    const w = mundo({ valores: [base, hosting()], recebimentos: [{ id: 'r', project_id: 'p', amount_cents: 9000, received_on: '2026-10-11', valor_id: 'h' }] })
    const [a] = listaDeAssinaturas(w, HOJE)
    expect(a).toMatchObject({ estado: 'atrasada', emAberto: 9000, atrasado: 9000, mesesAtrasados: 1, atrasadaDesde: '2026-11-10', proxima: '2026-12-10', cliente: 'Cliente A' })
    // o valor base continua inteiro em aberto
    expect(resultado(w, { hoje: HOJE }).linhas.recebido).toHaveLength(1)
    expect(cobrancas(w, HOJE)).toMatchObject({ atrasadas: 9000, pendentes: 500000, total: 509000 })
  })
  it('o pagamento feito agora quita o mês em aberto, mesmo que um recebimento antigo já tenha coberto o primeiro', () => {
    const w = mundo({ valores: [base, hosting()], recebimentos: [
      { id: 'antigo', project_id: 'p', amount_cents: 509000, received_on: '2026-10-12' },
      { id: 'novo', project_id: 'p', amount_cents: 9000, received_on: HOJE, valor_id: 'h' },
    ] })
    expect(listaDeAssinaturas(w, HOJE)[0]).toMatchObject({ estado: 'em_dia', emAberto: 0 })
  })
  it('paga em dia', () => {
    const w = mundo({ valores: [hosting()], recebimentos: [{ id: 'r', project_id: 'p', amount_cents: 18000, received_on: '2026-11-10', valor_id: 'h' }] })
    expect(listaDeAssinaturas(w, HOJE)[0]).toMatchObject({ estado: 'em_dia', emAberto: 0 })
  })
  it('o que entra a mais cobre o resto do projeto, sem contar duas vezes', () => {
    const w = mundo({ valores: [base, hosting()], recebimentos: [{ id: 'r', project_id: 'p', amount_cents: 28000, received_on: '2026-11-10', valor_id: 'h' }] })
    const r = resultado(w, { hoje: HOJE })
    expect(r.recebido).toBe(28000)
    expect(r.diferenca.aindaNaoCaiu).toBe(500000 + 18000 - 28000)
    expect(listaDeAssinaturas(w, HOJE)[0].emAberto).toBe(0)
  })
  it('mensalidade vencida deixa o cliente atrasado mesmo com previsão futura do saldo', () => {
    const w = mundo({ valores: [base, hosting()], comandas: [{ project_id: 'p', status: 'aberta', receber_previsto_em: '2026-12-20' }] })
    const dados = { ...dadosDoProjeto(w.fin, 'p'), previsao: '2026-12-20' }
    expect(situacaoDoProjeto(calcularProjeto({ ...dados, hoje: HOJE }), dados, HOJE)).toMatchObject({ estado: 'atrasado', ate: '2026-10-10' })
  })
  it('entra no recorrente do mês', () => expect(cashSummary(mundo({ valores: [hosting()] }), HOJE).mrr).toBe(9000))
})

describe('assinatura do SaaS', () => {
  const w = mundo({}, {
    produtos: [{ id: 's', name: 'Produto X' }],
    assinaturas: [{ id: 'a', produto_id: 's', customer: 'Assinante C', amount_cents: 4000, starts_on: '2026-10-24' }],
    recebimentos: [{ id: 'x', produto_id: 's', assinatura_id: 'a', amount_cents: 4000, received_on: '2026-11-03' }],
  })
  it('mostra o mês que falta', () => {
    expect(listaDeAssinaturas(w, HOJE)[0]).toMatchObject({ origem: 'saas', nome: 'Produto X', cliente: 'Assinante C', estado: 'atrasada', atrasado: 4000, atrasadaDesde: '2026-11-24' })
  })
  it('entra nas cobranças atrasadas', () => expect(cobrancas(w, HOJE)).toMatchObject({ atrasadas: 4000, qtdAtrasadas: 1 }))
})

describe('serviços que vencem', () => {
  it('renova no mesmo dia do próximo período, respeitando o fim do mês', () => {
    expect(proximaRenovacao('2026-12-10', 'anual')).toBe('2027-12-10')
    expect(proximaRenovacao('2027-01-31', 'mensal')).toBe('2027-02-28')
    expect(proximaRenovacao('2028-02-29', 'anual')).toBe('2029-02-28')
    expect(proximaRenovacao('2026-12-15', 'mensal')).toBe('2027-01-15')
  })
  it('avisa dentro do prazo escolhido', () => {
    const s = (vence_em, aviso_dias = 15) => situacaoDoServico({ vence_em, aviso_dias }, HOJE).estado
    expect([s('2026-11-30'), s('2026-12-01'), s('2026-12-16'), s('2026-12-17'), s('2026-12-17', 30)]).toEqual(['vencido', 'vencendo', 'vencendo', 'em_dia', 'vencendo'])
  })
  it('arquivado não pede ação', () => expect(servicosQuePedemAcao([{ vence_em: '2026-01-01', archived_at: 'x' }, { vence_em: '2026-12-02' }], HOJE)).toHaveLength(1))
  it('fala o prazo em palavras', () => expect([0, 1, 5, -2].map(textoDoPrazo)).toEqual(['vence hoje', 'vence amanhã', 'vence em 5 dias', 'venceu há 2 dia(s)']))
})
