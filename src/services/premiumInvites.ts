// PREMIUM-INVITE: resgate via RPC resgatar_convite (security definer).
// Antes o front tentava UPDATE direto em premium_invite_codes/users,
// bloqueado por RLS para usuario comum: o link /invite caia no feed
// sem ativar nada. A RPC valida, consome o codigo e ativa o premium
// atomicamente no banco.
import { supabase } from './supabase';
export async function resgatarConvitePremium(
  codigoBruto: string,
  _userId: string
): Promise<{ ok: boolean; mensagem: string }> {
  const code = (codigoBruto || '').trim().toUpperCase();
  if (!code.startsWith('LIB-PREM-')) return { ok: false, mensagem: '' };
  try {
    const { data, error } = await (supabase as any).rpc('resgatar_convite', { p_code: code });
    if (error) return { ok: false, mensagem: 'Erro ao resgatar o convite. Tente novamente.' };
    if (data && data.ok) return { ok: true, mensagem: 'PREMIUM ativado com sucesso! Aproveite.' };
    const erro = data && data.erro;
    if (erro === 'codigo_esgotado') return { ok: false, mensagem: 'Este convite ja foi utilizado.' };
    if (erro === 'nao_autenticado') return { ok: false, mensagem: 'Entre na sua conta para resgatar o convite.' };
    return { ok: false, mensagem: 'Convite invalido.' };
  } catch (eRes) {
    return { ok: false, mensagem: 'Erro ao resgatar o convite. Tente novamente.' };
  }
}
