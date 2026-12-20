import { useEffect, useRef, useState } from "react";
import { supabase } from "../services/supabase";
import { getFriends } from "../services/social";
import { listarConversas } from "../services/chatModeracao";
import { isUserOnline } from "../utils/presenceText";
import { isDemoId } from "../demo";

/**
 * Aviso discreto "Fulano está online" em qualquer tela do app.
 * Privacidade: só amigos (friendships aceitas) e contatos com conversa.
 * Presença vem de user_profiles.is_online/last_seen (marcar_presenca).
 * Sem toast na primeira leitura (baseline) e com cooldown por pessoa,
 * porque a presença oscila ao trocar de app/aba.
 */

const INTERVALO_PRESENCA_MS = 45 * 1000;
const INTERVALO_CONTATOS_MS = 5 * 60 * 1000;
const COOLDOWN_MS = 15 * 60 * 1000;
const DURACAO_TOAST_MS = 4500;

interface ToastOnline {
  id: string;
  nome: string;
}

export function AmigoOnlineToast({
  userId,
  onAbrirChat,
}: {
  userId?: string;
  onAbrirChat?: (peerId: string) => void;
}) {
  const [fila, setFila] = useState<ToastOnline[]>([]);
  const contatosRef = useRef<string[]>([]);
  const onlineAntesRef = useRef<Set<string> | null>(null);
  const ultimoAvisoRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (!userId || isDemoId(userId)) return;
    let vivo = true;

    const carregarContatos = async () => {
      try {
        const [amigos, conversas] = await Promise.all([
          getFriends(userId).catch(() => [] as string[]),
          listarConversas().catch(() => []),
        ]);
        const ids = new Set<string>();
        amigos.forEach((id) => id && id !== userId && ids.add(String(id)));
        conversas.forEach((c) => c.peerId && c.peerId !== userId && ids.add(String(c.peerId)));
        contatosRef.current = Array.from(ids).filter((id) => !isDemoId(id));
      } catch {
        /* mantem a lista anterior */
      }
    };

    const checarPresenca = async () => {
      const ids = contatosRef.current;
      if (!ids.length) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      try {
        const { data, error } = await supabase
          .from("user_profiles")
          .select("user_id, nickname, name, is_online, last_seen, updated_at")
          .in("user_id", ids);
        if (error || !data || !vivo) return;

        const onlineAgora = new Set<string>();
        const nomes = new Map<string, string>();
        for (const p of data as any[]) {
          const id = String(p.user_id);
          nomes.set(id, p.nickname || p.name || "Um contato");
          if (isUserOnline(p)) onlineAgora.add(id);
        }

        const antes = onlineAntesRef.current;
        onlineAntesRef.current = onlineAgora;
        if (antes === null) return; // baseline: nao avisa quem ja estava online

        const agora = Date.now();
        const novos: ToastOnline[] = [];
        onlineAgora.forEach((id) => {
          if (antes.has(id)) return;
          const ultimo = ultimoAvisoRef.current.get(id) || 0;
          if (agora - ultimo < COOLDOWN_MS) return;
          ultimoAvisoRef.current.set(id, agora);
          novos.push({ id, nome: nomes.get(id) || "Um contato" });
        });
        if (novos.length && vivo) {
          setFila((f) => [...f, ...novos].slice(-3));
        }
      } catch {
        /* rede: tenta no proximo ciclo */
      }
    };

    void (async () => {
      await carregarContatos();
      await checarPresenca();
    })();
    const tPresenca = setInterval(checarPresenca, INTERVALO_PRESENCA_MS);
    const tContatos = setInterval(carregarContatos, INTERVALO_CONTATOS_MS);
    return () => {
      vivo = false;
      clearInterval(tPresenca);
      clearInterval(tContatos);
    };
  }, [userId]);

  const atual = fila[0] || null;
  useEffect(() => {
    if (!atual) return;
    const t = setTimeout(() => setFila((f) => f.slice(1)), DURACAO_TOAST_MS);
    return () => clearTimeout(t);
  }, [atual]);

  if (!atual) return null;

  return (
    <button
      type="button"
      onClick={() => {
        setFila((f) => f.slice(1));
        onAbrirChat?.(atual.id);
      }}
      className="fixed left-1/2 -translate-x-1/2 z-[980] flex items-center gap-2.5 pl-3 pr-4 py-2.5 rounded-full bg-[#16161d]/95 border border-white/10 shadow-2xl backdrop-blur-md active:scale-95 transition-transform max-w-[92vw]"
      style={{ top: "calc(env(safe-area-inset-top) + 12px)" }}
      aria-label={`${atual.nome} está online. Toque para abrir a conversa.`}
    >
      <span className="relative flex w-2.5 h-2.5 shrink-0">
        <span className="absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-60 animate-ping" />
        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green-500" />
      </span>
      <span className="text-[13px] text-[var(--libido-text)] truncate">
        <strong className="font-bold">{atual.nome}</strong> está online
      </span>
    </button>
  );
}
