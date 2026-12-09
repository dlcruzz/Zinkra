'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MediaImage } from '@/components/ui/Media';
import type { Projeto } from '@/data/projetos';

/**
 * Passarela 3D de projetos (como a seleção de fase de um jogo): o projeto do meio toca o motion,
 * os vizinhos ficam girados para trás. Arraste, use as setas do teclado ou clique num vizinho.
 * Sem motion enviado pelo ERP, a capa faz um movimento lento de câmera no lugar do vídeo.
 */
export default function ProjetosCarrossel({ itens }: { itens: Projeto[] }) {
  const [i, setI] = useState(0);
  const ini = useRef<number | null>(null);
  const palco = useRef<HTMLDivElement>(null);
  const n = itens.length;
  const ir = (d: number) => setI((v) => Math.min(n - 1, Math.max(0, v + d)));

  useEffect(() => {
    const el = palco.current;
    if (!el) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') ir(1); if (e.key === 'ArrowLeft') ir(-1); };
    el.addEventListener('keydown', k);
    return () => el.removeEventListener('keydown', k);
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!n) return null;
  const atual = itens[i];

  return (
    <div>
      <div
        ref={palco}
        tabIndex={0}
        role="region"
        aria-roledescription="carrossel"
        aria-label="Projetos em destaque"
        className="relative mx-auto h-[300px] select-none outline-none sm:h-[380px] md:h-[470px]"
        style={{ perspective: '1500px', touchAction: 'pan-y' }}
        onPointerDown={(e) => { ini.current = e.clientX; }}
        onPointerUp={(e) => {
          if (ini.current === null) return;
          const d = e.clientX - ini.current;
          ini.current = null;
          if (d < -50) ir(1); else if (d > 50) ir(-1);
        }}
      >
        <div className="absolute inset-0 [transform-style:preserve-3d]">
          {itens.map((p, idx) => {
            const d = idx - i;
            if (Math.abs(d) > 2) return null;
            const ativo = d === 0;
            return (
              <div
                key={p.slug}
                className="absolute left-1/2 top-1/2 w-[78vw] max-w-[740px] transition-transform duration-500 ease-out sm:w-[66vw] md:w-[58vw]"
                style={{
                  transform: `translate(-50%, -50%) translateX(${d * 52}%) translateZ(${-Math.abs(d) * 220}px) rotateY(${-d * 34}deg)`,
                  zIndex: 10 - Math.abs(d),
                  opacity: Math.abs(d) === 2 ? 0.5 : 1,
                }}
              >
                <div
                  onClick={() => !ativo && setI(idx)}
                  className={`hud-bar relative aspect-[16/10] overflow-hidden rounded-xl border bg-black ${ativo ? 'border-brand/60' : 'cursor-pointer border-line'}`}
                  aria-hidden={!ativo}
                >
                  {p.motion ? (
                    <video src={ativo ? p.motion : undefined} poster={p.imagem || undefined} className="absolute inset-0 h-full w-full object-cover" muted loop playsInline autoPlay={ativo} preload={ativo ? 'auto' : 'none'} />
                  ) : (
                    <div className={`absolute inset-0 ${ativo ? 'kenburns' : ''}`}>
                      <MediaImage src={p.imagem} alt={ativo ? `Projeto ${p.nome}` : ''} sizes="(min-width:768px) 58vw, 78vw" label={p.nome} />
                    </div>
                  )}
                  {!ativo && <div aria-hidden className="absolute inset-0 bg-black/45" />}
                  {ativo && p.motion && <span className="absolute left-3 top-3 rounded-md bg-black/70 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand">Motion</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-8 flex flex-col items-center gap-5 text-center md:mt-12">
        <div aria-live="polite">
          <p className="eyebrow mb-2">{atual.tipo} · {atual.ano}{atual.conceito ? ' · em breve' : ''}</p>
          <p className="display text-[clamp(2rem,5vw,4rem)]">{atual.nome}</p>
          <p className="mx-auto mt-3 max-w-xl text-muted">{atual.resumo}</p>
        </div>
        <div className="flex items-center gap-3">
          <button type="button" className="keycap !px-4" onClick={() => ir(-1)} disabled={i === 0} aria-label="Projeto anterior" data-track="carrossel anterior">←</button>
          <Link href={`/projetos/${atual.slug}`} className="keycap keycap-solid" data-track={`ver projeto ${atual.nome}`}>Ver projeto</Link>
          <button type="button" className="keycap !px-4" onClick={() => ir(1)} disabled={i === n - 1} aria-label="Próximo projeto" data-track="carrossel próximo">→</button>
        </div>
        <p className="text-xs text-muted">{i + 1} de {n} · arraste ou use as setas do teclado</p>
      </div>
    </div>
  );
}
