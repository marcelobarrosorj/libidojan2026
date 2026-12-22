import { supabase, getAuthConfirmRedirectUrl } from "./supabase";

const PENDING_RECOVERY_KEY = 'libido_pending_recovery';
const PENDING_RECOVERY_TTL_MS = 30 * 60 * 1000;

const DOMINIOS_DESCARTAVEIS = new Set([
  'tempmail.com', '10minutemail.com', 'guerrillamail.com', 'yopmail.com',
  'mailinator.com', 'sharklasers.com', 'trashmail.com', 'getnada.com',
  'mohmal.com', 'temp-mail.org', 'fakeinbox.com', 'maildrop.cc',
  'dispostable.com', 'mailnesia.com', 'tempmailo.com', 'teste.com',
  'exemplo.com', 'example.com', 'email.com', 'fake.com'
]);

export function validarEmailReal(email: string): { valido: boolean; erro?: string } {
  const limpo = String(email || '').trim().toLowerCase();
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!regex.test(limpo)) {
    return { valido: false, erro: 'Informe um endereço de e-mail válido.' };
  }
  const partes = limpo.split('@');
  const usuario = partes[0];
  const dominio = partes[1];
  if (!dominio || DOMINIOS_DESCARTAVEIS.has(dominio)) {
    return { valido: false, erro: 'E-mails temporários ou fictícios não são permitidos. Use seu e-mail real.' };
  }
  if (usuario.length < 2 || /^(\d+|teste|admin|asd|qwe)$/i.test(usuario)) {
    return { valido: false, erro: 'Informe um e-mail pessoal válido para receber o link de confirmação.' };
  }
  return { valido: true };
}

function traduzirErroAuth(err: any): Error {
  const msg = String(err?.message || err || '');
  const status = Number(err?.status || 0);
  if (
    status === 429 ||
    /rate limit|over_email_send_rate_limit|for security purposes|only request this after/i.test(msg)
  ) {
    const matchSeg = msg.match(/(\d+)\s*second/i);
    const segs = matchSeg ? Number(matchSeg[1]) : 60;
    const e: any = new Error(`Aguarde ${segs} segundos antes de solicitar outro e-mail.`);
    e.code = 'rate_limit';
    e.retryAfter = segs;
    return e;
  }
  if (/already registered|user already exists/i.test(msg)) {
    const e: any = new Error('Este e-mail já está cadastrado. Toque na aba "Entrar" acima ou use "Esqueci" para redefinir sua senha.');
    e.code = 'email_already_registered';
    return e;
  }
  if (/password.*6|weak_password/i.test(msg)) {
    return new Error('A senha deve ter pelo menos 6 caracteres.');
  }
  if (/new password should be different/i.test(msg)) {
    return new Error('A nova senha precisa ser diferente da senha anterior.');
  }
  if (/invalid login credentials/i.test(msg)) {
    const e: any = new Error('E-mail ou senha incorretos. Confira se está na aba certa (Entrar ou Criar conta) ou use "Esqueci" para criar uma nova senha.');
    e.code = 'invalid_credentials';
    return e;
  }
  return err instanceof Error ? err : new Error(msg || 'Erro na autenticação.');
}

