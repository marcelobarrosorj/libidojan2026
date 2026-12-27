import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../services/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: '12345678-test-user' } } },
      })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    rpc: vi.fn(async () => ({ data: { ok: false }, error: null })),
  },
}));

import { PinScreen } from '../components/PinScreen';

describe('PIN privacy shield accessibility', () => {
  beforeAll(async () => {
    document.body.innerHTML = '<div id="root"></div>';
    await import('../services/antiPrint');
    // carregarIdentidade() resolves asynchronously and marks the user logged in.
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('labels each PIN digit for screen readers', () => {
    render(<PinScreen userId="test-user" mode="verify" onSuccess={vi.fn()} />);
    for (let digit = 1; digit <= 4; digit += 1) {
      expect(screen.getByLabelText(`Dígito ${digit} do PIN`)).toBeTruthy();
    }
  });

  it('does not open the shield for Tab navigation blur, and Escape closes it restoring focus', () => {
    render(<PinScreen userId="test-user" mode="verify" onSuccess={vi.fn()} />);
    const button = screen.getByRole('button', { name: /esqueci meu pin/i });
    button.focus();
    expect(document.activeElement).toBe(button);

    fireEvent.keyDown(button, { key: 'Tab' });
    fireEvent.blur(window);
    expect(document.documentElement.classList.contains('libido-shield-on')).toBe(false);

    const realNow = Date.now;
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + 1001);
    try {
      fireEvent.blur(window);
    } finally {
      vi.mocked(Date.now).mockRestore();
    }
    expect(document.documentElement.classList.contains('libido-shield-on')).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.documentElement.classList.contains('libido-shield-on')).toBe(false);
    expect(document.activeElement).toBe(button);
  });
});
