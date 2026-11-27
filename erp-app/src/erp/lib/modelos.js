// Modelos de prospecção: uma abordagem completa (abertura, versão curta, retornos) que vale para
// QUALQUER nicho. O texto do modelo usa [PLURAL], [PUBLICO], [ACAO] e [CONSEQUENCIA], que mudam
// conforme o nicho do lead. Assim um modelo novo já funciona para todos os nichos, inclusive os futuros.
//
import { nicheInfo, nicheKey } from './nichos'
import { fillTemplate, MONTHS } from './format'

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
// Todo modelo vale para todos os nichos. playbooks: linhas da tabela. Retorna [{ nome, qtd }]
export function listarModelos(playbooks) {
  const por = new Map()
  ;(playbooks || []).filter((p) => !p.archived_at && p.code && ehColecaoDeModelo(p.collection)).forEach((p) => {
    const nome = nomeDoModelo(p.collection)
    por.set(nome, (por.get(nome) || 0) + 1)
  })
  return [...por.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')).map(([nome, qtd]) => ({ nome, qtd }))
}

// scripts que o modelo escolhido usa (os mesmos para qualquer nicho)
export function scriptsDoModelo({ modelo, playbooks }) {
  const col = colecaoDoModelo(modelo)
  return (playbooks || []).filter((p) => !p.archived_at && p.code && p.collection === col)
}

// ---- preenchimento da mensagem -------------------------------------------------------------
// Garante que NENHUM [CAMPO] chega ao cliente. Faltou o dado? Entra uma versão que funciona sozinha:
// sem nome do contato → "Oi, tudo bem?" ; sem cidade → some o "em [CIDADE]" ; sem bairro → "sua região".
export function preencherMensagem(body, lead = {}, agora = new Date()) {
  const cidade = String(lead?.city || '').trim()
  const bairro = String(lead?.neighborhood || '').trim()
  const nicho = String(lead?.niche || '').trim()
  let t = fillTemplate(String(body || ''), variaveisDoModelo(nicho)) // [CONSEQUENCIA] traz [CIDADE] dentro
  t = cidade
    ? t.replace(/\[CIDADE\]/g, cidade)
    : t.replace(/\s+(aqui em|em|de|na|no|da região de)\s+\[CIDADE\]/g, '').replace(/\[CIDADE\]/g, 'sua região')
  t = fillTemplate(t, {
    EMPRESA: String(lead?.company || '').trim() || 'sua empresa',
    NICHO: nicho.toLowerCase() || 'sua área',
    BAIRRO: bairro || 'sua região',
    MES: MONTHS[agora.getMonth()],
  })
  // scripts antigos citavam "São Paulo" fixo: troca pela cidade do lead quando ele é de outro lugar
  if (cidade && !/^s[aã]o paulo$/i.test(cidade)) t = t.replace(/\b(em|de|aqui em|da região de) São Paulo\b/g, `$1 ${cidade}`)
  // sem nome do contato: "Falo com [NOME]" vira "Falo com o responsável"; "Oi, [NOME]!" vira "Oi!"
  t = t.replace(/com (a |o )?\[NOME\],?/g, 'com o responsável').replace(/pra \[NOME\]/g, 'pro responsável').replace(/,? ?\[NOME\]/g, '')
  // rede de segurança: qualquer outro [CAMPO] que sobrou é retirado
  t = t.replace(/ ?\[[A-ZÇÃÕÉÊÍÓÚ_]+\]/g, '')
  return t.replace(/[ \t]{2,}/g, ' ').replace(/ +([,!?.])/g, '$1').replace(/ +\n/g, '\n').trim()
}

// o texto ainda tem algum [CAMPO] solto? (usado para avisar em Playbooks)
export const temCampoSolto = (texto) => /\[[A-ZÇÃÕÉÊÍÓÚ_]+\]/.test(String(texto || ''))
