import { supabase } from './supabase';
import { calcularIdade } from './idade';
import { User } from '../types';
import { isDemoEnabled, demoProfiles, isDemoId } from '../demo/index';
import { isUserOnline, parseTimestampUtcMs } from '../utils/presenceText';

const onlineDeVerdade = (data: any): boolean => isUserOnline(data);

export const usuarioTemFotoValida = (u: any): boolean => {
  if (!u || u.photo_moderation_pending === true) return false;
  const url = String(u.photo_url || u.avatar || '').trim();
  if (url !== '' && !url.includes('dicebear.com') && !url.includes('unsplash.com')) return true;
  if (Array.isArray(u.photos) && u.photos.some((f: any) => String(f || '').trim() !== '')) return true;
  if (Array.isArray(u.gallery) && u.gallery.some((f: any) => String(f || '').trim() !== '')) return true;
  return false;
};

export const mapSupabaseToUser = (data: any): User => {
  const idadeCalc = calcularIdade(data.birth_date);
  if (idadeCalc != null) data.age = idadeCalc;
  const galeria =
    Array.isArray(data.photos) && data.photos.length > 0
      ? data.photos
      : Array.isArray(data.gallery) && data.gallery.length > 0
      ? data.gallery
      : [];
  const fotoPrincipal = data.photo_url || data.avatar || (galeria.length > 0 ? galeria[0] : '');
  const ultimoAcesso = data.last_seen || data.updated_at || null;
  return {
    ...data,
    id: data.user_id || data.id,
    user_id: data.user_id || data.id,
    userNumber: data.user_number,
    user_number: data.user_number,
    nickname: data.nickname || data.name || '',
    name: data.nickname || data.name || '',
    username: data.nickname || data.name || '',
    sexualOrientation: data.sexual_orientation || data.sexualOrientation,
    sexual_orientation: data.sexual_orientation || data.sexualOrientation,
    coupleProfile: data.couple_profile || data.coupleProfile,
    couple_profile: data.couple_profile || data.coupleProfile,
    gallery: galeria,
    photos: galeria,
    photo_url: fotoPrincipal,
    relationship_status: data.relationship_status || data.relationshipStatus,
    city: data.city || '',
    neighborhood: data.neighborhood || '',
    state: data.state || '',
    checkin_place: data.checkin_place || null,
    checkin_message: data.checkin_message || null,
    checkin_at: data.checkin_at || null,
    checkin_expires_at: data.checkin_expires_at || null,
    isBanned: data.is_banned || data.isBanned || false,
    is_banned: data.is_banned || data.isBanned || false,
    isDeleted: data.is_deleted || data.isDeleted || false,
    is_deleted: data.is_deleted || data.isDeleted || false,
    created_at: data.created_at || null,
    createdAt: parseTimestampUtcMs(data.created_at ?? data.createdAt) ?? undefined,
    followers: data.followers || 0,
    following: data.following || 0,
    isOnline: onlineDeVerdade(data),
    is_online: onlineDeVerdade(data),
    photo_moderation_pending: data.photo_moderation_pending === true,
    photo_moderation_notice: data.photo_moderation_notice || null,
    photo_moderation_at: data.photo_moderation_at || null,
    last_seen: ultimoAcesso,
    updated_at: ultimoAcesso,
    location: data.location || { x: 0, y: 0 },
    radarUsedToday: data.radar_used_today || data.radarUsedToday || 0,
    visibilityScore: data.visibility_score || data.visibilityScore || 100,
    role: data.role || undefined,
  } as User;
};

export const mapUserToSupabase = (user: Partial<User>): any => {
  const result: any = { ...user };
  if (user.id !== undefined && user.user_id === undefined) result.user_id = user.id;
  if (user.name !== undefined && user.nickname === undefined) result.nickname = user.name;
  if (user.username !== undefined && result.nickname === undefined) result.nickname = user.username;
  if (user.sexualOrientation !== undefined) result.sexual_orientation = user.sexualOrientation;
  if (user.coupleProfile !== undefined) result.couple_profile = user.coupleProfile;
  if (user.gallery !== undefined) result.photos = user.gallery;
  if (user.isBanned !== undefined) result.is_banned = user.isBanned;
  if (user.isDeleted !== undefined) result.is_deleted = user.isDeleted;
  if (user.createdAt !== undefined) result.created_at = new Date(user.createdAt).toISOString();
  if (user.isOnline !== undefined) result.is_online = user.isOnline;

  delete result.premium;
  delete result.plan;
  delete result.premium_until;
  delete result.id;
  delete result.userNumber;
  delete result.user_number;
  delete result.name;
  delete result.username;
  delete result.sexualOrientation;
  delete result.coupleProfile;
  delete result.gallery;
  delete result.isBanned;
  delete result.isDeleted;
  delete result.createdAt;
  delete result.isOnline;

  return result;
};

export const createUserProfile = async (user: User) => {
  const supaUser = mapUserToSupabase(user);
  supaUser.premium = true;
  supaUser.plan = 'premium';
  supaUser.premium_until = new Date(Date.now() + 36 * 3600000).toISOString();
  const { error } = await supabase
    .from('users')
    .upsert(supaUser, { onConflict: 'user_id', ignoreDuplicates: true });
  if (error) {
    console.error('Error creating user profile:', error);
    throw error;
  }
};

