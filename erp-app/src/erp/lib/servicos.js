// Serviços do cliente que vencem (hospedagem, domínio…): só datas e avisos. Dinheiro fica em financeiro.js.
import { today } from './format'

export const TIPOS_SERVICO = { hospedagem: 'Hospedagem', dominio: 'Domínio', banco: 'Banco de dados', email: 'E-mail', outro: 'Outro serviço' }
export const PERIODOS_SERVICO = { mensal: 'Todo mês', anual: 'Todo ano' }
export const QUEM_PAGA = { cliente: 'O cliente paga', zinkra: 'A Zinkra paga' }

const diasEntre = (de, ate) => Math.round((Date.parse(ate + 'T12:00:00') - Date.parse(de + 'T12:00:00')) / 864e5)

// mesma data no período seguinte; dia que não existe no mês vira o último dia dele
export function proximaRenovacao(data, periodo) {
  const [y, m, d] = data.split('-').map(Number)
  const total = y * 12 + (m - 1) + (periodo === 'anual' ? 12 : 1)
  const ano = Math.floor(total / 12), mes = (total % 12) + 1
  const ultimo = new Date(ano, mes, 0).getDate()
  return `${ano}-${String(mes).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`
}

// vencido | vencendo (dentro do prazo de aviso) | em_dia
export function situacaoDoServico(s, hoje = today()) {
  const dias = diasEntre(hoje, s.vence_em)
  const aviso = s.aviso_dias ?? 15
  return { dias, estado: dias < 0 ? 'vencido' : dias <= aviso ? 'vencendo' : 'em_dia' }
}

export function servicosQuePedemAcao(lista = [], hoje = today()) {
  return lista.filter((s) => !s.archived_at && situacaoDoServico(s, hoje).estado !== 'em_dia')
}

export function textoDoPrazo(dias) {
  if (dias === 0) return 'vence hoje'
  if (dias === 1) return 'vence amanhã'
  return dias > 0 ? `vence em ${dias} dias` : `venceu há ${-dias} dia(s)`
}
