// Modelos de prospecção: uma abordagem completa (abertura, versão curta, retornos) que vale para
// QUALQUER nicho. O texto do modelo usa [PLURAL], [PUBLICO], [ACAO] e [CONSEQUENCIA], que mudam
// conforme o nicho do lead. Assim um modelo novo já funciona para todos os nichos, inclusive os futuros.
//
// Os "funis do nicho" (coleções antigas, como Arquitetos e Barbearias) continuam existindo como um
// modelo à parte, só para os nichos que têm um funil próprio.
import { nicheInfo, nicheKey } from './nichos'

export const FUNIL = 'Funil do nicho'
export const PREFIXO_MODELO = 'Modelo: '

// coleção de um modelo geral: "Modelo: Análise sem compromisso"
export const colecaoDoModelo = (nome) => PREFIXO_MODELO + String(nome || '').trim()
export const ehColecaoDeModelo = (col) => String(col || '').startsWith(PREFIXO_MODELO)
export const nomeDoModelo = (col) => String(col || '').slice(PREFIXO_MODELO.length)

// ---- perfil do nicho (quem o lead atende e o que o site resolve) ----------------------------
const POR_AREA = {
  'Saúde': { publico: 'dos pacientes', acao: 'marcar a primeira consulta', consequencia: 'Quem procura esse atendimento em [CIDADE] costuma escolher quem mostra os serviços, o endereço e um botão direto para o WhatsApp.' },
  'Jurídico e negócios': { publico: 'das pessoas', acao: 'contratar um profissional', consequencia: 'Quem precisa desse serviço costuma conferir as áreas de atuação e a credibilidade antes de ligar, e sem um site essa primeira impressão se perde.' },
  'Casa e construção': { publico: 'dos clientes', acao: 'pedir um orçamento', consequencia: 'Quem procura esse serviço em [CIDADE] costuma comparar trabalhos feitos antes de pedir orçamento, e sem um site fica difícil mostrar o seu.' },
  'Beleza e bem-estar': { publico: 'dos clientes', acao: 'agendar um horário', consequencia: 'Quem procura esse serviço em [CIDADE] costuma escolher quem mostra os trabalhos e deixa o agendamento fácil pelo WhatsApp.' },
  'Educação': { publico: 'dos alunos e responsáveis', acao: 'escolher onde estudar', consequencia: 'Quem procura esse serviço costuma comparar opções pela internet antes de ligar, e sem um site a primeira impressão se perde.' },
  'Alimentação': { publico: 'dos clientes', acao: 'fazer um pedido', consequencia: 'Quem procura esse serviço em [CIDADE] costuma olhar cardápio e endereço antes de decidir, e sem um site isso fica espalhado.' },
}
const PADRAO = { publico: 'dos clientes', acao: 'entrar em contato', consequencia: 'Sem um site, quem pesquisa em [CIDADE] não encontra os serviços, o endereço e um botão direto para o WhatsApp, e acaba escolhendo outra empresa.' }

// perfis específicos (substituem o padrão da área)
const ESPECIFICOS = {
  nutricionista: { publico: 'dos pacientes', acao: 'marcar a primeira consulta', consequencia: 'Quem procura nutricionista em [CIDADE] acaba marcando com quem aparece com um site claro, com os serviços e um botão direto para o WhatsApp.' },
  fisioterapeuta: { publico: 'dos pacientes', acao: 'agendar a primeira sessão', consequencia: 'Quem procura fisioterapia em [CIDADE] costuma escolher quem mostra os tratamentos e o endereço de forma clara, com um botão direto para o WhatsApp.' },
  dentista: { publico: 'dos pacientes', acao: 'marcar uma avaliação', consequencia: 'Sem um site, o paciente não vê os tratamentos, o consultório e o endereço antes de marcar, e acaba escolhendo o dentista que mostra isso.' },
  'clinica odontologica': { publico: 'dos pacientes', acao: 'marcar uma avaliação', consequencia: 'Sem um site, o paciente não vê os tratamentos, a equipe e o endereço antes de marcar, e acaba escolhendo a clínica que mostra isso.' },
  advogado: { publico: 'das pessoas', acao: 'procurar um advogado', consequencia: 'Quem precisa de um advogado costuma conferir as áreas de atuação e a credibilidade antes de ligar, e sem um site essa primeira impressão se perde.' },
  'escritorio de advocacia': { publico: 'das pessoas', acao: 'procurar um advogado', consequencia: 'Quem precisa de um advogado costuma conferir as áreas de atuação e a credibilidade antes de ligar, e sem um site essa primeira impressão se perde.' },
  clinica: { publico: 'dos pacientes', acao: 'escolher onde se tratar', consequencia: 'Sem um site, o paciente não vê as especialidades, a equipe, o endereço e os convênios num lugar só, e acaba escolhendo a clínica que mostra isso.' },
}

