'use client';
import { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import LeadForm from '@/components/sections/LeadForm';

/** Abre de qualquer botão do site com: window.dispatchEvent(new Event('zk-lead-open')). */
export function abrirLead() {
  window.dispatchEvent(new Event('zk-lead-open'));
}

export default function LeadModal() {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const abrir = () => setAberto(true);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    window.addEventListener('zk-lead-open', abrir);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('zk-lead-open', abrir); window.removeEventListener('keydown', esc); };
  }, []);

  return (
    <AnimatePresence>
      {aberto && (
        <m.div data-theme="dark" className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && setAberto(false)}>
          <m.div
            role="dialog" aria-modal="true" aria-label="Pedir orçamento"
            className="w-full max-w-md rounded-xl border border-line bg-surface p-7 text-fg shadow-2xl"
            initial={{ opacity: 0, y: 30, rotateX: 18 }} animate={{ opacity: 1, y: 0, rotateX: 0 }} exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }} style={{ transformPerspective: 900 }}
          >
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <p className="eyebrow mb-2">Orçamento rápido</p>
                <h2 className="display text-3xl">Deixe seu contato.</h2>
              </div>
              <button type="button" aria-label="Fechar" onClick={() => setAberto(false)} className="rounded-md border border-line px-3 py-1.5 text-sm text-muted hover:text-fg">Esc</button>
            </div>
            <LeadForm origem="modal" onDone={() => setAberto(false)} />
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
