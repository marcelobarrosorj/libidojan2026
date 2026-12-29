import { useState } from 'react';
import { supabase } from '../services/supabase';
import { modoAppAtivo } from '../utils/modoApp';

export default function ExcluirConta() {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const valido = texto.trim().toUpperCase() === 'EXCLUIR';

  async function confirmar() {
    if (!valido || carregando) return;
    setCarregando(true);
    setErro(null);
    try {
      const { data: rDel, error } = await supabase.rpc('excluir_minha_conta');
      if (error) throw error;
      if (rDel && (rDel as any).ok === false) {
        throw new Error('Exclusão falhou: ' + ((rDel as any).motivo || 'desconhecido'));
      }
      try { await supabase.auth.signOut(); } catch {}
      const destino = modoAppAtivo() ? '/?app=1' : '/';
      try { localStorage.clear(); sessionStorage.clear(); } catch {}
      window.location.replace(destino);
    } catch (e: any) {
      setErro(e?.message ?? 'Não foi possível excluir a conta agora.');
      setCarregando(false);
    }
  }

  return (
    <>
      <footer className="mt-10 pt-5 pb-6 border-t border-white/5 w-full flex justify-center">
        <button
          data-footer-excluir="1"
          type="button"
          onClick={() => { setTexto(''); setErro(null); setAberto(true); }}
          className="px-3.5 py-1.5 rounded-full bg-white/[0.03] hover:bg-red-500/15 border border-white/10 hover:border-red-500/30 text-[10px] font-semibold uppercase tracking-wider text-[var(--libido-muted)] hover:text-red-400 transition-all"
        >
          Excluir minha conta
        </button>
      </footer>

      {aberto && (
        <div
          className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-5"
          onClick={() => { if (!carregando) setAberto(false); }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[var(--libido-surface-2)] border border-[var(--libido-border)] rounded-2xl p-6 text-[var(--libido-text)] shadow-2xl space-y-4"
          >
            <h3 className="text-base font-black uppercase tracking-wider text-red-400">
              Excluir conta permanentemente
            </h3>
            <p className="text-xs text-[var(--libido-muted)] leading-relaxed">
              Seu perfil, fotos, mensagens, curtidas, seguidores e todo o histórico serão apagados. Esta ação não pode ser desfeita.
            </p>
            <div>
              <p className="text-xs text-[var(--libido-muted)] mb-2">
                Digite <strong className="text-[var(--libido-text)]">EXCLUIR</strong> para confirmar:
              </p>
              <input
                value={texto}
                placeholder="EXCLUIR"
                autoFocus
                onChange={(e) => setTexto(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--libido-border)] bg-[var(--libido-bg)] text-sm text-[var(--libido-text)] focus:outline-none focus:border-red-500"
              />
            </div>
            {erro && <p className="text-xs text-red-400 font-semibold">{erro}</p>}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={carregando}
                onClick={() => setAberto(false)}
                className="flex-1 py-2.5 rounded-xl border border-[var(--libido-border)] text-xs font-bold uppercase tracking-wider text-[var(--libido-muted)] hover:text-[var(--libido-text)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!valido || carregando}
                onClick={confirmar}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider disabled:opacity-40"
              >
                {carregando ? 'Excluindo...' : 'Excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}