// Contrato de experiência (CLT): 45 + 45 dias (prorrogável uma vez) ou 1 ano.
// Passou do fim sem desligar → vira contrato por prazo indeterminado.

export type FaseExperiencia = {
  fase: "1º período" | "2º período" | "1 ano";
  fim: string;          // último dia do período (AAAA-MM-DD)
  falta: number;        // dias até o fim (0 = hoje)
  presumido: boolean;   // true quando o cadastro não diz o tipo de contrato (considerado 45 + 45)
};

const somar = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const entre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);

/** Datas de fim do contrato de experiência (o dia da admissão conta como o 1º dia). */
export function fimExperiencia(admissao: string, contrato?: string | null) {
  if (contrato === "01_ano") {
    const [y, m, d] = admissao.split("-").map(Number);
    const umAno = new Date(Date.UTC(y + 1, m - 1, d)).toISOString().slice(0, 10);
    return { fim1: somar(umAno, -1), fim2: null as string | null };
  }
  return { fim1: somar(admissao, 44), fim2: somar(admissao, 89) as string | null };
}

/**
 * Em que fase da experiência a pessoa está hoje e quanto falta para vencer.
 * null = não está em experiência (estágio, "não se aplica", sem admissão ou já passou do fim).
 */
export function situacaoExperiencia(c: { admissao: string | null; contratoExperiencia?: string | null; vinculo?: string | null }, hoje: string): FaseExperiencia | null {
  if (!c.admissao || c.admissao > hoje) return null;
  if (c.vinculo === "estagio" || c.contratoExperiencia === "nao_se_aplica") return null;
  const presumido = c.contratoExperiencia !== "45_45" && c.contratoExperiencia !== "01_ano";
  const { fim1, fim2 } = fimExperiencia(c.admissao, c.contratoExperiencia);
  if (!fim2) return hoje <= fim1 ? { fase: "1 ano", fim: fim1, falta: entre(hoje, fim1), presumido } : null;
  if (hoje <= fim1) return { fase: "1º período", fim: fim1, falta: entre(hoje, fim1), presumido };
  if (hoje <= fim2) return { fase: "2º período", fim: fim2, falta: entre(hoje, fim2), presumido };
  return null;
}

/** Dias de antecedência do aviso. */
export const AVISO_EXPERIENCIA = { "1º período": 15, "2º período": 15, "1 ano": 30 } as const;

/** Precisa de aviso agora? (dentro da antecedência). */
export function avisarExperiencia(f: FaseExperiencia | null): f is FaseExperiencia {
  return !!f && f.falta <= AVISO_EXPERIENCIA[f.fase];
}

/** O que decidir em cada fase. */
export function decisaoExperiencia(f: FaseExperiencia): string {
  if (f.fase === "1º período") return "prorrogar por mais 45 dias, efetivar ou desligar";
  return "efetivar ou desligar (depois disso vira prazo indeterminado)";
}
