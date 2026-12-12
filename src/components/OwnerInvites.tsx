import { useEffect, useState } from 'react';
import { Copy, Check, Gift, Send } from 'lucide-react';
import { supabase } from '../services/supabase';
import { User } from '../types';

interface OwnerInvitesProps {
  currentUser?: User | null;
}

type DuracaoConvite = '24h' | '7d' | 'vitalicio';

function ehAdminOuDono(u?: any): boolean {
  if (!u) return false;
  const role = String(u.role || '').trim().toLowerCase();
  const plan = String(u.plan || '').trim().toLowerCase();
  return role === 'owner' || role === 'admin' || plan === 'owner' || plan === 'admin';
}

export function OwnerInvites({ currentUser }: OwnerInvitesProps = {}) {
  const [ehDono, setEhDono] = useState<boolean | null>(() => (ehAdminOuDono(currentUser) ? true : null));
  const [duracao, setDuracao] = useState<DuracaoConvite>('24h');
  const [link, setLink] = useState('');
  const [codigoGerado, setCodigoGerado] = useState('');
  const [gerando, setGerando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (ehAdminOuDono(currentUser)) {
      setEhDono(true);
      return;
    }
    let ativo = true;
    supabase.auth.getUser().then(async ({ data }) => {
      const uid = data?.user?.id;
      if (!uid) {
        if (ativo) setEhDono(false);
        return;
      }
      const { data: u } = await supabase
        .from('users')
        .select('role, plan')
        .eq('user_id', String(uid))
        .maybeSingle();
      if (ativo) setEhDono(ehAdminOuDono(u));
    }).catch(() => {
      if (ativo) setEhDono(false);
    });
    return () => { ativo = false; };
  }, [currentUser]);

  if (ehDono === null) {
    return (
      <div className="bg-[var(--libido-surface)] border border-[var(--libido-border)] rounded-2xl p-4 text-xs text-[var(--libido-muted)] text-center">
        Verificando permissões de administrador...
      </div>
    );
  }

  if (!ehDono) return null;

  const rotuloDuracao: Record<DuracaoConvite, string> = {
    '24h': '24 horas',
    '7d': '7 dias',
    vitalicio: 'Vitalício',
  };

  const gerar = async () => {
    setGerando(true);
    setLink('');
    setCodigoGerado('');
    setCopiado(false);
    setErro('');
    try {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ234569';
      let suf = '';
      const buf = new Uint32Array(6);
      crypto.getRandomValues(buf);
      for (let i = 0; i < 6; i++) suf += chars[buf[i] % chars.length];
      const code = 'LIB-PREM-' + suf;
      const horas = duracao === '24h' ? 24 : duracao === '7d' ? 168 : null;

      const { error } = await supabase
        .from('premium_invite_codes')
        .insert({ code, duration_hours: horas, max_uses: 1 });
      if (error) throw error;

      setCodigoGerado(code);
      setLink('https://www.libidoapp.com.br/invite/' + code);
    } catch (e: any) {
      console.error('Erro ao gerar convite premium:', e);
      setErro(e?.message || 'Erro ao gerar convite. Tente novamente.');
    } finally {
      setGerando(false);
    }
  };

  const copiar = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch (eC) {
      console.error(eC);
    }
  };

  const enviarWhatsApp = () => {
    if (!link) return;
    const texto = `Convite VIP Libido (${rotuloDuracao[duracao]}): ${link}`;
    window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank', 'noopener,noreferrer');
  };

  const opcoes: { id: DuracaoConvite; label: string; sub: string }[] = [
    { id: '24h', label: '24 horas', sub: 'Diária VIP' },
    { id: '7d', label: '7 dias', sub: 'Semanal VIP' },
    { id: 'vitalicio', label: 'Vitalício', sub: 'Sem expiração' },
  ];

  return (
    <div className="bg-[var(--libido-surface)] border border-[var(--libido-border)] rounded-2xl p-4 space-y-4">
      <div className="flex items-center gap-2">
        <Gift className="w-4 h-4 text-[var(--libido-accent)]" />
        <h3 className="font-black text-xs tracking-widest uppercase text-[var(--libido-text)]">
          Convites Premium (Admin)
        </h3>
      </div>

      <p className="text-xs text-[var(--libido-muted)] leading-relaxed">
        Escolha a duração e gere um link exclusivo de uso único para enviar ao convidado.
      </p>

      <div className="grid grid-cols-3 gap-2">
        {opcoes.map((op) => {
          const ativo = duracao === op.id;
          return (
            <button
              key={op.id}
              type="button"
              onClick={() => setDuracao(op.id)}
              className={`py-2.5 px-2 rounded-xl border text-center transition-all ${
                ativo
                  ? 'border-[var(--libido-accent)] bg-[var(--libido-accent)]/15 text-[var(--libido-text)]'
                  : 'border-[var(--libido-border)] bg-[var(--libido-surface-2)] text-[var(--libido-muted)] hover:border-[var(--libido-accent)]/40'
              }`}
            >
              <span className="block text-xs font-black">{op.label}</span>
              <span className="block text-[10px] opacity-70 mt-0.5">{op.sub}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={gerar}
        disabled={gerando}
        className="w-full py-3 rounded-xl text-xs font-black uppercase tracking-wider bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] disabled:opacity-50 active:scale-[0.99] transition-all"
      >
        {gerando ? 'Gerando convite...' : `Gerar link (${rotuloDuracao[duracao]})`}
      </button>

      {erro && (
        <p className="text-xs text-red-400 bg-red-950/30 border border-red-900/50 rounded-xl p-3">
          {erro}
        </p>
      )}

      {link && (
        <div className="bg-[var(--libido-bg)] border border-[var(--libido-accent)]/40 rounded-xl p-3 space-y-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--libido-accent)] mb-1">
              Convite {rotuloDuracao[duracao]} • Código {codigoGerado}
            </p>
            <p className="text-xs text-[var(--libido-text)] break-all font-mono">{link}</p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={copiar}
              className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold border border-[var(--libido-border)] bg-[var(--libido-surface-2)] text-[var(--libido-text)] hover:border-[var(--libido-accent)]"
            >
              {copiado ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
              {copiado ? 'Copiado!' : 'Copiar link'}
            </button>
            <button
              type="button"
              onClick={enviarWhatsApp}
              className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold bg-green-600/20 border border-green-500/40 text-green-300 hover:bg-green-600/30"
            >
              <Send size={14} />
              WhatsApp
            </button>
          </div>
        </div>
      )}
    </div>
  );
}