import React from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMeta } from '../components/Shell'
import { useWorld } from '../lib/world'
import { brl } from '../lib/format'
import { periodoDaJanela, vendasDoPeriodo, OPCOES_PERIODO } from '../lib/financeiro'
import BlocoVendas, { SeletorPeriodo, Indicador, ListaDeVendas } from '../components/Vendas'
import { PageHead, Loading, ErrorBox } from '../components/ui'

export default function Vendas() {
  useMeta('Vendas', 'Vendas feitas')
  const [params, setParams] = useSearchParams()
  const pedido = params.get('p')
  const janela = OPCOES_PERIODO.some(([id]) => id === pedido) ? pedido : 'mes'
  const { data: w, loading, error, reload } = useWorld()
  if (error) return <div className="page"><ErrorBox error={error} onRetry={reload} /></div>
  if (loading || !w) return <Loading page rows={8} />
  const periodo = periodoDaJanela(janela)
  const v = vendasDoPeriodo(w, { de: periodo.de, ate: periodo.ate })

  return (
    <div className="page">
      <PageHead title="Vendas feitas" sub="Cada valor fechado com cliente. Para lançar uma venda, abra o projeto.">
        <SeletorPeriodo value={janela} onChange={(p) => setParams({ p })} />
        <Link className="btn" to="/erp/propostas">Propostas</Link>
        <Link className="btn p" to="/erp/projetos">Abrir projetos</Link>
      </PageHead>
      <BlocoVendas w={w} janela={janela} />
      <div className="ind-grade">
        <Indicador icone="cifrao" nome="Valor médio por venda" valor={brl(v.ticket)} apoio={`${v.quantidade} venda(s)`} />
        <Indicador icone="down" nome="Falta cair destas vendas" valor={brl(v.vendas.reduce((a, x) => a + x.falta, 0))} apoio="já sem a taxa do cartão" />
      </div>
      <section className="card" style={{ padding: '14px 18px' }} aria-label="Lista de vendas">
        <ListaDeVendas vendas={v.vendas} />
      </section>
    </div>
  )
}
