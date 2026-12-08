const JANELA_ONLINE_MS = 10 * 60 * 1000;

function extrairTimestampMs(u: any): number | null {
  if (!u) return null;
  const raw =
    u.last_seen ??
    u.lastSeen ??
    u.last_active ??
    u.online_at ??
    u.updated_at ??
    u.updatedAt ??
    null;
  if (!raw) return null;
  const ms = typeof raw === 'number' ? raw : new Date(raw).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export function isUserOnline(u: any): boolean {
  if (!u) return false;
  if (u.is_online === false || u.isOnline === false || u.online === false) {
    return false;
  }
  const ms = extrairTimestampMs(u);
  if (ms !== null) {
    return Date.now() - ms <= JANELA_ONLINE_MS;
  }
  return u.is_online === true || u.isOnline === true || u.online === true;
}

export function formatarTempoOffline(u: any): string {
  if (isUserOnline(u)) return 'Online agora';
  const ms = extrairTimestampMs(u);
  if (ms === null) return 'Offline';

  const diffMs = Math.max(0, Date.now() - ms);
  const minutos = Math.floor(diffMs / 60000);
  const horas = Math.floor(diffMs / 3600000);
  const dias = Math.floor(diffMs / 86400000);

  if (horas < 1) {
    const m = Math.max(1, minutos);
    return `último login há ${m} min`;
  }
  if (horas < 24) {
    return horas === 1 ? 'último login há 1 hora' : `último login há ${horas} horas`;
  }
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}