'use client';

/** Botão da página de cookies: apaga a escolha salva e mostra o aviso de novo. */
export default function CookiePreferences() {
  return (
    <button
      type="button"
      onClick={() => {
        try { localStorage.removeItem('zk-consent'); } catch {}
        window.dispatchEvent(new Event('zk-cookies-reopen'));
      }}
      className="rounded-md border border-fg/25 px-5 py-2.5 text-sm font-semibold text-fg transition-colors duration-150 hover:border-brand"
    >
      Ver o aviso de cookies
    </button>
  );
}
