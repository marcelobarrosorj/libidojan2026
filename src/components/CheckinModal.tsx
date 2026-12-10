import { useState } from 'react';
import { MapPin, X, Clock, Trash2 } from 'lucide-react';
import { salvarCheckin, limparCheckin, obterCheckinAtivo } from '../services/checkin';

interface CheckinModalProps {
  userId: string;
  currentUser?: any;
  onClose: () => void;
  onSaved?: () => void;
}

export function CheckinModal({ userId, currentUser, onClose, onSaved }: CheckinModalProps) {
  const ativo = obterCheckinAtivo(currentUser);
  const [place, setPlace] = useState(ativo?.place || '');
  const [message, setMessage] = useState(ativo?.message || 'estamos aqui');
  const [duracao, setDuracao] = useState<number>(2);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const handleSalvar = async () => {
    if (!place.trim()) {
      setErro('Digite onde você está (ex: Barra Shopping).');
      return;
    }
    setSalvando(true);
    setErro('');
    const res = await salvarCheckin(userId, place, message, duracao);
    setSalvando(false);
    if (!res.ok) {
      setErro(res.error || 'Não foi possível salvar agora.');
      return;
    }
    onSaved?.();
    onClose();
  };

  const handleLimpar = async () => {
    setSalvando(true);
    await limparCheckin(userId);
    setSalvando(false);
    onSaved?.();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-sm bg-[var(--libido-surface-2,#16161d)] border border-[var(--libido-accent)]/40 rounded-3xl p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black uppercase tracking-widest text-[var(--libido-accent)] flex items-center gap-1.5">
            <MapPin size={14} /> Marcar onde estou
          </h3>
          <button type="button" onClick={onClose} className="text-[var(--libido-muted)] hover:text-white p-1">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--libido-muted)]">Local</label>
            <input
              type="text"
              maxLength={80}
              placeholder="Ex: Barra Shopping, Lapa, Praia da Barra..."
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              className="w-full mt-1 bg-[var(--libido-bg)] border border-[var(--libido-border)] rounded-xl px-3 py-2.5 text-xs text-[var(--libido-text)] outline-none focus:border-[var(--libido-accent)]"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--libido-muted)]">Recado curto</label>
            <input
              type="text"
              maxLength={120}
              placeholder="Ex: estamos aqui tomando um drink"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full mt-1 bg-[var(--libido-bg)] border border-[var(--libido-border)] rounded-xl px-3 py-2.5 text-xs text-[var(--libido-text)] outline-none focus:border-[var(--libido-accent)]"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--libido-muted)] flex items-center gap-1">
              <Clock size={11} /> Duração visível
            </label>
            <div className="grid grid-cols-3 gap-2 mt-1.5">
              {[1, 2, 4].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setDuracao(h)}
                  className={`py-2 rounded-xl text-xs font-black border transition-all ${
                    duracao === h
                      ? 'bg-[var(--libido-accent)] text-black border-[var(--libido-accent)]'
                      : 'bg-[var(--libido-bg)] text-[var(--libido-muted)] border-[var(--libido-border)]'
                  }`}
                >
                  {h}h
                </button>
              ))}
            </div>
          </div>
        </div>

        {erro && <p className="text-[11px] text-red-400 font-semibold text-center">{erro}</p>}

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            disabled={salvando}
            onClick={handleSalvar}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] text-xs font-black uppercase tracking-wider disabled:opacity-50"
          >
            {salvando ? 'Salvando...' : 'Publicar onde estou'}
          </button>

          {ativo && (
            <button
              type="button"
              disabled={salvando}
              onClick={handleLimpar}
              className="w-full py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-[11px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5"
            >
              <Trash2 size={12} /> Sair do local
            </button>
          )}
        </div>
      </div>
    </div>
  );
}