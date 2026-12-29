import { isDemoId } from "../demo";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  Search,
  ArrowLeft,
  Send,
  Check,
  CheckCheck,
  Camera,
  Eye,
  EyeOff,
  MoreVertical,
  Trash2,
  X,
  User as UserIcon,
  Reply,
  Flag,
  Ban,
  ShieldOff,
} from "lucide-react";
import { User, Message } from "../types";
import { ProtectedImage } from "./ProtectedImage";
import { formatUserNumber } from "../utils/formatUserNumber";
import {
  listenAllUserMessages,
  sendMessage,
  invalidarOcultas,
  markMessagesAsDelivered,
  markMessagesAsRead,
} from "../services/chat";
import { getUsersByIds } from "../services/users";
import MidiaUnica from "./MidiaUnica";
import {
  listarConversas,
  apagarParaMim,
  apagarParaTodos,
  limparConversa,
  apagarConversa,
  podeApagarParaTodos,
  type ConversaResumo,
} from "../services/chatModeracao";
import { playMessageSound } from "../services/sounds";
import { supabase } from "../services/supabase";
import { dedupeMensagens } from "../utils/dedupe";
import { isUserOnline, formatarTempoOffline } from "../utils/presenceText";
import { montarComCitacao, parseCitacao, textoSemCitacao } from "../utils/citacao";
import { createReport } from "../services/admin";
import { modoAppAtivo } from "../utils/modoApp";

interface ChatProps {
  user?: User;
  userId?: string;
  isPremium?: boolean;
  currentUser?: User | null;
  navigate?: (tab: string, params?: any) => void;
  onShowPremiumModal?: () => void;
}

interface ChatContact {
  userNumber?: number;
  id: string;
  name: string;
  avatar: string;
  lastMessage: string;
  time: string;
  unread: number;
  online: boolean;
  lastSeen?: string | null;
  lastMessageTime: number;
  rawUser?: any;
}

interface ChatMessage {
  id: string;
  from: string;
  to: string;
  createdAt: number;
  text: string;
  time: string;
  fromMe: boolean;
  status: "sending" | "sent" | "delivered" | "read" | "failed";
  viewed?: boolean;
}

function MessageStatus({ status }: { status: string }) {
  if (status === "sending")
    return <Check size={14} className="text-[var(--libido-muted)] opacity-50" />;
  if (status === "sent")
    return <Check size={14} className="text-[var(--libido-muted)] opacity-60" />;
  if (status === "delivered")
    return <CheckCheck size={14} className="text-[var(--libido-muted)] opacity-60" />;
  if (status === "read")
    return <CheckCheck size={14} className="text-[#53bdeb]" />;
  return null;
}

const previewFor = (bruto: string, fromId?: string, meId?: string) => {
  const t = textoSemCitacao(bruto);
  if (t === "[FOTO-REMOVIDA]") return "Foto removida";
  if (t === "[FOTO1X-VISTA]")
    return fromId && meId && fromId === meId ? "Mensagem aberta" : "Foto visualizada";
  if (t.startsWith("[FOTO1X]")) return "Foto (1x)";
  if (t.startsWith("[FOTO]")) return "Foto";
  return t;
};

const deleteChatPhotoFile = async (url: string) => {
  try {
    const marker = "/object/public/photos/";
    const idx = url.indexOf(marker);
    if (idx === -1) return;
    const path = url.substring(idx + marker.length);
    const { error } = await supabase.rpc("libido_delete_chat_file", { p_path: path });
    if (error) console.error("CHAT7-8 arquivo falhou:", error.message);
  } catch (e: any) {
    console.error("CHAT7-8 arquivo falhou:", e?.message || e);
  }
};

