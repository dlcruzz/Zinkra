'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CONSENT_KEY, consentimento, enviarAgora } from '@/lib/track';

/**
 * Aviso de cookies com escolha. Itens essenciais (tema, primeira visita) sempre funcionam.
 * A análise de navegação (páginas, cliques, rolagem) só liga se a pessoa aceitar.
 */
export default function CookieBanner() {
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (!consentimento()) {
      // Espera a tela de abertura sair para não competir com ela
      const t = setTimeout(() => setAberto(true), 1800);
      return () => clearTimeout(t);
    }
  }, []);

  useEffect(() => {
    const reabrir = () => setAberto(true);
    window.addEventListener('zk-cookies-reopen', reabrir);
    return () => window.removeEventListener('zk-cookies-reopen', reabrir);
  }, []);

  function escolher(valor: 'all' | 'essential') {
    try { localStorage.setItem(CONSENT_KEY, valor); } catch {}
    if (valor === 'all') window.dispatchEvent(new Event('zk-consent-all'));
    else { try { sessionStorage.removeItem('zk-sid'); } catch {} enviarAgora(); }
    setAberto(false);
  }

  if (!aberto) return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Aviso de cookies"
      className="fixed inset-x-4 bottom-4 z-[90] mx-auto max-w-3xl rounded-lg border border-line bg-surface p-5 text-fg shadow-lg md:left-6 md:right-auto md:mx-0 md:max-w-xl"
    >
      <p className="text-sm leading-relaxed text-fg/85">
        Usamos o essencial para o site funcionar (como o tema claro ou escuro). Com a sua permissão, também medimos de forma anônima como o site é usado: páginas vistas, cliques e até onde você rola. Nada de publicidade e nada que identifique você.{' '}
        <Link href="/cookies" className="text-brand underline">Política de cookies</Link>
        {' · '}
        <Link href="/privacidade" className="text-brand underline">Privacidade</Link>
      </p>
      <div className="mt-4 flex flex-wrap justify-end gap-3">
        <button type="button" onClick={() => escolher('essential')} className="rounded-md border border-fg/25 px-5 py-2.5 text-sm font-semibold text-fg transition-colors duration-150 hover:border-brand">
          Só o essencial
        </button>
        <button type="button" onClick={() => escolher('all')} className="rounded-md bg-brand px-5 py-2.5 text-sm font-semibold text-[#0A0C0B] transition-opacity duration-150 hover:opacity-90">
          Aceitar
        </button>
      </div>
    </div>
  );
}
