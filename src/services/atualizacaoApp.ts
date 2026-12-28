// Sessao aberta (aba/PWA) nao recarrega sozinha apos deploy: o JS velho
// continua rodando e bug ja corrigido em producao "persiste" na tela
// (ex.: chat exibindo 15:48 futuro apos o fix publicado). O SW e
// pass-through (sem cache), entao basta detectar bundle novo e recarregar.
export const extrairBundleAtual = (html: string): string | null => {
  const m = String(html || '').match(/assets\/index-[A-Za-z0-9_-]+\.js/);
  return m ? m[0] : null;
};

export const deveRecarregar = (
  bundleRodando: string | null,
  bundlePublicado: string | null,
  jaTentou: string | null
): boolean =>
  Boolean(bundleRodando && bundlePublicado
    && bundleRodando !== bundlePublicado
    && jaTentou !== bundlePublicado);

const bundleRodando = (): string | null => {
  try {
    const scripts = Array.from(document.querySelectorAll('script[src]'));
    for (const s of scripts) {
      const b = extrairBundleAtual(s.getAttribute('src') || '');
      if (b) return b;
    }
  } catch { /* sem DOM */ }
  return null;
};

let vigiaIniciada = false;
export const iniciarVigiaAtualizacao = (): void => {
  if (vigiaIniciada || typeof window === 'undefined') return;
  vigiaIniciada = true;
  const atual = bundleRodando();
  if (!atual) return;
  const conferir = async () => {
    try {
      const r = await fetch('/?_v=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const publicado = extrairBundleAtual(await r.text());
      const jaTentou = sessionStorage.getItem('libido_bundle_reload');
      if (deveRecarregar(atual, publicado, jaTentou)) {
        sessionStorage.setItem('libido_bundle_reload', String(publicado));
        window.location.reload();
      }
    } catch { /* offline: tenta no proximo ciclo */ }
  };
  setInterval(conferir, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void conferir();
  });
};
