import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  createReport: vi.fn(async () => undefined),
  rpc: vi.fn(async () => ({ data: { ok: true, blocked: true }, error: null })),
  blockRow: null as any,
}));

vi.mock('../services/admin', () => ({ createReport: mocks.createReport }));
vi.mock('../services/chat', () => ({
  listenAllUserMessages: vi.fn(() => () => {}),
  sendMessage: vi.fn(async () => undefined),
  invalidarOcultas: vi.fn(),
  markMessagesAsDelivered: vi.fn(),
  markMessagesAsRead: vi.fn(),
}));
vi.mock('../services/chatModeracao', () => ({
  listarConversas: vi.fn(async () => []),
  apagarParaMim: vi.fn(),
  apagarParaTodos: vi.fn(),
  limparConversa: vi.fn(),
  apagarConversa: vi.fn(),
  podeApagarParaTodos: vi.fn(() => false),
}));
vi.mock('../services/users', () => ({
  getUsersByIds: vi.fn(async () => [
    { id: 'alvo-1', user_id: 'alvo-1', nickname: 'Contato Teste', photo_url: '', is_online: true },
  ]),
}));
vi.mock('../services/sounds', () => ({ playMessageSound: vi.fn() }));
vi.mock('../components/MidiaUnica', () => ({ default: () => null }));
vi.mock('../services/supabase', () => ({
  supabase: {
    rpc: mocks.rpc,
    channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn(), send: vi.fn() })),
    removeChannel: vi.fn(),
    storage: { from: vi.fn() },
    from: vi.fn(() => {
      const chain: any = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        maybeSingle: vi.fn(async () => ({ data: mocks.blockRow, error: null })),
        delete: vi.fn(() => chain),
        insert: vi.fn(async () => ({ error: null })),
      };
      return chain;
    }),
  },
}));

import { Chat } from '../components/Chat';

const alvo: any = { id: 'alvo-1', user_id: 'alvo-1', nickname: 'Contato Teste', photo_url: '', is_online: true };

describe('Chat — bloquear e denunciar na conversa (Lib App)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.blockRow = null;
    mocks.rpc.mockResolvedValue({ data: { ok: true, blocked: true }, error: null });
    localStorage.clear();
    window.history.replaceState(null, '', '/?app=1');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    Element.prototype.scrollTo = vi.fn() as any;
  });

  it('denuncia pelo menu da conversa reutilizando createReport', async () => {
    render(<Chat userId="eu-1" user={alvo} currentUser={{ id: 'eu-1' } as any} isPremium />);
    fireEvent.click(await screen.findByLabelText('Opções da conversa'));
    // No modo app não há atalho para perfil público (superfície só mensagens).
    expect(screen.queryByText('Ver perfil completo')).toBeNull();
    fireEvent.click(screen.getByText('Denunciar usuário'));
    fireEvent.change(screen.getByLabelText('Motivo da denúncia'), { target: { value: 'Assédio nas mensagens' } });
    fireEvent.click(screen.getByText('Enviar denúncia'));
    await waitFor(() => expect(mocks.createReport).toHaveBeenCalledWith({
      reporterId: 'eu-1',
      targetUserId: 'alvo-1',
      reason: '[Chat] Assédio nas mensagens',
    }));
    await waitFor(() => expect(screen.queryByLabelText('Motivo da denúncia')).toBeNull());
  });

  it('bloqueia pelo menu via alternar_bloqueio e desativa o envio', async () => {
    render(<Chat userId="eu-1" user={alvo} currentUser={{ id: 'eu-1' } as any} isPremium />);
    fireEvent.click(await screen.findByLabelText('Opções da conversa'));
    fireEvent.click(screen.getByText('Bloquear usuário'));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('alternar_bloqueio', { p_target_id: 'alvo-1' }));
    expect(await screen.findByText(/Você bloqueou este usuário/)).toBeTruthy();
    expect((screen.getByPlaceholderText('Usuário bloqueado') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Enviar mensagem') as HTMLButtonElement).disabled).toBe(true);
  });

  it('conversa já bloqueada abre com envio desativado e opção de desbloquear', async () => {
    mocks.blockRow = { id: 'block-1' };
    render(<Chat userId="eu-1" user={alvo} currentUser={{ id: 'eu-1' } as any} isPremium />);
    expect(await screen.findByText(/Você bloqueou este usuário/)).toBeTruthy();
    expect(screen.getByText('Desbloquear')).toBeTruthy();
    expect((screen.getByPlaceholderText('Usuário bloqueado') as HTMLInputElement).disabled).toBe(true);
  });
});
