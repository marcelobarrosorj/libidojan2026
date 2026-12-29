import { beforeEach, describe, expect, it } from 'vitest';
import { abaPermitidaModoApp, modoAppAtivo } from '../utils/modoApp';

describe('Lib App — modo mensageiro', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('permite somente conversas e conta/configurações', () => {
    expect(abaPermitidaModoApp('chat')).toBe(true);
    expect(abaPermitidaModoApp('settings')).toBe(true);
    for (const aba of ['feed', 'radar', 'search', 'busca', 'groups', 'forum', 'events', 'top', 'profile', 'viewprofile', 'invites', 'admin', 'alertas']) {
      expect(abaPermitidaModoApp(aba), aba).toBe(false);
    }
  });

  it('normaliza deep links comerciais/descoberta para entrada do mensageiro', () => {
    window.history.replaceState(null, '', '/invite/ABC?app=1&promo=X#radar');
    expect(modoAppAtivo()).toBe(true);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/?app=1');

    window.history.replaceState(null, '', '/algum-slug?cadastro=1&ref=parceiro');
    expect(modoAppAtivo()).toBe(true);
    expect(window.location.pathname + window.location.search).toBe('/?app=1');
  });

  it('preserva callback de conta existente sem parâmetros comerciais', () => {
    window.history.replaceState(null, '', '/auth/confirm?app=1&token_hash=abc&promo=X');
    expect(modoAppAtivo()).toBe(true);
    expect(window.location.pathname).toBe('/auth/confirm');
    expect(new URLSearchParams(window.location.search).get('token_hash')).toBe('abc');
    expect(new URLSearchParams(window.location.search).has('promo')).toBe(false);
  });

  it('cadastro explícito na raiz limpa o modo app persistente', () => {
    localStorage.setItem('libido_modo_app', '1');
    window.history.replaceState(null, '', '/?cadastro=1&origem=seo-rio');
    expect(modoAppAtivo()).toBe(false);
    expect(localStorage.getItem('libido_modo_app')).toBeNull();
    // cadastro/origem ficam para o App abrir criar conta.
    expect(window.location.pathname + window.location.search).toBe('/?cadastro=1&origem=seo-rio');
  });

  it('web explícito na raiz limpa o modo app e some da URL', () => {
    localStorage.setItem('libido_modo_app', '1');
    window.history.replaceState(null, '', '/?web=1&ref=parceiro');
    expect(modoAppAtivo()).toBe(false);
    expect(localStorage.getItem('libido_modo_app')).toBeNull();
    expect(window.location.pathname + window.location.search).toBe('/?ref=parceiro');
  });

  it('app=1 vence cadastro/web e continua mensageiro', () => {
    window.history.replaceState(null, '', '/?app=1&cadastro=1');
    expect(modoAppAtivo()).toBe(true);
    expect(window.location.pathname + window.location.search).toBe('/?app=1');

    window.history.replaceState(null, '', '/?web=1&app=1');
    expect(modoAppAtivo()).toBe(true);
    expect(window.location.pathname + window.location.search).toBe('/?app=1');
  });

  it('não ativa nem altera URL fora do modo app', () => {
    window.history.replaceState(null, '', '/invite/ABC?promo=X');
    expect(modoAppAtivo()).toBe(false);
    expect(window.location.pathname + window.location.search).toBe('/invite/ABC?promo=X');
  });
});
