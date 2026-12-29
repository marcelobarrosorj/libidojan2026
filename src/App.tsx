import { LandingPage } from './components/LandingPage';
import { Partners } from './components/Partners';
import React, { useState, useEffect, useRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { getUserById } from './services/users';
import { supabase } from './services/supabase';
import { User } from './types';
import {
  login as signInWithEmail,
  register as signUpWithEmail,
  logout as signOutUser,
  getCurrentUser,
  resendVerification,
  resetPasswordForEmail,
  updatePassword,
  processEmailConfirmationFromUrl,
} from './services/auth';
import { Logo } from './components/Logo';
import { PinScreen } from './components/PinScreen';
import { AppCore } from './components/AppCore';
import { Onboarding } from './components/Onboarding';
import { MandatoryPhotoGate, temFotoObrigatoria } from './components/GalleryFeedSync';
import { startPresence, stopPresence } from './services/presence';
import { modoAppAtivo } from './utils/modoApp';

export default function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLogin, setIsLogin] = useState(true);
  const modoApp = modoAppAtivo();
  const [showLanding, setShowLanding] = useState(!modoApp);
  const [showPartners, setShowPartners] = useState(false);
  // Rota desconhecida (ex.: .html inexistente, caminho com subpasta fora de
  // invite/auth): mostra 404 proprio em vez de cair no login/landing.
  // Segmento unico valido = rota reservada ou slug de afiliado: nao e 404.
  const [rotaNaoEncontrada, setRotaNaoEncontrada] = useState(() => {
    try {
      const caminho = window.location.pathname.replace(/\/+$/, '') || '/';
      if (caminho === '/' || caminho === '/invite' || caminho === '/auth/confirm') return false;
      if (/^\/invite\/[A-Za-z0-9\-_]+$/.test(caminho)) return false;
      const seg = caminho.slice(1);
      if (!seg.includes('/') && /^[a-z0-9_\-]{2,40}$/i.test(seg)) return false;
      return true;
    } catch { return false; }
  });

  const [user, setUser] = useState<any>(null);
  const [supabaseUser, setSupabaseUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [confirmingLink, setConfirmingLink] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const [pinVerifiedFor, setPinVerifiedFor] = useState<string | null>(null);
  const [supabaseLoading, setSupabaseLoading] = useState(false);

  const [pendingEmailVerification, setPendingEmailVerification] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [recoveryMode, setRecoveryMode] = useState<'request' | 'update' | null>(null);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [aceitouAviso, setAceitouAviso] = useState(false);

  const blurTimeoutRef = useRef<any>(null);
  const authUserIdRef = useRef<string | null>(null);
  const profileLoadedRef = useRef(false);
  useEffect(() => { authUserIdRef.current = user?.id || null; }, [user]);
  useEffect(() => { profileLoadedRef.current = !!supabaseUser; }, [supabaseUser]);
  useEffect(() => { setShowPassword(false); }, [isLogin, showLanding, recoveryMode]);

  // Landing -> login/cadastro e estado interno: sem entrada no historico,
  // o Voltar do navegador saia do site. Registra entrada ao abrir o auth
  // e volta para a landing no popstate.
  const abrirAuth = (login: boolean) => {
    setIsLogin(login);
    setShowLanding(false);
    setRecoveryMode(null);
    if (!login) setConfirmPassword('');
    setError('');
    setMsg('');
    try {
      window.history.pushState({ libidoAuth: true }, '', window.location.href);
    } catch { /* historico indisponivel: segue sem */ }
  };

  useEffect(() => {
    if (modoApp) return;
    const aoVoltar = () => {
      // So intercepta na tela de auth deslogada; logado/AppCore nao mexe.
      if (!user) {
        setShowLanding(true);
        setRecoveryMode(null);
        setError('');
        setMsg('');
      }
    };
    window.addEventListener('popstate', aoVoltar);
    return () => window.removeEventListener('popstate', aoVoltar);
  }, [modoApp, user]);

  // Processa retorno de link de confirmacao (/auth/confirm?token_hash=... ou ?code=... ou #error=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
    const hashParams = new URLSearchParams(hashRaw);
    const ehRotaConvite = window.location.pathname.replace(/\/+$/, '').startsWith('/invite');
    const temCallback =
      params.has('token_hash') ||
      (params.has('code') && !ehRotaConvite) ||
      params.has('error') ||
      params.has('error_description') ||
      hashParams.has('error') ||
      hashParams.has('error_description') ||
      window.location.pathname.replace(/\/+$/, '') === '/auth/confirm';

    if (!temCallback || typeof processEmailConfirmationFromUrl !== 'function') return;

    let ativo = true;
    setConfirmingLink(true);
    setShowLanding(false);

    processEmailConfirmationFromUrl()
      .then((res) => {
        if (!ativo) return;
        if (res.status === 'confirmed_with_session') {
          setPendingEmailVerification(false);
          if (res.tipo === 'recovery') {
            setRecoveryMode('update');
            setPassword('');
            setConfirmPassword('');
            setMsg('Defina sua nova senha abaixo.');
          } else {
            setMsg('E-mail confirmado com sucesso!');
          }
        } else if (res.status === 'confirmed_no_session') {
          setPendingEmailVerification(false);
          setIsLogin(true);
          setMsg(res.message);
        } else if (res.status === 'error') {
          setIsLogin(true);
          setError(res.message);
        }
      })
      .finally(() => {
        if (ativo) setConfirmingLink(false);
      });

    return () => {
      ativo = false;
    };
  }, []);

  // CADASTRO-DIRETO: CTA das paginas SEO (?cadastro=1&origem=seo-<cidade>)
  // abre CRIAR CONTA sem passar pela landing; origem fica guardada e os
  // parametros de atribuicao (ref/promo/convite) sao preservados na URL.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('cadastro') !== '1' || modoApp) return;
      const origem = params.get('origem');
      if (origem) localStorage.setItem('libido_origem', origem.slice(0, 80));
      setIsLogin(false);
      setShowLanding(false);
      const manter = new URLSearchParams();
      ['ref', 'afiliado', 'promo', 'convite', 'invite'].forEach((k) => {
        const v = params.get(k);
        if (v) manter.set(k, v);
      });
      const qs = manter.toString();
      window.history.replaceState(null, '', '/' + (qs ? '?' + qs : ''));
    } catch (e) { console.error('CADASTRO-DIRETO:', e); }
  }, [modoApp]);

  // PROMO-CAPTURA: guarda o codigo do link (?promo=MAIS18) na entrada do site
  useEffect(() => {
    if (modoApp) return;
    try {
      const pPromo = new URLSearchParams(window.location.search).get('promo');
      if (pPromo && pPromo.trim()) localStorage.setItem('libido_promo', pPromo.trim().toUpperCase());
    } catch (ePromo) { console.error(ePromo); }
  }, []);

  // PROMO-APP: ativa os dias gratis quando surge uma sessao logada
  useEffect(() => {
    if (modoApp) return;
    const { data: promoData } = supabase.auth.onAuthStateChange((_evento, sessionPromo) => {
      if (!sessionPromo || !sessionPromo.user) return;
      const codigoPromo = localStorage.getItem('libido_promo');
      if (!codigoPromo) return;
      localStorage.removeItem('libido_promo');
      (async () => {
        try {
          const { data: resPromo, error: errPromo } = await supabase.rpc('usar_promo', { p_codigo: codigoPromo });
          if (errPromo) { console.error('PROMO-APP erro:', errPromo); return; }
          const dias = typeof resPromo === 'number' ? resPromo : -9;
          if (dias > 0) {
            alert('Promoção ativada: ' + dias + ' dias grátis com acesso completo!');
          } else if (dias === -3) {
            alert('Este link de promoção expirou ou já esgotou seus usos.');
          }
        } catch (ePromo2) {
          console.error('PROMO-APP falhou:', ePromo2);
        }
      })();
    });
    return () => {
      try { promoData?.subscription?.unsubscribe(); } catch (ePromo3) { console.error(ePromo3); }
  };
}, []);
  // CONVITE-APP: unico resgate do convite premium pendente.
  // Nao apaga o pendente em falha transitória nem com perfil ainda
  // incompleto: tenta de novo apos onboarding/profileUpdated.
  useEffect(() => {
    if (modoApp) return;
    let feito = false;
    let tentando = false;
    const tentarConvite = async () => {
      if (feito || tentando) return;
      tentando = true;
      try {
        const m = window.location.pathname.match(/\/invite\/([A-Za-z0-9\-_]+)/);
        const q = new URLSearchParams(window.location.search);
        const code = (m && m[1]) || q.get('convite') || q.get('invite') || (window.location.pathname.startsWith('/invite') ? q.get('code') : null) || localStorage.getItem('libido_pending_invite');
        if (!code) return;
        localStorage.setItem('libido_pending_invite', code.trim().toUpperCase());
        const { data } = await supabase.auth.getSession();
        if (!data?.session?.user) return;
        const { data: r, error } = await (supabase as any).rpc('resgatar_convite', { p_code: code.trim().toUpperCase() });
        if (!error && r && r.ok) {
          feito = true;
          localStorage.removeItem('libido_pending_invite');
          alert(r.vitalicio ? 'Convite resgatado! Acesso vitalício ativado.' : 'Convite resgatado! Premium ativado com sucesso.');
          window.location.reload();
          return;
        }
        const erro = r && (r.erro || r.motivo);
        if (erro === 'codigo_esgotado' || erro === 'ja_usado' || erro === 'inexistente' || erro === 'inativo' || erro === 'expirado') {
          feito = true;
          localStorage.removeItem('libido_pending_invite');
          if (erro === 'codigo_esgotado' || erro === 'ja_usado') alert('Este convite já foi utilizado.');
          else alert('Este convite é inválido ou expirou.');
        }
        // perfil_incompleto / erro de rede: mantem pendente e retenta.
      } catch (e) { console.error('CONVITE-APP', e); }
      finally { tentando = false; }
    };
    const { data: sub } = supabase.auth.onAuthStateChange(() => { tentarConvite(); });
    const aoAtualizarPerfil = () => { tentarConvite(); };
    window.addEventListener('profileUpdated', aoAtualizarPerfil);
    tentarConvite();
    const iv = setInterval(tentarConvite, 5000);
    const to = setTimeout(() => clearInterval(iv), 600000);
    return () => { try { sub?.subscription?.unsubscribe(); } catch {} window.removeEventListener('profileUpdated', aoAtualizarPerfil); clearInterval(iv); clearTimeout(to); };
  }, []);

  useEffect(() => {
    const {
      data: { subscription: recoverySubscription }
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode('update');
        setPassword('');
        setConfirmPassword('');
        setIsLogin(false);
        setShowLanding(false);
        setError('');
        setMsg('Defina sua nova senha abaixo.');
      }
    });

    const handleVisibilityChange = () => {
      const isSafeZone =
        document.body.classList.contains('navigating-out') ||
        document.body.classList.contains('payment-active');

      if (document.hidden) {
        if (!isSafeZone) {
          blurTimeoutRef.current = setTimeout(() => {
            setPinVerifiedFor(null);
          }, 60000);
        }
      } else {
        if (blurTimeoutRef.current) {
          clearTimeout(blurTimeoutRef.current);
          blurTimeoutRef.current = null;
        }
        document.body.classList.remove('is-hidden');
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    try {
      const velha = document.getElementById('libido-marca');
      if (velha) velha.remove();
      const marca = document.createElement('div');
      marca.id = 'libido-marca';
      marca.textContent = 'LIBIDO';
      document.body.appendChild(marca);
      supabase.auth.getSession().then(({ data: sm }) => {
        const uid = sm?.session?.user?.id || '';
        if (uid) marca.textContent = 'LIBIDO ' + uid.slice(0, 8).toUpperCase();
      }).catch(() => {});
    } catch (eMarca) { console.error(eMarca); }

    const handleProfileUpdate = async () => {
      try {
        const {
          data: { session }
        } = await supabase.auth.getSession();

        if (session?.user) {
          const profile = await getUserById(session.user.id);
          setSupabaseUser(profile);
        }
      } catch (err) {
        console.error('Erro ao atualizar perfil:', err);
      }
    };

    window.addEventListener('profileUpdated', handleProfileUpdate);

    const unsubscribe = getCurrentUser(async (currentUser) => {
      if (currentUser && currentUser.emailVerified) {
        startPresence((currentUser as any).user_id || (currentUser as any).id);
      } else {
        stopPresence();
      }

      if (currentUser) {
        try {
          const { error: errSessao } = await supabase.auth.getUser();
          if (errSessao) {
            await supabase.auth.signOut();
            setUser(null);
            setSupabaseUser(null);
            setLoading(false);
            return;
          }
        } catch {
          await supabase.auth.signOut();
          setUser(null);
          setSupabaseUser(null);
          setLoading(false);
          return;
        }

        if (currentUser.emailVerified) {
          setUser(currentUser);
          setPendingEmailVerification(false);
          // Reautenticacao do mesmo usuario (ex.: recuperacao de PIN) nao pode
          // ligar o loading global: ele desmonta a tela atual e perde a etapa.
          if (authUserIdRef.current === currentUser.id && profileLoadedRef.current) {
            setLoading(false);
            return;
          }
          setSupabaseLoading(true);

          try {
            const profile = await getUserById(currentUser.id);
            setSupabaseUser(profile);
            setShowLanding(false);
          } catch (err) {
            console.error(err);
          } finally {
            setSupabaseLoading(false);
            setLoading(false);
          }
        } else {
          setUser(currentUser);
          setPendingEmailVerification(true);
          setLoading(false);
        }
      } else {
        setUser(null);
        setSupabaseUser(null);
        setLoading(false);
      }
    });

    return () => {
      recoverySubscription.unsubscribe();
      unsubscribe();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      try {
        const mm = document.getElementById('libido-marca');
        if (mm) mm.remove();
        document.body.classList.remove('is-hidden');
      } catch (eM2) { console.error(eM2); }
      window.removeEventListener('profileUpdated', handleProfileUpdate);

      if (blurTimeoutRef.current) {
        clearTimeout(blurTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => {
        setResendCooldown((c) => Math.max(0, c - 1));
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);

  const handleOnboardingComplete = async () => {
    if (user) {
      setSupabaseLoading(true);
      try {
        const profile = await getUserById(user.id);
        setSupabaseUser(profile);
      } catch (err) {
        console.error("Erro ao recarregar perfil pós onboarding:", err);
      } finally {
        setSupabaseLoading(false);
      }
    }
  };

  const register = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (modoApp) { setIsLogin(true); setError('O aplicativo é somente para membros já cadastrados.'); return; }
    setError("");
    setMsg("");

    if (password.length < 6) {
      setError("A senha deve ter pelo menos 6 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("As senhas não coincidem. Verifique e tente novamente.");
      return;
    }

    try {
      setAuthLoading(true);
      const res = await signUpWithEmail(email, password);

      if (!res.session) {
        setPendingEmailVerification(true);
        setResendCooldown(60);
        setMsg("Enviamos o link de confirmação! Confira sua caixa de entrada e também a pasta de Spam.");
      } else {
        setUser({
          id: res.user.id,
          email: res.user.email,
          emailVerified: res.user.emailVerified
        });
      }
    } catch (err: any) {
      setError(err?.message || err?.code || "Não foi possível criar a conta.");
      if (err?.retryAfter) setResendCooldown(Number(err.retryAfter));
    } finally {
      setAuthLoading(false);
    }
  };

  const login = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setMsg("");

    if (!email.trim() || !password) {
      setError("Informe seu e-mail e sua senha para entrar.");
      return;
    }

    try {
      setAuthLoading(true);
      const res = await signInWithEmail(email, password);

      setUser({
        id: res.user.id,
        email: res.user.email,
        emailVerified: res.user.emailVerified
      });

      setPendingEmailVerification(!res.user.emailVerified);
    } catch (err: any) {
      const m = String(err?.message || '');
      if (/email not confirmed/i.test(m)) {
        setPendingEmailVerification(true);
        setError("");
        setMsg("Seu e-mail ainda não foi confirmado. Clique no link enviado ou clique em Reenviar E-mail.");
      } else if (/invalid login credentials/i.test(m)) {
        setError(modoApp ? 'E-mail ou senha incorretos. Confira os dados da sua conta existente ou use "Esqueci".' : 'E-mail ou senha incorretos. Se ainda não tem conta com este e-mail, toque em "Criar conta" acima; se já tem conta, use "Esqueci" para redefinir a senha.');
      } else {
        setError(m || "Não foi possível entrar agora. Tente novamente ou contate libidoapp@gmail.com.");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleConfirmCheck = async () => {
    setAuthLoading(true);
    setError("");
    setMsg("");

    try {
      const { data: userData } = await supabase.auth.getUser();
      if (userData?.user?.email_confirmed_at) {
        setUser({
          id: userData.user.id,
          email: userData.user.email,
          emailVerified: true,
        });
        setPendingEmailVerification(false);
        return;
      }

      const emailAlvo = email || (user && user.email);
      if (emailAlvo && password) {
        const res = await signInWithEmail(emailAlvo, password);
        if (res.user.emailVerified) {
          setUser({
            id: res.user.id,
            email: res.user.email,
            emailVerified: true,
          });
          setPendingEmailVerification(false);
          return;
        }
        setMsg("O e-mail ainda não foi confirmado. Verifique a caixa de entrada e o Spam.");
      } else {
        setPendingEmailVerification(false);
        setIsLogin(true);
        setMsg("Se você já clicou no link do e-mail, entre abaixo com seu e-mail e senha.");
      }
    } catch (err: any) {
      const m = String(err?.message || '');
      if (/invalid login credentials/i.test(m)) {
        setError("E-mail ou senha incorretos.");
      } else if (/email not confirmed/i.test(m)) {
        setMsg("O e-mail ainda não foi confirmado. Verifique a caixa de entrada e a pasta de Spam.");
      } else {
        setError(m || "Erro ao verificar confirmação.");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendVerificationAction = async () => {
    if (resendCooldown > 0) return;

    try {
      setIsResending(true);
      setError("");
      setMsg("");

      await resendVerification(email || (user && user.email));

      setMsg("Novo e-mail de confirmação enviado! Confira a caixa de entrada e o Spam.");
      setResendCooldown(60);
    } catch (err: any) {
      setError(err?.message || "Erro ao reenviar e-mail.");
      if (err?.retryAfter) setResendCooldown(Number(err.retryAfter));
    } finally {
      setIsResending(false);
    }
  };

  const logout = async () => {
    await signOutUser();
    setPinVerifiedFor(null);
    setUser(null);
    setSupabaseUser(null);
    setPendingEmailVerification(false);
    setShowLanding(!modoApp);
    setIsLogin(true);
  };

  const handlePasswordRecoveryRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMsg("");

    if (!email.trim()) {
      setError("Informe o e-mail da sua conta.");
      return;
    }

    setAuthLoading(true);
    try {
      await resetPasswordForEmail(email);
      setMsg("Enviamos o link de redefinição! Confira sua caixa de entrada e também a pasta de Spam.");
    } catch (err: any) {
      setError(err?.message || "Não foi possível enviar o link de recuperação.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasswordRecoveryUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setMsg("");

    if (password.length < 6) {
      setError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As senhas não coincidem. Verifique e tente novamente.');
      return;
    }

    setAuthLoading(true);
    try {
      await updatePassword(password);
      try { await signOutUser(); } catch {}
      setUser(null);
      setSupabaseUser(null);
      setPassword('');
      setConfirmPassword('');
      setRecoveryMode(null);
      setIsLogin(true);
      setMsg("Senha atualizada com sucesso! Agora entre com seu e-mail e a nova senha.");
    } catch (err: any) {
      setError(err?.message || "Erro ao salvar nova senha.");
    } finally {
      setAuthLoading(false);
    }
  };

  if (loading || supabaseLoading || confirmingLink) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-screen bg-[var(--libido-bg)] text-[var(--libido-text)]">
        <div className="animate-pulse flex flex-col items-center">
          <div className="mb-4"><Logo size="lg" /></div>
          <div className="text-[10px] text-[var(--libido-muted)] tracking-widest uppercase mt-4">
            {confirmingLink ? 'Validando link de acesso...' : 'Iniciando Conexão Segura'}
          </div>
        </div>
      </div>
    );
  }

  if (pendingEmailVerification) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-screen bg-[var(--libido-bg)] text-[var(--libido-text)] px-6">
        <div className="max-w-md w-full bg-[var(--libido-surface-2)] p-8 rounded-3xl border border-[var(--libido-border)] text-center shadow-[0_20px_50px_-20px_rgba(0,0,0,0.5)]">
          <div className="mb-8"><Logo size="lg" /></div>

          <h2 className="text-xl font-medium mb-3 text-[var(--libido-text)]">
            Confirme seu E-mail
          </h2>

          <p className="text-sm text-[var(--libido-muted)] mb-6 leading-relaxed">
            Enviamos um link de confirmação para:
            <br />
            <strong className="text-[var(--libido-accent)] font-mono text-xs mt-2 block">
              {email || (user && user.email)}
            </strong>
          </p>

          <p className="text-xs text-[var(--libido-muted)] mb-8 bg-black/20 p-4 rounded-xl border border-[var(--libido-border)]/50">
            Acesse sua caixa de entrada (ou pasta de Spam), clique no botão <strong>Confirmar meu e-mail</strong> e volte aqui.
          </p>

          {error && (
            <p className="text-red-400 text-xs mb-4 font-medium">{error}</p>
          )}

          {msg && (
            <p className="text-[var(--libido-accent)] text-xs mb-4 font-medium">
              {msg}
            </p>
          )}

          <div className="flex flex-col gap-3">
            <button
              onClick={handleConfirmCheck}
              disabled={authLoading}
              className="w-full bg-[var(--libido-accent)] text-black font-bold py-4 rounded-xl text-xs tracking-wider transition-all hover:bg-[var(--libido-accent-hover)] shadow-[0_0_20px_rgba(216,107,63,0.2)] disabled:opacity-50"
            >
              {authLoading ? 'VERIFICANDO...' : 'JÁ CONFIRMEI O E-MAIL'}
            </button>

            <button
              onClick={handleResendVerificationAction}
              disabled={isResending || resendCooldown > 0}
              className="w-full bg-transparent border border-[var(--libido-border)] text-[var(--libido-text)] font-bold py-4 rounded-xl text-xs tracking-wider transition-all hover:bg-[var(--libido-surface)] disabled:opacity-50"
            >
              {isResending
                ? 'REENVIANDO...'
                : resendCooldown > 0
                  ? `AGUARDE ${resendCooldown}S`
                  : 'REENVIAR E-MAIL'}
            </button>

            <button
              onClick={() => {
                setPendingEmailVerification(false);
                logout();
              }}
              className="mt-4 text-[10px] uppercase tracking-widest text-[var(--libido-muted)] hover:text-[var(--libido-text)] transition-colors"
            >
              Tentar outra conta
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (user && recoveryMode !== 'update') {
    const su: any = supabaseUser;
    const perfilIncompleto =
      !su ||
      !su.nickname ||
      !(su.relationship_status || su.relationshipStatus);
    if (perfilIncompleto || !supabaseUser) {
      if (modoApp) {
        return (
          <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[var(--libido-bg)] min-h-screen text-center">
            <Logo size="md" />
            <h2 className="text-xl font-black uppercase tracking-wider mt-8 mb-3">Conta não liberada no aplicativo</h2>
            <p className="text-sm text-[var(--libido-muted)] max-w-sm mb-8 leading-relaxed">
              Este aplicativo é somente para membros com cadastro já concluído. Não há cadastro nem conclusão de perfil dentro dele.
            </p>
            <button onClick={logout} className="bg-[var(--libido-surface-2)] border border-[var(--libido-border)] text-[var(--libido-text)] font-bold py-3 px-8 rounded-xl text-sm">Sair</button>
          </div>
        );
      }
      return (
        <Onboarding
          userId={user.id}
          onComplete={handleOnboardingComplete}
        />
      );
    }

    if (!temFotoObrigatoria(su) && !modoApp) {
      return (
        <MandatoryPhotoGate
          userId={user.id}
          currentUser={supabaseUser}
          onPhotoUploaded={handleOnboardingComplete}
          onLogout={logout}
        />
      );
    }

    const accountBanned =
      supabaseUser.status === 'banned' ||
      supabaseUser.is_banned === true ||
      supabaseUser.isBanned === true;

    const accountDeleted =
      supabaseUser.is_deleted === true ||
      supabaseUser.isDeleted === true;

    if (accountBanned || accountDeleted) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-8 bg-[var(--libido-bg)] min-h-screen">
          <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mb-6 border border-red-500/20">
            <span className="text-red-500 text-2xl font-black">X</span>
          </div>

          <h2 className="text-2xl font-black uppercase text-red-500 tracking-wider mb-2">
            Acesso Restrito
          </h2>

          <p className="text-sm text-[var(--libido-muted)] text-center max-w-sm mb-8 leading-relaxed">
            {accountDeleted
              ? 'Esta conta foi removida e não está mais disponível para acesso.'
              : 'Esta conta foi suspensa por violação das Regras da Comunidade.'}
          </p>

          <button
            onClick={logout}
            className="bg-[var(--libido-surface-2)] border border-[var(--libido-border)] text-white font-bold py-3 px-8 rounded-xl text-sm"
          >
            Sair
          </button>
        </div>
      );
    }

    if (pinVerifiedFor !== (supabaseUser.id || '')) {
      return (
        <PinScreen
          userId={supabaseUser.id || ''}
          mode={supabaseUser.pin ? 'verify' : 'create'}
          onSuccess={() => setPinVerifiedFor(supabaseUser.id || '')}
        />
      );
    }

    return (
      <AppCore
        onLogout={logout}
        userId={user.id}
        currentUser={supabaseUser}
      />
    );
  }

  if (rotaNaoEncontrada) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-5 py-8 min-h-screen bg-[var(--libido-bg)] text-[var(--libido-text)]">
        <div className="w-full max-w-[360px] flex flex-col items-center text-center">
          <Logo size="md" />
          <h1 className="text-2xl font-black uppercase tracking-wider mt-10 mb-3">Página não encontrada</h1>
          <p className="text-sm text-[var(--libido-muted)] leading-relaxed mb-8">
            O link pode estar errado ou a página não existe mais.
          </p>
          {!modoApp && (
            <button
              type="button"
              onClick={() => { setRotaNaoEncontrada(false); abrirAuth(false); }}
              className="w-full bg-[var(--libido-accent)] text-black font-bold py-4 rounded-xl text-xs tracking-wider uppercase mb-3"
            >
              Criar conta grátis
            </button>
          )}
          <button
            type="button"
            onClick={() => { window.location.href = modoApp ? '/?app=1' : '/'; }}
            className="w-full bg-transparent border border-[var(--libido-border)] text-[var(--libido-text)] font-bold py-4 rounded-xl text-xs tracking-wider uppercase"
          >
            {modoApp ? 'Voltar ao acesso' : 'Ir para a página inicial'}
          </button>
        </div>
      </div>
    );
  }

  if (showPartners && !modoApp) {
    return <Partners onBack={() => setShowPartners(false)} />;
  }

  if (showLanding && !recoveryMode && !modoApp) {
    return (
      <LandingPage
        onLoginClick={() => abrirAuth(true)}
        onRegisterClick={() => abrirAuth(false)}
        onPartnersClick={() => setShowPartners(true)}
      />
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center px-5 py-8 min-h-screen bg-[var(--libido-bg)] text-[var(--libido-text)]">
      <div className="w-full max-w-[360px] h-full flex flex-col">
        <div
          className="mb-10 mt-4 cursor-pointer"
          onClick={() => {
            if (modoApp) return;
            if ((window.history.state as any)?.libidoAuth) window.history.back();
            else setShowLanding(true);
          }}
        >
          <Logo size="md" />
        </div>

        {!recoveryMode && !modoApp && (
          <div className="grid grid-cols-2 gap-1.5 p-1 mb-6 rounded-2xl bg-[var(--libido-surface-2)] border border-[var(--libido-border)]">
            <button
              type="button"
              onClick={() => {
                setIsLogin(true);
                setError('');
                setMsg('');
              }}
              className={`py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                isLogin
                  ? 'bg-[var(--libido-accent)] text-black shadow-sm'
                  : 'text-[var(--libido-muted)] hover:text-[var(--libido-text)]'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setIsLogin(false);
                setConfirmPassword('');
                setAceitouAviso(false);
                setError('');
                setMsg('');
              }}
              className={`py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                !isLogin
                  ? 'bg-[var(--libido-accent)] text-black shadow-sm'
                  : 'text-[var(--libido-muted)] hover:text-[var(--libido-text)]'
              }`}
            >
              Criar conta
            </button>
          </div>
        )}

        {recoveryMode === 'request' ? (
          <div className="flex flex-col mb-8">
            <div className="text-[var(--libido-accent)] text-[10px] font-bold tracking-[0.2em] uppercase mb-3">
              Recuperação
            </div>

            <h1 className="text-3xl font-fraunces font-medium text-[var(--libido-text)] leading-[1.1] mb-3">
              Esqueci minha senha
            </h1>

            <p className="text-[var(--libido-muted)] text-sm">
              Informe seu e-mail para receber um link de redefinição.
            </p>
          </div>
        ) : recoveryMode === 'update' ? (
          <div className="flex flex-col mb-8">
            <div className="text-[var(--libido-accent)] text-[10px] font-bold tracking-[0.2em] uppercase mb-3">
              Segurança
            </div>

            <h1 className="text-3xl font-fraunces font-medium text-[var(--libido-text)] leading-[1.1] mb-3">
              Nova senha
            </h1>

            <p className="text-[var(--libido-muted)] text-sm">
              Crie uma nova senha para sua conta.
            </p>
          </div>
        ) : (
          <div className="flex flex-col mb-8">
            {modoApp && (
              <img
                src="/icon-192.png"
                alt="Lib App"
                className="w-20 h-20 rounded-3xl mb-5 shadow-lg"
              />
            )}
            <div className="text-[var(--libido-accent)] text-[10px] font-bold tracking-[0.2em] uppercase mb-3">
              Acesso Reservado
            </div>

            <h1 className="text-3xl font-fraunces font-medium text-[var(--libido-text)] leading-[1.1] mb-3">
              {modoApp ? 'Suas conversas, com sigilo.' : isLogin
                ? 'Conecte-se ao que desperta você.'
                : 'Comece sua jornada discreta.'}
            </h1>

            <p className="text-[var(--libido-muted)] text-sm">
              {modoApp ? 'Entre com sua conta existente para ver suas mensagens.' : isLogin
                ? 'Seu espaço privado para descobrir, conversar e permanecer.'
                : 'Crie sua conta para acessar o ambiente.'}
            </p>
          </div>
        )}

        {msg && (
          <p className="text-[var(--libido-accent)] text-xs text-center font-medium bg-[var(--libido-accent)]/10 py-3 px-4 rounded-xl border border-[var(--libido-accent)]/20 mb-4">
            {msg}
          </p>
        )}

        {error && (
          <p className="text-red-400 text-xs text-center font-medium bg-red-950/30 py-3 px-4 rounded-xl border border-red-900/50 mb-4">
            {error}
          </p>
        )}

        {recoveryMode === 'request' ? (
          <form
            className="flex flex-col gap-5 w-full"
            onSubmit={handlePasswordRecoveryRequest}
          >
            <div className="flex flex-col gap-2">
              <label className="text-[10px] font-bold tracking-[0.15em] uppercase text-[var(--libido-muted)] ml-1">
                E-mail
              </label>

              <input
                type="email"
                placeholder="voce@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[var(--libido-surface-2)] border border-[var(--libido-border)] text-[var(--libido-text)] rounded-2xl px-5 py-4 text-sm focus:outline-none focus:border-[var(--libido-accent)] transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full bg-[var(--libido-surface-2)] text-[var(--libido-text)] border border-[var(--libido-border)] font-bold py-4 mt-2 rounded-[16px] text-sm tracking-wide transition-all hover:bg-[var(--libido-surface)]"
            >
              {authLoading ? 'Enviando...' : 'Enviar link de recuperação'}
            </button>

            <div className="text-center mt-4">
              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(null);
                  setError('');
                  setMsg('');
                }}
                className="text-[11px] font-medium tracking-[0.1em] uppercase text-[var(--libido-muted)] hover:text-[var(--libido-text)]"
              >
                Voltar para Login
              </button>
            </div>
          </form>
        ) : recoveryMode === 'update' ? (
          <form
            className="flex flex-col gap-5 w-full"
            onSubmit={handlePasswordRecoveryUpdate}
          >
            <div className="flex flex-col gap-2">
              <label className="text-[10px] font-bold tracking-[0.15em] uppercase text-[var(--libido-muted)] ml-1">
                Nova Senha
              </label>

              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[var(--libido-surface-2)] border border-[var(--libido-border)] text-[var(--libido-text)] rounded-2xl px-5 pr-12 py-4 text-sm focus:outline-none focus:border-[var(--libido-accent)] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--libido-muted)] hover:text-[var(--libido-text)]"
                  aria-label="Mostrar ou ocultar senha"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[10px] font-bold tracking-[0.15em] uppercase text-[var(--libido-muted)] ml-1">
                Confirmar Senha
              </label>

              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="Repita a nova senha"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full bg-[var(--libido-surface-2)] border border-[var(--libido-border)] text-[var(--libido-text)] rounded-2xl px-5 py-4 text-sm focus:outline-none focus:border-[var(--libido-accent)] transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] font-bold py-4 mt-2 rounded-[16px] text-sm tracking-wide transition-all"
            >
              {authLoading ? 'Salvando...' : 'Salvar Nova Senha'}
            </button>
          </form>
        ) : (
          <form
            className="flex flex-col gap-5 w-full"
            onSubmit={modoApp || isLogin ? login : register}
          >
            <div className="flex flex-col gap-2">
              <label className="text-[10px] font-bold tracking-[0.15em] uppercase text-[var(--libido-muted)] ml-1">
                E-mail
              </label>

              <input
                type="email"
                placeholder="voce@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-[var(--libido-surface-2)] border border-[var(--libido-border)] text-[var(--libido-text)] rounded-2xl px-5 py-4 text-sm focus:outline-none focus:border-[var(--libido-accent)] transition-colors"
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex justify-between items-center px-1">
                <label className="text-[10px] font-bold tracking-[0.15em] uppercase text-[var(--libido-muted)]">
                  Senha
                </label>

                {isLogin && (
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryMode('request');
                      setError('');
                      setMsg('');
                    }}
                    className="text-[9px] font-bold text-[var(--libido-accent)] hover:text-[var(--libido-accent-hover)] uppercase"
                  >
                    Esqueci
                  </button>
                )}
              </div>

              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={isLogin ? '•••••••••' : 'Mínimo 6 caracteres'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-[var(--libido-surface-2)] border border-[var(--libido-border)] text-[var(--libido-text)] rounded-2xl px-5 pr-12 py-4 text-sm focus:outline-none focus:border-[var(--libido-accent)] transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--libido-muted)] hover:text-[var(--libido-text)]"
                  aria-label="Mostrar ou ocultar senha"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {!isLogin && (
              <div className="flex flex-col gap-2">
                <label className="text-[10px] font-bold tracking-[0.15em] uppercase text-[var(--libido-muted)] ml-1">
                  Confirmar Senha
                </label>

                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Repita sua senha"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full bg-[var(--libido-surface-2)] border border-[var(--libido-border)] text-[var(--libido-text)] rounded-2xl px-5 py-4 text-sm focus:outline-none focus:border-[var(--libido-accent)] transition-colors"
                />
              </div>
            )}

            {!isLogin && (
              <div className="bg-[var(--libido-surface-2)] border border-[var(--libido-accent)]/40 rounded-2xl p-4 flex flex-col gap-2 mb-2">
                <p className="text-[10px] font-black tracking-[0.15em] uppercase text-[var(--libido-accent)]">
                  Aviso obrigatório
                </p>
                <ul className="text-[11px] text-[var(--libido-text)] leading-relaxed list-disc pl-4 flex flex-col gap-1">
                  <li>É proibido publicar fotos contendo crianças ou adolescentes, mesmo que você seja o responsável ou esteja acompanhado.</li>
                  <li>É proibido publicar conteúdo ilegal ou inadequado, incluindo pedofilia, violência ou conteúdo não consensual.</li>
                  <li>O descumprimento resulta em banimento permanente e denúncia às autoridades competentes.</li>
                  <li>A responsabilidade pela postagem de fotos de rosto é exclusivamente do usuário.</li>
                </ul>
                <label className="flex items-start gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={aceitouAviso}
                    onChange={(e) => setAceitouAviso(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[var(--libido-accent)] shrink-0"
                  />
                  <span className="text-[11px] text-[var(--libido-muted)] leading-relaxed">
                    Li e concordo com os avisos acima. Tenho 18 anos ou mais e sou o único responsável pelo conteúdo que publicar.
                  </span>
                </label>
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading || (!isLogin && !aceitouAviso)}
              className="w-full bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] font-bold py-4 mt-2 rounded-[16px] text-sm tracking-wide transition-all shadow-[0_4px_20px_rgba(216,107,63,0.15)] hover:shadow-[0_4px_25px_rgba(216,107,63,0.25)] hover:scale-[1.01] active:scale-[0.99] flex justify-center items-center gap-2 disabled:opacity-50"
            >
              {authLoading
                ? 'AGUARDE...'
                : isLogin
                  ? 'ENTRAR AGORA →'
                  : 'CRIAR CONTA →'}
            </button>
          </form>
        )}

        {!recoveryMode && !modoApp && (
          <div className="text-center mt-6">
            <button
              onClick={() => {
                setIsLogin(!isLogin);
                setConfirmPassword('');
                setAceitouAviso(false);
                setError("");
                setMsg("");
              }}
              className="text-[11px] font-medium tracking-[0.1em] uppercase text-[var(--libido-muted)] hover:text-[var(--libido-text)] transition-colors"
            >
              {isLogin
                ? 'CRIAR UMA CONTA DISCRETA'
                : 'JÁ TENHO UMA CONTA'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
