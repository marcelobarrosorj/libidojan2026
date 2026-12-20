/**
 * Responder citando (estilo WhatsApp) sem mudar o banco:
 * a citacao vai embutida no inicio do content da mensagem, no formato
 * [[CITA:<tamanhoDoJson>]]<json>{n:nome,t:trecho}<texto da resposta>
 * O tamanho prefixado permite parse seguro mesmo com ] ou quebras no texto.
 */

export interface Citacao {
  nome: string;
  texto: string;
}

const PREFIXO = /^\[\[CITA:(\d+)\]\]/;

export function montarComCitacao(citacao: Citacao, texto: string): string {
  const json = JSON.stringify({ n: citacao.nome, t: citacao.texto.slice(0, 280) });
  return `[[CITA:${json.length}]]${json}${texto}`;
}

export function parseCitacao(bruto: string): { citacao: Citacao | null; corpo: string } {
  if (!bruto) return { citacao: null, corpo: bruto || "" };
  const m = PREFIXO.exec(bruto);
  if (!m) return { citacao: null, corpo: bruto };
  const tamanho = Number(m[1]);
  const inicio = m[0].length;
  try {
    const dados = JSON.parse(bruto.slice(inicio, inicio + tamanho));
    if (dados && typeof dados.t === "string") {
      return {
        citacao: { nome: String(dados.n || ""), texto: dados.t },
        corpo: bruto.slice(inicio + tamanho),
      };
    }
  } catch {
    /* marcador invalido: trata como texto comum */
  }
  return { citacao: null, corpo: bruto };
}

/** Texto limpo para previews (lista de conversas, etc.), sem o marcador. */
export function textoSemCitacao(bruto: string): string {
  return parseCitacao(bruto).corpo;
}
