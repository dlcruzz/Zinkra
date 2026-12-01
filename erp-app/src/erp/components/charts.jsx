import React, { useEffect, useRef, useState } from 'react'
import { brl, brl0, brlShort, dm, dmy, monthLabel } from '../lib/format'
import { CountUp } from './ui'

// Barras agrupadas por período: series = [{name, color, values:[], dashedFrom?}]
export function GroupedBars({ labels, series, height = 200, format = brl0, goal, highlight }) {
  const max = Math.max(1, goal || 0, ...series.flatMap((s) => s.values.map((v) => Math.abs(v || 0))))
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))`, gap: 14, height,
        alignItems: 'end', borderBottom: '1px solid #232826', position: 'relative' }}>
        {goal ? (
          <div className="ch-goal" title={`Meta: ${format(goal)}`} style={{ position: 'absolute', left: 0, right: 0, bottom: `${(goal / max) * 100}%`,
            borderTop: '1px dashed #5A625E' }} />
        ) : null}
        {labels.map((l, i) => (
          <div key={l} style={{ display: 'flex', gap: 4, alignItems: 'end', justifyContent: 'center', height: '100%' }}>
            {series.map((s) => {
              const v = s.values[i] || 0
              const dashed = s.dashedFrom !== undefined && i >= s.dashedFrom
              return (
                <div key={s.name} className="ch-vbar" title={`${s.name} · ${l}: ${format(v)}`}
                  style={{ animationDelay: `${i * 0.06}s`, width: 16, height: `${Math.max(v ? 1.5 : 0, (Math.abs(v) / max) * 100)}%`, borderRadius: '3px 3px 0 0',
                    background: dashed ? 'transparent' : s.color, border: dashed ? `1px dashed ${s.color}` : 0,
                    borderBottom: 0, opacity: dashed ? 1 : s.opacity || 1 }} />
              )
            })}
          </div>
        ))}
      </div>
      <div className="lbl" style={{ display: 'grid', gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))`, gap: 14, textAlign: 'center' }}>
        {labels.map((l, i) => <span key={l} style={i === highlight ? { color: 'var(--tx)' } : undefined}>{l}</span>)}
      </div>
    </div>
  )
}

// curva que passa pelos pontos sem subir nem descer além deles (não inventa valor entre dois dias)
function curva(p) {
  if (p.length < 2) return p.length ? `M${p[0][0]},${p[0][1]}` : ''
  const inc = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]))
  const t = p.map((_, i) => (i === 0 ? inc[0] : i === p.length - 1 ? inc[i - 1] : inc[i - 1] * inc[i] <= 0 ? 0 : (2 * inc[i - 1] * inc[i]) / (inc[i - 1] + inc[i])))
  return p.slice(1).reduce((d, q, i) => {
    const a = p[i], h = (q[0] - a[0]) / 3
    return `${d}C${a[0] + h},${a[1] + t[i] * h} ${q[0] - h},${q[1] - t[i + 1] * h} ${q[0]},${q[1]}`
  }, `M${p[0][0]},${p[0][1]}`)
}
// degraus "redondos" para o eixo (1, 2, 2,5 ou 5 vezes uma potência de dez)
function degrau(max) {
  const bruto = max / 4, base = 10 ** Math.floor(Math.log10(bruto))
  return [1, 2, 2.5, 5, 10].map((m) => m * base).find((x) => x >= bruto)
}

