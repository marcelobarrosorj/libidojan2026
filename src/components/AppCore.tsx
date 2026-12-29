import { updateUserProfile } from '../services/users';
import { extrairFotosValidas } from './GalleryFeedSync';
import { initNavHistory, registrarTela } from '../services/navHistory';
import { useEffect, useState, useRef, ReactNode } from 'react';
import { AppShell } from './AppShell';
import { BottomNavGlobal } from './BottomNavGlobal';
import { ContentRouter } from './ContentRouter';
import { PixCheckout } from './PixCheckout';
import { abaPermitidaModoApp, modoAppAtivo } from '../utils/modoApp';
import { User } from '../types';
import { SecurityWatermark } from './SecurityWatermark';
import { checkUserPremium } from '../services/premium';
import { iniciarGpsGlobal } from '../services/gpsGlobal';
import { iniciarNotificacoesGlobais } from '../services/notificacoesGlobais';
import { iniciarInstalarApp } from '../instalarApp';
import { AmigoOnlineToast } from './AmigoOnlineToast';
import { reconhecerAvisoModeracaoFoto } from '../services/admin';

interface AppCoreProps {
  userId?: string;
  onLogout?: () => void;
  showNav?: boolean;
  children?: ReactNode;
  currentUser?: User | null;
}

export function AppCore({
  userId,
  onLogout,
  showNav = true,
  currentUser,
}: AppCoreProps) {
  const modoApp = modoAppAtivo();
  const [activeTab, setActiveTab] = useState(modoApp ? 'chat' : 'feed');
  const [navParams, setNavParams] = useState<Record<string, unknown> | null>(null);
  const [showPixModal, setShowPixModal] = useState(false);
  const [hasActiveSubscription, setHasActiveSubscription] = useState(false);
  const [premiumChecked, setPremiumChecked] = useState(false);
  const [avisoFotoOculto, setAvisoFotoOculto] = useState(false);

  const userPlan = String(currentUser?.plan || '').trim().toLowerCase();
  const userRole = String(currentUser?.role || '').trim().toLowerCase();

  const isOwner = userPlan === 'owner' || userRole === 'owner';

  const premiumUntilStr = (currentUser as any)?.premium_until || '';
  const premiumUntilMs = premiumUntilStr ? new Date(premiumUntilStr).getTime() : 0;
  const premiumValido = !premiumUntilStr || (Number.isFinite(premiumUntilMs) && premiumUntilMs > Date.now());
  const _u = (currentUser as any) || {};
  const _banido = _u.is_banned === true;
  const _excluido = _u.is_deleted === true;
  const _flagPremium = _u.premium === true || String(_u.premium) === 'true';

  const isPremium =
    !_banido &&
    !_excluido &&
    (isOwner ||
      (_flagPremium && premiumValido) ||
      !!hasActiveSubscription ||
      (userPlan === 'premium' && premiumValido) ||
      userPlan === 'owner' ||
      userPlan === 'admin' ||
      userRole === 'admin');

  const isAdmin =
    isOwner ||
    userPlan === 'admin' ||
    userPlan === 'moderator' ||
    userRole === 'admin' ||
    userRole === 'moderator';

  useEffect(() => {
    if (modoApp) return;
    try { iniciarInstalarApp(); } catch {}
  }, [modoApp]);

  useEffect(() => {
    let isMounted = true;

    const loadPremiumStatus = async () => {
      if (isOwner) {
        if (isMounted) {
          setHasActiveSubscription(true);
          setPremiumChecked(true);
          setShowPixModal(false);
        }
        return;
      }

      if (!userId) {
        if (isMounted) {
          setHasActiveSubscription(false);
          setPremiumChecked(true);
        }
        return;
      }

      setPremiumChecked(false);
      const premium = await checkUserPremium(userId);
      if (isMounted) {
        setHasActiveSubscription(premium);
        setPremiumChecked(true);
      }
    };

    void loadPremiumStatus();

    return () => {
      isMounted = false;
    };
  }, [userId, isOwner]);

  useEffect(() => {
    if (isOwner) setShowPixModal(false);
  }, [isOwner]);

  useEffect(() => {
    // Play/Lib App é mensageiro: não coleta localização nem pede GPS.
    if (!userId || modoApp) return;
    return iniciarGpsGlobal(userId);
  }, [userId, modoApp]);

  const [unreadChat, setUnreadChat] = useState(0);
  const activeTabRef = useRef(activeTab);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  useEffect(() => {
    if (!userId) return;
    return iniciarNotificacoesGlobais(userId, () => activeTabRef.current, setUnreadChat);
  }, [userId]);

  // Apenas alinha photo_url/photos se faltar avatar, sem nunca republicar fotos antigas no feed
  const galeriaSyncFeitoRef = useRef<string>('');
  useEffect(() => {
    if (!userId || !currentUser || modoApp) return;
    const fotosValidas = extrairFotosValidas(currentUser);
    const assinatura = userId + '|' + fotosValidas.join(',');
    if (galeriaSyncFeitoRef.current === assinatura) return;
    galeriaSyncFeitoRef.current = assinatura;

    (async () => {
      try {
        const photosAtuais = Array.isArray((currentUser as any).photos)
          ? (currentUser as any).photos.filter((p: any) => typeof p === 'string' && p.trim() !== '')
          : [];
        const avatarAtual = String((currentUser as any).photo_url || '').trim();
        const precisaAtualizarPerfil =
          (fotosValidas.length > 0 && photosAtuais.length === 0) ||
          (fotosValidas.length > 0 && !avatarAtual);

        if (precisaAtualizarPerfil) {
          await updateUserProfile(userId, {
            photo_url: avatarAtual || fotosValidas[0],
            photos: fotosValidas,
          });
          window.dispatchEvent(new Event('profileUpdated'));
        }
      } catch (eSync) {
        console.error('PERFIL-FOTO-ALINHAMENTO erro:', eSync);
      }
    })();
  }, [userId, currentUser, modoApp]);

  const openPremiumCheckout = () => {
    if (modoApp) return;
    if (isOwner || isPremium || !premiumChecked) return;
    setShowPixModal(true);
  };

  const navigate = (tab: string, params?: any) => {
    // Allowlist dura do mensageiro: callbacks internos/deep links para
    // feed, radar, busca, perfil público etc. caem nas conversas.
    const destino = modoApp && !abaPermitidaModoApp(tab) ? 'chat' : tab;
    registrarTela(destino, destino === tab ? params : undefined);
    initNavHistory(navigate);
    setActiveTab(destino);
    setNavParams(destino === tab ? (params || null) : null);
  };

  return (
    <AppShell>
      <SecurityWatermark currentUser={currentUser} local={false} />
      <AmigoOnlineToast
        userId={userId}
        onAbrirChat={(peerId) => navigate('chat', { user: { user_id: peerId, id: peerId } })}
      />

      {showNav && (
        <div className="flex-none bg-[var(--libido-bg)] border-b border-[var(--libido-border)] relative z-50">
          <BottomNavGlobal
            activeTab={activeTab}
            onTabChange={(tab) => navigate(tab)}
            isAdmin={isAdmin}
            unreadChat={unreadChat}
            isPremium={isPremium}
            onPremiumClick={openPremiumCheckout}
            modoApp={modoApp}
          />
        </div>
      )}

      {currentUser?.photo_moderation_notice && !avisoFotoOculto && (
        <div className="flex-none border-b border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm text-amber-100" role="alert">
          <p className="font-bold">{currentUser.photo_moderation_notice}</p>
          {currentUser.photo_moderation_pending && (
            <p className="mt-1 text-xs opacity-90">Seu perfil está oculto do Radar, da busca e do feed. Suas conversas existentes continuam disponíveis.</p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {!modoApp && (
              <button type="button" onClick={() => navigate('profile')} className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-black uppercase text-black">
                Enviar nova foto
              </button>
            )}
            {!currentUser.photo_moderation_pending && (
              <button
                type="button"
                onClick={async () => {
                  setAvisoFotoOculto(true);
                  try { await reconhecerAvisoModeracaoFoto(); window.dispatchEvent(new Event('profileUpdated')); } catch { setAvisoFotoOculto(false); }
                }}
                className="rounded-lg border border-amber-300/50 px-3 py-1.5 text-xs font-black uppercase"
              >
                Entendi
              </button>
            )}
          </div>
        </div>
      )}

      <ContentRouter
        activeTab={activeTab}
        navParams={navParams}
        navigate={navigate}
        isPremium={isPremium}
        isAdmin={isAdmin}
        onShowPremiumModal={openPremiumCheckout}
        userId={userId}
        onLogout={onLogout}
        currentUser={currentUser}
      />

      <PixCheckout
        isOpen={showPixModal && !isPremium && !isOwner && !modoApp}
        onClose={() => setShowPixModal(false)}
        onUpgrade={() => {
          window.location.reload();
        }}
        userId={userId}
      />
    </AppShell>
  );
}