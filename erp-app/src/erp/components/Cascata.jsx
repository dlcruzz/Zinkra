import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { brl, dmy, today, MONTHS } from '../lib/format'
import { resultadoDaJanela, metaDoMes, JANELAS_FATURAMENTO } from '../lib/financeiro'
import { CountUp } from './ui'

// As mesmas definições do cálculo (lib/financeiro.js -> resultado). O "?" mostra cada uma.
const PASSOS = [
  ['faturado', 'Faturado', 'Valor fechado com os clientes no período: cada item de comanda na data dele (mensalidade conta uma vez por mês), menos descontos, mais o que entrou do SaaS. Não quer dizer que o dinheiro entrou.'],
  ['recebido', 'Recebido', 'Dinheiro que caiu na conta no período, já sem a taxa do cartão. Acerto feito descontando comissão não entra aqui.'],
  ['comissao', 'Comissão', 'O que você pagou aos parceiros no período, mais o que ainda deve sobre o dinheiro que entrou no período.'],
  ['lucro', 'Lucro', 'Recebido menos comissão. A taxa do cartão já saiu antes de o dinheiro cair, por isso não é descontada de novo. As despesas da empresa vão entrar com o extrato do banco.'],
]
const PREVISTO = 'Quanto sobra das vendas do período quando tudo for recebido: faturado menos taxa do cartão menos a comissão dessas vendas.'
const MARGEM = 'Lucro dividido pelo faturado. Fica sem número quando não há faturado ou quando o lucro é maior que ele, porque entrou dinheiro de vendas anteriores.'

// frases que explicam a distância entre o que foi vendido e o que sobrou
export function frasesDoResultado(r, tudo = false) {
  const d = r.diferenca
  const neste = tudo ? '' : ' neste período'
  const f = []
  r.parceiros.forEach((p) => {
    if (p.paga) f.push([p.paga, `foram para ${p.nome}.`])
    if (p.aPagar) f.push([p.aPagar, `ainda vão para ${p.nome}.`])
  })
  if (d.taxa) f.push([d.taxa, 'ficam com a maquininha do cartão.'])
  if (d.aindaNaoCaiu) f.push([d.aindaNaoCaiu, `do que foi vendido${neste} ainda não caiu.`])
  if (d.deVendasDeFora) f.push([d.deVendasDeFora, 'que caíram são de vendas anteriores a este período.'])
  if (d.caiuForaDoPeriodo) f.push([d.caiuForaDoPeriodo, 'destas vendas já tinham caído antes deste período.'])
  if (d.acertos) f.push([d.acertos, 'foram acertados descontando comissão, sem passar pela conta.'])
  if (d.ajusteDesconto) f.push([Math.abs(d.ajusteDesconto), 'são desconto sobre venda de outro período.'])
  if (d.acimaDoCombinado) f.push([d.acimaDoCombinado, 'caíram acima do valor combinado. Confira os projetos.'])
  return f
}

function Comparacao({ atual, antes, inverso }) {
  if (antes === null || antes === undefined) return <span className="cas-antes">desde o começo</span>
  const dif = atual - antes
  const pct = antes > 0 ? Math.round((dif / antes) * 100) : null
  const bom = inverso ? dif <= 0 : dif >= 0
  return (
    <span className="cas-antes">
      {dif !== 0 && pct !== null ? <b className={bom ? 'ok' : 'bad'}>{dif > 0 ? '+' : '−'}{Math.abs(pct)}% </b> : null}
      antes {brl(antes)}
    </span>
  )
}

function Linhas({ passo, r }) {
  if (passo === 'lucro') {
    return (
      <div className="tbl-wrap"><table className="tbl empilha">
        <thead><tr><th>Cliente · projeto</th><th className="r">Faturado</th><th className="r">Recebido</th><th className="r">Comissão</th><th className="r">Lucro</th></tr></thead>
        <tbody>
          {r.porOrigem.map((o) => (
            <tr key={o.origem}>
              <td data-l="Origem">{o.projectId ? <Link to={`/erp/projetos/${o.projectId}`}>{o.origem}</Link> : o.origem}</td>
              <td data-l="Faturado" className="num r">{brl(o.faturado)}</td>
              <td data-l="Recebido" className="num r">{brl(o.recebido)}</td>
              <td data-l="Comissão" className="num r">{brl(o.comissao)}</td>
              <td data-l="Lucro" className="num r">{brl(o.lucro)}</td>
            </tr>
          ))}
          {!r.porOrigem.length ? <tr><td colSpan={5} className="lbl">Nada neste período.</td></tr> : null}
        </tbody>
      </table></div>
    )
  }
  const linhas = r.linhas[passo]
  return (
    <div className="tbl-wrap"><table className="tbl empilha">
      <thead><tr><th>Data</th><th>Cliente · projeto</th><th>O quê</th><th className="r">Valor</th></tr></thead>
      <tbody>
        {linhas.map((x, i) => (
          <tr key={i}>
            <td data-l="Data" className="num">{dmy(x.data)}</td>
            <td data-l="Origem">{x.projectId ? <Link to={`/erp/projetos/${x.projectId}`}>{x.origem}</Link> : x.origem}</td>
            <td data-l="O quê" className="lbl">{x.situacao ? `${x.parceiro || 'parceiro'} · ${x.situacao === 'paga' ? 'paga' : 'ainda a pagar'}` : x.descricao}</td>
            <td data-l="Valor" className="num r">{brl(x.valor)}</td>
          </tr>
        ))}
        {!linhas.length ? <tr><td colSpan={4} className="lbl">Nada neste período.</td></tr> : null}
      </tbody>
    </table></div>
  )
}

