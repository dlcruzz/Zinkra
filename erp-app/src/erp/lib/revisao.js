// Datas suspeitas: lista o que provavelmente está com a data errada, para conferir em lote.
// Quem já foi conferido (data_conferida_em preenchida) não volta para a lista.
import { today, localDay } from './format'

export const DIAS_PARA_DESCONFIAR = 7

const diasEntre = (de, ate) => Math.round((Date.parse(ate + 'T12:00:00') - Date.parse(de + 'T12:00:00')) / 864e5)

const FONTES = [
  { chave: 'valores', tabela: 'project_valores', campo: 'on_date', tipo: 'Item da comanda', dinheiro: false },
  { chave: 'recebimentos', tabela: 'project_recebimentos', campo: 'received_on', tipo: 'Recebimento', dinheiro: true },
  { chave: 'pagamentos', tabela: 'project_comissao_pagamentos', campo: 'paid_on', tipo: 'Comissão paga', dinheiro: true },
  { chave: 'abatimentos', tabela: 'project_comissao_abatimentos', campo: 'on_date', tipo: 'Abatimento', dinheiro: true },
]

export function motivosDaData(linha, data, { dinheiro = false, primeiraVenda = null, hoje = today() } = {}) {
  if (!data) return ['sem data']
  const motivos = []
  if (dinheiro && data > hoje) motivos.push('data no futuro')
  const cadastro = linha.created_at ? localDay(linha.created_at) : ''
  if (cadastro && data === cadastro) motivos.push('é o dia do cadastro')
  else if (cadastro && diasEntre(data, cadastro) > DIAS_PARA_DESCONFIAR) motivos.push(`lançada ${diasEntre(data, cadastro)} dias depois: pode ter sido de memória`)
  if (primeiraVenda && data < primeiraVenda) motivos.push('dinheiro antes da venda')
  return motivos
}

export function datasSuspeitas({ fin = {}, saas = {}, hoje = today() } = {}) {
  const primeira = new Map()
  for (const v of fin.valores || []) {
    const d = v.on_date
    if (d && v.kind !== 'desconto' && (!primeira.has(v.project_id) || d < primeira.get(v.project_id))) primeira.set(v.project_id, d)
  }
  const out = []
  const olhar = (f, r, projectId) => {
    if (r.data_conferida_em) return
    const data = r[f.campo]
    const motivos = motivosDaData(r, data, { dinheiro: f.dinheiro, primeiraVenda: f.chave === 'recebimentos' ? primeira.get(projectId) : null, hoje })
    if (!motivos.length) return
    out.push({
      chave: `${f.tabela}:${r.id}`, tabela: f.tabela, campo: f.campo, tipo: f.tipo, dinheiro: f.dinheiro, id: r.id, data, motivos,
      projectId, valor: Number(r.amount_cents) || 0, descricao: r.description || r.reason || r.notes || '', linha: r,
    })
  }
  for (const f of FONTES) for (const r of fin[f.chave] || []) olhar(f, r, r.project_id)
  const sf = { chave: 'saas', tabela: 'saas_recebimentos', campo: 'received_on', tipo: 'Recebimento do SaaS', dinheiro: true }
  for (const r of saas.recebimentos || []) olhar(sf, r, null)
  return out.sort((a, b) => String(a.projectId).localeCompare(String(b.projectId)) || String(a.data).localeCompare(String(b.data)))
}

// O que gravar ao salvar uma linha revisada. Devolve [] quando não há o que fazer.
// `temColuna` = o banco já tem data_conferida_em (arquivo da Etapa 2 rodado).
export function gravacoesDaRevisao(item, { data, conferida }, { temColuna = true, pagamentos = [], agora = new Date().toISOString() } = {}) {
  const mudou = Boolean(data) && data !== item.data
  if (!mudou && !(conferida && temColuna)) return []
  const patch = {
    ...(mudou ? { [item.campo]: data } : {}),
    ...(mudou && item.linha.kind === 'mensalidade' ? { starts_on: data } : {}),
    ...(temColuna ? { data_conferida_em: agora } : {}),
  }
  const out = [{ tabela: item.tabela, id: item.id, patch }]
  // o repasse lançado junto do recebimento anda com ele, se estava na mesma data
  const ligado = mudou && pagamentos.find((p) => p.id === item.linha.comissao_pagamento_id && p.paid_on === item.data)
  if (ligado) out.push({ tabela: 'project_comissao_pagamentos', id: ligado.id, patch: { paid_on: data, ...(temColuna ? { data_conferida_em: agora } : {}) } })
  return out
}
