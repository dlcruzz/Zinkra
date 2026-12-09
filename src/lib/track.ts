'use client';
/**
 * Rastreamento próprio e anônimo do site. Só funciona se o visitante aceitou o aviso de cookies.
 * Não grava IP, nome nem nada que identifique a pessoa: apenas um código aleatório da visita (sessionStorage).
 */
export const CONSENT_KEY = 'zk-consent'; // 'all' | 'essential'
const SID_KEY = 'zk-sid';

export type EventoSite = { type: 'pageview' | 'click' | 'scroll' | 'leave' | 'lead'; path: string; target?: string; value?: number };

export function consentimento(): 'all' | 'essential' | null {
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    return v === 'all' || v === 'essential' ? v : null;
  } catch { return null; }
}
export const podeRastrear = () => consentimento() === 'all';

export function sessaoId(): string | null {
  if (!podeRastrear()) return null;
  try {
    let id = sessionStorage.getItem(SID_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '');
      sessionStorage.setItem(SID_KEY, id);
    }
    return id;
  } catch { return null; }
}

function dispositivo() {
  const w = window.innerWidth;
  return w < 768 ? 'mobile' : w < 1100 ? 'tablet' : 'desktop';
}
function origem() {
  try {
    const ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
    return ref && ref !== location.hostname ? ref : '';
  } catch { return ''; }
}
function utm() {
  try {
    let v = sessionStorage.getItem('zk-utm');
    if (v === null) {
      const p = new URLSearchParams(location.search);
      v = [p.get('utm_source'), p.get('utm_campaign')].filter(Boolean).join(' / ');
      sessionStorage.setItem('zk-utm', v);
    }
    return v;
  } catch { return ''; }
}

let fila: Record<string, unknown>[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function enviarAgora() {
  if (!fila.length) return;
  const lote = fila.splice(0, 40);
  const corpo = JSON.stringify(lote);
  if (timer) { clearTimeout(timer); timer = null; }
  if (navigator.sendBeacon?.('/api/track', corpo)) return;
  fetch('/api/track', { method: 'POST', body: corpo, keepalive: true }).catch(() => undefined);
}

export function registrar(e: EventoSite) {
  const sid = sessaoId();
  if (!sid) return;
  fila.push({ sid, ...e, device: dispositivo(), ref: origem(), utm: utm() });
  if (fila.length >= 20) enviarAgora();
  else if (!timer) timer = setTimeout(enviarAgora, 4000);
}
