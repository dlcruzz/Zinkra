import { describe, it, expect } from 'vitest'
import { pluralDoNicho, perfilDoNicho, variaveisDoModelo, listarModelos, scriptsDoModelo, FUNIL, colecaoDoModelo } from './modelos'

describe('pluralDoNicho', () => {
  it('pluraliza nichos comuns', () => {
    expect(pluralDoNicho('Dentista')).toBe('dentistas')
    expect(pluralDoNicho('Contador')).toBe('contadores')
    expect(pluralDoNicho('Advogado trabalhista')).toBe('advogados trabalhistas')
    expect(pluralDoNicho('Clínica de ortodontia')).toBe('clínicas de ortodontia')
    expect(pluralDoNicho('Enfermeiro (home care)')).toBe('enfermeiros')
    expect(pluralDoNicho('')).toBe('profissionais')
  })
})

describe('perfilDoNicho', () => {
  it('usa o perfil específico e cai no da área ou no padrão', () => {
    expect(perfilDoNicho('Dentista').acao).toBe('marcar uma avaliação')
    expect(perfilDoNicho('Cardiologista').publico).toBe('dos pacientes')
    expect(perfilDoNicho('Nicho que não existe').acao).toBe('entrar em contato')
  })
  it('entrega as variáveis do modelo', () => {
    const v = variaveisDoModelo('Fisioterapeuta')
    expect(v.PLURAL).toBe('fisioterapeutas')
    expect(Object.keys(v).sort()).toEqual(['ACAO', 'CONSEQUENCIA', 'PLURAL', 'PUBLICO'])
  })
})

describe('modelos', () => {
  const pb = [
    { collection: colecaoDoModelo('Análise'), code: 'AN1' },
    { collection: colecaoDoModelo('Análise'), code: 'AN2' },
    { collection: colecaoDoModelo('Prévia'), code: 'PR1' },
    { collection: colecaoDoModelo('Antigo'), code: 'AT1', archived_at: '2026-01-01' },
    { collection: 'Arquitetos', code: 'AR1' },
  ]
  it('lista modelos gerais e o funil, sem os arquivados', () => {
    expect(listarModelos(pb).map((m) => m.nome)).toEqual(['Análise', 'Prévia', FUNIL])
  })
  it('modelo geral serve qualquer nicho', () => {
    expect(scriptsDoModelo({ modelo: 'Análise', niche: 'Dentista', playbooks: pb, colecaoDoNicho: null }).itens).toHaveLength(2)
  })
  it('funil usa a coleção do nicho ou avisa', () => {
    expect(scriptsDoModelo({ modelo: FUNIL, niche: 'Arquiteto', playbooks: pb, colecaoDoNicho: 'Arquitetos' }).itens).toHaveLength(1)
    expect(scriptsDoModelo({ modelo: FUNIL, niche: 'Dentista', playbooks: pb, colecaoDoNicho: null }).aviso).toMatch(/não tem funil/)
  })
})
