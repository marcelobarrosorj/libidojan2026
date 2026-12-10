import { supabase } from './supabase';
import { parseTimestampUtcMs } from '../utils/presenceText';

export interface CheckinAtivo {
  place: string;
  message: string;
  at: string | null;
  expiresAt: string | null;
  textoTempo: string;
}

export function obterCheckinAtivo(u: any): CheckinAtivo | null {
  if (!u) return null;
  const place = String(u.checkin_place || '').trim();
  if (!place) return null;
  const expMs = parseTimestampUtcMs(u.checkin_expires_at);
  if (expMs !== null && expMs <= Date.now()) return null;

  const atMs = parseTimestampUtcMs(u.checkin_at);
  let textoTempo = 'agora';
  if (atMs !== null) {
    const mins = Math.max(0, Math.floor((Date.now() - atMs) / 60000));
    if (mins < 1) textoTempo = 'agora';
    else if (mins < 60) textoTempo = `há ${mins} min`;
    else {
      const h = Math.floor(mins / 60);
      textoTempo = h === 1 ? 'há 1h' : `há ${h}h`;
    }
  }

  return {
    place,
    message: String(u.checkin_message || '').trim(),
    at: u.checkin_at || null,
    expiresAt: u.checkin_expires_at || null,
    textoTempo,
  };
}

export async function salvarCheckin(
  userId: string,
  place: string,
  message: string,
  duracaoHoras: number
): Promise<{ ok: boolean; error?: string }> {
  const localLimpo = String(place || '').trim().slice(0, 80);
  const msgLimpa = String(message || '').trim().slice(0, 120);
  if (!userId || !localLimpo) return { ok: false, error: 'Informe o nome do local.' };

  const horas = Math.min(6, Math.max(1, Number(duracaoHoras) || 2));
  const agora = new Date();
  const expira = new Date(agora.getTime() + horas * 3600000);

  const { error } = await (supabase as any)
    .from('users')
    .update({
      checkin_place: localLimpo,
      checkin_message: msgLimpa || null,
      checkin_at: agora.toISOString(),
      checkin_expires_at: expira.toISOString(),
    })
    .eq('user_id', userId);

  if (error) return { ok: false, error: error.message };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('profileUpdated'));
    window.dispatchEvent(new Event('feedUpdated'));
  }
  return { ok: true };
}

export async function limparCheckin(userId: string): Promise<boolean> {
  if (!userId) return false;
  const { error } = await (supabase as any)
    .from('users')
    .update({
      checkin_place: null,
      checkin_message: null,
      checkin_at: null,
      checkin_expires_at: null,
    })
    .eq('user_id', userId);

  if (error) return false;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('profileUpdated'));
    window.dispatchEvent(new Event('feedUpdated'));
  }
  return true;
}