export const getUserById = async (userId: string): Promise<User | null> => {
  if (isDemoId(userId)) {
    return (demoProfiles.find((u) => u.id === userId) as unknown as User) || null;
  }

  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (error) {
    if (error.code !== 'PGRST116') {
      console.error('Error fetching user by id:', error);
    }
    return null;
  }

  if (!data) return null;

  try {
    const { data: roleData, error: roleError } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle();

    if (!roleError && roleData && roleData.role) {
      data.role = roleData.role;
      if (
        roleData.role === 'owner' ||
        roleData.role === 'admin' ||
        roleData.role === 'moderator'
      ) {
        data.plan = roleData.role;
      }
    }
  } catch (e) { console.error(e); }

  return mapSupabaseToUser(data);
};

export const updateUserProfile = async (userId: string, data: Partial<User>) => {
  if (isDemoId(userId)) return;
  const updateData = mapUserToSupabase(data);
  const { error } = await supabase
    .from('users')
    .update(updateData)
    .eq('user_id', userId);
  if (error) {
    console.error('Error updating user profile:', error);
    throw error;
  }
};

export const getAllUsers = async (): Promise<User[]> => {
  const { data, error } = await supabase.from('user_profiles').select('*');
  if (error) {
    console.error('Error fetching all users:', error);
    return isDemoEnabled ? (demoProfiles as unknown as User[]) : [];
  }
  const perfis = (data || []).map(mapSupabaseToUser);
  const realUsers = perfis.filter(usuarioTemFotoValida);
  if (!isDemoEnabled) return realUsers;

  const validDemos = (demoProfiles as unknown as User[]).filter((u) => isDemoId(u.id || ''));
  const map = new Map<string, User>();
  realUsers.forEach((u) => { if (u.id) map.set(u.id, u); });
  validDemos.forEach((u) => { if (u.id && !map.has(u.id)) map.set(u.id, u); });
  return Array.from(map.values());
};

/** Lista completa para o painel admin, inclusive perfil sem foto/pendente. */
export const getAllUsersAdmin = async (): Promise<User[]> => {
  const { data, error } = await supabase.from('users').select('*');
  if (error) {
    console.error('Error fetching all users for admin:', error);
    return [];
  }
  return (data || []).map(mapSupabaseToUser);
};

export const getActiveUsersOriginal = async (currentUserId: string): Promise<User[]> => {
  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .neq('user_id', currentUserId)
    .eq('status', 'active');
  if (error) {
    console.error('Error fetching active users:', error);
    return isDemoEnabled ? (demoProfiles as unknown as User[]) : [];
  }
  const perfis = (data || []).map(mapSupabaseToUser);
  const realUsers = perfis.filter(usuarioTemFotoValida);
  if (!isDemoEnabled) return realUsers;

  const validDemos = (demoProfiles as unknown as User[]).filter((u) => isDemoId(u.id || ''));
  const map = new Map<string, User>();
  realUsers.forEach((u) => { if (u.id) map.set(u.id, u); });
  validDemos.forEach((u) => { if (u.id && !map.has(u.id)) map.set(u.id, u); });
  return Array.from(map.values());
};

// Exclusao administrativa segura de TERCEIROS (nunca chama excluir_minha_conta, que usa auth.uid()).
// Para auto-exclusao da propria conta, usar exclusivamente o componente <ExcluirConta />.
export const deleteUserProfile = async (userId: string) => {
  if (!userId) {
    throw new Error('Exclusão recusada: usuário alvo não informado.');
  }
  if (isDemoId(userId)) return;

  const { data: authData } = await supabase.auth.getUser();
  const meuId = authData?.user?.id || '';
  if (meuId && String(userId) === String(meuId)) {
    throw new Error('Use o botão "Excluir minha conta" no rodapé do seu perfil para excluir a própria conta.');
  }

  const { error } = await supabase
    .from('users')
    .update({
      is_deleted: true,
      status: 'deleted',
      deleted_at: new Date().toISOString(),
    })
    .eq('user_id', userId);

  if (error) {
    console.error('Erro ao excluir usuário alvo:', error);
    throw error;
  }
};

export const getUsersByIds = async (userIds: string[]): Promise<User[]> => {
  if (!userIds.length) return [];
  const realIds = userIds.filter((id) => !isDemoId(id));
  const demoUsers = isDemoEnabled
    ? (demoProfiles as unknown as User[]).filter((u) => userIds.includes(u.id!) && isDemoId(u.id!))
    : [];
  if (!realIds.length) return demoUsers;

  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .in('user_id', realIds);
  if (error) {
    console.error('Error fetching users by ids:', error);
    return demoUsers;
  }
  const perfis = (data || []).map(mapSupabaseToUser);
  // IDs explícitos são usados por chat/seguidores/visitantes: conversa
  // existente continua mesmo se o perfil está oculto da descoberta.
  const realUsers = perfis;

  const map = new Map<string, User>();
  realUsers.forEach((u) => { if (u.id) map.set(u.id, u); });
  demoUsers.forEach((u) => { if (u.id && !map.has(u.id)) map.set(u.id, u); });
  return Array.from(map.values());
};

export async function getActiveUsers(...args: any[]): Promise<any> {
  const res: any = await (getActiveUsersOriginal as any)(...args);
  const comIdade = (u: any) => {
    const ic = calcularIdade(u.birth_date);
    return ic !== null && ic !== undefined ? { ...u, age: ic } : u;
  };
  const filtrar = (lista: any[]) => lista.filter((u: any) => usuarioTemFotoValida(u)).map((u: any) => comIdade(u));
  if (Array.isArray(res)) return filtrar(res);
  if (res && Array.isArray(res.data)) return { ...res, data: filtrar(res.data) };
  if (res && Array.isArray(res.users)) return { ...res, users: filtrar(res.users) };
  return res;
}