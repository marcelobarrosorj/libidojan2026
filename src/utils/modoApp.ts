export function modoAppAtivo(): boolean {
  try {
    const p = new URLSearchParams(window.location.search);
    if (p.get('app') === '1') localStorage.setItem('libido_modo_app', '1');
    if (document.referrer.startsWith('android-app://')) localStorage.setItem('libido_modo_app', '1');
    return localStorage.getItem('libido_modo_app') === '1';
  } catch { return false; }
}
