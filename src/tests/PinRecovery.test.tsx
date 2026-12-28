import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock('../services/supabase', () => ({
  supabase: {
    auth: { getSession: mocks.getSession, signInWithPassword: mocks.signInWithPassword },
    rpc: mocks.rpc,
  },
}));

import { PinRecovery } from '../components/PinRecovery';
import { PinScreen } from '../components/PinScreen';

const sessao = { data: { session: { user: { id: 'user-1', email: 'conta@exemplo.com' } } } };

async function reautenticar() {
  fireEvent.change(screen.getByPlaceholderText('Seu e-mail'), { target: { value: 'conta@exemplo.com' } });
  fireEvent.change(screen.getByPlaceholderText('Sua senha'), { target: { value: 'senha-teste' } });
  fireEvent.click(screen.getByRole('button', { name: /confirmar identidade/i }));
  await screen.findByPlaceholderText('Novo PIN');
}

describe('recuperacao de PIN', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue(sessao);
    mocks.signInWithPassword.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
  });

  it('reauth da mesma conta avanca, salva, confirma o novo PIN e desbloqueia', async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: { ok: true }, error: null })
      .mockResolvedValueOnce({ data: { ok: true }, error: null });
    const onDone = vi.fn();
    render(<PinRecovery userId="user-1" onDone={onDone} onCancel={vi.fn()} />);
    await reautenticar();
    expect((screen.getByPlaceholderText('Novo PIN') as HTMLInputElement).type).toBe('password');
    expect((screen.getByPlaceholderText('Repita o PIN') as HTMLInputElement).type).toBe('password');
    fireEvent.change(screen.getByPlaceholderText('Novo PIN'), { target: { value: '1357' } });
    fireEvent.change(screen.getByPlaceholderText('Repita o PIN'), { target: { value: '1357' } });
    fireEvent.click(screen.getByRole('button', { name: /salvar novo pin/i }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(mocks.rpc).toHaveBeenNthCalledWith(1, 'definir_pin', { p_pin: '1357' });
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'verificar_pin', { p_pin: '1357' });
  });

  it('e-mail de outra conta nao reautentica nem avanca', async () => {
    render(<PinRecovery userId="user-1" onDone={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('Seu e-mail'), { target: { value: 'outra@exemplo.com' } });
    fireEvent.change(screen.getByPlaceholderText('Sua senha'), { target: { value: 'senha-teste' } });
    fireEvent.click(screen.getByRole('button', { name: /confirmar identidade/i }));
    await screen.findByText(/e-mail da conta que esta bloqueada/i);
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText('Novo PIN')).toBeNull();
  });

  it('definir_pin ok=false nao desbloqueia', async () => {
    mocks.rpc.mockResolvedValue({ data: { ok: false, erro: 'falhou' }, error: null });
    const onDone = vi.fn();
    render(<PinRecovery userId="user-1" onDone={onDone} onCancel={vi.fn()} />);
    await reautenticar();
    fireEvent.change(screen.getByPlaceholderText('Novo PIN'), { target: { value: '1357' } });
    fireEvent.change(screen.getByPlaceholderText('Repita o PIN'), { target: { value: '1357' } });
    fireEvent.click(screen.getByRole('button', { name: /salvar novo pin/i }));
    await screen.findByText('falhou');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('novo PIN que nao confirma na verificacao nao desbloqueia', async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: { ok: true }, error: null })
      .mockResolvedValueOnce({ data: { ok: false, erro: 'pin incorreto' }, error: null });
    const onDone = vi.fn();
    render(<PinRecovery userId="user-1" onDone={onDone} onCancel={vi.fn()} />);
    await reautenticar();
    fireEvent.change(screen.getByPlaceholderText('Novo PIN'), { target: { value: '1357' } });
    fireEvent.change(screen.getByPlaceholderText('Repita o PIN'), { target: { value: '1357' } });
    fireEvent.click(screen.getByRole('button', { name: /salvar novo pin/i }));
    await screen.findByText(/nao confirmou/i);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('criar PIN com definir_pin ok=false nao chama onSuccess', async () => {
    mocks.rpc.mockResolvedValue({ data: { ok: false, erro: 'nao autenticado' }, error: null });
    const onSuccess = vi.fn();
    render(<PinScreen userId="user-1" mode="create" onSuccess={onSuccess} />);
    const boxes = screen.getAllByLabelText(/do PIN/);
    '1357'.split('').forEach((d, i) => fireEvent.change(boxes[i], { target: { value: d } }));
    await waitFor(() => expect(screen.getByText(/confirme o pin/i)).toBeTruthy());
    const confirmBoxes = screen.getAllByLabelText(/do PIN/);
    '1357'.split('').forEach((d, i) => fireEvent.change(confirmBoxes[i], { target: { value: d } }));
    await screen.findByText(/erro ao salvar pin/i);
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
