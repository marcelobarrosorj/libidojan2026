import { agoraRealMs } from './relogio';
const JANELA_ONLINE_MS = 5 * 60 * 1000;

export function parseTimestampUtcMs(raw: any): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
  let s = String(raw).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(s) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    s = s.replace(' ', 'T') + 'Z';
  }
  const ms = new Date(s).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function extrairLastSeenMs(u: any): number | null {
  if (!u) return null;
  // Presenca usa o sinal mais recente entre os campos de presenca; updated_at
  // (perfil/localizacao) so entra se nao houver nenhum sinal de presenca.
  const presenca = [u.last_seen, u.lastSeen, u.last_active, u.last_seen_at, u.online_at]
    .map(parseTimestampUtcMs).filter((v): v is number => v !== null);
  if (presenca.length) return Math.max(...presenca);
  return parseTimestampUtcMs(u.updated_at ?? u.updatedAt ?? null);
}

export function isUserOnline(u: any, janelaMin = 5): boolean {
  if (!u) return false;
  if (u.is_online === false || u.isOnline === false || u.online === false) return false;
  const temFlagTrue = u.is_online === true || u.isOnline === true || u.online === true;
  if (!temFlagTrue) return false;
  const ms = extrairLastSeenMs(u);
  if (ms === null) return false;
  const diff = agoraRealMs() - ms;
  return diff >= -60000 && diff <= janelaMin * 60 * 1000;
}

export function formatarTempoOffline(u: any): string {
  if (isUserOnline(u)) return 'Online agora';
  const ms = extrairLastSeenMs(u);
  if (ms === null) return 'Offline';
  const diffMs = Math.max(0, Date.now() - ms);
  const minutos = Math.floor(diffMs / 60000);
  const horas = Math.floor(diffMs / 3600000);
  const dias = Math.floor(diffMs / 86400000);
  if (horas < 1) return `último login há ${Math.max(1, minutos)} min`;
  if (horas < 24) return horas === 1 ? 'último login há 1 hora' : `último login há ${horas} horas`;
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}

const MESES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function formatarUsuarioDesde(u: any): string {
  const raw = typeof u === 'number' || typeof u === 'string' ? u : u?.created_at ?? u?.createdAt ?? null;
  const ms = parseTimestampUtcMs(raw);
  if (!ms) return 'Membro da comunidade';
  const d = new Date(ms);
  return `Usuário desde ${MESES_PT[d.getMonth()] || ''} de ${d.getFullYear()}`;
}