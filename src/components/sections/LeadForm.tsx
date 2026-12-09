'use client';
import { useState } from 'react';
import { sessaoId, registrar } from '@/lib/track';
import { whatsappLink } from '@/data/site';

const INTERESSES = ['Site', 'Sistema', 'PDV / Loja', 'Outro'];

const mascara = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

/** Captação rápida: nome + telefone. O lead entra direto no CRM do ERP, com origem "Site". */
export default function LeadForm({ onDone, origem = 'site' }: { onDone?: () => void; origem?: string }) {
  const [nome, setNome] = useState('');
  const [tel, setTel] = useState('');
  const [interesse, setInteresse] = useState('Site');
  const [estado, setEstado] = useState<'idle' | 'enviando' | 'ok' | 'erro'>('idle');
  const [erro, setErro] = useState('');

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const isca = (new FormData(e.currentTarget).get('site') as string) || '';
    setEstado('enviando');
    setErro('');
    try {
      const r = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome, telefone: tel, interesse, site: isca, sid: sessaoId(), pagina: location.pathname, mensagem: `Origem do formulário: ${origem}` }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || 'Não foi possível enviar agora.');
      registrar({ type: 'lead', path: location.pathname, target: `lead ${origem}` });
      setEstado('ok');
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível enviar agora.');
      setEstado('erro');
    }
  }

  if (estado === 'ok') {
    return (
      <div role="status" className="rounded-2xl border border-brand/40 bg-surface p-8 text-center">
        <p className="display text-4xl">Recebido.</p>
        <p className="mt-3 text-muted">Já vimos o seu pedido. Vamos te chamar no WhatsApp em breve.</p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <a className="keycap keycap-solid" href={whatsappLink()} target="_blank" rel="noopener noreferrer">Adiantar pelo WhatsApp</a>
          {onDone && <button type="button" className="keycap" onClick={onDone}>Fechar</button>}
        </div>
      </div>
    );
  }

  const campo = 'w-full rounded-lg border border-line bg-bg/60 px-4 py-3.5 text-fg placeholder:text-muted/70 outline-none transition-colors duration-150 focus:border-brand';
  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <div className="absolute -left-[9999px] h-0 w-0 overflow-hidden" aria-hidden>
        <label>Não preencha<input name="site" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <div>
        <label htmlFor={`ln-${origem}`} className="mb-2 block text-sm text-muted">Seu nome</label>
        <input id={`ln-${origem}`} className={campo} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required minLength={2} placeholder="Como podemos te chamar?" />
      </div>
      <div>
        <label htmlFor={`lt-${origem}`} className="mb-2 block text-sm text-muted">WhatsApp</label>
        <input id={`lt-${origem}`} className={campo} value={tel} onChange={(e) => setTel(mascara(e.target.value))} inputMode="tel" autoComplete="tel" required placeholder="(11) 90000-0000" />
      </div>
      <fieldset>
        <legend className="mb-2 text-sm text-muted">O que você precisa?</legend>
        <div className="flex flex-wrap gap-2">
          {INTERESSES.map((i) => (
            <button key={i} type="button" aria-pressed={interesse === i} onClick={() => setInteresse(i)} data-track={`interesse ${i}`}
              className={`rounded-md border px-4 py-2 text-sm font-medium transition-colors duration-150 ${interesse === i ? 'border-brand bg-brand text-[#0A0C0B]' : 'border-line text-fg/80 hover:border-brand'}`}>
              {i}
            </button>
          ))}
        </div>
      </fieldset>
      {estado === 'erro' && <p role="alert" className="text-sm text-red-400">{erro}</p>}
      <button type="submit" disabled={estado === 'enviando'} className="keycap keycap-solid w-full disabled:opacity-60" data-track={`enviar lead ${origem}`}>
        {estado === 'enviando' ? 'Enviando…' : 'Quero meu orçamento'}
      </button>
      <p className="text-xs text-muted">Usamos seu contato só para responder este pedido. <a href="/privacidade" className="underline">Privacidade</a></p>
    </form>
  );
}
