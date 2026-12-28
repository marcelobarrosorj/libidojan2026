import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { FOTO_ACCEPT, FOTO_MAX_BYTES, validarFoto } from '../utils/fotoUpload';

const foto = (type: string, size = 1024) =>
  new File([new Uint8Array(size)], 'foto', { type });

describe('botão + anexar foto (chat e galeria)', () => {
  it('aceita JPG/PNG/WebP/GIF dentro do limite', () => {
    for (const t of ['image/jpeg', 'image/png', 'image/webp', 'image/gif']) {
      expect(validarFoto(foto(t))).toBeNull();
    }
    expect(FOTO_ACCEPT).not.toContain('svg');
  });

  it('recusa tipo perigoso/estranho, vazio e acima do limite', () => {
    expect(validarFoto(foto('image/svg+xml'))).toMatch(/Formato não aceito/);
    expect(validarFoto(foto('application/pdf'))).toMatch(/Formato não aceito/);
    expect(validarFoto(foto('image/jpeg', 0))).toMatch(/vazia/);
    expect(validarFoto(foto('image/jpeg', FOTO_MAX_BYTES + 1))).toMatch(/muito grande/);
    expect(validarFoto(null)).toMatch(/Nenhuma foto/);
  });

  it('chat e galeria expõem botão + acessível ligado ao seletor', () => {
    const chat = readFileSync('src/components/Chat.tsx', 'utf8');
    const profile = readFileSync('src/components/Profile.tsx', 'utf8');
    expect(chat).toContain('aria-label="Anexar foto"');
    expect(chat).toContain('accept={FOTO_ACCEPT}');
    expect(chat).toContain('validarFoto(file)');
    // envio reaproveita uploadPhoto (sanitiza EXIF/GPS), nao upload cru
    expect(chat).toContain('await uploadPhoto(file, userId)');
    expect(profile).toContain('aria-label="Adicionar foto à galeria"');
    expect(profile).toContain('accept={FOTO_ACCEPT}');
    expect(profile).toContain('validarFoto(file)');
    // bloco + dentro da grade, nao so no cabecalho
    expect(profile).toContain("title=\"Adicionar foto\"");
  });
});
