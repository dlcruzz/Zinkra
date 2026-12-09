'use client';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { enviarAgora, podeRastrear, registrar } from '@/lib/track';

const MARCOS = [25, 50, 75, 100];

function rotuloDoClique(el: Element): string {
  const marca = el.closest('[data-track]')?.getAttribute('data-track');
  if (marca) return marca;
  const a = el.closest('a');
  const b = el.closest('button');
  const alvo = (a ?? b) as HTMLElement | null;
  if (!alvo) return '';
  const texto = (alvo.getAttribute('aria-label') || alvo.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50);
  const href = a?.getAttribute('href');
  const destino = href ? (href.startsWith('http') ? new URL(href).hostname : href) : '';
  return [texto || (b ? 'botão' : 'link'), destino && `→ ${destino}`].filter(Boolean).join(' ');
}

/** Registra visitas, cliques, até onde a pessoa rolou e quanto tempo ficou, se ela aceitou o aviso. */
export default function Tracker() {
  const pathname = usePathname() ?? '/';
  const inicio = useRef(Date.now());
  const marcos = useRef<Set<number>>(new Set());
  const caminho = useRef(pathname);

  // visita + tempo na página
  useEffect(() => {
    const sair = () => {
      if (!podeRastrear()) return;
      registrar({ type: 'leave', path: caminho.current, value: Math.round((Date.now() - inicio.current) / 1000) });
    };
    inicio.current = Date.now();
    marcos.current = new Set();
    caminho.current = pathname;
    if (podeRastrear()) registrar({ type: 'pageview', path: pathname });
    return sair;
  }, [pathname]);

  // cliques, rolagem e saída
  useEffect(() => {
    const aoClicar = (ev: MouseEvent) => {
      if (!podeRastrear() || !(ev.target instanceof Element)) return;
      const alvo = rotuloDoClique(ev.target);
      if (alvo) registrar({ type: 'click', path: caminho.current, target: alvo });
    };
    const aoRolar = () => {
      if (!podeRastrear()) return;
      const h = document.documentElement.scrollHeight - window.innerHeight;
      if (h <= 0) return;
      const pct = Math.round((window.scrollY / h) * 100);
      for (const m of MARCOS) {
        if (pct >= m && !marcos.current.has(m)) {
          marcos.current.add(m);
          registrar({ type: 'scroll', path: caminho.current, value: m });
        }
      }
    };
    const aoEsconder = () => {
      if (document.visibilityState === 'hidden') {
        if (podeRastrear()) registrar({ type: 'leave', path: caminho.current, value: Math.round((Date.now() - inicio.current) / 1000) });
        inicio.current = Date.now();
        enviarAgora();
      }
    };
    document.addEventListener('click', aoClicar, true);
    window.addEventListener('scroll', aoRolar, { passive: true });
    document.addEventListener('visibilitychange', aoEsconder);
    return () => {
      document.removeEventListener('click', aoClicar, true);
      window.removeEventListener('scroll', aoRolar);
      document.removeEventListener('visibilitychange', aoEsconder);
    };
  }, []);

  // se aceitar o aviso agora, já registra a página atual
  useEffect(() => {
    const aceitou = () => {
      inicio.current = Date.now();
      registrar({ type: 'pageview', path: caminho.current });
    };
    window.addEventListener('zk-consent-all', aceitou);
    return () => window.removeEventListener('zk-consent-all', aceitou);
  }, []);

  return null;
}
