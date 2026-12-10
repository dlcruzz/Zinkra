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
  const [som, setSom] = useState(false);
  const videoAtivo = useRef<HTMLVideoElement>(null);
  const ir = (d: number) => setI((v) => Math.min(n - 1, Math.max(0, v + d)));

  useEffect(() => {
    const el = palco.current;
    if (!el) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') ir(1); if (e.key === 'ArrowLeft') ir(-1); };
    el.addEventListener('keydown', k);
    return () => el.removeEventListener('keydown', k);
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  // Só o vídeo do meio toca; os outros param, para as narrações não se misturarem
  useEffect(() => {
    const ativo = videoAtivo.current;
    palco.current?.querySelectorAll('video').forEach((v) => {
      if (v !== ativo) { v.muted = true; v.pause(); }
    });
    if (!ativo) return;
    ativo.muted = !som;
    ativo.play().catch(() => {
      // o navegador recusou tocar com som: volta para o mudo
      ativo.muted = true;
      setSom(false);
      ativo.play().catch(() => undefined);
    });
  }, [i, som]);

  // Saiu da tela: desliga o som
  useEffect(() => {
    const el = palco.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) setSom(false); }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const alternarSom = (idx: number) => {
    const ligar = idx !== i || !som;
    if (idx !== i) setI(idx);
    const v = videoAtivo.current;
    if (ligar && idx === i && v) v.currentTime = 0; // a narração começa do início
    setSom(ligar);
  };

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
                    <video ref={ativo ? videoAtivo : undefined} src={ativo ? p.motion : undefined} poster={p.imagem || undefined} className="absolute inset-0 h-full w-full object-cover" muted={!(ativo && som)} loop playsInline autoPlay={ativo} preload={ativo ? 'auto' : 'none'} />
                  ) : (
                    <div className={`absolute inset-0 ${ativo ? 'kenburns' : ''}`}>
                      <MediaImage src={p.imagem} alt={ativo ? `Projeto ${p.nome}` : ''} sizes="(min-width:768px) 58vw, 78vw" label={p.nome} />
                    </div>
                  )}
                  {!ativo && <div aria-hidden className="absolute inset-0 bg-black/45" />}
                  {ativo && p.motion && <span className="absolute left-3 top-3 rounded-md bg-black/70 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-brand">Motion</span>}
                </div>
                {p.motion && (
                  <button
                    type="button"
                    className="absolute bottom-3 right-3 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-black/75 text-white transition-colors hover:bg-brand"
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerUp={(e) => e.stopPropagation()}
                    onClick={() => alternarSom(idx)}
                    aria-pressed={ativo && som}
                    aria-label={ativo && som ? `Desligar o som de ${p.nome}` : `Ligar o som de ${p.nome}`}
                    data-track={`som ${p.nome}`}
                  >
                    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M11 5 6 9H3v6h3l5 4z" />
                      {ativo && som ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="m16 9 6 6M22 9l-6 6" />}
                    </svg>
                  </button>
                )}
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
