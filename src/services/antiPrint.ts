import { supabase } from './supabase';

const ID_ESTILO = 'antiprint-estilo';
const ID_MARCA = 'antiprint-marca';
const ID_SHIELD = 'libido-privacy-shield';
const CLASSE_SHIELD = 'libido-shield-on';

const TILE_W = 300;
const TILE_H = 150;

let ligado = false;
let usuarioLogado = false;
let marca: HTMLDivElement | null = null;
let shield: HTMLDivElement | null = null;
let shieldTimer: number | null = null;
let seletorArquivoAte = 0;
let textoMarca = 'CONTEUDO PROTEGIDO';
let ultimoTabEm = 0;
let elementoFocoAnterior: HTMLElement | null = null;

function escaparXml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function tileSvg(texto: string): string {
  const cx = Math.round(TILE_W / 2);
  const cy = Math.round(TILE_H / 2);
  const svg =
    "<svg xmlns='http://www.w3.org/2000/svg' width='" + TILE_W + "' height='" + TILE_H + "'>" +
    "<text x='" + cx + "' y='" + (cy + 4) + "'" +
    " font-family='Arial, Helvetica, sans-serif' font-size='11' font-weight='700'" +
    " fill='rgba(255,255,255,0.16)' stroke='rgba(0,0,0,0.22)' stroke-width='1.5'" +
    " paint-order='stroke' text-anchor='middle'" +
    " transform='rotate(-28 " + cx + " " + cy + ")'" +
    " textLength='" + (TILE_W - 28) + "' lengthAdjust='spacingAndGlyphs'>" +
    escaparXml(texto) + "</text></svg>";
  return "url(\"data:image/svg+xml;utf8," + encodeURIComponent(svg) + "\")";
}

function garantirEstilo(): void {
  if (document.getElementById(ID_ESTILO)) return;
  const st = document.createElement('style');
  st.id = ID_ESTILO;
  st.textContent =
    '@media print{@page{margin:0}html,body{display:none !important;visibility:hidden !important}}' +
    '#' + ID_MARCA + '{position:fixed;inset:0;z-index:2147483500;pointer-events:none;background-repeat:repeat;display:none}' +
    '#' + ID_SHIELD + '{position:fixed;inset:0;z-index:2147483647;background:#050403;color:#FFF9F1;' +
    'display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:24px;user-select:none}' +
    'html.' + CLASSE_SHIELD + ' #' + ID_SHIELD + '{display:flex !important}' +
    'html.' + CLASSE_SHIELD + ' #root{filter:blur(24px) brightness(0.05) !important;opacity:0 !important}';
  document.head.appendChild(st);
}

function criarMarca(): HTMLDivElement {
  const el = document.createElement('div');
  el.id = ID_MARCA;
  el.setAttribute('aria-hidden', 'true');
  el.style.backgroundImage = tileSvg(textoMarca);
  document.body.appendChild(el);
  return el;
}

function criarShield(): HTMLDivElement {
  const existente = document.getElementById(ID_SHIELD) as HTMLDivElement | null;
  if (existente) return existente;
  const el = document.createElement('div');
  el.id = ID_SHIELD;
  el.tabIndex = -1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Proteção de privacidade ativada');
  el.innerHTML =
    '<div style="font-size:13px;font-weight:900;letter-spacing:0.18em;text-transform:uppercase;color:#D86B3F">Protecao de Privacidade</div>' +
    '<div style="font-size:12px;color:#CDB8A5;max-width:280px;line-height:1.5">Captura de tela e copia de midia nao sao permitidas neste ambiente.</div>' +
    '<div style="font-size:10px;color:#CDB8A5;opacity:0.6;margin-top:8px">Toque na tela para continuar</div>';
  el.addEventListener('click', () => desativarEscudo());
  document.body.appendChild(el);
  return el;
}

function emZonaSegura(): boolean {
  if (!usuarioLogado) return true;
  if (Date.now() < seletorArquivoAte) return true;
  return (
    document.body.classList.contains('payment-active') ||
    document.body.classList.contains('navigating-out')
  );
}

function ativarEscudo(duracaoMs?: number): void {
  if (emZonaSegura()) return;
  if (!document.documentElement.classList.contains(CLASSE_SHIELD)) {
    const ativo = document.activeElement;
    elementoFocoAnterior =
      ativo instanceof HTMLElement && ativo !== document.body && ativo.id !== ID_SHIELD
        ? ativo
        : null;
  }
  document.documentElement.classList.add(CLASSE_SHIELD);
  if (shield && document.hasFocus()) shield.focus({ preventScroll: true });
  if (shieldTimer !== null) {
    window.clearTimeout(shieldTimer);
    shieldTimer = null;
  }
  if (duracaoMs && duracaoMs > 0) {
    shieldTimer = window.setTimeout(() => {
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        desativarEscudo();
      }
    }, duracaoMs);
  }
}

function desativarEscudo(): void {
  if (shieldTimer !== null) {
    window.clearTimeout(shieldTimer);
    shieldTimer = null;
  }
  const estavaAtivo = document.documentElement.classList.contains(CLASSE_SHIELD);
  document.documentElement.classList.remove(CLASSE_SHIELD);
  if (estavaAtivo && elementoFocoAnterior?.isConnected) {
    elementoFocoAnterior.focus({ preventScroll: true });
  }
  elementoFocoAnterior = null;
}

