// Janelas da tela Assinaturas: nova assinatura, encerrar e mensagem para o cliente.
import React, { useState } from 'react'
import { insert, update, notify } from '../lib/data'
import { brl, today, waLink } from '../lib/format'
import { validarValor } from '../lib/financeiro'
import { comandaDoProjeto } from './FinanceiroProjeto'
import { Modal, Field, Select, MoneyInput, DataReal, AsyncButton } from './ui'
import { Icon } from '../lib/icons'

const NOVO = 'novo'
const porNome = (a, b) => a.name.localeCompare(b.name, 'pt-BR')

export function Rodape({ onClose, salvar, texto = 'Salvar' }) {
  return <><button type="button" className="btn" onClick={onClose}>Cancelar</button><AsyncButton className="btn p" onClick={salvar}>{texto}</AsyncButton></>
}

// O que o cliente paga todo mês: de um projeto (hospedagem, manutenção) ou de um produto do SaaS.
export function NovaAssinaturaModal({ w, ligaCliente, onClose }) {
  const produtos = (w.saas?.produtos || []).filter((p) => p.active !== false)
  const [f, setF] = useState({ cliente: '', origem: 'projeto', projeto: NOVO, produto: produtos[0]?.id || '', nome: '', valor: 0, inicio: '', fim: '' })
  const [erro, setErro] = useState('')
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const doCliente = w.projects.filter((p) => p.client_id === f.cliente)
  const escolherCliente = (id) => {
    const manutencao = w.projects.filter((p) => p.client_id === id && p.stage === 'manutencao')
    setF((x) => ({ ...x, cliente: id || '', projeto: manutencao.length === 1 ? manutencao[0].id : NOVO }))
  }
  const parceiro = f.origem === 'projeto' && f.projeto !== NOVO ? (w.fin?.parceiros || []).find((p) => p.project_id === f.projeto) : null

  const salvar = async () => {
    const e = (!f.cliente ? 'Escolha o cliente.' : '')
      || (f.origem === 'projeto' && !f.nome.trim() ? 'Diga o que o cliente paga (ex.: Hospedagem).' : '')
      || (f.origem === 'saas' && !f.produto ? 'Escolha o produto.' : '')
      || validarValor(f.valor)
      || (!f.inicio ? 'Informe o dia da primeira cobrança.' : '')
      || (f.fim && f.fim < f.inicio ? 'O fim não pode ser antes da primeira cobrança.' : '')
    setErro(e)
    if (e) return
    const cliente = w.clients.find((c) => c.id === f.cliente)
    if (f.origem === 'saas') {
      await insert('saas_assinaturas', { produto_id: f.produto, customer: cliente?.name?.trim() || null, amount_cents: f.valor, starts_on: f.inicio, ends_on: f.fim || null, ...(ligaCliente ? { client_id: f.cliente } : {}) })
    } else {
      let projeto = w.projects.find((p) => p.id === f.projeto)
      if (!projeto) {
        projeto = await insert('projects', { client_id: f.cliente, name: `Mensalidade · ${f.nome.trim()}`, stage: 'manutencao', starts_on: f.inicio })
        // se a próxima gravação falhar, o projeto fica criado e é escolhido na nova tentativa
        setF((x) => ({ ...x, projeto: projeto.id }))
      }
      const comanda = await comandaDoProjeto(projeto)
      await insert('project_valores', { project_id: projeto.id, kind: 'mensalidade', amount_cents: f.valor, description: f.nome.trim(), on_date: f.inicio, starts_on: f.inicio, ends_on: f.fim || null, ...(comanda ? { comanda_id: comanda } : {}) })
    }
    notify('Assinatura criada.', 'ok')
    onClose()
  }

  return (
    <Modal title="Nova assinatura" size="sm" onClose={onClose} footer={<Rodape onClose={onClose} salvar={salvar} />}>
      <div className="stack">
        <Field label="Cliente" hint={w.clients.length ? undefined : 'Cadastre o cliente primeiro, em Clientes.'}>
          <Select value={f.cliente} onChange={escolherCliente} placeholder="Escolha o cliente" options={[...w.clients].sort(porNome).map((c) => [c.id, c.name])} autoFocus />
        </Field>
        {produtos.length ? (
          <Field label="É de quê">
            <Select value={f.origem} onChange={(v) => set('origem')(v || 'projeto')} options={[['projeto', 'Serviço para o cliente (hospedagem, manutenção)'], ['saas', 'Produto da Zinkra (SaaS)']]} />
          </Field>
        ) : null}
        {f.origem === 'saas' ? (
          <Field label="Produto"><Select value={f.produto} onChange={set('produto')} options={produtos.map((p) => [p.id, p.name])} /></Field>
        ) : (
          <>
            <Field label="O que o cliente paga"><input className="in" placeholder="Ex.: Hospedagem e manutenção" value={f.nome} onChange={(e) => set('nome')(e.target.value)} /></Field>
            <Field label="Projeto">
              <Select value={f.projeto} onChange={(v) => set('projeto')(v || NOVO)} options={[[NOVO, 'Criar um projeto de mensalidade'], ...doCliente.map((p) => [p.id, p.name])]} />
            </Field>
          </>
        )}
        <Field label="Valor por mês"><MoneyInput value={f.valor} onChange={set('valor')} /></Field>
        <DataReal label="Primeira cobrança" value={f.inicio} onChange={set('inicio')} futuro />
        <Field label="Termina em (opcional)"><input type="date" className="in" value={f.fim} onChange={(e) => set('fim')(e.target.value)} /></Field>
        {f.inicio && f.inicio < today() ? <div className="note info">Os meses de lá até hoje entram como já cobrados. O que o cliente já pagou, registre em "Receber".</div> : null}
        {parceiro?.kind === 'percentual' ? <div className="note y">Este projeto tem comissão de {Number(parceiro.pct)}% para {parceiro.partner_name || 'o parceiro'}, e ela também vale sobre a mensalidade. Se não for o caso, escolha "Criar um projeto de mensalidade".</div> : null}
        {erro ? <div className="note r">{erro}</div> : null}
      </div>
    </Modal>
  )
}

