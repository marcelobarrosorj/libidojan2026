import { SUPABASE_PUBLIC_CONFIG } from '../config/supabasePublic';

// A foto do perfil chega em formatos diferentes conforme a origem do
// registro (cadastro, galeria, legado): photo_url/avatar_url/avatar,
// photos/gallery como array, string JSON, lista de objetos {url} ou
// caminho relativo do bucket "photos". A Busca Avancada so lia
// photo_url/avatar e photos[0] como string, entao perfil com foto em
// qualquer outro formato aparecia so com a inicial. Esta funcao alinha
// a busca ao que o resto do app ja aceita (users.ts, radarMapa.ts).
function candidatosFoto(valor: any, saida: string[]): void {
  if (!valor) return;
  if (Array.isArray(valor)) {
    valor.forEach((item) => candidatosFoto(item, saida));
    return;
  }
  if (typeof valor === 'object') {
    candidatosFoto(valor.url || valor.src || valor.photo_url || valor.path, saida);
    return;
  }
  const texto = String(valor).trim();
  if (!texto) return;
  if (texto.startsWith('[') || texto.startsWith('{')) {
    try {
      candidatosFoto(JSON.parse(texto), saida);
      return;
    } catch {
      return;
    }
  }
  saida.push(texto);
}

function normalizarUrlFoto(texto: string): string {
  if (/^https?:\/\//i.test(texto) || texto.startsWith('data:') || texto.startsWith('blob:')) return texto;
  if (texto.startsWith('//')) return `https:${texto}`;
  // Caminho relativo do Storage (ex.: "<user_id>/123-foto.jpg") ou
  // caminho ja com o prefixo do bucket.
  const caminho = texto.replace(/^\/+/, '').replace(/^photos\//, '');
  return `${SUPABASE_PUBLIC_CONFIG.url}/storage/v1/object/public/photos/${caminho}`;
}

function ehPlaceholder(url: string): boolean {
  return url.includes('dicebear.com') || url.includes('photo-1534528741775');
}

export function extrairFotoPerfil(u: any): string | null {
  if (!u) return null;
  const brutos: string[] = [];
  candidatosFoto(u.photo_url, brutos);
  candidatosFoto(u.avatar_url, brutos);
  candidatosFoto(u.avatar, brutos);
  candidatosFoto(u.profile_photo_url, brutos);
  candidatosFoto(u.image_url, brutos);
  candidatosFoto(u.photos, brutos);
  candidatosFoto(u.gallery, brutos);
  candidatosFoto(u.foto, brutos);
  const urls = brutos.map(normalizarUrlFoto);
  // Foto real ganha de placeholder (dicebear/unsplash) gravado no cadastro.
  return urls.find((url) => !ehPlaceholder(url)) || urls[0] || null;
}

export function sanitizarPerfil(u: any) {
  if (!u) return { nome: 'Membro Liberal', bioLimpa: '', isCasal: false, isHomem: false, isMulher: false, orientacao: 'Liberal', statusLabel: 'Membro', foto: null };

  let rawBio = u.bio || u.description || '';
  let isCasal = u.couple_profile === true || u.is_couple === true;
  let cleanBio = '';
  let genderStr = String(u.gender || '').toLowerCase();
  let orientStr = String(u.sexual_orientation || u.orientation || u.preferences || '').toLowerCase();
  let statusStr = String(u.relationship_status || u.type || u.profile_type || '').toLowerCase();

  if (typeof rawBio === 'string' && rawBio.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawBio);
      if (parsed.isCouple === true || parsed.couple === true || parsed.is_couple === true) isCasal = true;
      if (parsed.gender) genderStr = String(parsed.gender).toLowerCase();
      if (parsed.orientation) orientStr = String(parsed.orientation).toLowerCase();
      if (parsed.relationship_status) statusStr = String(parsed.relationship_status).toLowerCase();
      cleanBio = parsed.description || parsed.bio || parsed.about || parsed.text || '';
    } catch (e) {
      cleanBio = rawBio;
    }
  } else if (typeof rawBio === 'object' && rawBio !== null) {
    if (rawBio.isCouple === true || rawBio.couple === true || rawBio.is_couple === true) isCasal = true;
    if (rawBio.gender) genderStr = String(rawBio.gender).toLowerCase();
    if (rawBio.orientation) orientStr = String(rawBio.orientation).toLowerCase();
    cleanBio = rawBio.description || rawBio.bio || rawBio.about || rawBio.text || '';
  } else {
    cleanBio = rawBio;
  }

  const combined = `${statusStr} ${genderStr} ${u.type || ''} ${u.profile_type || ''} ${cleanBio}`.toLowerCase();
  if (combined.includes('casal') || combined.includes('casais') || combined.includes('couple') || combined.includes('casad')) {
    isCasal = true;
  }

  const isHomem = !isCasal && (genderStr.includes('homem') || genderStr.includes('male') || genderStr.includes('solteiro') || statusStr.includes('solteiro'));
  const isMulher = !isCasal && (genderStr.includes('mulher') || genderStr.includes('female') || genderStr.includes('solteira') || statusStr.includes('solteira') || genderStr.includes('feminina'));

  const statusLabel = isCasal ? 'Casal' : (isHomem ? 'Solteiro (Ele)' : (isMulher ? 'Solteira (Ela)' : 'Membro'));

  return {
    ...u,
    nome: u.nickname || u.name || u.username || 'Perfil Liberal',
    bioLimpa: cleanBio || 'Disponível para conexões liberais com sigilo e respeito.',
    isCasal,
    isHomem,
    isMulher,
    orientacao: u.sexual_orientation || u.orientation || 'Liberal',
    statusLabel,
    foto: extrairFotoPerfil(u)
  };
}