function limparClipboard(): void {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText('Conteudo protegido - Libido App').catch(() => {});
    }
  } catch {}
}

function atualizarMarca(): void {
  if (!marca) return;
  marca.style.display = usuarioLogado ? 'block' : 'none';
  marca.style.backgroundImage = tileSvg(textoMarca);
}

function instalarEventos(): void {
  document.addEventListener('click', (e) => {
    const alvo = e.target as HTMLElement | null;
    if (alvo && (alvo.tagName === 'INPUT' && (alvo as HTMLInputElement).type === 'file')) {
      seletorArquivoAte = Date.now() + 8000;
    }
  }, { capture: true });

  document.addEventListener('contextmenu', (e) => {
    const alvo = e.target as HTMLElement | null;
    const emMidia =
      !!alvo &&
      (alvo.tagName === 'IMG' ||
        alvo.tagName === 'VIDEO' ||
        !!alvo.closest('[data-protegido="1"]') ||
        !!alvo.closest('[data-sensivel="1"]'));
    if (emMidia || usuarioLogado) e.preventDefault();
  }, { capture: true });

  document.addEventListener('dragstart', (e) => {
    const alvo = e.target as HTMLElement | null;
    if (alvo && (alvo.tagName === 'IMG' || alvo.tagName === 'VIDEO')) e.preventDefault();
  }, { capture: true });

  const bloquearAtalho = (e: KeyboardEvent) => {
    if (e.key === 'Tab') {
      // Tab is keyboard navigation inside the page. When it moves past the
      // last focusable element, the browser can report a window blur; that
      // blur must not be treated as leaving the app / privacy loss.
      ultimoTabEm = Date.now();
      return;
    }
    if (e.key === 'Escape' && document.documentElement.classList.contains(CLASSE_SHIELD)) {
      e.preventDefault();
      e.stopPropagation();
      desativarEscudo();
      return;
    }
    const meta = e.ctrlKey || e.metaKey;
    const k = String(e.key || '').toLowerCase();
    const isPrint = e.key === 'PrintScreen' || e.keyCode === 44;
    const isPrintShortcut = meta && (k === 'p' || k === 's');
    const isSnap = meta && e.shiftKey && (k === 's' || k === '3' || k === '4' || k === '5');
    const isDevTools = e.key === 'F12' || (meta && e.shiftKey && (k === 'i' || k === 'j' || k === 'c'));

    if (isPrint || isPrintShortcut || isSnap || isDevTools) {
      e.preventDefault();
      e.stopPropagation();
      ativarEscudo(2500);
      limparClipboard();
    }
  };

  document.addEventListener('keydown', bloquearAtalho, { capture: true });
  document.addEventListener('keyup', (e) => {
    if (e.key === 'PrintScreen' || e.keyCode === 44) {
      ativarEscudo(2500);
      limparClipboard();
    }
  }, { capture: true });

  document.addEventListener('touchstart', (e) => { if (e.touches && e.touches.length >= 3) ativarEscudo(2500); }, { capture: true, passive: true });
  window.addEventListener('beforeprint', () => ativarEscudo(3000));
  window.addEventListener('blur', () => {
    if (Date.now() - ultimoTabEm < 1000) return;
    ativarEscudo();
  });
  window.addEventListener('pagehide', () => ativarEscudo());
  window.addEventListener('focus', () => {
    if (document.visibilityState === 'visible') desativarEscudo();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ativarEscudo();
    else desativarEscudo();
  });
}

async function carregarIdentidade(): Promise<void> {
  try {
    const sessao = await supabase.auth.getSession();
    const usuario = sessao?.data?.session?.user ?? null;
    if (!usuario || !usuario.id) {
      usuarioLogado = false;
      desativarEscudo();
      atualizarMarca();
      return;
    }
    usuarioLogado = true;
    const agora = new Date();
    const p = (n: number): string => (n < 10 ? '0' + n : String(n));
    const carimbo =
      p(agora.getDate()) + '/' + p(agora.getMonth() + 1) + ' ' +
      p(agora.getHours()) + ':' + p(agora.getMinutes());
    textoMarca = ('LIBIDO ' + usuario.id.slice(0, 8) + ' ' + carimbo).toUpperCase();
    atualizarMarca();
  } catch (e) { console.error(e); }
}

export function iniciarAntiPrint(): void {
  if (typeof document === 'undefined' || ligado) return;
  ligado = true;
  garantirEstilo();
  if (!marca) marca = criarMarca();
  if (!shield) shield = criarShield();
  instalarEventos();
  void carregarIdentidade();

  try {
    supabase.auth.onAuthStateChange((_evento, sessao) => {
      usuarioLogado = !!(sessao && sessao.user && sessao.user.id);
      if (!usuarioLogado) desativarEscudo();
      void carregarIdentidade();
    });
  } catch (e) { console.error(e); }
}

export function pararAntiPrint(): void {
  ligado = false;
  desativarEscudo();
  if (marca && marca.parentNode) marca.parentNode.removeChild(marca);
  if (shield && shield.parentNode) shield.parentNode.removeChild(shield);
  marca = null;
  shield = null;
}

export function protegerElemento(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.setAttribute('data-protegido', '1');
  el.setAttribute('oncontextmenu', 'return false');
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciarAntiPrint, { once: true });
  } else {
    iniciarAntiPrint();
  }
}