export function EncerrarModal({ assinatura: a, onClose }) {
  const [ate, setAte] = useState(a.ate || '')
  const [erro, setErro] = useState('')
  const salvar = async () => {
    const e = !ate ? 'Informe até quando cobrar.' : ate < a.desde ? 'O fim não pode ser antes da primeira cobrança.' : ''
    setErro(e)
    if (e) return
    await update(a.origem === 'saas' ? 'saas_assinaturas' : 'project_valores', a.id, { ends_on: ate })
    notify('Fim da assinatura salvo.', 'ok')
    onClose()
  }
  return (
    <Modal title={`Encerrar: ${a.nome}`} size="sm" onClose={onClose} footer={<Rodape onClose={onClose} salvar={salvar} />}>
      <div className="stack">
        <span className="lbl">{a.cliente} · {brl(a.porMes)} por mês</span>
        <DataReal label="Cobrar até" value={ate} onChange={setAte} futuro />
        <div className="note info">As cobranças depois desta data deixam de existir. As anteriores continuam, pagas ou em aberto.</div>
        {erro ? <div className="note r">{erro}</div> : null}
      </div>
    </Modal>
  )
}

// O sistema escreve a mensagem; você confere, ajusta se quiser e envia.
export function MensagemModal({ titulo, mensagem, telefone, onClose }) {
  const [texto, setTexto] = useState(mensagem)
  const [copiado, setCopiado] = useState(false)
  const link = waLink(telefone, texto)
  return (
    <Modal title={titulo} onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={async () => { try { await navigator.clipboard.writeText(texto); setCopiado(true) } catch { notify('Não consegui copiar.', 'err') } }}><Icon name="copy" size={14} />{copiado ? 'Copiado' : 'Copiar'}</button>
      {link ? <a className="btn p" href={link} target="_blank" rel="noreferrer"><Icon name="wa" size={14} />Abrir WhatsApp</a> : null}
    </>}>
      <div className="stack">
        <textarea className="ta" rows={7} aria-label="Mensagem" value={texto} onChange={(e) => { setTexto(e.target.value); setCopiado(false) }} />
        {link ? null : <span className="lbl">Este cliente está sem WhatsApp cadastrado: copie a mensagem ou complete o cadastro em Clientes.</span>}
      </div>
    </Modal>
  )
}
