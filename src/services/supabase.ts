import { createClient } from "@supabase/supabase-js";
import { SUPABASE_PUBLIC_CONFIG } from "../config/supabasePublic";

const envUrl = (import.meta as any)?.env?.VITE_SUPABASE_URL;
const envKey =
  (import.meta as any)?.env?.VITE_SUPABASE_ANON_KEY ||
  (import.meta as any)?.env?.VITE_SUPABASE_PUBLISHABLE_KEY;

const SUPABASE_URL = (typeof envUrl === "string" && envUrl.trim()) || SUPABASE_PUBLIC_CONFIG.url;
const SUPABASE_KEY =
  (typeof envKey === "string" && envKey.trim()) || SUPABASE_PUBLIC_CONFIG.publishableKey;

export const getAuthConfirmRedirectUrl = (): string => {
  if (typeof window === "undefined") {
    return "https://www.libidoapp.com.br/auth/confirm";
  }
  return `${window.location.origin}/auth/confirm`;
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    flowType: "pkce",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});