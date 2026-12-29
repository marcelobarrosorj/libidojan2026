import { useState } from 'react';
import { Rss, Radio, MessageCircle, Menu, X, Users, Trophy, Calendar, UserPlus, Settings, User, Shield, Search, Zap, Instagram } from 'lucide-react';

interface BottomNavProps {
  unreadChat?: number; // NOTIF-BADGE
  activeTab: string;
  onTabChange: (tab: string) => void;
  isAdmin?: boolean;
  isPremium?: boolean; // BARRA-UNICA
  onPremiumClick?: () => void; // BARRA-UNICA
  modoApp?: boolean;
}

export function BottomNavGlobal({ activeTab, onTabChange, isAdmin, unreadChat = 0, isPremium, onPremiumClick, modoApp = false }: BottomNavProps) {
  const [showMenu, setShowMenu] = useState(false);

  const mainTabs = modoApp
    ? [
        { id: 'chat', label: 'Conversas', icon: MessageCircle },
        { id: 'settings', label: 'Conta', icon: Settings },
      ]
    : [
        { id: 'feed', label: 'Feed', icon: Rss },
        { id: 'radar', label: 'Radar', icon: Radio },
        { id: 'chat', label: 'Chat', icon: MessageCircle },
        { id: 'profile', label: 'Perfil', icon: User },
      ];
  const extraTabs = modoApp ? [] : [ // BARRA-UNICA: ALERTAS na barra
    { id: 'search', label: 'Busca', icon: Search, dot: false },
  ];

  const menuItems = [
    { id: 'forum', label: 'Fórum', icon: Users, premium: false },
    { id: 'top', label: 'Ranking', icon: Trophy, premium: false },
    { id: 'events', label: 'Eventos', icon: Calendar, premium: false },
    { id: 'groups', label: 'Grupos', icon: Users, premium: true },
    // CONVITES-REMOVIDO: opcao retirada do menu a pedido
    { id: 'settings', label: 'Configurações', icon: Settings, premium: false },
  ];

  if (isAdmin) {
    menuItems.push({ id: 'admin', label: 'Admin', icon: Shield, premium: false });
  }

  return (
    <>
      {!modoApp && showMenu && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => setShowMenu(false)}
          />

          <div className="relative w-full max-w-md max-h-[85dvh] bg-[var(--libido-bg)] border border-[var(--libido-border)] rounded-3xl flex flex-col overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between p-5 border-b border-[var(--libido-border)]">
              <h2 className="text-sm font-black text-[var(--libido-accent)] uppercase tracking-widest italic">
                Menu da Matriz
              </h2>

              <button
                onClick={() => setShowMenu(false)}
                className="text-[var(--libido-muted)] opacity-60 hover:text-[var(--libido-text)]"
                aria-label="Fechar menu"
              >
                <X size={18} />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto no-scrollbar">
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    onTabChange(item.id);
                    setShowMenu(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-left transition-all ${
                    activeTab === item.id
                      ? 'bg-[var(--libido-accent)]/10 text-[var(--libido-accent)] border border-[var(--libido-accent)]/20'
                      : 'text-[var(--libido-muted)] opacity-70 hover:text-[var(--libido-text)] hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <item.icon size={16} />
                  <span className="text-[10px] font-bold uppercase tracking-wider">
                    {item.label}
                  </span>

                  {item.premium && (
                    <span className="ml-auto text-[7px] font-black bg-[var(--libido-accent)]/20 text-[var(--libido-accent)] px-1.5 py-0.5 rounded">
                      VIP
                    </span>
                  )}
                </button>
              ))}
              <a
                href="https://www.instagram.com/libidoapp"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Siga @libidoapp no Instagram"
                onClick={() => setShowMenu(false)}
                className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-left transition-all text-[var(--libido-muted)] opacity-70 hover:text-[#f1c27d] hover:bg-white/5 border border-transparent"
              >
                <Instagram size={16} />
                <span className="text-[10px] font-bold uppercase tracking-wider">
                  Siga @libidoapp
                </span>
              </a>
              {!isPremium && onPremiumClick && ( // BARRA-UNICA: Premium no MENU
                <button
                  onClick={() => {
                    onPremiumClick();
                    setShowMenu(false);
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-left transition-all text-[var(--libido-accent)] border border-[var(--libido-accent)]/30 hover:bg-[var(--libido-accent)]/10"
                >
                  <Zap size={16} />
                  <span className="text-[10px] font-bold uppercase tracking-wider">
                    Assinar Premium
                  </span>
                  <span className="ml-auto text-[7px] font-black bg-[var(--libido-accent)]/20 text-[var(--libido-accent)] px-1.5 py-0.5 rounded">
                    VIP
                  </span>
                </button>
              )}
            </nav>
          </div>
        </div>
      )}

      <nav className="flex-shrink-0 flex items-center justify-around bg-[var(--libido-bg)] backdrop-blur-xl border-t border-[var(--libido-border)]/50 px-2 py-2 relative z-50">
        {mainTabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl transition-all ${
              activeTab === tab.id
                ? 'text-[var(--libido-accent)]'
                : 'text-[var(--libido-muted)]/50 hover:text-[var(--libido-muted)]/80'
            }`}
          style={{ position: 'relative' }}
          >
            <tab.icon size={18} strokeWidth={activeTab === tab.id ? 2.5 : 1.5} />
            {tab.id === 'chat' && unreadChat > 0 && (<span style={{ position: 'absolute', top: -4, right: 8, background: '#ef4444', color: '#fff', borderRadius: 999, minWidth: 16, height: 16, fontSize: 10, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', zIndex: 5 }}>{unreadChat > 9 ? '9+' : unreadChat}</span>)}{/* NOTIF-BADGE */}
            <span className="text-[8px] font-bold uppercase tracking-wider">
              {tab.label}
            </span>
          </button>
        ))}

        {!modoApp && <button
          onClick={() => setShowMenu(true)}
          className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl transition-all ${
            showMenu
              ? 'text-[var(--libido-accent)]'
              : 'text-[var(--libido-muted)]/50 hover:text-[var(--libido-muted)]/80'
          }`}
        >
          <Menu size={18} strokeWidth={1.5} />
          <span className="text-[8px] font-bold uppercase tracking-wider">Menu</span>
        </button>}
        {extraTabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl transition-all ${
              activeTab === tab.id
                ? 'text-[var(--libido-accent)]'
                : 'text-[var(--libido-muted)]/50 hover:text-[var(--libido-muted)]/80'
            }`}
          style={{ position: 'relative' }}
          >
            <tab.icon size={18} strokeWidth={activeTab === tab.id ? 2.5 : 1.5} />
            {tab.dot && (<span className="absolute top-0 right-0 w-3 h-3 bg-[var(--libido-accent)] rounded-full border-[3px] border-[var(--libido-bg)]"></span>)}{/* BARRA-UNICA: bolinha de pendentes */}
            <span className="text-[8px] font-bold uppercase tracking-wider">
              {tab.label}
            </span>
          </button>
        ))}
      </nav>
    </>
  );
}
