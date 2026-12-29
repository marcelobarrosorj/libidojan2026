export interface CoupleProfileData {
  maleNickname?: string;
  maleAge?: number | string;
  maleOrientation?: string;
  maleBiotype?: string;
  maleHeight?: number | string;
  femaleNickname?: string;
  femaleAge?: number | string;
  femaleOrientation?: string;
  femaleBiotype?: string;
  femaleHeight?: number | string;
  maleName?: string;
  maleCharacteristics?: string;
  femaleName?: string;
  femaleCharacteristics?: string;
}

export interface CoupleProfile {
  coupleName: string;
  maleProfile: { nickname: string; age: number; characteristics?: string };
  femaleProfile: { nickname: string; age: number; characteristics?: string };
  sharedPhotos?: string[];
}

export interface User {
  userNumber?: number;
  user_number?: number;
  user_id?: string;
  nickname?: string;
  age?: string;
  birth_date?: string;
  gender?: string;
  relationship_status?: string;
  bio?: string;
  photo_url?: string;
  photos?: string[];
  height?: number;
  biotype?: string;
  sexual_orientation?: string;
  status?: string;
  pin?: string;
  plan?: string;
  role?: string;
  couple_profile?: CoupleProfileData | any;
  city?: string;
  neighborhood?: string;
  state?: string;
  checkin_place?: string | null;
  checkin_message?: string | null;
  checkin_at?: string | null;
  checkin_expires_at?: string | null;
  lat?: number;
  lon?: number;
  last_seen?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
  id?: string;
  name?: string;
  username?: string;
  sexualOrientation?: string;
  coupleProfile?: CoupleProfileData | any;
  userType?: 'single' | 'couple';
  gallery?: string[];
  preferences?: string;
  followers: number;
  following: number;
  isOnline: boolean;
  location: { x: number; y: number };
  premium?: boolean;
  email?: string;
  emailVerified?: boolean;
  radarUsedToday?: number;
  lastRadarReset?: number;
  visibilityScore?: number;
  isBanned?: boolean;
  isDeleted?: boolean;
  is_banned?: boolean;
  is_deleted?: boolean;
  is_online?: boolean;
  photo_moderation_pending?: boolean;
  photo_moderation_notice?: string | null;
  photo_moderation_at?: string | null;
  createdAt?: number;
}

export interface Post {
  id: string;
  userId: string;
  image: string;
  text: string;
  likes: number;
  createdAt: number;
}

export interface Message {
  id: string;
  from: string;
  to: string;
  text: string;
  createdAt: number;
  status?: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
}

export interface Report {
  id: string;
  reporterId: string;
  targetUserId: string;
  reason: string;
  timestamp: number;
  status: 'open' | 'reviewed' | 'resolved';
}

export interface AdminLog {
  id: string;
  adminId: string;
  action: string;
  targetId: string;
  timestamp: number;
  details?: Record<string, unknown>;
}