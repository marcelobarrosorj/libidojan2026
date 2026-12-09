import { supabase } from './supabase';
import { SUPABASE_PUBLIC_CONFIG } from '../config/supabasePublic';

const INTERVALO_MS = 60 * 1000;
let timer: ReturnType<typeof setInterval> | null = null;
let usuarioAtual: string | null = null;
let ultimoToken: string | null = null;

function getSupaUrl(): string {
  const envUrl = (import.meta as any)?.env?.VITE_SUPABASE_URL;
  return (typeof envUrl === 'string' && envUrl.trim()) || SUPABASE_PUBLIC_CONFIG.url;
}

function getSupaKey(): string {
  const envKey = (import.meta as any)?.env?.VITE_SUPABASE_ANON_KEY || (import.meta as any)?.env?.VITE_SUPABASE_PUBLISHABLE_KEY;
  return (typeof envKey === 'string' && envKey.trim()) || SUPABASE_PUBLIC_CONFIG.publishableKey;
}

async function gravar(userId: string, online: boolean): Promise<void> {
  try {
    const { data: sess } = await supabase.auth.getSession();
    if (sess?.session?.access_token) ultimoToken = sess.session.access_token;
    const { error } = await (supabase as any).rpc('marcar_presenca', { p_online: !!online });
    if (error) console.warn('[presence] marcar_presenca falhou para ' + userId + ':', error.message);
  } catch (e) { console.error(e); }
}

function gravarOfflineKeepalive(): void {
  if (!usuarioAtual || !ultimoToken) return;
  try {
    void fetch(`${getSupaUrl()}/rest/v1/rpc/marcar_presenca`, {
      method: 'POST',
      keepalive: true,
      headers: {
        apikey: getSupaKey(),
        Authorization: `Bearer ${ultimoToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_online: false }),
    });
  } catch {}
}

export async function startPresence(userId: string): Promise<void> {
  if (!userId) return;
  if (usuarioAtual === userId && timer) return;
  await stopPresence();
  usuarioAtual = userId;
  await gravar(userId, true);
  timer = setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    void gravar(userId, true);
  }, INTERVALO_MS);
}

export async function stopPresence(): Promise<void> {
  if (timer) { clearInterval(timer); timer = null; }
  if (usuarioAtual) {
    const uid = usuarioAtual;
    usuarioAtual = null;
    await gravar(uid, false);
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!usuarioAtual) return;
    if (document.visibilityState === 'hidden') gravarOfflineKeepalive();
    else void gravar(usuarioAtual, true);
  });
  window.addEventListener('pagehide', () => gravarOfflineKeepalive());
  window.addEventListener('beforeunload', () => gravarOfflineKeepalive());
}