const createTypingChannel = (
  meId: string,
  partnerId: string,
  onPartnerTyping: () => void
) => {
  if (isDemoId(meId) || isDemoId(partnerId)) {
    return { notifyTyping: () => {}, cleanup: () => {} };
  }
  const name = "typing_" + [meId, partnerId].sort().join("_");
  const ch = supabase.channel(name);
  ch.on("broadcast", { event: "typing" }, (msg: any) => {
    if (msg?.payload?.userId && msg.payload.userId !== meId) onPartnerTyping();
  });
  ch.subscribe();
  return {
    notifyTyping: () => {
      try {
        const p = ch.send({ type: "broadcast", event: "typing", payload: { userId: meId } });
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch (e) {
        console.error(e);
      }
    },
    cleanup: () => {
      supabase.removeChannel(ch);
    },
  };
};

export function Chat({
  userId,
  isPremium,
  currentUser,
  navigate,
  user,
  onShowPremiumModal,
}: ChatProps) {
  const [activeChat, setActiveChat] = useState<string | null>(null);
  const [messageInput, setMessageInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [allMessages, setAllMessages] = useState<Message[]>([]);
  const [users, setUsers] = useState<User[]>([]);

  const [conversas, setConversas] = useState<ConversaResumo[]>([]);
  const [midiaAberta, setMidiaAberta] = useState<string | null>(null);
  const [menuMsg, setMenuMsg] = useState<ChatMessage | null>(null);
  const [menuConversaAberto, setMenuConversaAberto] = useState(false);
  const [contatoBloqueado, setContatoBloqueado] = useState(false);
  const [bloqueioBusy, setBloqueioBusy] = useState(false);
  const [denunciaAberta, setDenunciaAberta] = useState(false);
  const [motivoDenuncia, setMotivoDenuncia] = useState("");
  const [denunciaBusy, setDenunciaBusy] = useState(false);
  const modoApp = modoAppAtivo();
  const [avatarZoomUrl, setAvatarZoomUrl] = useState<string | null>(null);
  const [citando, setCitando] = useState<ChatMessage | null>(null);
  const [arrasto, setArrasto] = useState<{ id: string; dx: number } | null>(null);
  const toqueRef = useRef<{ x: number; y: number; id: string; timer: any } | null>(null);

  const recarregarConversas = useCallback(async () => {
    if (!userId) return;
    try {
      setConversas(await listarConversas());
    } catch (e) {
      console.error("[chat] listarConversas", e);
    }
  }, [userId]);

  useEffect(() => {
    recarregarConversas();
    const t = setInterval(recarregarConversas, 60000);
    return () => clearInterval(t);
  }, [recarregarConversas]);

  useEffect(() => {
    let vivo = true;
    if (!userId || !activeChat || activeChat === userId || isDemoId(activeChat)) {
      setContatoBloqueado(false);
      return;
    }
    void (async () => {
      try {
        const { data } = await supabase
          .from("blocks")
          .select("id")
          .eq("blocker_id", userId)
          .eq("blocked_id", activeChat)
          .maybeSingle();
        if (vivo) setContatoBloqueado(!!data);
      } catch { /* estado de bloqueio é recarregado ao reabrir a conversa */ }
    })();
    return () => { vivo = false; };
  }, [userId, activeChat]);

  const handleConfirmarApagarMsg = async (modo: "mim" | "todos") => {
    const alvo = menuMsg;
    if (!alvo) return;
    setMenuMsg(null);
    try {
      if (modo === "mim") {
        await apagarParaMim(alvo.id);
      } else {
        const ok = await apagarParaTodos(alvo.id);
        if (ok === false) {
          alert("Não foi possível apagar para todos (prazo de 48h expirado ou sem permissão).");
          return;
        }
      }
      invalidarOcultas();
      setAllMessages((prev) => prev.filter((m) => String(m.id) !== String(alvo.id)));
      void recarregarConversas();
    } catch (err) {
      console.error("[chat] erro ao apagar mensagem:", err);
      alert("Não foi possível apagar a mensagem agora.");
    }
  };

  const handleAcaoConversa = async (acao: "limpar" | "apagar", peerId: string) => {
    setMenuConversaAberto(false);
    const textoConfirma =
      acao === "limpar"
        ? "Limpar todas as mensagens desta conversa para você?"
        : "Apagar esta conversa da sua lista?";
    if (!window.confirm(textoConfirma)) return;
    try {
      if (acao === "limpar") {
        await limparConversa(peerId);
      } else {
        await apagarConversa(peerId);
        setActiveChat(null);
      }
      invalidarOcultas();
      setAllMessages((p: any[]) => p.filter((m) => m.from !== peerId && m.to !== peerId));
      void recarregarConversas();
    } catch (err) {
      console.error("[chat] conversa", err);
      alert("Não foi possível concluir a ação agora.");
    }
  };

  const alternarBloqueioConversa = async () => {
    if (!userId || !activeChat || activeChat === userId || bloqueioBusy) return;
    if (isDemoId(activeChat)) {
      alert("Não aplicável para conversa de demonstração.");
      return;
    }
    const nome = activeChatContact?.name || "este usuário";
    const confirmar = contatoBloqueado
      ? window.confirm(`Desbloquear ${nome}? Vocês poderão trocar mensagens novamente.`)
      : window.confirm(`Bloquear ${nome}? Vocês deixarão de se seguir e não poderão trocar mensagens.`);
    if (!confirmar) return;
    setMenuConversaAberto(false);
    setBloqueioBusy(true);
    try {
      const { data: rpcRes, error: rpcErr } = await supabase.rpc("alternar_bloqueio", {
        p_target_id: activeChat,
      });
      let bloqueado: boolean;
      if (!rpcErr && rpcRes && typeof rpcRes === "object") {
        const r = rpcRes as any;
        if (r.ok === false) throw new Error(r.erro || "Não foi possível completar a ação.");
        bloqueado = !!r.blocked;
      } else if (contatoBloqueado) {
        const { error } = await supabase.from("blocks").delete().eq("blocker_id", userId).eq("blocked_id", activeChat);
        if (error) throw error;
        bloqueado = false;
      } else {
        const { error } = await supabase.from("blocks").insert({ blocker_id: userId, blocked_id: activeChat });
        if (error) throw error;
        bloqueado = true;
      }
      setContatoBloqueado(bloqueado);
      if (bloqueado) {
        setCitando(null);
        setMessageInput("");
        alert("Usuário bloqueado. O envio de mensagens nesta conversa foi desativado.");
      } else {
        alert("Usuário desbloqueado.");
      }
      void recarregarConversas();
    } catch (err: any) {
      console.error("[chat] alternar_bloqueio", err);
      alert("Erro ao bloquear/desbloquear: " + (err?.message || "tente novamente"));
    } finally {
      setBloqueioBusy(false);
    }
  };

  const enviarDenunciaConversa = async () => {
    if (!userId || !activeChat || activeChat === userId || denunciaBusy) return;
    if (isDemoId(activeChat)) {
      alert("Denúncias estão desabilitadas para conversas de demonstração.");
      setDenunciaAberta(false);
      return;
    }
    if (!motivoDenuncia.trim()) {
      alert("Descreva o motivo da denúncia.");
      return;
    }
    setDenunciaBusy(true);
    try {
      await createReport({
        reporterId: userId,
        targetUserId: activeChat,
        reason: "[Chat] " + motivoDenuncia.trim(),
      });
      setDenunciaAberta(false);
      setMotivoDenuncia("");
      alert("Denúncia enviada. Nossa equipe vai analisar.");
    } catch (err) {
      console.error("[chat] createReport", err);
      alert("Erro ao enviar denúncia. Tente novamente.");
    } finally {
      setDenunciaBusy(false);
    }
  };

  const [fontSize, setFontSize] = useState(() =>
    Number(localStorage.getItem("libido_chat_font") || 15)
  );
  const [sendingPhoto, setSendingPhoto] = useState(false);
  const pickOnceRef = useRef(false);
  const [viewOnceUrl, setViewOnceUrl] = useState<string | null>(null);
  const viewOnceMsgId = useRef<string | null>(null);

  const [partnerTyping, setPartnerTyping] = useState(false);
  const typingChannelRef = useRef<ReturnType<typeof createTypingChannel> | null>(null);
  const typingHideRef = useRef<any>(null);
  const lastTypingSentRef = useRef(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastReceivedAt = useRef(0);

  const alvoAplicado = useRef<string | null>(null);
  useEffect(() => {
    const alvo = user ? user.user_id || user.id : null;
    if (!alvo) return;
    if (alvoAplicado.current === alvo) return;
    alvoAplicado.current = alvo;
    setActiveChat(alvo);
  }, [user]);

  const voltarParaLista = () => {
    alvoAplicado.current = null;
    setCitando(null);
    setMenuMsg(null);
    setMenuConversaAberto(false);
    setDenunciaAberta(false);
    setAvatarZoomUrl(null);
    setActiveChat(null);
  };

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollTo({
        top: messagesEndRef.current.scrollHeight,
        behavior,
      });
    }
  };

  useEffect(() => {
    if (!activeChat) return;
    const irParaOFim = () => scrollToBottom("auto");
    irParaOFim();
    const marcas = [120, 400, 900].map((ms) => window.setTimeout(irParaOFim, ms));
    return () => marcas.forEach((id) => window.clearTimeout(id));
  }, [activeChat]);

  const chaveScroll = useRef<string>("");
  const pertoDoFim = useRef<boolean>(true);
  const assinaturaMsgs = useRef<string>("");

  useEffect(() => {
    const el = messagesEndRef.current;
    if (!el) return;
    const aoRolar = () => {
      pertoDoFim.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    };
    el.addEventListener("scroll", aoRolar, { passive: true });
    aoRolar();
    return () => el.removeEventListener("scroll", aoRolar);
  }, [activeChat]);

  useEffect(() => {
    const lista = (allMessages || []) as any[];
    const ultima = lista.length ? String(lista[lista.length - 1]?.id ?? "") : "";
    const chave = (activeChat || "") + "|" + lista.length + "|" + ultima;
    if (chaveScroll.current === chave) return;
    const primeiro = chaveScroll.current === "";
    chaveScroll.current = chave;
    if (primeiro || pertoDoFim.current) {
      scrollToBottom(primeiro ? "auto" : "smooth");
    }
  }, [allMessages, activeChat]);

  useEffect(() => {
    if (!userId) return;
    const unsubscribe = listenAllUserMessages(userId, async (messages) => {
      const assinatura = (messages || [])
        .map((m: any) => String(m.id) + ":" + (m.status || "") + ":" + (m.apagada_para_todos ? 1 : 0))
        .join("|");
      if (assinatura !== assinaturaMsgs.current) {
        assinaturaMsgs.current = assinatura;
        setAllMessages(messages);
      }
      const recebidas = messages.filter((m) => m.to === userId);
      if (recebidas.length > 0) {
        const maxT = Math.max(...recebidas.map((m) => m.createdAt));
        if (lastReceivedAt.current > 0 && maxT > lastReceivedAt.current) playMessageSound();
        lastReceivedAt.current = maxT;
      }
      const uniqueUserIds = new Set<string>();
      messages.forEach((m) => {
        if (m.from !== userId) uniqueUserIds.add(m.from);
        if (m.to !== userId) uniqueUserIds.add(m.to);
      });
      const newUsers = await getUsersByIds(Array.from(uniqueUserIds));
      setUsers(newUsers);
    });
    return () => unsubscribe();
  }, [userId]);

  useEffect(() => {
    if (!userId || !activeChat) {
      setPartnerTyping(false);
      return;
    }
    typingChannelRef.current?.cleanup();
    typingChannelRef.current = createTypingChannel(userId, activeChat, () => {
      setPartnerTyping(true);
      if (typingHideRef.current) clearTimeout(typingHideRef.current);
      typingHideRef.current = setTimeout(() => setPartnerTyping(false), 3000);
    });
    return () => {
      typingChannelRef.current?.cleanup();
      typingChannelRef.current = null;
    };
  }, [userId, activeChat]);

  const [contatoExtra, setContatoExtra] = useState<any>(null);
  useEffect(() => {
    if (!activeChat) {
      setContatoExtra(null);
      return;
    }
    const jaTem = users.some((u) => (u.user_id || u.id) === activeChat);
    if (jaTem) {
      setContatoExtra(null);
      return;
    }
    let vivo = true;
    getUsersByIds([activeChat])
      .then((arr) => {
        if (vivo) setContatoExtra(arr && arr[0] ? arr[0] : null);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [activeChat, users]);

  const otherUsers = (() => {
    const vistos = new Set<string>();
    const base: any[] = [];
    for (const c of conversas) {
      const id = c.peerId;
      if (!id || id === userId || vistos.has(id)) continue;
      vistos.add(id);
      const u = users.find((x) => (x.user_id || x.id) === id);
      base.push(u || { id, user_id: id, name: "Usuário", avatar: "", isOnline: false });
    }
    for (const u of users) {
      const id = u.user_id || u.id;
      if (!id || id === userId || vistos.has(id)) continue;
      vistos.add(id);
      base.push(u);
    }
    return base;
  })();

  useEffect(() => {
    if (!userId) return;
    markMessagesAsDelivered(userId);
    const t = setInterval(() => markMessagesAsDelivered(userId), 30000);
    return () => clearInterval(t);
  }, [userId]);

  const ultimaLeitura = useRef<string>("");
  useEffect(() => {
    if (!userId || !activeChat) return;
    const pendentes = allMessages.filter(
      (m) => m.from === activeChat && m.to === userId && m.status !== "read"
    );
    if (pendentes.length === 0) return;
    const chave =
      userId +
      "|" +
      activeChat +
      "|" +
      pendentes.length +
      "|" +
      (pendentes[0] && pendentes[0].id ? pendentes[0].id : "");
    if (ultimaLeitura.current === chave) return;
    ultimaLeitura.current = chave;
    markMessagesAsRead(userId, activeChat);
  }, [userId, activeChat, allMessages]);

  const contacts: ChatContact[] = otherUsers
    .map((u) => {
      const id = u.user_id || u.id || "";
      const userMsgs = allMessages.filter(
        (m) => (m.from === id && m.to === userId) || (m.to === id && m.from === userId)
      );
      const lastMsg = userMsgs.length > 0 ? userMsgs[userMsgs.length - 1] : null;
      return {
        id,
        name: u.nickname || u.name || "User",
        userNumber: u.userNumber,
        avatar:
          u.photo_url ||
          (u as any)?.photos?.[0] ||
          "https://api.dicebear.com/7.x/avataaars/svg?seed=fallback",
        lastMessage: lastMsg ? previewFor(lastMsg.text, lastMsg.from, userId) : "Iniciar conversa",
        time: lastMsg
          ? new Date(lastMsg.createdAt).toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "",
        unread: userMsgs.filter((m) => m.to === userId && m.status !== "read").length,
        online: isUserOnline(u),
        lastSeen: (u as any)?.last_seen || (u as any)?.updated_at || null,
        lastMessageTime: lastMsg ? lastMsg.createdAt : 0,
        rawUser: u,
      };
    })
    .filter((c) => c.lastMessageTime > 0 || searchQuery.trim() !== "");

  contacts.sort((a, b) => b.lastMessageTime - a.lastMessageTime);

  const filteredContacts = contacts.filter((c) =>
    c.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  let activeChatContact = contacts.find((c) => c.id === activeChat);

  if (!activeChatContact && activeChat) {
    const uFb =
      users.find((u) => (u.user_id || u.id) === activeChat) ||
      contatoExtra ||
      (user && (user.user_id || user.id) === activeChat ? user : null);
    activeChatContact = {
      id: activeChat,
      name: (uFb as any)?.nickname || (uFb as any)?.name || "Usuário",
      userNumber: (uFb as any)?.userNumber,
      avatar:
        (uFb as any)?.photo_url ||
        ((uFb as any)?.photos && (uFb as any).photos[0]) ||
        "https://api.dicebear.com/7.x/avataaars/svg?seed=fallback",
      lastMessage: "Iniciar conversa",
      time: "",
      unread: 0,
      online: isUserOnline(uFb),
      lastSeen: (uFb as any)?.last_seen || (uFb as any)?.updated_at || null,
      lastMessageTime: 0,
      rawUser: uFb,
    };
  }

  if (!activeChatContact && user && activeChat === (user.user_id || user.id)) {
    activeChatContact = {
      id: user.user_id || user.id,
      name: user.nickname || user.name || "User",
      avatar:
        user.photo_url || "https://api.dicebear.com/7.x/avataaars/svg?seed=fallback",
      lastMessage: "",
      time: "",
      unread: 0,
      online: isUserOnline(user),
      lastSeen: (user as any)?.last_seen || (user as any)?.updated_at || null,
      lastMessageTime: Date.now(),
      rawUser: user,
    };
  }

  const activeChatMessages: ChatMessage[] = allMessages
    .filter(
      (m) =>
        (m.from === activeChat && m.to === userId) ||
        (m.to === activeChat && m.from === userId)
    )
    .map((m) => ({
      id: m.id,
      from: m.from,
      to: m.to,
      createdAt: m.createdAt,
      text: m.text,
      time: new Date(m.createdAt).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      }),
      fromMe: m.from === userId,
      viewed: !!(m as any).viewedAt,
      status: (m.status as any) || "sent",
    }));

  const trechoParaCitar = (msg: ChatMessage): string => {
    const corpo = textoSemCitacao(msg.text);
    if (corpo.startsWith("[FOTO1X]")) return "Foto (1x)";
    if (corpo.startsWith("[FOTO]")) return "Foto";
    if (corpo === "[FOTO-REMOVIDA]") return "Foto removida";
    if (corpo === "[FOTO1X-VISTA]") return "Foto visualizada";
    return corpo;
  };

  const responderA = (msg: ChatMessage) => {
    setMenuMsg(null);
    setCitando(msg);
    try { navigator.vibrate?.(15); } catch {}
  };

  // Arrastar para a direita (swipe) ou segurar (long-press) para responder.
  const aoTocarMensagem = (msg: ChatMessage) => ({
    onTouchStart: (e: any) => {
      const t = e.touches[0];
      const ehFoto = textoSemCitacao(msg.text).startsWith("[FOTO]");
      const timer = ehFoto
        ? null
        : setTimeout(() => responderA(msg), 550);
      toqueRef.current = { x: t.clientX, y: t.clientY, id: msg.id, timer };
    },
    onTouchMove: (e: any) => {
      const ini = toqueRef.current;
      if (!ini || ini.id !== msg.id) return;
      const t = e.touches[0];
      const dx = t.clientX - ini.x;
      const dy = Math.abs(t.clientY - ini.y);
      if (dx > 8 && dx > dy) {
        if (ini.timer) { clearTimeout(ini.timer); ini.timer = null; }
        setArrasto({ id: msg.id, dx: Math.min(dx, 72) });
      } else if (dy > 12 && ini.timer) {
        clearTimeout(ini.timer);
        ini.timer = null;
      }
    },
    onTouchEnd: () => {
      const ini = toqueRef.current;
      if (ini?.timer) clearTimeout(ini.timer);
      toqueRef.current = null;
      if (arrasto && arrasto.id === msg.id && arrasto.dx >= 48) responderA(msg);
      setArrasto(null);
    },
    onTouchCancel: () => {
      if (toqueRef.current?.timer) clearTimeout(toqueRef.current.timer);
      toqueRef.current = null;
      setArrasto(null);
    },
  });

  const verificarAcessoEnvio = (): boolean => {
    if (isPremium !== false) return true;
    const _u: any = (currentUser as any) || {};
    if (_u.is_banned === true) {
      alert("Sua conta está suspensa. Fale com o suporte.");
      return false;
    }
    if (_u.is_deleted === true) {
      alert("Sua conta foi excluída. Crie uma nova ou fale com o suporte.");
      return false;
    }
    onShowPremiumModal?.();
    return false;
  };

  const handleSend = async () => {
    if (contatoBloqueado) { alert("Usuário bloqueado. Desbloqueie para enviar mensagens."); return; }
    if (!messageInput.trim() || !activeChat || !userId) return;
    if (!verificarAcessoEnvio()) return;
    const nomeCitado = citando
      ? citando.fromMe
        ? "Você"
        : activeChatContact?.name || "Contato"
      : "";
    const text = citando
      ? montarComCitacao({ nome: nomeCitado, texto: trechoParaCitar(citando) }, messageInput)
      : messageInput;
    setMessageInput("");
    setCitando(null);
    await sendMessage({
      from: userId,
      to: activeChat,
      text,
      createdAt: Date.now(),
    });
  };

  const FONT_SIZES = [13, 15, 17, 19];
  const cycleFont = () => {
    const next = FONT_SIZES[(FONT_SIZES.indexOf(fontSize) + 1) % FONT_SIZES.length];
    setFontSize(next);
    localStorage.setItem("libido_chat_font", String(next));
  };

  const handlePhoto = async (file: File) => {
    if (contatoBloqueado) { alert("Usuário bloqueado. Desbloqueie para enviar mensagens."); return; }
    if (!userId || !activeChat) return;
    if (isDemoId(activeChat)) return;
    if (!verificarAcessoEnvio()) return;
    const once = pickOnceRef.current;
    pickOnceRef.current = false;
    setSendingPhoto(true);
    try {
      const path = `${userId}/chat-${Date.now()}-${file.name}`;
      const { error } = await supabase.storage
        .from("photos")
        .upload(path, file, { contentType: file.type });
      if (error) throw error;
      const { data } = supabase.storage.from("photos").getPublicUrl(path);
      await sendMessage({
        from: userId,
        to: activeChat,
        text: (once ? "[FOTO1X]" : "[FOTO]") + data.publicUrl,
        createdAt: Date.now(),
      });
    } catch (e: any) {
      alert("Falha ao enviar foto: " + (e?.message || e));
    } finally {
      setSendingPhoto(false);
    }
  };

  const handleInputChange = (v: string) => {
    setMessageInput(v);
    const now = Date.now();
    if (v.trim() && now - lastTypingSentRef.current > 1500) {
      lastTypingSentRef.current = now;
      typingChannelRef.current?.notifyTyping();
    }
  };

  const deletePhotoForAll = async (msg: ChatMessage) => {
    if (!confirm("Excluir esta foto para os dois? Ela será apagada do servidor.")) return;
    try {
      const { data, error } = await supabase.rpc("apagar_para_todos", {
        p_message: msg.id,
      });
      if (error) throw error;
      if (data === false) {
        alert("Não foi possível excluir: a mensagem tem mais de 48h ou não é sua.");
        return;
      }
      setAllMessages((prev) => prev.filter((x) => x.id !== msg.id));
    } catch (e) {
      console.error("[chat] apagar_para_todos", e);
      alert("Não foi possível excluir a foto.");
    }
  };

  const openViewOnce = async (msg: ChatMessage) => {
    if (!msg.text || !msg.text.startsWith("[FOTO1X]")) return;

    if (msg.id.startsWith("demo:") || msg.id.startsWith("fallback:")) {
      const demoUrl = msg.text.substring(8);
      if (demoUrl) setViewOnceUrl(demoUrl);
      return;
    }

    try {
      const { data, error } = await supabase.rpc("abrir_foto_unica", {
        p_message: msg.id,
      });
      if (error) throw error;
      const linha = Array.isArray(data) ? data[0] : data;
      if (!linha || linha.ja_aberta || !linha.url) {
        alert("Esta foto é de visualização única e já foi aberta.");
        return;
      }
      viewOnceMsgId.current = msg.id;
      setViewOnceUrl(String(linha.url));
    } catch (e) {
      console.error("[chat] abrir_foto_unica", e);
      alert("Não foi possível abrir a foto.");
    }
  };

  const closeViewOnce = () => {
    const idPendente = viewOnceMsgId.current;
    const urlAtual = viewOnceUrl;
    viewOnceMsgId.current = null;
    setViewOnceUrl(null);
    if (idPendente) {
      supabase
        .rpc("confirmar_midia_consumida", { p_message: idPendente })
        .then(
          () => undefined,
          (e) => console.error("[chat] confirmar_midia_consumida", e)
        );
    }
    if (urlAtual) deleteChatPhotoFile(urlAtual);
  };

  const abrirPerfilContato = () => {
    if (!activeChatContact) return;
    const perfilAlvo = activeChatContact.rawUser || {
      id: activeChatContact.id,
      user_id: activeChatContact.id,
      nickname: activeChatContact.name,
      photo_url: activeChatContact.avatar,
    };
    navigate?.("viewprofile", { user: perfilAlvo });
  };

  if (activeChat && activeChatContact) {
    const statusTexto = partnerTyping
      ? "digitando..."
      : activeChatContact.online
      ? "Online agora"
      : formatarTempoOffline(
          activeChatContact.rawUser || {
            last_seen: activeChatContact.lastSeen,
            is_online: false,
          }
        );

    return (
      <div className="fixed top-0 left-0 w-full h-[100dvh] z-[900] md:static md:w-full md:h-full md:flex-1 md:z-auto flex flex-col bg-[var(--libido-bg)] text-[var(--libido-text)] overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:pt-0 md:pb-0">
        {/* HEADER DA CONVERSA */}
        <div className="flex-none flex items-center gap-3 px-3 py-3 bg-[var(--libido-surface-2)] border-b border-[var(--libido-border)] w-full">
          <button
            type="button"
            aria-label="Voltar para a lista de conversas"
            onClick={voltarParaLista}
            className="flex items-center justify-center w-10 h-10 -ml-1 rounded-full bg-white/5 text-[var(--libido-text)] active:scale-95 transition-transform flex-shrink-0"
          >
            <ArrowLeft size={20} />
          </button>

          {/* Avatar clicavel com zoom estilo WhatsApp */}
          <button
            type="button"
            onClick={() => setAvatarZoomUrl(activeChatContact!.avatar)}
            title="Ampliar foto do contato"
            className="relative flex-shrink-0 rounded-full focus:outline-none active:scale-95 transition-transform"
          >
            <ProtectedImage
              currentUser={currentUser}
              src={activeChatContact.avatar}
              className="w-10 h-10 rounded-full border border-[var(--libido-border)]"
              alt=""
              semMarca
            />
            <div
              className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#12121a] ${
                activeChatContact.online ? "bg-green-500" : "bg-neutral-500"
              }`}
            />
          </button>

          {/* Nome e status clicaveis para abrir perfil */}
          <button
            type="button"
            onClick={() => (modoApp ? setMenuConversaAberto(true) : abrirPerfilContato())}
            className="flex-1 min-w-0 text-left"
          >
            <h3 className="text-sm font-bold text-[var(--libido-text)] truncate">
              {activeChatContact.name}
            </h3>
            <p
              className={`text-[12px] truncate ${
                partnerTyping
                  ? "text-[var(--libido-accent)] font-bold"
                  : activeChatContact.online
                  ? "text-green-400 font-semibold"
                  : "text-[var(--libido-muted)] opacity-70"
              }`}
            >
              {statusTexto}
            </p>
          </button>

          <button
            type="button"
            onClick={cycleFont}
            title="Tamanho da letra"
            className="flex-shrink-0 w-9 h-9 rounded-full border border-[var(--libido-border)] text-[13px] font-bold text-[var(--libido-muted)] hover:text-[var(--libido-text)] flex items-center justify-center"
          >
            Aa
          </button>

          <button
            type="button"
            onClick={() => setMenuConversaAberto(true)}
            title="Opções da conversa"
            aria-label="Opções da conversa"
            className="flex-shrink-0 w-9 h-9 rounded-full border border-[var(--libido-border)] text-[var(--libido-muted)] hover:text-[var(--libido-text)] flex items-center justify-center"
          >
            <MoreVertical size={17} />
          </button>
        </div>

        {contatoBloqueado && (
          <div className="flex-none flex items-center gap-3 px-4 py-2.5 bg-red-500/10 border-b border-red-500/25 text-[12px] text-red-200">
            <Ban size={15} className="shrink-0 text-red-300" />
            <span className="flex-1">Você bloqueou este usuário. O envio de mensagens está desativado.</span>
            <button type="button" onClick={alternarBloqueioConversa} disabled={bloqueioBusy} className="font-bold text-red-100 underline underline-offset-2 disabled:opacity-50">
              Desbloquear
            </button>
          </div>
        )}

        {/* AREA DE MENSAGENS */}
        <div
          ref={messagesEndRef}
          className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-3 py-4 space-y-2"
          style={{
            backgroundImage:
              "radial-gradient(circle at 50% 50%, rgba(255,179,0,0.02) 0%, transparent 70%)",
          }}
        >
          {isDemoId(activeChat) && (
            <div className="bg-orange-500/20 text-orange-400 text-[12px] font-bold text-center py-2 px-4 rounded-xl border border-orange-500/30 mb-4 mt-2">
              <p className="uppercase tracking-widest">Conversa de Demonstração</p>
              <p className="opacity-70 mt-1 font-semibold">
                Respostas automáticas não estão ativas.
              </p>
            </div>
          )}
          <div className="flex items-center justify-center my-3">
            <span className="bg-[#1a1a2e] text-[var(--libido-muted)] opacity-60 text-[12px] font-bold px-3 py-1 rounded-lg">
              Hoje
            </span>
          </div>

          {dedupeMensagens(activeChatMessages).map((msg) => {
            const { citacao, corpo: texto } = parseCitacao(msg.text);
            const dxArrasto = arrasto && arrasto.id === msg.id ? arrasto.dx : 0;
            return (
            <div
              key={msg.id}
              {...aoTocarMensagem(msg)}
              style={dxArrasto ? { transform: `translateX(${dxArrasto}px)` } : undefined}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenuMsg(msg);
              }}
              className={`flex items-end gap-1.5 ${
                msg.fromMe ? "justify-end" : "justify-start"
              } w-full group`}
            >
              {dxArrasto > 12 && (
                <span className="flex items-center justify-center w-7 h-7 rounded-full bg-[var(--libido-accent)] text-black shrink-0">
                  <Reply size={14} />
                </span>
              )}
              {msg.fromMe && (
                <button
                  type="button"
                  onClick={() => setMenuMsg(msg)}
                  title="Apagar mensagem"
                  aria-label="Apagar mensagem"
                  className="p-1.5 rounded-full text-[var(--libido-muted)] opacity-50 hover:opacity-100 hover:text-red-400 hover:bg-white/5 transition-all shrink-0"
                >
                  <Trash2 size={13} />
                </button>
              )}

              <div
                className={`max-w-[78%] min-w-0 px-3 py-2 rounded-3xl relative flex-shrink-0 ${
                  msg.fromMe
                    ? "bg-gradient-to-br from-[#7b2ff7] to-[#f107a3] rounded-br-md"
                    : "bg-[#26262e] rounded-bl-md"
                }`}
              >
                {citacao && (
                  <div className="mb-1.5 rounded-xl bg-black/30 border-l-4 border-[var(--libido-accent)] px-2.5 py-1.5 max-w-full">
                    <p className="text-[11px] font-bold text-[var(--libido-accent)] truncate">
                      {citacao.nome}
                    </p>
                    <p className="text-[12px] text-[var(--libido-text)]/70 truncate">
                      {citacao.texto}
                    </p>
                  </div>
                )}
                {texto === "[FOTO1X]" ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (msg.viewed) {
                        alert("Esta foto é de visualização única e já foi aberta.");
                        return;
                      }
                      openViewOnce(msg);
                    }}
                    className="flex items-center gap-2 text-[13px] font-bold px-3 py-2 rounded-2xl bg-black/30 text-[var(--libido-text)]"
                  >
                    {msg.viewed ? "Foto visualizada" : "Foto (1x)"}
                  </button>
                ) : texto === "[FOTO-REMOVIDA]" ? (
                  <p className="italic text-[var(--libido-muted)] text-[13px] py-1">
                    Foto removida
                  </p>
                ) : texto === "[FOTO1X-VISTA]" ? (
                  <div className="flex items-center gap-2 py-1">
                    <EyeOff size={16} className="text-[var(--libido-muted)] flex-shrink-0" />
                    <p className="italic text-[var(--libido-muted)] text-[13px]">
                      {msg.fromMe ? "Mensagem aberta" : "Foto visualizada"}
                    </p>
                  </div>
                ) : texto.startsWith("[FOTO1X]") ? (
                  msg.fromMe ? (
                    <div className="w-[220px] h-[140px] rounded-xl mb-1 bg-black/30 border border-white/10 flex flex-col items-center justify-center gap-1">
                      <span className="text-[var(--libido-muted)] text-[13px] font-bold">
                        Foto — visualização única
                      </span>
                      <span className="text-[var(--libido-muted)] opacity-50 text-[12px]">
                        1x
                      </span>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        if (msg.viewed) {
                          alert("Esta foto é de visualização única e já foi aberta.");
                          return;
                        }
                        openViewOnce(msg);
                      }}
                      className="w-[220px] h-[140px] rounded-xl mb-1 bg-black/30 border border-white/10 flex flex-col items-center justify-center gap-1 hover:bg-black/40"
                    >
                      <span className="text-[var(--libido-text)] text-[12px] font-bold">
                        Foto
                      </span>
                      <span className="text-[var(--libido-muted)] text-[12px]">
                        toque para ver (1x)
                      </span>
                    </button>
                  )
                ) : texto.startsWith("[FOTO]") ? (
                  <div className="relative">
                    <ProtectedImage
                      currentUser={currentUser}
                      src={texto.substring(6)}
                      className="w-[220px] max-h-[300px] object-cover rounded-xl mb-1"
                      alt="foto"
                      revelarAoSegurar
                    />
                    {msg.fromMe && (
                      <button
                        type="button"
                        onClick={() => deletePhotoForAll(msg)}
                        title="Excluir para os dois"
                        className="absolute z-30 top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center text-[14px] font-bold hover:bg-red-600 transition-colors"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ) : (
                  <p
                    className="text-[var(--libido-text)]/95 leading-relaxed break-words whitespace-pre-wrap"
                    style={{ fontSize: `${fontSize}px` }}
                  >
                    {texto}
                  </p>
                )}

                <div
                  className={`flex items-center gap-1 mt-1 ${
                    msg.fromMe ? "justify-end" : "justify-start"
                  }`}
                >
                  <span className="text-[11px] text-[var(--libido-muted)] opacity-60">
                    {msg.time}
                  </span>
                  {msg.fromMe && <MessageStatus status={msg.status} />}
                </div>
              </div>

              {!msg.fromMe && (
                <button
                  type="button"
                  onClick={() => setMenuMsg(msg)}
                  title="Apagar mensagem"
                  aria-label="Apagar mensagem"
                  className="p-1.5 rounded-full text-[var(--libido-muted)] opacity-50 hover:opacity-100 hover:text-red-400 hover:bg-white/5 transition-all shrink-0"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
            );
          })}

          {midiaAberta && (
            <MidiaUnica messageId={midiaAberta} onFechar={() => setMidiaAberta(null)} />
          )}

          {sendingPhoto && (
            <div className="text-center text-[12px] text-[var(--libido-muted)] opacity-70 font-bold">
              Enviando foto...
            </div>
          )}
        </div>

        {citando && (
          <div className="flex-none flex items-center gap-2 px-3 py-2 bg-[var(--libido-surface-2)] border-t border-[var(--libido-border)]">
            <div className="flex-1 min-w-0 rounded-xl bg-black/30 border-l-4 border-[var(--libido-accent)] px-3 py-1.5">
              <p className="text-[11px] font-bold text-[var(--libido-accent)] truncate">
                {citando.fromMe ? "Você" : activeChatContact.name}
              </p>
              <p className="text-[12px] text-[var(--libido-muted)] truncate">
                {trechoParaCitar(citando)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCitando(null)}
              aria-label="Cancelar resposta citada"
              className="w-8 h-8 flex items-center justify-center rounded-full text-[var(--libido-muted)] hover:text-[var(--libido-text)] shrink-0"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* CAMPO DE ENVIO */}
        <div className="flex-none flex items-center gap-2 px-2 py-2 bg-[var(--libido-bg)] border-t border-[var(--libido-border)] w-full">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handlePhoto(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={contatoBloqueado}
            onClick={() => fileRef.current?.click()}
            title="Enviar foto"
            className="w-10 h-10 flex items-center justify-center flex-shrink-0 text-[var(--libido-muted)] hover:text-[var(--libido-text)] disabled:opacity-40"
          >
            <Camera size={20} />
          </button>
          <button
            type="button"
            disabled={contatoBloqueado}
            onClick={() => {
              pickOnceRef.current = true;
              fileRef.current?.click();
            }}
            title="Foto de visualização única (1x)"
            className="w-10 h-10 flex flex-col items-center justify-center flex-shrink-0 text-[var(--libido-muted)] hover:text-[var(--libido-text)] disabled:opacity-40"
          >
            <Eye size={16} />
            <span className="text-[7px] font-black leading-none mt-0.5">1x</span>
          </button>
          <div className="flex-1 flex items-center bg-[var(--libido-surface-2)] border border-[var(--libido-border)] rounded-3xl px-4 py-2.5 gap-2 min-w-0">
            <input
              type="text"
              disabled={contatoBloqueado}
              value={messageInput}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              placeholder={contatoBloqueado ? "Usuário bloqueado" : "Mensagem"}
              className="flex-1 bg-transparent text-[16px] text-[var(--libido-text)] focus:outline-none placeholder:text-[var(--libido-text)]/20 min-w-0"
            />
          </div>
          <button
            type="button"
            disabled={contatoBloqueado}
            aria-label="Enviar mensagem"
            onClick={handleSend}
            className="w-11 h-11 bg-[var(--libido-accent)] rounded-full flex items-center justify-center flex-shrink-0 text-black hover:opacity-90 shadow-lg disabled:opacity-40"
          >
            <Send size={16} />
          </button>
        </div>

        {/* MODAL APAGAR MENSAGEM */}
        {menuMsg && (
          <div
            className="fixed inset-0 z-[950] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={() => setMenuMsg(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-neutral-950 border border-white/10 rounded-3xl p-5 text-white shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-1 h-8 rounded-full bg-red-500 shrink-0" />
                  <div>
                    <p className="text-[15px] font-bold leading-tight">Apagar mensagem</p>
                    <p className="text-[11px] text-neutral-400">Escolha o alcance da exclusão</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuMsg(null)}
                  className="text-neutral-400 hover:text-white text-[18px] leading-none px-1"
                >
                  ×
                </button>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => responderA(menuMsg)}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-[var(--libido-accent)]/15 hover:bg-[var(--libido-accent)]/25 border border-[var(--libido-accent)]/40 text-left transition-all"
                >
                  <Reply size={16} className="text-[var(--libido-accent)] shrink-0" />
                  <span>
                    <span className="block text-[13px] font-semibold">Responder</span>
                    <span className="block text-[11px] text-neutral-400">
                      Citar esta mensagem na resposta
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmarApagarMsg("mim")}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-left transition-all"
                >
                  <span className="w-1 h-6 rounded-full bg-neutral-400 shrink-0" />
                  <span>
                    <span className="block text-[13px] font-semibold">Apagar para mim</span>
                    <span className="block text-[11px] text-neutral-400">
                      Some apenas da sua visualização
                    </span>
                  </span>
                </button>
                {podeApagarParaTodos(menuMsg, userId) && (
                  <button
                    type="button"
                    onClick={() => handleConfirmarApagarMsg("todos")}
                    className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-left transition-all"
                  >
                    <span className="w-1 h-6 rounded-full bg-red-500 shrink-0" />
                    <span>
                      <span className="block text-[13px] font-semibold text-red-300">
                        Apagar para todos
                      </span>
                      <span className="block text-[11px] text-red-400/70">
                        Remove para os dois participantes
                      </span>
                    </span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMenuMsg(null)}
                className="w-full py-2.5 text-[12px] font-semibold text-neutral-400 hover:text-white rounded-2xl hover:bg-white/5 transition-all"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* MODAL OPCOES DA CONVERSA */}
        {menuConversaAberto && (
          <div
            className="fixed inset-0 z-[950] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={() => setMenuConversaAberto(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-neutral-950 border border-white/10 rounded-3xl p-5 text-white shadow-2xl space-y-2.5"
            >
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <p className="text-sm font-bold">{activeChatContact.name}</p>
                <button
                  type="button"
                  onClick={() => setMenuConversaAberto(false)}
                  className="text-neutral-400 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>
              {!modoApp && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuConversaAberto(false);
                    abrirPerfilContato();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] text-left text-[13px] font-semibold"
                >
                  <UserIcon size={16} className="text-[var(--libido-accent)]" />
                  Ver perfil completo
                </button>
              )}
              <button
                type="button"
                disabled={isDemoId(activeChat)}
                onClick={() => {
                  setMenuConversaAberto(false);
                  setDenunciaAberta(true);
                }}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] text-left text-[13px] font-semibold disabled:opacity-40"
              >
                <Flag size={16} className="text-amber-300" />
                Denunciar usuário
              </button>
              <button
                type="button"
                disabled={bloqueioBusy || isDemoId(activeChat)}
                onClick={alternarBloqueioConversa}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-red-500/10 hover:bg-red-500/20 text-red-200 text-left text-[13px] font-semibold disabled:opacity-40"
              >
                {contatoBloqueado ? <ShieldOff size={16} className="text-red-300" /> : <Ban size={16} className="text-red-300" />}
                {bloqueioBusy ? "Aguarde..." : contatoBloqueado ? "Desbloquear usuário" : "Bloquear usuário"}
              </button>
              <button
                type="button"
                onClick={() => handleAcaoConversa("limpar", activeChat)}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] text-left text-[13px] font-semibold"
              >
                <Trash2 size={16} className="text-neutral-300" />
                Limpar mensagens da conversa
              </button>
              <button
                type="button"
                onClick={() => handleAcaoConversa("apagar", activeChat)}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-red-500/10 hover:bg-red-500/20 text-red-300 text-left text-[13px] font-semibold"
              >
                <Trash2 size={16} className="text-red-400" />
                Apagar conversa
              </button>
            </div>
          </div>
        )}

        {/* MODAL DENUNCIAR USUÁRIO */}
        {denunciaAberta && (
          <div
            className="fixed inset-0 z-[950] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={() => !denunciaBusy && setDenunciaAberta(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-neutral-950 border border-white/10 rounded-3xl p-5 text-white shadow-2xl space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[15px] font-bold">Denunciar {activeChatContact.name}</p>
                  <p className="text-[11px] text-neutral-400 mt-1">A denúncia é sigilosa e será analisada pela equipe.</p>
                </div>
                <button type="button" aria-label="Fechar denúncia" onClick={() => setDenunciaAberta(false)} className="text-neutral-400 hover:text-white">
                  <X size={18} />
                </button>
              </div>
              <textarea
                value={motivoDenuncia}
                onChange={(e) => setMotivoDenuncia(e.target.value)}
                placeholder="Qual o motivo da denúncia?"
                aria-label="Motivo da denúncia"
                maxLength={1000}
                className="w-full bg-white/[0.04] border border-white/10 rounded-2xl px-4 py-3 text-[13px] text-white focus:outline-none focus:border-[var(--libido-accent)] h-28 resize-none"
              />
              <div className="flex gap-3">
                <button type="button" onClick={() => setDenunciaAberta(false)} disabled={denunciaBusy} className="flex-1 py-3 rounded-2xl bg-white/[0.04] border border-white/10 text-[12px] font-bold disabled:opacity-50">
                  Cancelar
                </button>
                <button type="button" onClick={enviarDenunciaConversa} disabled={denunciaBusy || !motivoDenuncia.trim()} className="flex-1 py-3 rounded-2xl bg-red-600 text-[12px] font-bold disabled:opacity-50">
                  {denunciaBusy ? "Enviando..." : "Enviar denúncia"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ZOOM DA FOTO DO CONTATO (ESTILO WHATSAPP) */}
        {avatarZoomUrl && (
          <div
            className="fixed inset-0 z-[960] bg-black/95 backdrop-blur-md flex flex-col items-center justify-center p-5"
            onClick={() => setAvatarZoomUrl(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm flex flex-col items-center gap-4"
            >
              <div className="w-full flex items-center justify-between text-white">
                <span className="text-sm font-bold truncate">{activeChatContact.name}</span>
                <button
                  type="button"
                  onClick={() => setAvatarZoomUrl(null)}
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                  aria-label="Fechar"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="w-full aspect-square rounded-3xl overflow-hidden border border-white/15 bg-black shadow-2xl">
                <ProtectedImage
                  currentUser={currentUser}
                  src={avatarZoomUrl}
                  ajuste="contain"
                  className="w-full h-full object-contain"
                  alt={activeChatContact.name}
                  semMarca
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setAvatarZoomUrl(null);
                  abrirPerfilContato();
                }}
                className="w-full py-3 rounded-2xl bg-[var(--libido-accent)] text-black text-xs font-black uppercase tracking-wider"
              >
                Ver Perfil
              </button>
            </div>
          </div>
        )}

        {/* OVERLAY FOTO DE VISUALIZACAO UNICA (1X) */}
        {viewOnceUrl && (
          <div
            className="fixed inset-0 z-[300] bg-black/95 flex items-center justify-center libido-lightbox"
            onClick={closeViewOnce}
          >
            <ProtectedImage
              currentUser={currentUser}
              src={viewOnceUrl}
              ajuste="contain"
              className="max-w-full max-h-full object-contain"
              alt="foto"
            />
            <div className="absolute top-4 right-4 text-white/80 text-[12px] font-bold px-3 py-1.5 rounded-full bg-white/10">
              Fechar ×
            </div>
          </div>
        )}
      </div>
    );
  }

  // TELA DE LISTA DE CONTATOS
  return (
    <div className="flex-1 flex flex-col w-full h-full min-h-0 bg-[var(--libido-bg)] text-[var(--libido-text)] overflow-hidden">
      <div className="flex-none px-5 pt-5 pb-3 w-full">
        <h1 className="text-xl font-black uppercase tracking-wider italic font-fraunces font-medium">
          Conversas
        </h1>
        <p className="text-[9px] text-[var(--libido-muted)] opacity-50 font-bold uppercase tracking-widest mt-0.5">
          Criptografia Ponta-a-Ponta
        </p>
      </div>
      <div className="flex-none px-4 pb-3 w-full">
        <div className="flex items-center gap-2 bg-[var(--libido-surface-2)] border border-[var(--libido-border)] rounded-2xl px-4 py-2.5">
          <Search
            size={14}
            className="text-[var(--libido-muted)] opacity-50 flex-shrink-0"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar conversas..."
            className="flex-1 bg-transparent text-[16px] text-[var(--libido-text)] focus:outline-none placeholder:text-[var(--libido-text)]/20"
          />
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar w-full">
        {filteredContacts.map((contact) => (
          <button
            key={contact.id}
            onClick={() => setActiveChat(contact.id)}
            className="w-full flex items-center gap-3 px-5 py-3.5 hover:bg-white/[0.03] transition-colors border-b border-white/[0.03] text-left"
          >
            <div className="relative flex-shrink-0">
              <ProtectedImage
                currentUser={currentUser}
                src={contact.avatar}
                className="w-12 h-12 rounded-full border border-[var(--libido-border)]"
                alt=""
                semMarca
              />
              <div
                className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-[var(--libido-bg)] ${
                  contact.online ? "bg-green-500" : "bg-neutral-500"
                }`}
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between min-w-0">
                <h3 className="text-[13px] font-bold text-[var(--libido-text)] truncate">
                  {contact.name}
                  {contact.userNumber ? (
                    <span className="text-[12px] text-[var(--libido-muted)] opacity-50 ml-1">
                      #{formatUserNumber(contact.userNumber)}
                    </span>
                  ) : null}
                </h3>
                <span
                  className={`text-[11px] flex-shrink-0 ml-2 ${
                    contact.unread > 0
                      ? "text-[var(--libido-accent)] font-bold"
                      : "text-[var(--libido-muted)] opacity-50"
                  }`}
                >
                  {contact.time}
                </span>
              </div>
              <div className="flex items-center justify-between mt-0.5 min-w-0">
                <p
                  className={`text-[13px] truncate flex-1 mr-2 min-w-0 ${
                    contact.unread > 0
                      ? "text-[var(--libido-text)] font-bold"
                      : "text-[var(--libido-muted)] opacity-60"
                  }`}
                >
                  {contact.lastMessage}
                </p>
                {contact.unread > 0 && (
                  <span className="bg-gradient-to-r from-[var(--libido-accent)] to-[var(--libido-accent-hover)] text-[var(--libido-text)] text-[9px] font-black min-w-[18px] h-[18px] rounded-full flex items-center justify-center px-1 flex-shrink-0">
                    {contact.unread}
                  </span>
                )}
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}