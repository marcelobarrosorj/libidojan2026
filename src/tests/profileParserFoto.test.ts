import { describe, expect, it } from 'vitest';
import { extrairFotoPerfil, sanitizarPerfil } from '../utils/profileParser';

describe('extrairFotoPerfil (Busca Avancada)', () => {
  it('usa photo_url quando presente', () => {
    expect(extrairFotoPerfil({ photo_url: 'https://x.supabase.co/storage/v1/object/public/photos/a.jpg' }))
      .toBe('https://x.supabase.co/storage/v1/object/public/photos/a.jpg');
  });

  it('cai para gallery quando photo_url esta vazio', () => {
    expect(extrairFotoPerfil({ photo_url: '', gallery: ['https://x/g.jpg'] })).toBe('https://x/g.jpg');
  });

  it('aceita photos como string JSON', () => {
    expect(extrairFotoPerfil({ photo_url: null, photos: '["https://x/p.jpg"]' })).toBe('https://x/p.jpg');
  });

  it('aceita photos como lista de objetos', () => {
    expect(extrairFotoPerfil({ photos: [{ url: 'https://x/o.jpg' }] })).toBe('https://x/o.jpg');
  });

  it('pula item vazio no inicio da galeria', () => {
    expect(extrairFotoPerfil({ photos: ['', 'https://x/2.jpg'] })).toBe('https://x/2.jpg');
  });

  it('foto real ganha de placeholder do cadastro', () => {
    expect(extrairFotoPerfil({
      photo_url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=x',
      photos: ['https://x/real.jpg'],
    })).toBe('https://x/real.jpg');
  });

  it('monta URL publica a partir de caminho relativo do bucket', () => {
    expect(extrairFotoPerfil({ photo_url: 'user123/foto.jpg' }))
      .toMatch(/\/storage\/v1\/object\/public\/photos\/user123\/foto\.jpg$/);
  });

  it('remove espacos ao redor da URL', () => {
    expect(extrairFotoPerfil({ photo_url: '  https://x/e.jpg  ' })).toBe('https://x/e.jpg');
  });

  it('sem foto nenhuma retorna null', () => {
    expect(extrairFotoPerfil({ photo_url: '', photos: [], gallery: null })).toBeNull();
    expect(extrairFotoPerfil(null)).toBeNull();
  });

  it('sanitizarPerfil expoe a foto resolvida', () => {
    const perfil = sanitizarPerfil({ nickname: 'Teste', photo_url: '', gallery: ['https://x/g.jpg'] });
    expect(perfil.foto).toBe('https://x/g.jpg');
  });
});
