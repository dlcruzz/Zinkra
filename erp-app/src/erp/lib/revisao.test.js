import { describe, it, expect } from 'vitest'
import { datasSuspeitas, gravacoesDaRevisao } from './revisao'
import { erroDaData } from './format'

const HOJE = '2026-11-30'
const criado = (dia) => `${dia}T15:00:00-03:00`

describe('datas suspeitas (casos reais de nov/2026)', () => {
  const fin = {
    valores: [{ id: 'v1', project_id: 'king', kind: 'base', amount_cents: 320000, on_date: '2026-09-15', created_at: criado('2026-11-07') }],
    recebimentos: [
      { id: 'r1', project_id: 'king', amount_cents: 260000, received_on: '2026-09-10', created_at: criado('2026-11-07') },
      { id: 'r2', project_id: 'king', amount_cents: 30000, received_on: '2026-11-09', created_at: criado('2026-11-09') },
      { id: 'r3', project_id: 'king', amount_cents: 15900, received_on: '2026-11-27', created_at: criado('2026-11-28') },
      { id: 'r4', project_id: 'king', amount_cents: 35000, received_on: '2026-12-15', created_at: criado('2026-11-30') },
    ],
  }
  const lista = datasSuspeitas({ fin, hoje: HOJE })
  const motivos = (id) => lista.find((x) => x.id === id)?.motivos.join(' | ')
  it('data digitada muito depois', () => expect(motivos('v1')).toMatch('53 dias depois'))
  it('dinheiro antes da venda', () => expect(motivos('r1')).toMatch('dinheiro antes da venda'))
  it('data igual ao dia do cadastro', () => expect(motivos('r2')).toBe('é o dia do cadastro'))
  it('lançada no dia seguinte não é suspeita', () => expect(motivos('r3')).toBeUndefined())
  it('dinheiro com data no futuro', () => expect(motivos('r4')).toMatch('data no futuro'))
  it('o que já foi conferido sai da lista', () => {
    const conferido = { ...fin, valores: [{ ...fin.valores[0], data_conferida_em: criado('2026-11-30') }] }
    expect(datasSuspeitas({ fin: conferido, hoje: HOJE }).map((x) => x.id)).not.toContain('v1')
  })
})

describe('salvar a revisão', () => {
  const item = { tabela: 'project_recebimentos', campo: 'received_on', id: 'r', data: '2026-11-28', linha: { comissao_pagamento_id: 'p' } }
  it('sem mudar nada e sem marcar, não grava', () => expect(gravacoesDaRevisao(item, { data: '2026-11-28', conferida: false })).toEqual([]))
  it('"está certa" só marca a conferência', () => {
    expect(gravacoesDaRevisao(item, { conferida: true }, { agora: 'x' })).toEqual([{ tabela: 'project_recebimentos', id: 'r', patch: { data_conferida_em: 'x' } }])
  })
  it('mudar a data leva junto o repasse do mesmo dia', () => {
    const g = gravacoesDaRevisao(item, { data: '2026-11-27' }, { agora: 'x', pagamentos: [{ id: 'p', paid_on: '2026-11-28' }] })
    expect(g.map((x) => [x.tabela, x.patch.received_on || x.patch.paid_on])).toEqual([['project_recebimentos', '2026-11-27'], ['project_comissao_pagamentos', '2026-11-27']])
  })
  it('sem a coluna no banco, grava só a data', () => {
    expect(gravacoesDaRevisao(item, { data: '2026-11-27', conferida: true }, { temColuna: false })[0].patch).toEqual({ received_on: '2026-11-27' })
  })
})

describe('data obrigatória', () => {
  it('vazia não passa', () => expect(erroDaData('')).toBe('Informe a data.'))
  it('dinheiro no futuro não passa', () => expect(erroDaData('2999-01-01')).toMatch('futuro'))
  it('previsão pode ser no futuro', () => expect(erroDaData('2999-01-01', { futuro: true })).toBe(''))
  it('data passada passa', () => expect(erroDaData('2026-01-01')).toBe(''))
})
