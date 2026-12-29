import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../services/supabase', () => ({
  supabase: {
    rpc: vi.fn(async () => ({ data: { ok: false }, error: null })),
  },
}));

import { PinScreen } from '../components/PinScreen';

describe('PinScreen sair / trocar de conta', () => {
  it('exige confirmacao antes de chamar logout', async () => {
    const onLogout = vi.fn(async () => {});
    render(<PinScreen userId="test-user" mode="verify" onSuccess={vi.fn()} onLogout={onLogout} />);

    fireEvent.click(screen.getByRole('button', { name: /sair \/ trocar de conta/i }));
    expect(onLogout).not.toHaveBeenCalled();
    expect(screen.getByText(/seus dados continuam salvos/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^sair$/i }));
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
  });

  it('cancelar mantem na tela PIN sem logout', () => {
    const onLogout = vi.fn(async () => {});
    render(<PinScreen userId="test-user" mode="create" onSuccess={vi.fn()} onLogout={onLogout} />);

    fireEvent.click(screen.getByRole('button', { name: /sair \/ trocar de conta/i }));
    fireEvent.click(screen.getByRole('button', { name: /cancelar/i }));

    expect(onLogout).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /sair \/ trocar de conta/i })).toBeTruthy();
  });
});