// Primeira coisa da Visão geral: Faturado → Recebido → Comissão → Lucro, com a diferença explicada em frases.
// `janela` vinda de fora: a página tem um seletor de período só, que vale para tudo.
export default function Cascata({ w, janela: deFora }) {
  const hoje = today()
  const [propria, setJanela] = useState('mes')
  const janela = deFora || propria
  const [aberto, setAberto] = useState(null)
  const [ajuda, setAjuda] = useState(null)
  const { periodo, atual, anterior } = useMemo(() => resultadoDaJanela(w, janela, hoje), [w, janela, hoje])
  const frases = frasesDoResultado(atual, janela === 'tudo')
  const meta = useMemo(() => metaDoMes(w, hoje), [w, hoje])
  const opcoes = [...JANELAS_FATURAMENTO.map((j) => [j.id, j.rotulo]), ['tudo', 'Tudo']]
  const textoAjuda = ajuda === 'previsto' ? PREVISTO : ajuda === 'margem' ? MARGEM : PASSOS.find((p) => p[0] === ajuda)?.[2]
  const duvida = (id, nome) => (
    <button type="button" className="cas-ajuda" aria-label={`O que é ${nome}`} aria-expanded={ajuda === id} onClick={() => setAjuda(ajuda === id ? null : id)}>?</button>
  )

  return (
    <section className="cas" aria-label="Resultado da Zinkra">
      <div className="cas-topo">
        <h2>Resultado · {periodo.legenda}</h2>
        {deFora ? null : (
          <div className="cas-janelas" role="group" aria-label="Período">
            {opcoes.map(([id, rotulo]) => (
              <button key={id} type="button" aria-pressed={janela === id} onClick={() => setJanela(id)}>{rotulo}</button>
            ))}
          </div>
        )}
      </div>

      <ol className="cas-passos">
        {PASSOS.map(([id, nome]) => (
          <li key={id} className={`cas-passo ${id} ${aberto === id ? 'on' : ''}`}>
            <div className="cas-nome"><span>{nome}</span>{duvida(id, nome)}</div>
            <button type="button" className="cas-valor num" aria-expanded={aberto === id} title="Ver de onde vem" onClick={() => setAberto(aberto === id ? null : id)}>
              <CountUp value={brl(atual[id])} />
            </button>
            <Comparacao atual={atual[id]} antes={anterior ? anterior[id] : null} inverso={id === 'comissao'} />
            {id === 'comissao' && atual.comissao ? <span className="cas-antes">paga {brl(atual.comissaoPaga)} · a pagar {brl(atual.comissaoAPagar)}</span> : null}
          </li>
        ))}
      </ol>

      {textoAjuda ? <p className="cas-explica" role="note">{textoAjuda}</p> : null}

      <dl className="cas-extra">
        <div><dt>Lucro previsto {duvida('previsto', 'lucro previsto')}</dt><dd className="num">{brl(atual.lucroPrevisto)}</dd></div>
        <div><dt>Margem {duvida('margem', 'margem')}</dt><dd className="num">{atual.margem === null ? '—' : `${atual.margem.toLocaleString('pt-BR')}%`}</dd></div>
        {meta ? <div><dt>Meta de {MONTHS[Number(hoje.slice(5, 7)) - 1]}</dt><dd className="num">{brl(meta.faturado)} de {brl(meta.meta)} ({meta.pct}%)</dd></div> : null}
      </dl>

      {frases.length ? (
        <ul className="cas-frases">
          {frases.map(([valor, texto]) => <li key={texto}><b className="num">{brl(valor)}</b> {texto}</li>)}
        </ul>
      ) : <p className="lbl">{atual.faturado || atual.recebido ? 'Tudo o que foi vendido caiu, sem taxa e sem comissão.' : 'Nada vendido nem recebido neste período.'}</p>}

      {aberto ? (
        <div className="cas-detalhe">
          <div className="cas-topo"><h3>De onde vem: {PASSOS.find((p) => p[0] === aberto)[1].toLowerCase()}</h3><button type="button" className="btn s" onClick={() => setAberto(null)}>Fechar</button></div>
          <Linhas passo={aberto} r={atual} />
        </div>
      ) : <p className="lbl">Toque em um número para ver de onde ele vem.</p>}
    </section>
  )
}