// Vendas ao longo do tempo: uma série só. serie = [{de, ate, valor, quantidade}]
export function AreaVendas({ serie, passo, escolhido, onEscolher, altura = 240 }) {
  const caixa = useRef(null)
  const [largura, setLargura] = useState(0)
  const [foco, setFoco] = useState(null)
  useEffect(() => {
    const el = caixa.current
    if (!el) return undefined
    const medir = () => setLargura(el.clientWidth)
    medir()
    const o = new ResizeObserver(medir)
    o.observe(el)
    return () => o.disconnect()
  }, [])
  const maior = Math.max(...serie.map((s) => s.valor), 0)
  const passoY = degrau(maior || 400000)
  const topo = Math.max(passoY, Math.ceil(maior / passoY) * passoY)
  const m = { e: 62, d: 10, c: 10, b: 24 }
  const w = Math.max(0, largura - m.e - m.d), h = altura - m.c - m.b
  const x = (i) => m.e + (serie.length > 1 ? (i * w) / (serie.length - 1) : w / 2)
  const y = (v) => m.c + h - (Math.max(0, v) / topo) * h
  const pontos = serie.map((s, i) => [x(i), y(s.valor)])
  const linha = curva(pontos)
  const cada = Math.max(1, Math.ceil(serie.length / Math.max(1, Math.floor(w / 56))))
  const rotulo = (s) => (passo === 'mês' ? monthLabel(s.de.slice(0, 7)) : dm(s.de))
  const quando = (s) => (passo === 'dia' ? dmy(s.de) : passo === 'mês' ? monthLabel(s.de.slice(0, 7)) : `${dm(s.de)} a ${dm(s.ate)}`)
  const perto = (ev) => {
    const px = ev.clientX - ev.currentTarget.getBoundingClientRect().left
    return Math.max(0, Math.min(serie.length - 1, Math.round(serie.length > 1 ? ((px - m.e) / w) * (serie.length - 1) : 0)))
  }
  const teclas = (ev) => {
    const atual = foco ?? serie.length - 1
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') { ev.preventDefault(); setFoco(Math.max(0, Math.min(serie.length - 1, atual + (ev.key === 'ArrowLeft' ? -1 : 1)))) }
    if (ev.key === 'Enter') onEscolher?.(atual)
  }
  const ativo = foco !== null && serie[foco] ? foco : null
  return (
    <div className="graf" ref={caixa}>
      {largura ? (
        <svg width={largura} height={altura} role="img" tabIndex={0} aria-label={`Vendas por ${passo}. Maior valor: ${brl0(maior)}. Use as setas para percorrer.`}
          onPointerMove={(ev) => setFoco(perto(ev))} onPointerLeave={() => setFoco(null)} onClick={(ev) => onEscolher?.(perto(ev))} onKeyDown={teclas} onBlur={() => setFoco(null)}>
          {Array.from({ length: Math.round(topo / passoY) + 1 }, (_, k) => k * passoY).map((v) => (
            <g key={v}>
              <line className="graf-grade" x1={m.e} x2={largura - m.d} y1={y(v)} y2={y(v)} />
              <text className="graf-eixo" x={m.e - 8} y={y(v) + 4} textAnchor="end">{v ? brlShort(v) : 'R$ 0'}</text>
            </g>
          ))}
          {serie.map((s, i) => (i % cada === 0 ? <text key={s.de} className="graf-eixo" x={x(i)} y={altura - 6} textAnchor="middle">{rotulo(s)}</text> : null))}
          {pontos.length > 1 ? <path className="graf-area" d={`${linha}L${x(serie.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} /> : null}
          <path className="graf-linha" d={linha} />
          {pontos.length === 1 ? <circle className="graf-ponto" cx={pontos[0][0]} cy={pontos[0][1]} r={5} /> : null}
          {escolhido !== null && escolhido !== undefined && pontos[escolhido] ? <circle className="graf-ponto" cx={pontos[escolhido][0]} cy={pontos[escolhido][1]} r={5} /> : null}
          {ativo !== null ? (
            <g>
              <line className="graf-mira" x1={x(ativo)} x2={x(ativo)} y1={m.c} y2={m.c + h} />
              <circle className="graf-ponto" cx={pontos[ativo][0]} cy={pontos[ativo][1]} r={5} />
            </g>
          ) : null}
        </svg>
      ) : <div style={{ height: altura }} />}
      {ativo !== null ? (
        <div className="graf-dica" style={{ left: Math.max(4, Math.min(largura - 164, x(ativo) - 80)) }}>
          <b className="num">{brl(serie[ativo].valor)}</b>
          <span>{quando(serie[ativo])} · {serie[ativo].quantidade} venda(s)</span>
        </div>
      ) : null}
    </div>
  )
}

// Funil: steps = [{label, value}]
export function Funnel({ steps }) {
  const first = Math.max(1, steps[0]?.value || 0)
  return (
    <div className="funnel" style={{ display: 'grid', gridTemplateColumns: '130px 1fr 80px', gap: '10px 12px', alignItems: 'center', fontSize: 13 }}>
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1].value : null
        const conv = prev ? Math.round((s.value / prev) * 100) : null
        return (
          <React.Fragment key={s.label}>
            <span style={{ color: 'var(--tx-3)' }}>{s.label}</span>
            <div style={{ height: 22, background: '#141816', borderRadius: 4, overflow: 'hidden' }}>
              <div className="ch-hbar" style={{ animationDelay: `${i * 0.08}s`, height: '100%', width: `${Math.max(s.value ? 1.5 : 0, (s.value / first) * 100)}%`, background: 'var(--green)',
                opacity: 1 - i * 0.08, borderRadius: 4 }} />
            </div>
            <span className="num" style={{ textAlign: 'right' }}>
              <CountUp value={s.value} />{conv !== null ? <span className="lbl"> {conv}%</span> : null}
            </span>
          </React.Fragment>
        )
      })}
    </div>
  )
}

// Barras horizontais: rows = [{label, value, display, sub}]
export function HBars({ rows, color = 'var(--green)', cols = ['', '', ''] }) {
  const max = Math.max(1, ...rows.map((r) => r.value || 0))
  return (
    <div className="stack" style={{ gap: 0 }}>
      {cols.some(Boolean) ? (
        <div className="lbl hbars-row" style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 200px) 1fr 100px 80px', gap: 12, padding: '6px 0' }}>
          <span>{cols[0]}</span><span>{cols[1]}</span><span style={{ textAlign: 'right' }}>{cols[2]}</span><span style={{ textAlign: 'right' }}>{cols[3]}</span>
        </div>
      ) : null}
      {rows.map((r, i) => (
        <div key={r.label} className="hbars-row" style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 200px) 1fr 100px 80px', gap: 12, alignItems: 'center',
          padding: '9px 0', borderBottom: '1px solid var(--line-2)', fontSize: 13 }}>
          <span className="ellipsis">{r.label}</span>
          <div style={{ height: 18, borderRadius: 4, background: '#1A1F1C', overflow: 'hidden' }}>
            <div className="ch-hbar" style={{ animationDelay: `${i * 0.05}s`, height: '100%', width: `${(Math.max(0, r.value) / max) * 100}%`, background: r.color || color, borderRadius: 4 }} />
          </div>
          <span className="num" style={{ textAlign: 'right' }}>{r.display ?? r.value}</span>
          <span className="num" style={{ textAlign: 'right', color: 'var(--mut)' }}>{r.sub ?? ''}</span>
        </div>
      ))}
    </div>
  )
}

// Barra empilhada única (partes de um todo)
export function StackBar({ parts, format = (v) => v }) {
  const total = parts.reduce((a, p) => a + (p.value || 0), 0)
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div style={{ display: 'flex', height: 26, borderRadius: 6, overflow: 'hidden', gap: 2, background: '#141816' }}>
        {total ? parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.label} className="ch-hbar" title={`${p.label}: ${format(p.value)}`} style={{ flex: p.value, background: p.color }} />
        )) : null}
      </div>
      <div className="legend">
        {parts.map((p) => (
          <span key={p.label}><i style={{ background: p.color }} />{p.label} <b className="num" style={{ fontWeight: 500, color: 'var(--tx)' }}>{format(p.value)}</b></span>
        ))}
      </div>
    </div>
  )
}
