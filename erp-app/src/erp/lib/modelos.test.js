import { describe, it, expect } from 'vitest'
import { pluralDoNicho, perfilDoNicho, variaveisDoModelo, listarModelos, scriptsDoModelo, colecaoDoModelo, preencherMensagem, temCampoSolto } from './modelos'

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
  it('lista só modelos gerais vivos', () => {
    expect(listarModelos(pb).map((m) => m.nome)).toEqual(['Análise', 'Prévia'])
  })
  it('o modelo serve qualquer nicho', () => {
    expect(scriptsDoModelo({ modelo: 'Análise', playbooks: pb })).toHaveLength(2)
  })
})

describe('preencherMensagem', () => {
  const corpo = 'Oi, [NOME], tudo bem? Sou o Danilo, da Zinkra. Crio sites para [PLURAL] em [CIDADE].\nPesquisei a [EMPRESA]. [CONSEQUENCIA]'
  it('preenche tudo para um lead completo', () => {
    const t = preencherMensagem(corpo, { niche: 'Dentista', company: 'Odonto X', city: 'Santos' })
    expect(t).toContain('para dentistas em Santos')
    expect(t).toContain('Pesquisei a Odonto X')
    expect(temCampoSolto(t)).toBe(false)
  })
  it('sem cidade e sem nome continua funcional', () => {
    const t = preencherMensagem(corpo, { niche: 'Nutricionista', company: 'Nutri Y' })
    expect(t.startsWith('Oi, tudo bem?')).toBe(true)
    expect(t).not.toMatch(/ em \./)
    expect(temCampoSolto(t)).toBe(false)
  })
  it('nicho novo e campo desconhecido nunca vazam', () => {
    const t = preencherMensagem('Olá [NOME]! Sites para [PLURAL]. [OUTRO] [VALOR]', { niche: 'Nicho inventado', company: 'Z' })
    expect(temCampoSolto(t)).toBe(false)
    expect(t).toContain('nichos inventados')
  })
  it('sem nenhum dado do lead', () => {
    expect(temCampoSolto(preencherMensagem(corpo, {}))).toBe(false)
  })
})
