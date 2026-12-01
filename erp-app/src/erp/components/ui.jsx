import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Icon } from '../lib/icons'
import { onToast } from '../lib/data'
import { centsToInput, toCents, initials, today, dm } from '../lib/format'

export function PageHead({ title, sub, children }) {
  return (
    <div className="page-head">
      <div className="t">
        <h1>{title}</h1>
        {sub ? <span className="lbl">{sub}</span> : null}
      </div>
      {children ? <div className="row">{children}</div> : null}
    </div>
  )
}

export function Card({ title, action, children, className = '', pad, style }) {
  return (
    <section className={`card ${pad ? 'pad' : ''} ${className}`} style={style}>
      {title || action ? (
        <div className="card-h" style={pad ? { padding: '0 0 10px' } : undefined}>
          {typeof title === 'string' ? <h2>{title}</h2> : title}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

// número que "sobe" contando até o valor; aceita número ou texto formatado ("R$ 1.234,50", "42%", "3 / 10")
export function CountUp({ value, duration = 900 }) {
  const parsed = parseNum(value)
  const [shown, setShown] = useState(parsed ? 0 : null)
  const from = useRef(0)
  useEffect(() => {
    if (!parsed) return undefined
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const start = performance.now(); const a = from.current; const b = parsed.n
    if (reduce || a === b) { setShown(b); from.current = b; return undefined }
    let raf
    const step = (t) => {
      const k = Math.min(1, (t - start) / duration); const e = 1 - Math.pow(1 - k, 3)
      setShown(a + (b - a) * e)
      if (k < 1) raf = requestAnimationFrame(step); else from.current = b
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [parsed?.n]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!parsed || shown === null) return <>{value}</>
  return <>{parsed.pre}{formatLike(shown, parsed)}{parsed.post}</>
}
function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? { n: v, pre: '', post: '', dec: Number.isInteger(v) ? 0 : 1, br: false, sep: false } : null
  if (typeof v !== 'string') return null
  if (/\d\/\d|\d:\d\d|\d{4}-\d{2}/.test(v)) return null // datas e horas não animam
  const m = v.match(/-?\d{1,3}(?:\.\d{3})+(?:,\d+)?|-?\d+(?:,\d+)?/)
  if (!m) return null
  const raw = m[0]
  const dec = raw.includes(',') ? raw.split(',')[1].length : 0
  const n = Number(raw.replace(/\./g, '').replace(',', '.'))
  if (!Number.isFinite(n)) return null
  return { n, pre: v.slice(0, m.index), post: v.slice(m.index + raw.length), dec, sep: raw.includes('.'), br: true }
}
function formatLike(x, p) {
  if (!p.br) return p.dec ? x.toFixed(1) : String(Math.round(x))
  return x.toLocaleString('pt-BR', { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec, useGrouping: p.sep })
}

export function Kpi({ label, value, hint, hintClass = 'lbl', bar, barClass = '', accent, danger }) {
  const tone = danger ? 'var(--red)' : accent ? 'var(--green-tx)' : undefined
  return (
    <div className="card kpi" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10, borderColor: danger ? 'var(--red-ln)' : accent ? 'var(--green-ln)' : undefined }}>
      <span className="lbl">{label}</span>
      <span className="num big" style={tone ? { color: tone } : undefined}><CountUp value={value} /></span>
      {bar !== undefined ? <Bar value={bar} className={barClass} /> : null}
      {hint ? <span className={hintClass}>{hint}</span> : null}
    </div>
  )
}

export function Bar({ value = 0, className = '', large }) {
  return (
    <div className={`bar ${className} ${large ? 'l' : ''}`}>
      <i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

export function Badge({ kind = '', dot = true, children, title }) {
  return <span className={`b ${kind} ${dot ? 'dot' : ''}`} title={title}>{children}</span>
}

export function Seg({ value, onChange, options }) {
  return (
    <div className="seg" role="tablist">
      {options.map(([v, label]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function Tabs({ value, onChange, options }) {
  return (
    <div className="tabs" role="tablist">
      {options.map(([v, label, count]) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} className={`tab ${value === v ? 'on' : ''}`} onClick={() => onChange(v)}>
          {label}
          {count !== undefined && count !== null ? <span className="c">{count}</span> : null}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, children, hint, style }) {
  return (
    <label className="field" style={style}>
      <span>{label}</span>
      {children}
      {hint ? <span className="lbl" style={{ fontSize: 11 }}>{hint}</span> : null}
    </label>
  )
}

export function Select({ value, onChange, options, placeholder, className = 'sel', ...rest }) {
  const list = Array.isArray(options) ? options : Object.entries(options)
  return (
    <select className={className} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} {...rest}>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {list.map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o, o]
        return <option key={v} value={v}>{l}</option>
      })}
    </select>
  )
}

// mostrarZero: quando "0" é uma resposta (ex.: repasse), ele aparece escrito em vez de sumir.
// onChange recebe os centavos e também o texto digitado (vazio = ainda não respondeu).
export function MoneyInput({ value, onChange, placeholder = '0,00', mostrarZero = false, ...rest }) {
  const formatar = (v) => (mostrarZero && v === 0 ? '0,00' : centsToInput(v))
  const [txt, setTxt] = useState(formatar(value))
  const focused = useRef(false)
  useEffect(() => { if (!focused.current) setTxt(formatar(value)) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input className="in num" inputMode="decimal" placeholder={placeholder} value={txt} {...rest}
      onFocus={() => { focused.current = true }}
      onChange={(e) => { setTxt(e.target.value); onChange(toCents(e.target.value), e.target.value) }}
      onBlur={() => { focused.current = false; setTxt(txt.trim() ? formatar(toCents(txt)) : '') }} />
  )
}

// Data real: começa vazia de propósito. "Hoje" é um toque, mas nada é gravado sem você ver a data.
export function DataReal({ label = 'Data', value, onChange, futuro = false }) {
  const hoje = today()
  return (
    <div className="field">
      <span>{label}</span>
      <div className="data-real">
        <input type="date" className="in" aria-label={label} value={value || ''} max={futuro ? undefined : hoje} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="btn s" aria-pressed={value === hoje} onClick={() => onChange(hoje)}>Hoje, {dm(hoje)}</button>
      </div>
    </div>
  )
}

export function Empty({ icon = 'spark', children, action }) {
  return (
    <div className="empty">
      <Icon name={icon} size={20} />
      <div>{children}</div>
      {action}
    </div>
  )
}

// Bloco de esqueleto: um retângulo com brilho que passa enquanto os dados chegam.
export function Skel({ w = '100%', h = 14, r, style, className = '' }) {
  return <div className={`skel ${className}`} style={{ width: w, height: h, borderRadius: r, flexShrink: 0, ...style }} aria-hidden="true" />
}

// Linhas de uma tabela/lista (círculo + dois textos + valor), nas larguras variando para parecer conteúdo de verdade.
function LinhasEsqueleto({ rows }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 4px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
          <Skel w={30} h={30} r={999} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 7 }}>
            <Skel w={`${62 - (i % 3) * 12}%`} h={12} />
            <Skel w={`${38 - (i % 2) * 8}%`} h={10} />
          </div>
          <Skel w={72} h={12} />
        </div>
      ))}
    </>
  )
}

// Esqueleto de carregamento. Sem `page`, vira só as linhas (para dentro de um quadro).
// Com `page`, imita a página inteira: título, botão, quadros de números e a lista.
export function Loading({ rows = 4, page = false, kpis = 4 }) {
  if (!page) {
    return <div style={{ padding: 16 }} aria-busy="true" aria-label="Carregando"><LinhasEsqueleto rows={rows} /></div>
  }
  return (
    <div className="page" aria-busy="true" aria-label="Carregando">
      <div className="page-head">
        <div className="t"><Skel w={230} h={26} r={8} /><Skel w={320} h={11} style={{ marginTop: 8 }} /></div>
        <Skel w={132} h={34} r={9} />
      </div>
      {kpis > 0 ? (
        <div className="grid-kpi">
          {Array.from({ length: kpis }).map((_, i) => (
            <div key={i} className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Skel w="46%" h={10} />
              <Skel w="64%" h={26} r={8} />
              <Skel w="82%" h={9} />
            </div>
          ))}
        </div>
      ) : null}
      <div className="card" style={{ padding: '10px 16px' }}><LinhasEsqueleto rows={rows} /></div>
    </div>
  )
}

// Esqueleto do ERP inteiro (menu lateral + página), para a tela de entrada, antes de saber quem é o usuário.
export function LoadingApp() {
  return (
    <div className="erp" style={{ minHeight: '100vh', display: 'flex' }} aria-busy="true" aria-label="Carregando">
      <div style={{ width: 232, padding: '22px 16px', display: 'flex', flexDirection: 'column', gap: 14, borderRight: '1px solid var(--line)' }}>
        <Skel w={120} h={22} r={8} style={{ marginBottom: 10 }} />
        {Array.from({ length: 9 }).map((_, i) => <Skel key={i} w={`${86 - (i % 3) * 14}%`} h={13} />)}
      </div>
      <div style={{ flex: 1 }}><Loading page rows={5} /></div>
    </div>
  )
}

export function ErrorBox({ error, onRetry }) {
  const [busy, setBusy] = useState(false)
  if (!error) return null
  const raw = error.message || String(error)
  const msg = /statement timeout|canceling statement/i.test(raw)
    ? 'O banco demorou mais do que o permitido para responder. Tente de novo em instantes.'
    : /Failed to fetch|NetworkError/i.test(raw) ? 'Sem conexão com o servidor. Confira a internet e tente de novo.' : raw
  const retry = async () => {
    setBusy(true)
    try { await onRetry() } catch { /* o erro volta pelo próprio carregamento */ } finally { setBusy(false) }
  }
  return (
    <div className="note r row" style={{ justifyContent: 'space-between' }}>
      <span>Não foi possível carregar: {msg}</span>
      {onRetry ? <button type="button" className="btn s" disabled={busy} onClick={retry}>{busy ? 'Tentando…' : 'Tentar de novo'}</button> : null}
    </div>
  )
}

export function Avatar({ name, small }) {
  return <span className={`avatar ${small ? 's' : ''}`} title={name}>{initials(name)}</span>
}

function useEscape(onClose) {
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose?.() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
}

export function Modal({ title, onClose, children, footer, size = '' }) {
  useEscape(onClose)
  return (
    <div className="erp-overlay center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <div role="dialog" aria-label={typeof title === 'string' ? title : undefined} className={`modal ${size}`}>
        <div className="modal-h">
          <h2 style={{ fontSize: 15 }}>{title}</h2>
          <button type="button" className="btn ic s g" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="modal-b">{children}</div>
        {footer ? <div className="modal-f">{footer}</div> : null}
      </div>
    </div>
  )
}

export function Drawer({ title, onClose, children, footer }) {
  useEscape(onClose)
  return (
    <div className="erp-overlay right" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <div role="dialog" aria-label={typeof title === 'string' ? title : undefined} className="drawer">
        <div className="modal-h">
          <h2 style={{ fontSize: 16 }}>{title}</h2>
          <button type="button" className="btn ic s g" aria-label="Fechar" onClick={onClose}><Icon name="x" /></button>
        </div>
        <div className="modal-b" style={{ flex: 1 }}>{children}</div>
        {footer ? <div className="modal-f">{footer}</div> : null}
      </div>
    </div>
  )
}

// confirmação simples
const ConfirmCtx = createContext(null)
export const useConfirm = () => useContext(ConfirmCtx)
export function ConfirmProvider({ children }) {
  const [ask, setAsk] = useState(null)
  const confirm = (message, { ok = 'Confirmar', danger } = {}) =>
    new Promise((resolve) => setAsk({ message, ok, danger, resolve }))
  const close = (v) => { ask?.resolve(v); setAsk(null) }
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {ask ? (
        <Modal title="Confirmar" size="sm" onClose={() => close(false)}
          footer={<>
            <button type="button" className="btn" onClick={() => close(false)}>Cancelar</button>
            <button type="button" className={`btn ${ask.danger ? 'd' : 'p'}`} onClick={() => close(true)} autoFocus>{ask.ok}</button>
          </>}>
          <p style={{ fontSize: 14, lineHeight: 1.55 }}>{ask.message}</p>
        </Modal>
      ) : null}
    </ConfirmCtx.Provider>
  )
}

export function Toasts() {
  const [list, setList] = useState([])
  useEffect(() => onToast((t) => {
    setList((l) => [...l.slice(-3), t])
    setTimeout(() => setList((l) => l.filter((x) => x.id !== t.id)), t.action ? 7000 : 4200)
  }), [])
  if (!list.length) return null
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          <span style={{ flex: 1 }}>{t.message}</span>
          {t.action ? (
            <button type="button" className="btn s" onClick={() => { t.action.run(); setList((l) => l.filter((x) => x.id !== t.id)) }}>
              {t.action.label}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  )
}

export function Spinner() {
  return <span className="spinner" aria-label="Carregando" />
}

// botão que mostra estado de carregamento enquanto a ação roda
export function AsyncButton({ onClick, children, className = 'btn', disabled, ...rest }) {
  const [busy, setBusy] = useState(false)
  return (
    <button type="button" className={className} disabled={disabled || busy} {...rest}
      onClick={async (e) => {
        setBusy(true)
        try { await onClick?.(e) } catch (err) { console.error(err) } finally { setBusy(false) }
      }}>
      {busy ? <Spinner /> : null}
      {children}
    </button>
  )
}

export function Stat({ label, value, sub, valueClass = '' }) {
  return (
    <div className="stat">
      <span className="lbl">{label}</span>
      <span className={`num ${valueClass}`} style={{ fontSize: 20 }}><CountUp value={value} /></span>
      {sub ? <span className="lbl">{sub}</span> : null}
    </div>
  )
}
