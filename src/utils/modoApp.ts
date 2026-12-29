export const ABAS_MODO_APP = ['chat', 'settings'] as const;

export function abaPermitidaModoApp(tab: string): boolean {
  return (ABAS_MODO_APP as readonly string[]).includes(tab);
}

/**
 * Lib App (Play/TWA) é somente mensageiro para membros existentes.
 * Uma vez ativado neste navegador/WebView, qualquer deep link é
 * normalizado para a entrada do mensageiro, exceto o callback de
 * confirmação/recuperação de conta já existente.
 *
 * A única saída é navegação web explícita na raiz (?cadastro=1 ou
 * ?web=1, sem app=1): ela limpa o estado persistente para o cadastro
 * no site não ficar preso ao mensageiro depois de sair/trocar conta.
 * Deep links comerciais (slug, convite etc.) continuam bloqueados,
 * mesmo carregando cadastro=1, e app=1 sempre vence.
 */
export function modoAppAtivo(): boolean {
  try {
    const p = new URLSearchParams(window.location.search);
    const caminho = window.location.pathname.replace(/\/+$/, '') || '/';
    const navegacaoWebExplicita = caminho === '/'
      && p.get('app') !== '1'
      && (p.get('cadastro') === '1' || p.get('web') === '1');
    if (navegacaoWebExplicita) {
      localStorage.removeItem('libido_modo_app');
      if (p.get('web') === '1') {
        // web=1 é só o sinal de saída; cadastro=1 fica para o App
        // abrir a tela de criar conta e limpar os parâmetros.
        p.delete('web');
        const qs = p.toString();
        window.history.replaceState(window.history.state, '', '/' + (qs ? '?' + qs : '') + window.location.hash);
      }
      return false;
    }
    if (p.get('app') === '1') localStorage.setItem('libido_modo_app', '1');
    if (document.referrer.startsWith('android-app://')) localStorage.setItem('libido_modo_app', '1');
    const ativo = localStorage.getItem('libido_modo_app') === '1';
    if (ativo) normalizarUrlModoApp();
    return ativo;
  } catch { return false; }
}

export function normalizarUrlModoApp(): void {
  try {
    const url = new URL(window.location.href);
    const caminho = url.pathname.replace(/\/+$/, '') || '/';
    if (caminho === '/auth/confirm') {
      // Callback de e-mail de conta existente: remove apenas parâmetros
      // comerciais/de aquisição que não fazem parte da confirmação.
      ['cadastro', 'promo', 'convite', 'invite', 'ref', 'afiliado', 'origem'].forEach((k) => url.searchParams.delete(k));
      url.searchParams.set('app', '1');
      const destino = url.pathname + '?' + url.searchParams.toString() + url.hash;
      if (destino !== window.location.pathname + window.location.search + window.location.hash) {
        window.history.replaceState(window.history.state, '', destino);
      }
      return;
    }
    if (caminho !== '/' || window.location.search !== '?app=1' || window.location.hash) {
      window.history.replaceState(window.history.state, '', '/?app=1');
    }
  } catch { /* URL indisponível: allowlist interna continua valendo */ }
}
