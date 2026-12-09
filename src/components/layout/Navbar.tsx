'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, m } from 'framer-motion';
import Logo from '@/components/ui/Logo';
import ThemeToggle from './ThemeToggle';
import MobileMenu from './MobileMenu';
import { abrirLead } from './LeadModal';
import { MENU_SOLUCOES, MENU_TECNOLOGIA, NAV_ITENS } from '@/data/site';

type MenuId = 'solucoes' | 'tecnologia' | null;

/**
 * Cabeçalho em formato de painel flutuante ("HUD"): a barra tem volume, os itens são teclas que afundam ao apertar
 * e a tecla da página atual fica pressionada. Soluções e Tecnologia abrem uma bandeja que desce em 3D.
 */
export default function Navbar() {
  const pathname = usePathname() ?? '';
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState<MenuId>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const lastY = useRef(0);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    lastY.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY.current) > 8) {
        setHidden(y > lastY.current && y > 160);
        lastY.current = y;
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpen(null);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const openMenu = (id: MenuId) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(id);
  };
  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(null), 180);
  };

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href.split('#')[0]) && href !== '/#tecnologia');

  const tecla = (ativo: boolean) =>
    `hud-key ${ativo ? 'hud-key-on' : ''}`;

  return (
    <>
      <m.header
        data-theme="dark"
        className="fixed inset-x-0 top-0 z-50 px-3 pt-3 md:px-6 md:pt-4"
        animate={{ y: hidden && !open && !mobileOpen ? '-130%' : '0%' }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        onMouseLeave={scheduleClose}
      >
        <a href="#conteudo" className="sr-only rounded-md bg-brand px-4 py-2 font-semibold text-[#0A0C0B] focus:not-sr-only focus:absolute focus:left-4 focus:top-4">
          Pular para o conteúdo
        </a>

        <div className="relative mx-auto max-w-[1180px]" style={{ perspective: '1200px' }}>
          <div className="hud-bar flex h-[60px] items-center justify-between gap-4 rounded-xl border border-line bg-surface px-3 text-fg md:h-[64px] md:px-4">
            <div className="pl-1"><Logo className="h-6 md:h-7" /></div>

            <nav aria-label="Principal" className="hidden items-center gap-1.5 lg:flex">
              {NAV_ITENS.map((item) =>
                item.menu ? (
                  <button
                    key={item.rotulo}
                    type="button"
                    aria-expanded={open === item.menu}
                    aria-controls={`menu-${item.menu}`}
                    onMouseEnter={() => openMenu(item.menu!)}
                    onClick={() => setOpen(open === item.menu ? null : item.menu!)}
                    className={tecla(open === item.menu)}
                  >
                    {item.rotulo}
                    <svg width="9" height="9" viewBox="0 0 10 10" className={`transition-transform duration-150 ${open === item.menu ? 'rotate-180' : ''}`} aria-hidden>
                      <path d="M1 3l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                ) : (
                  <Link key={item.rotulo} href={item.href} onMouseEnter={() => setOpen(null)} aria-current={isActive(item.href) ? 'page' : undefined} className={tecla(isActive(item.href))}>
                    {item.rotulo}
                  </Link>
                ),
              )}
            </nav>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              <button type="button" onClick={abrirLead} data-track="header orçamento" className="keycap keycap-solid hidden !px-4 !py-2 !text-sm sm:inline-flex">
                Pedir orçamento
              </button>
              <button
                type="button"
                className="relative z-[60] flex h-10 w-10 items-center justify-center rounded-lg border border-line lg:hidden"
                aria-label={mobileOpen ? 'Fechar menu' : 'Abrir menu'}
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpen((v) => !v)}
              >
                <span className="relative block h-3 w-5" aria-hidden>
                  <span className={`absolute left-0 h-[2px] w-5 bg-fg transition-all duration-200 ${mobileOpen ? 'top-[5px] rotate-45' : 'top-0'}`} />
                  <span className={`absolute left-0 top-[5px] h-[2px] w-5 bg-fg transition-opacity duration-150 ${mobileOpen ? 'opacity-0' : ''}`} />
                  <span className={`absolute left-0 h-[2px] w-5 bg-fg transition-all duration-200 ${mobileOpen ? 'top-[5px] -rotate-45' : 'top-[10px]'}`} />
                </span>
              </button>
            </div>
          </div>

          {/* Bandeja que desce em 3D (computador) */}
          <AnimatePresence>
            {open && (
              <m.div
                id={`menu-${open}`}
                key={open}
                initial={{ opacity: 0, rotateX: -28, y: -6 }}
                animate={{ opacity: 1, rotateX: 0, y: 0 }}
                exit={{ opacity: 0, rotateX: -18 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                style={{ transformOrigin: 'top center' }}
                onMouseEnter={() => openMenu(open)}
                className="hud-bar absolute inset-x-0 top-[calc(100%+10px)] hidden rounded-xl border border-line bg-surface p-8 text-fg lg:block"
              >
                {open === 'solucoes' ? (
                  <div className="grid grid-cols-4 gap-8">
                    {MENU_SOLUCOES.map((col) => (
                      <div key={col.titulo}>
                        <p className="eyebrow mb-4">{col.titulo}</p>
                        <ul className="space-y-1">
                          {col.itens.map((it) => (
                            <li key={it.rotulo}>
                              <Link href={it.href} className="hud-link">{it.rotulo}</Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-x-8 gap-y-1">
                    {MENU_TECNOLOGIA.map((t) => (
                      <Link key={t.rotulo} href="/#tecnologia" className="hud-link flex-col !items-start">
                        <span className="text-lg font-semibold">{t.rotulo}</span>
                        <span className="text-sm font-normal text-muted">{t.desc}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </m.div>
            )}
          </AnimatePresence>
        </div>
      </m.header>

      <MobileMenu open={mobileOpen} onClose={() => setMobileOpen(false)} />
    </>
  );
}
