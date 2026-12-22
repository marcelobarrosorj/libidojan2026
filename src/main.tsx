import './services/antiPrint';
import './services/semPausa';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './services/locationTracker';
import './services/alertasSonoros';
import './services/push';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// NOCOPY-JS: bloqueia o menu de salvar foto e o arrasto de imagens
document.addEventListener('contextmenu', (e) => {
  const alvo = e.target as HTMLElement;
  if (alvo && alvo.tagName === 'IMG') e.preventDefault();
});
document.addEventListener('dragstart', (e) => {
  const alvo = e.target as HTMLElement;
  if (alvo && alvo.tagName === 'IMG') e.preventDefault();
});

// CONVITE-AUTO: captura o codigo do link /invite/CODIGO e resgata sozinho apos entrar/cadastrar
(async () => {
  try {
    const mPath = window.location.pathname.match(/\/invite\/([A-Za-z0-9\-_]+)/);
    const mHash = window.location.hash.match(/invite\/([A-Za-z0-9\-_]+)/);
    const q = new URLSearchParams(window.location.search);
    const code = (mPath && mPath[1]) || (mHash && mHash[1]) || q.get('convite') || q.get('invite');
    if (code) localStorage.setItem('libido_pending_invite', code);
    const pending = localStorage.getItem('libido_pending_invite');
    if (!pending) return;
    const { supabase } = await import('./services/supabase');
    const mod: any = await import('./services/premiumInvites');
    const resgatar: any = mod.resgatarConvitePremium;
    if (typeof resgatar !== 'function') return;
    let resgatado = false;
    const tentar = async () => {
      if (resgatado) return;
      try {
        const sess: any = await supabase.auth.getSession();
        const user = sess?.data?.session?.user;
        if (user) {
          resgatado = true;
          let falhou = false;
          let motivo = '';
          try {
            const r: any = await resgatar(pending, user.id);
            falhou = !!(r && (r.error || r.success === false || r.ok === false));
            motivo = (r && r.error) || 'codigo invalido ou ja usado';
          } catch (e: any) {
            falhou = true;
            motivo = (e && e.message) || 'codigo invalido ou ja usado';
          }
          localStorage.removeItem('libido_pending_invite');
          if (falhou) alert('Nao foi possivel resgatar o convite: ' + motivo);
          else alert('Convite resgatado! Premium ativado com sucesso.');
        }
      } catch (e) { console.error(e); }
    };
    supabase.auth.onAuthStateChange(() => { tentar(); });
    tentar();
        // PIN unlock nao dispara auth change: tenta por ate 2 min
        let n = 0; const iv = setInterval(() => { n++; if (resgatado || n > 24) { clearInterval(iv); return; } tentar(); }, 5000);
  } catch (e) {
    console.error('CONVITE-AUTO:', e);
  }
})();



// AFILIADO-TRACKING: captura links de parceiros (ex: /mais18, ?ref=mais18).
// Slug so e guardado/gravado se for parceiro cadastrado e ativo no servidor;
// slug invalido nao trava o usuario e erro de rede nao apaga a atribuicao.
(async () => {
  try {
    const rotasReservadas = new Set(['', 'login', 'register', 'invite', 'admin', 'parceiros', 'partners', 'radar', 'chat', 'feed', 'profile', 'auth']);
    const seg = window.location.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref') || params.get('afiliado') || params.get('promo') || '';
    const ehCallbackAuth = seg.toLowerCase() === 'auth' || params.has('token_hash') || params.has('code');
    const slugDetectado = ehCallbackAuth ? '' : (refParam || (!rotasReservadas.has(seg.toLowerCase()) ? seg : '')).toLowerCase();
    const { supabase } = await import('./services/supabase');

    const slugValido = async (slug: string): Promise<boolean | null> => {
      // null = nao deu para validar (rede/servidor); nao descartar por isso.
      try {
        const { data, error } = await supabase.rpc('validar_slug_indicacao', { p_slug: slug });
        if (error) return null;
        return data === true;
      } catch { return null; }
    };

    if (slugDetectado && /^[a-z0-9_\-]{2,40}$/.test(slugDetectado)) {
      if (seg && !rotasReservadas.has(seg.toLowerCase())) {
        window.history.replaceState(null, '', '/');
      }
      const guardado = localStorage.getItem('libido_affiliate_ref');
      if (guardado && guardado !== slugDetectado) {
        // First-touch: mantem o guardado se valido; se invalido (legado),
        // um slug valido novo substitui.
        if ((await slugValido(guardado)) === false && (await slugValido(slugDetectado)) === true) {
          localStorage.setItem('libido_affiliate_ref', slugDetectado);
        }
      } else if (!guardado) {
        // So guarda slug confirmado; se a validacao falhar por rede, guarda
        // e o servidor decide no registro (invalido retorna false, sem travar).
        if ((await slugValido(slugDetectado)) !== false) {
          localStorage.setItem('libido_affiliate_ref', slugDetectado);
        }
      }
    }

    const refPendente = localStorage.getItem('libido_affiliate_ref');
    if (!refPendente) return;

    let concluido = false;
    const vincularAfiliado = async () => {
      if (concluido) return;
      const { data } = await supabase.auth.getSession();
      const uid = data?.session?.user?.id;
      if (!uid) return;
      try {
        const { error } = await supabase.rpc('registrar_indicacao', { p_slug: refPendente });
        if (error) return; // preserva pendente para tentar de novo
        // Sem erro: gravado, ja era esse, slug invalido ou ja atribuido a
        // outro parceiro valido. Pendente sai sem travar o usuario.
        concluido = true;
        localStorage.removeItem('libido_affiliate_ref');
      } catch (e) { console.error(e); }
    };
    supabase.auth.onAuthStateChange(() => { void vincularAfiliado(); });
    void vincularAfiliado();
  } catch (e) { console.error(e); }
})();
