import { supabase, getAuthConfirmRedirectUrl } from "./supabase";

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
    const e: any = new Error(`Aguarde ${segs} segundos antes de solicitar outro e-mail de confirmação.`);
    e.code = 'rate_limit';
    e.retryAfter = segs;
    return e;
  }
  if (/already registered|user already exists/i.test(msg)) {
    const e: any = new Error('Este e-mail já está cadastrado. Clique em "Já tenho uma conta" para entrar ou redefinir sua senha.');
    e.code = 'email_already_registered';
    return e;
  }
  if (/password.*6|weak_password/i.test(msg)) {
    return new Error('A senha deve ter pelo menos 6 caracteres.');
  }
  return err instanceof Error ? err : new Error(msg || 'Erro na autenticação.');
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
      'Este e-mail já está cadastrado. Clique em "Já tenho uma conta" para entrar ou use "Esqueci" para recuperar a senha.'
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
  const tokenHash = params.get('token_hash');
  const tipo = params.get('type') || 'signup';
  const code = params.get('code');
  const errDesc = params.get('error_description') || params.get('error');
  const isConfirmPath = window.location.pathname.replace(/\/+$/, '') === '/auth/confirm';

  if (errDesc) {
    try { window.history.replaceState(null, '', '/'); } catch {}
    return {
      status: 'error',
      message: 'Link de confirmação inválido ou expirado. Faça login ou solicite um novo e-mail.',
    };
  }

  // 1) Fluxo recomendado (funciona entre dispositivos): ?token_hash=...&type=signup
  if (tokenHash && typeof (supabase.auth as any).verifyOtp === 'function') {
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: tipo as any,
      });
      try { window.history.replaceState(null, '', '/'); } catch {}
      if (error) {
        return {
          status: 'error',
          message: 'Este link expirou ou já foi usado. Tente fazer login ou solicite um novo e-mail de confirmação.',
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
      try { window.history.replaceState(null, '', '/'); } catch {}
      return {
        status: 'error',
        message: 'Não foi possível validar o link agora. Tente fazer login ou reenviar a confirmação.',
      };
    }
  }

  // 2) Fluxo PKCE (?code=...): aguarda detectSessionInUrl concluir antes de tentar troca manual
  if (code) {
    try {
      const jaTemSessao = await aguardarSessao(5, 300);
      if (jaTemSessao) {
        try { window.history.replaceState(null, '', '/'); } catch {}
        return { status: 'confirmed_with_session', tipo };
      }
      if (typeof (supabase.auth as any).exchangeCodeForSession === 'function') {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        try { window.history.replaceState(null, '', '/'); } catch {}
        if (!error && data?.session) {
          return { status: 'confirmed_with_session', tipo };
        }
      } else {
        try { window.history.replaceState(null, '', '/'); } catch {}
      }
      return {
        status: 'confirmed_no_session',
        message:
          'Seu e-mail foi confirmado, mas o link foi aberto em outro navegador/dispositivo. Faça login com seu e-mail e senha para continuar.',
      };
    } catch {
      try { window.history.replaceState(null, '', '/'); } catch {}
      return {
        status: 'confirmed_no_session',
        message: 'Faça login com seu e-mail e senha para acessar sua conta.',
      };
    }
  }

  // 3) Rota /auth/confirm acessada sem parametros
  if (isConfirmPath) {
    try { window.history.replaceState(null, '', '/'); } catch {}
    const { data: sessData } = await supabase.auth.getSession();
    if (sessData?.session) {
      return { status: 'confirmed_with_session', tipo };
    }
    return {
      status: 'confirmed_no_session',
      message: 'Faça login com seu e-mail e senha para continuar.',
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
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: getAuthConfirmRedirectUrl(),
  });
  if (error) throw traduzirErroAuth(error);
};

export const updatePassword = async (password: string) => {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw traduzirErroAuth(error);
};