const PREPOSICAO = /^(de|da|do|das|dos|e|em|para|com)$/i

// "dentista" → "dentistas", "contador" → "contadores", "advogado trabalhista" → "advogados trabalhistas",
// "clínica de ortodontia" → "clínicas de ortodontia", "Enfermeiro (home care)" → "enfermeiros"
export function pluralDoNicho(niche) {
  const s = String(niche || '').trim().toLowerCase().replace(/\s*\(.*?\)\s*/g, ' ').trim()
  if (!s) return 'profissionais'
  const palavras = s.split(/\s+/)
  const corte = palavras.findIndex((w, i) => i > 0 && PREPOSICAO.test(w))
  const cabeca = corte === -1 ? palavras : palavras.slice(0, corte)
  const resto = corte === -1 ? [] : palavras.slice(corte)
  const plural = (w) => {
    if (/s$/.test(w)) return w
    if (/ão$/.test(w)) return w.replace(/ão$/, 'ões')
    if (/[rz]$/.test(w)) return w + 'es'
    if (/l$/.test(w)) return w.replace(/l$/, 'is')
    if (/m$/.test(w)) return w.replace(/m$/, 'ns')
    return w + 's'
  }
  return [...cabeca.map(plural), ...resto].join(' ')
}

// tudo o que um modelo precisa saber sobre o nicho do lead
export function perfilDoNicho(niche) {
  const info = nicheInfo(niche)
  const k = nicheKey(niche)
  const base = ESPECIFICOS[k] || POR_AREA[info.area] || PADRAO
  return { plural: pluralDoNicho(niche), ...base }
}

// variáveis extras para preencher os textos dos modelos
export function variaveisDoModelo(niche) {
  const p = perfilDoNicho(niche)
  return { PLURAL: p.plural, PUBLICO: p.publico, ACAO: p.acao, CONSEQUENCIA: p.consequencia }
}

// ---- modelos disponíveis -------------------------------------------------------------------
// playbooks: linhas da tabela. Retorna [{ nome, geral, colecao?, qtd }] (os gerais primeiro)
export function listarModelos(playbooks) {
  const por = new Map()
  ;(playbooks || []).filter((p) => !p.archived_at && p.code && ehColecaoDeModelo(p.collection)).forEach((p) => {
    const nome = nomeDoModelo(p.collection)
    por.set(nome, (por.get(nome) || 0) + 1)
  })
  const gerais = [...por.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')).map(([nome, qtd]) => ({ nome, geral: true, qtd }))
  return [...gerais, { nome: FUNIL, geral: false, qtd: 0 }]
}

// scripts que o modelo escolhido usa para o lead. Funil do nicho: coleção do nicho (se existir).
// Devolve { itens, colecao, aviso }.
export function scriptsDoModelo({ modelo, niche, playbooks, colecaoDoNicho }) {
  const vivos = (playbooks || []).filter((p) => !p.archived_at && p.code)
  if (modelo && modelo !== FUNIL) {
    const col = colecaoDoModelo(modelo)
    return { itens: vivos.filter((p) => p.collection === col), colecao: col, aviso: '' }
  }
  if (colecaoDoNicho) return { itens: vivos.filter((p) => p.collection === colecaoDoNicho), colecao: colecaoDoNicho, aviso: '' }
  return { itens: [], colecao: '', aviso: `O nicho ${niche || 'deste lead'} não tem funil próprio. Escolha um modelo geral.` }
}
