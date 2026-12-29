import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { usuarioTemFotoValida } from '../services/users';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('../services/supabase', () => ({
  supabase: {
    rpc: mocks.rpc,
    storage: { from: vi.fn(() => ({ remove: mocks.remove })) },
    auth: { getUser: vi.fn(), getSession: vi.fn(async () => ({ data: { session: null } })) },
    channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() })),
    removeChannel: vi.fn(),
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn(async () => ({ data: [], error: null })),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn(async () => ({ data: [], error: null })),
      maybeSingle: vi.fn(async () => ({ data: null, error: null })),
    })),
  },
}));

import { removerFotoUsuarioAdmin } from '../services/admin';
import { AppCore } from '../components/AppCore';

describe('moderação admin de fotos', () => {
  it('perfil pendente não é válido para descoberta, mesmo com URL residual', () => {
    expect(usuarioTemFotoValida({ photo_url: 'https://x/foto.jpg', photo_moderation_pending: true })).toBe(false);
    expect(usuarioTemFotoValida({ photos: [] })).toBe(false);
    expect(usuarioTemFotoValida({ photos: ['https://x/foto.jpg'] })).toBe(true);
  });

  it('chama RPC transacional e apaga objeto do Storage', async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        ok: true,
        target_id: 'u1',
        remaining_photos: 0,
        photo_pending: true,
        photo_url_sha256: 'abc',
        storage_path: 'u1/foto.jpg',
        notice: 'Foto removida por inadequação.',
      },
      error: null,
    });
    mocks.remove.mockResolvedValue({ error: null });

    const resultado = await removerFotoUsuarioAdmin(
      'u1',
      'https://projeto.supabase.co/storage/v1/object/public/photos/u1/foto.jpg',
      'Foto inadequada'
    );

    expect(mocks.rpc).toHaveBeenCalledWith('admin_remover_foto_usuario', {
      p_target_id: 'u1',
      p_photo_url: 'https://projeto.supabase.co/storage/v1/object/public/photos/u1/foto.jpg',
      p_reason: 'Foto inadequada',
    });
    expect(mocks.remove).toHaveBeenCalledWith(['u1/foto.jpg']);
    expect(resultado.photo_pending).toBe(true);
    expect(resultado.storage_removed).toBe(true);
  });

  it('mostra aviso de remoção, ocultação e risco de suspensão/banimento', () => {
    render(
      <AppCore
        userId="u1"
        currentUser={{
          id: 'u1',
          user_id: 'u1',
          nickname: 'Teste',
          followers: 0,
          following: 0,
          isOnline: true,
          location: { x: 0, y: 0 },
          photo_moderation_pending: true,
          photo_moderation_notice:
            'Foto removida por inadequação. Envie outra para reativar seu perfil. A reincidência poderá causar suspensão ou banimento.',
        } as any}
      />
    );
    expect(screen.getByRole('alert').textContent).toContain('Foto removida por inadequação');
    expect(screen.getByRole('alert').textContent).toContain('suspensão ou banimento');
    expect(screen.getByRole('alert').textContent).toContain('conversas existentes continuam');
    expect(screen.getByRole('button', { name: /enviar nova foto/i })).toBeTruthy();
  });

  it('migration protege RPC, auditoria com hash e reativação só com foto nova', () => {
    const sql = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261229184800_moderacao_admin_fotos.sql'),
      'utf8'
    );
    expect(sql).toContain("v_admin_role in ('owner', 'admin')");
    expect(sql).toContain('photo_moderation_pending = v_pending');
    expect(sql).toContain('delete from public.posts');
    expect(sql).toContain("'REMOVE_USER_PHOTO'");
    expect(sql).toContain("'photo_url_sha256', v_hash");
    expect(sql).not.toContain("'photo_url', v_photo");
    expect(sql).toContain('trg_proteger_moderacao_foto');
    expect(sql).toContain('reconhecer_aviso_moderacao_foto');
  });

  it('admin lista pendentes e oferece excluir cada foto', () => {
    const painel = readFileSync(resolve(process.cwd(), 'src/components/AdminPanel.tsx'), 'utf8');
    expect(painel).toContain('getAllUsersAdmin');
    expect(painel).toContain('Moderação de fotos');
    expect(painel).toContain('Excluir foto');
    expect(painel).toContain('FOTO PENDENTE');
  });
});
