// Validação compartilhada do botão "+" (chat e galeria).
// Tipos aceitos sem SVG (script embutido em bucket público) e teto de tamanho
// antes de qualquer upload; a sanitização EXIF/GPS segue em services/media.
export const FOTO_TIPOS_ACEITOS = ["image/jpeg", "image/png", "image/webp", "image/gif"];
export const FOTO_ACCEPT = FOTO_TIPOS_ACEITOS.join(",");
export const FOTO_MAX_BYTES = 15 * 1024 * 1024;

export function validarFoto(file: File | null | undefined): string | null {
  if (!file) return "Nenhuma foto selecionada.";
  if (!FOTO_TIPOS_ACEITOS.includes(file.type)) {
    return "Formato não aceito. Envie uma foto JPG, PNG, WebP ou GIF.";
  }
  if (file.size <= 0) return "A foto selecionada está vazia.";
  if (file.size > FOTO_MAX_BYTES) {
    return `Foto muito grande (máximo ${Math.round(FOTO_MAX_BYTES / 1024 / 1024)} MB).`;
  }
  return null;
}