function temRecuperacaoPendente(): boolean {
  try {
    const raw = localStorage.getItem(PENDING_RECOVERY_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || Date.now() - ts > PENDING_RECOVERY_TTL_MS) {
      localStorage.removeItem(PENDING_RECOVERY_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function limparRecuperacaoPendente() {
  try { localStorage.removeItem(PENDING_RECOVERY_KEY); } catch {}
}

export const login = async (email: string, password: string) => {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw error;
  if (!data.user) throw new Error("Não foi possível obter os dados da conta.");

  const confirmadoNoBanco = data.user.email_confirmed_at != null;

  return {
    user: {
      id: data.user.id,
      email: data.user.email,
      emailVerified: confirmadoNoBanco,
    },
    session: data.session,
  };
};

export const register = async (email: string, password: string) => {
  const validacao = validarEmailReal(email);
  if (!validacao.valido) {
    throw new Error(validacao.erro);
  }

  const emailLimpo = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signUp({
    email: emailLimpo,
    password,
    options: {
      emailRedirectTo: getAuthConfirmRedirectUrl(),
    },
  });
  if (error) throw traduzirErroAuth(error);
  if (!data.user) throw new Error("Não foi possível criar a conta. Tente novamente.");

  // Com Confirm Email ON, o Supabase retorna identities vazio quando o e-mail ja existe e NAO envia e-mail.
  if (Array.isArray((data.user as any).identities) && (data.user as any).identities.length === 0) {
    const e: any = new Error(
      'Este e-mail já está cadastrado. Toque na aba "Entrar" acima ou use "Esqueci" para recuperar a senha.'
    );
    e.code = 'email_already_registered';
    throw e;
  }

  const confirmado = data.user.email_confirmed_at != null;

  return {
    user: {
      id: data.user.id,
      email: data.user.email,
      emailVerified: confirmado,
    },
    session: confirmado ? data.session : null,
  };
};

export const logout = async () => {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
};

export type EmailConfirmResult =
  | { status: 'idle' }
  | { status: 'confirmed_with_session'; tipo?: string }
  | { status: 'confirmed_no_session'; message: string }
  | { status: 'error'; message: string };

async function aguardarSessao(tentativas = 5, intervaloMs = 300): Promise<boolean> {
  for (let i = 0; i < tentativas; i++) {
    const { data } = await supabase.auth.getSession();
    if (data?.session) return true;
    await new Promise((r) => setTimeout(r, intervaloMs));
  }
  return false;
}

export const processEmailConfirmationFromUrl = async (): Promise<EmailConfirmResult> => {
  if (typeof window === 'undefined') return { status: 'idle' };

  const params = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  const hashParams = new URLSearchParams(hashRaw);

  const tokenHash = params.get('token_hash');
  const tipoExplicito = params.get('type') || hashParams.get('type');
  const tipo = tipoExplicito || (temRecuperacaoPendente() ? 'recovery' : 'signup');
  const code = params.get('code');
  const errDesc =
    params.get('error_description') ||
    params.get('error') ||
    hashParams.get('error_description') ||
    hashParams.get('error');
  const isConfirmPath = window.location.pathname.replace(/\/+$/, '') === '/auth/confirm';

  if (errDesc) {
    limparRecuperacaoPendente();
    try { window.history.replaceState(null, '', '/'); } catch {}
    return {
      status: 'error',
      message:
        tipo === 'recovery'
          ? 'O link de redefinição expirou ou já foi usado. Toque em "Esqueci" para solicitar um novo link.'
          : 'Link de confirmação inválido ou expirado. Tente entrar ou solicite um novo e-mail.',
    };
  }

  // 1) Fluxo recomendado (funciona entre dispositivos e apps de e-mail): ?token_hash=...&type=signup|recovery
  if (tokenHash && typeof (supabase.auth as any).verifyOtp === 'function') {
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: tipo as any,
      });
      limparRecuperacaoPendente();
      try { window.history.replaceState(null, '', '/'); } catch {}
      if (error) {
        return {
          status: 'error',
          message:
            tipo === 'recovery'
              ? 'Este link de redefinição expirou ou já foi usado. Toque em "Esqueci" para pedir um novo.'
              : 'Este link expirou ou já foi usado. Tente fazer login ou solicite um novo e-mail de confirmação.',
        };
      }
      if (data?.session) {
        return { status: 'confirmed_with_session', tipo };
      }
      return {
        status: 'confirmed_no_session',
        message: 'E-mail confirmado com sucesso! Entre com seu e-mail e senha para acessar.',
      };
    } catch {
      limparRecuperacaoPendente();
      try { window.history.replaceState(null, '', '/'); } catch {}
      return {
        status: 'error',
        message: 'Não foi possível validar o link agora. Tente fazer login ou solicitar um novo e-mail.',
      };
    }
  }

  // 2) Fluxo PKCE (?code=...): aguarda detectSessionInUrl concluir antes de tentar troca manual
  if (code) {
    try {
      const jaTemSessao = await aguardarSessao(5, 300);
      if (jaTemSessao) {
        limparRecuperacaoPendente();
        try { window.history.replaceState(null, '', '/'); } catch {}
        return { status: 'confirmed_with_session', tipo };
      }
      if (typeof (supabase.auth as any).exchangeCodeForSession === 'function') {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        limparRecuperacaoPendente();
        try { window.history.replaceState(null, '', '/'); } catch {}
        if (!error && data?.session) {
          return { status: 'confirmed_with_session', tipo };
        }
      } else {
        limparRecuperacaoPendente();
        try { window.history.replaceState(null, '', '/'); } catch {}
      }
      if (tipo === 'recovery') {
        return {
          status: 'error',
          message:
            'O link de redefinição expirou ou foi aberto em outro navegador. Solicite um novo em "Esqueci" e abra no mesmo navegador.',
        };
      }
      // Troca do codigo falhou: nao afirmar confirmacao que nao foi provada
      // (link invalido/expirado cai aqui, ex.: /invite?code=<invalido>).
      return {
        status: 'error',
        message:
          'Não foi possível validar este link. Ele pode ter expirado ou já ter sido usado. Tente entrar abaixo; se não conseguir, solicite um novo e-mail de confirmação.',
      };
    } catch {
      limparRecuperacaoPendente();
      try { window.history.replaceState(null, '', '/'); } catch {}
      return {
        status: tipo === 'recovery' ? 'error' : 'confirmed_no_session',
        message:
          tipo === 'recovery'
            ? 'Não foi possível concluir a redefinição. Solicite um novo link em "Esqueci".'
            : 'Entre abaixo com seu e-mail e senha para acessar sua conta.',
      };
    }
  }

  // 3) Rota /auth/confirm acessada sem parametros
  if (isConfirmPath) {
    try { window.history.replaceState(null, '', '/'); } catch {}
    const { data: sessData } = await supabase.auth.getSession();
    if (sessData?.session) {
      const t = tipo;
      limparRecuperacaoPendente();
      return { status: 'confirmed_with_session', tipo: t };
    }
    return {
      status: 'confirmed_no_session',
      message: 'Entre com seu e-mail e senha para continuar.',
    };
  }

  return { status: 'idle' };
};

export const getCurrentUser = (callback: (user: any) => void) => {
  const processSessionUser = (user: any) => {
    if (!user) return null;
    const isDbConfirmed = user.email_confirmed_at != null;

    return {
      id: user.id,
      email: user.email,
      emailVerified: isDbConfirmed,
    };
  };

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      callback(processSessionUser(session.user));
    } else {
      callback(null);
    }
  });

  supabase.auth.getSession().then(({ data: { session } }) => {
    if (session?.user) {
      callback(processSessionUser(session.user));
    } else {
      callback(null);
    }
  });

  return () => {
    subscription.unsubscribe();
  };
};

export const resendVerification = async (email: string) => {
  const limpo = String(email || '').trim().toLowerCase();
  if (!limpo) throw new Error('Informe seu e-mail para reenviar a confirmação.');
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: limpo,
    options: {
      emailRedirectTo: getAuthConfirmRedirectUrl(),
    },
  });
  if (error) throw traduzirErroAuth(error);
};

export const resetPasswordForEmail = async (email: string) => {
  const limpo = String(email || '').trim().toLowerCase();
  if (!limpo || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(limpo)) {
    throw new Error('Informe um e-mail válido para receber o link de redefinição.');
  }
  try { localStorage.setItem(PENDING_RECOVERY_KEY, String(Date.now())); } catch {}
  const { error } = await supabase.auth.resetPasswordForEmail(limpo, {
    redirectTo: getAuthConfirmRedirectUrl(),
  });
  if (error) {
    limparRecuperacaoPendente();
    throw traduzirErroAuth(error);
  }
};

export const updatePassword = async (password: string) => {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw traduzirErroAuth(error);
  limparRecuperacaoPendente();
};