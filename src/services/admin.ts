import { supabase } from './supabase';
import { Report, AdminLog } from '../types';

export const getReports = async (): Promise<Report[]> => {
  const { data, error } = await supabase.from('reports').select('*');
  if (error) {
    console.error('Error fetching reports:', error);
    return [];
  }
  return data.map((row: any) => ({
    id: String(row.id),
    reporterId: row.reporter_id,
    targetUserId: row.target_id || row.target_user_id,
    reason: row.reason,
    timestamp: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    status: row.status
  }));
};

export const getAdminLogs = async (): Promise<AdminLog[]> => {
  const { data, error } = await supabase.from('admin_logs').select('*');
  if (error) {
    console.error('Error fetching admin logs:', error);
    return [];
  }
  return data.map((row: any) => ({
    id: String(row.id),
    adminId: row.admin_id,
    action: row.action,
    targetId: row.target_id,
    timestamp: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    details: row.details || undefined
  }));
};

export const createAdminLog = async (log: Omit<AdminLog, 'id' | 'timestamp'>) => {
  const { error } = await supabase.from('admin_logs').insert({
    admin_id: log.adminId,
    action: log.action,
    target_id: log.targetId
  });
  if (error) {
    console.error('Error creating admin log:', error);
  }
};

export const createReport = async (report: Omit<Report, 'id' | 'timestamp' | 'status'>) => {
  const { error } = await supabase.from('reports').insert({
    reporter_id: report.reporterId,
    target_id: report.targetUserId,
    target_user_id: report.targetUserId,
    reason: report.reason,
    status: 'pending'
  });
  if (error) {
    console.error('Error creating report:', error);
    throw error;
  }
};

export interface RemocaoFotoAdminResultado {
  ok: boolean;
  target_id: string;
  remaining_photos: number;
  photo_pending: boolean;
  photo_url_sha256: string;
  storage_path?: string | null;
  notice: string;
  storage_removed?: boolean;
  storage_error?: string;
}

const caminhoStorageFoto = (photoUrl: string): string | null => {
  const marcador = '/storage/v1/object/public/photos/';
  const idx = photoUrl.indexOf(marcador);
  if (idx === -1) return null;
  try {
    return decodeURIComponent(photoUrl.slice(idx + marcador.length).split('?')[0]);
  } catch {
    return photoUrl.slice(idx + marcador.length).split('?')[0];
  }
};

/**
 * Remove uma foto inadequada pela RPC transacional. O banco tira a foto do
 * perfil/feed, registra auditoria com hash (sem guardar a imagem) e marca
 * pendência se era a única. Depois tentamos apagar o objeto do Storage.
 */
export const removerFotoUsuarioAdmin = async (
  targetId: string,
  photoUrl: string,
  reason = 'Foto inadequada'
): Promise<RemocaoFotoAdminResultado> => {
  const { data, error } = await supabase.rpc('admin_remover_foto_usuario', {
    p_target_id: targetId,
    p_photo_url: photoUrl,
    p_reason: reason,
  });
  if (error) throw error;

  const resultado = data as RemocaoFotoAdminResultado;
  const storagePath = resultado.storage_path || caminhoStorageFoto(photoUrl);
  if (!storagePath) return { ...resultado, storage_removed: false };

  const { error: storageError } = await supabase.storage
    .from('photos')
    .remove([storagePath]);
  return {
    ...resultado,
    storage_removed: !storageError,
    storage_error: storageError?.message,
  };
};

export const reconhecerAvisoModeracaoFoto = async (): Promise<boolean> => {
  const { data, error } = await supabase.rpc('reconhecer_aviso_moderacao_foto');
  if (error) throw error;
  return data === true;
};
