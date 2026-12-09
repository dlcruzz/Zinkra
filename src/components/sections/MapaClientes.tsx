'use client';
import { useMemo, useRef, useState } from 'react';
import { ESTADOS, MAPA_H, MAPA_W } from '@/data/mapa-brasil';

const PASSO = 5; // px de altura por nível
const NIVEL_MAX = 8;

/**
 * Mapa do Brasil em 3D (CSS): cada estado com cliente "sobe" do chão, mais alto quanto mais clientes.
 * A altura é feita empilhando camadas do mesmo SVG, então não pesa e funciona em qualquer navegador.
 * O visitante vê só a contagem por estado, nunca dados de cliente.
 */
export default function MapaClientes({ contagem }: { contagem: Record<string, number> }) {
  const [ativo, setAtivo] = useState<string | null>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const palco = useRef<HTMLDivElement>(null);

  const total = Object.values(contagem).reduce((a, b) => a + b, 0);
  const comCliente = ESTADOS.filter((e) => (contagem[e.uf] ?? 0) > 0);
  const nivel = (uf: string) => Math.min(NIVEL_MAX, Math.max(1, Math.ceil((contagem[uf] ?? 0) / 1)));
  const maxNivel = comCliente.reduce((m, e) => Math.max(m, nivel(e.uf)), 0);
  const ranking = useMemo(
    () => [...comCliente].sort((a, b) => (contagem[b.uf] ?? 0) - (contagem[a.uf] ?? 0)),
    [comCliente, contagem],
  );
  const sel = ESTADOS.find((e) => e.uf === ativo);

  function mover(e: React.PointerEvent) {
    if (e.pointerType !== 'mouse') return;
    const r = palco.current?.getBoundingClientRect();
    if (!r) return;
    setTilt({ x: ((e.clientX - r.left) / r.width - 0.5) * 2, y: ((e.clientY - r.top) / r.height - 0.5) * 2 });
  }

  const camadas = Array.from({ length: maxNivel }, (_, i) => i + 1);

  return (
    <div className="grid items-center gap-10 lg:grid-cols-12">
      <div
        ref={palco}
        onPointerMove={mover}
        onPointerLeave={() => setTilt({ x: 0, y: 0 })}
        className="relative lg:col-span-8"
        style={{ perspective: '1600px' }}
      >
        <div
          className="relative mx-auto w-full max-w-[760px] transition-transform duration-200 ease-out [transform-style:preserve-3d]"
          style={{
            aspectRatio: `${MAPA_W} / ${MAPA_H}`,
            transform: `rotateX(${44 - tilt.y * 6}deg) rotateZ(${-10 + tilt.x * 8}deg)`,
          }}
        >
          {/* chão: todos os estados */}
          <svg viewBox={`0 0 ${MAPA_W} ${MAPA_H}`} className="absolute inset-0 h-full w-full" role="img" aria-label="Mapa do Brasil com os estados onde a Zinkra tem clientes">
            {ESTADOS.map((e) => (
              <path
                key={e.uf}
                d={e.d}
                fill={ativo === e.uf ? 'rgb(var(--fg) / 0.14)' : 'rgb(var(--fg) / 0.05)'}
                stroke="rgb(var(--fg) / 0.22)"
                strokeWidth={1.2}
                strokeLinejoin="round"
                onPointerEnter={() => setAtivo(e.uf)}
                onPointerLeave={() => setAtivo(null)}
                style={{ transition: 'fill 140ms' }}
              />
            ))}
          </svg>

          {/* sombra projetada sob os estados que subiram */}
          {maxNivel > 0 && (
            <svg viewBox={`0 0 ${MAPA_W} ${MAPA_H}`} className="pointer-events-none absolute inset-0 h-full w-full" style={{ filter: 'blur(10px)', opacity: 0.55 }} aria-hidden>
              {comCliente.map((e) => <path key={e.uf} d={e.d} fill="#000" />)}
            </svg>
          )}

          {/* camadas empilhadas = altura */}
          {camadas.map((n) => (
            <svg
              key={n}
              viewBox={`0 0 ${MAPA_W} ${MAPA_H}`}
              className="absolute inset-0 h-full w-full"
              style={{ transform: `translateZ(${n * PASSO}px)`, pointerEvents: 'none' }}
              aria-hidden
            >
              {comCliente.filter((e) => nivel(e.uf) >= n).map((e) => {
                const topo = nivel(e.uf) === n;
                return (
                  <path
                    key={e.uf}
                    d={e.d}
                    fill={topo ? (ativo === e.uf ? 'rgb(var(--brand-glow))' : 'rgb(var(--brand))') : 'rgb(var(--brand-dark))'}
                    stroke={topo ? 'rgb(var(--bg) / 0.75)' : 'rgb(var(--bg) / 0.35)'}
                    strokeWidth={1.2}
                    strokeLinejoin="round"
                    style={{ pointerEvents: topo ? 'auto' : 'none', transition: 'fill 140ms' }}
                    onPointerEnter={topo ? () => setAtivo(e.uf) : undefined}
                    onPointerLeave={topo ? () => setAtivo(null) : undefined}
                  />
                );
              })}
            </svg>
          ))}
        </div>

        {/* leitura do estado sob o ponteiro */}
        <div aria-live="polite" className="pointer-events-none absolute left-0 top-0 min-h-[3.5rem]">
          {sel ? (
            <div>
              <p className="eyebrow">{sel.uf}</p>
              <p className="display text-3xl">{sel.nome}</p>
              <p className="mt-1 text-sm text-muted">
                {(contagem[sel.uf] ?? 0) > 0 ? `${contagem[sel.uf]} ${contagem[sel.uf] === 1 ? 'cliente' : 'clientes'}` : 'Ainda sem cliente aqui'}
              </p>
            </div>
          ) : null}
        </div>
      </div>

      <div className="lg:col-span-4">
        <div className="grid grid-cols-2 gap-6 border-b border-line pb-8">
          <div>
            <p className="display text-[clamp(3rem,6vw,5rem)] text-brand">{total}</p>
            <p className="mt-2 text-sm text-muted">{total === 1 ? 'cliente ativo' : 'clientes ativos'}</p>
          </div>
          <div>
            <p className="display text-[clamp(3rem,6vw,5rem)]">{comCliente.length}</p>
            <p className="mt-2 text-sm text-muted">{comCliente.length === 1 ? 'estado' : 'estados'} de 27</p>
          </div>
        </div>

        {ranking.length ? (
          <ul className="mt-6 divide-y divide-line">
            {ranking.map((e) => (
              <li
                key={e.uf}
                onPointerEnter={() => setAtivo(e.uf)}
                onPointerLeave={() => setAtivo(null)}
                className={`flex items-center justify-between py-3 text-fg/85 transition-colors duration-150 ${ativo === e.uf ? 'text-brand' : ''}`}
              >
                <span><span className="mr-3 inline-block w-7 text-xs font-semibold text-muted">{e.uf}</span>{e.nome}</span>
                <span className="num font-semibold tabular-nums">{contagem[e.uf]}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6 text-lg text-muted">O mapa enche a cada projeto entregue. Quer ver o seu estado aqui?</p>
        )}
      </div>
    </div>
  );
}
