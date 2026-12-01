import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { brl, dm, dmy, monthLabel } from '../lib/format'
import { OPCOES_PERIODO, periodoDaJanela, vendasDoPeriodo } from '../lib/financeiro'
import { CountUp, Select } from './ui'
import { AreaVendas } from './charts'
import { Icon } from '../lib/icons'

// Um seletor de período, usado no topo das páginas.
export function SeletorPeriodo({ value, onChange }) {
  return <Select value={value} onChange={(v) => onChange(v || 'mes')} options={OPCOES_PERIODO} aria-label="Período" style={{ width: 176 }} />
}

// Um indicador: nome com ícone, número grande e uma linha de apoio. Com `to`, o quadro abre a origem.
export function Indicador({ icone, nome, valor, apoio, alerta, to, grande }) {
  const miolo = (
    <>
      <span className="ind-nome"><Icon name={icone} size={13} />{nome}</span>
      <b className={`ind-valor num ${grande ? 'g' : ''} ${alerta ? 'bad' : ''}`}><CountUp value={valor} /></b>
      {apoio ? <span className="ind-apoio">{apoio}</span> : null}
    </>
  )
  return to ? <Link className="ind" to={to}>{miolo}</Link> : <div className="ind">{miolo}</div>
}

export function ListaDeVendas({ vendas, limite }) {
  const lista = limite ? vendas.slice(0, limite) : vendas
  return (
    <div className="tbl-wrap"><table className="tbl empilha">
      <thead><tr><th>Data</th><th>Cliente · projeto</th><th>O que foi vendido</th><th className="r">Valor</th><th className="r">Falta cair</th></tr></thead>
      <tbody>
        {lista.map((v, i) => (
          <tr key={`${v.id}-${v.data}-${i}`}>
            <td data-l="Data" className="num">{dmy(v.data)}</td>
            <td data-l="Cliente">{v.projectId ? <Link to={`/erp/projetos/${v.projectId}`}>{v.origem}</Link> : v.origem}</td>
            <td data-l="Venda" className="lbl">{v.descricao}</td>
            <td data-l="Valor" className="num r">{brl(v.valor)}</td>
            <td data-l="Falta cair" className={`num r ${v.falta ? 'warn' : 'lbl'}`}>{v.falta ? brl(v.falta) : 'caiu'}</td>
          </tr>
        ))}
        {!lista.length ? <tr><td colSpan={5} className="lbl">Nenhuma venda neste período.</td></tr> : null}
      </tbody>
    </table></div>
  )
}

// Bloco "Vendas": total, quantidade e o gráfico. Tocar num ponto do gráfico abre as vendas daquele trecho.
export default function BlocoVendas({ w, janela }) {
  const [escolhido, setEscolhido] = useState(null)
  const periodo = periodoDaJanela(janela)
  const { atual, anterior } = useMemo(() => ({
    atual: vendasDoPeriodo(w, { de: periodo.de, ate: periodo.ate }),
    anterior: periodo.anterior ? vendasDoPeriodo(w, periodo.anterior) : null,
  }), [w, janela]) // eslint-disable-line react-hooks/exhaustive-deps
  const trecho = escolhido !== null ? atual.serie[escolhido] : null
  const doTrecho = trecho ? atual.vendas.filter((v) => v.data >= trecho.de && v.data <= trecho.ate) : []
  const antes = (texto) => (anterior ? `período anterior: ${texto}` : 'desde o começo')
  const nomeDoTrecho = trecho && (atual.passo === 'dia' ? dmy(trecho.de) : atual.passo === 'mês' ? monthLabel(trecho.de.slice(0, 7)) : `${dm(trecho.de)} a ${dm(trecho.ate)}`)

  return (
    <>
      <div className="secao">
        <h2>Vendas</h2>
        <span className="lbl">Valor fechado com os clientes, {periodo.legenda}</span>
      </div>
      <div className="ind-dois">
        <Indicador grande icone="trend" nome="Vendas realizadas" valor={brl(atual.valor)} apoio={antes(brl(anterior?.valor || 0))} to={`/erp/vendas?p=${janela}`} />
        <Indicador grande icone="check" nome="Quantidade de vendas" valor={String(atual.quantidade)} apoio={antes(String(anterior?.quantidade || 0))} to={`/erp/vendas?p=${janela}`} />
      </div>
      <section className="card graf-card" aria-label="Vendas ao longo do tempo">
        <div className="secao">
          <h2>Vendas ao longo do tempo</h2>
          <span className="lbl">Valor fechado por {atual.passo}. Toque num ponto para ver as vendas.</span>
        </div>
        <AreaVendas serie={atual.serie} passo={atual.passo} escolhido={escolhido} onEscolher={setEscolhido} />
        {trecho ? (
          <div className="cas-detalhe">
            <div className="cas-topo"><h3>{nomeDoTrecho}: {brl(trecho.valor)}</h3><button type="button" className="btn s" onClick={() => setEscolhido(null)}>Fechar</button></div>
            <ListaDeVendas vendas={doTrecho} />
          </div>
        ) : null}
      </section>
    </>
  )
}
