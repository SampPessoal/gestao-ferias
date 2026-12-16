export const COOKIE_NAME = "app_session_id";
export const ONE_YEAR_MS = 1000 * 60 * 60 * 24 * 365;
export const AXIOS_TIMEOUT_MS = 30_000;
export const UNAUTHED_ERR_MSG = 'Please login (10001)';
export const NOT_ADMIN_ERR_MSG = 'You do not have required permission (10002)';

// ── Auxílio Creche / Babá ───────────────────────────────────────────────────
// Reembolso por filho, pelo piso da categoria:
//   • até 24 meses de idade: até 30% do piso;
//   • de 24 meses e 1 dia até 60 meses (5 anos): até 20% do piso.
// Babá: mesma regra, com comprovação fiscal e a criança aos cuidados de profissional autônoma inscrita
// ou de empregado doméstico registrado (ou em creche/instituição análoga de livre escolha).
export const SALARIO_BASE_CRECHE = 1888.24; // piso padrão da categoria (o RH pode trocar na tela; fica em configuracao "creche.piso")
export const CRECHE_PERC_0_2 = 0.30;
export const CRECHE_PERC_2_5 = 0.20;

export const CRECHE_VALOR_0_2 = Math.round(SALARIO_BASE_CRECHE * CRECHE_PERC_0_2 * 100) / 100; // R$ 566,47
export const CRECHE_VALOR_2_5 = Math.round(SALARIO_BASE_CRECHE * CRECHE_PERC_2_5 * 100) / 100; // R$ 377,65

function somarMeses(d: Date, meses: number): Date {
  const r = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + meses, d.getUTCDate()));
  // 31/01 + 1 mês → último dia de fevereiro
  if (r.getUTCDate() !== d.getUTCDate()) r.setUTCDate(0);
  return r;
}
function paraData(d: string | Date): Date {
  if (d instanceof Date) return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const s = String(d).slice(0, 10);
  const [y, m, dd] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd));
}

/** Faixa do auxílio pela idade da criança: "0-24" (30%), "24-60" (20%) ou "fora" (mais de 60 meses). */
export function faixaCreche(dataNascimento: string | Date, dataRef?: Date): "0-24" | "24-60" | "fora" {
  const nasc = paraData(dataNascimento);
  const ref = paraData(dataRef ?? new Date());
  if (ref.getTime() <= somarMeses(nasc, 24).getTime()) return "0-24";
  if (ref.getTime() <= somarMeses(nasc, 60).getTime()) return "24-60";
  return "fora";
}

/** Valores das duas faixas para um piso. */
export function valoresCreche(piso: number = SALARIO_BASE_CRECHE) {
  return { ate24: Math.round(piso * CRECHE_PERC_0_2 * 100) / 100, ate60: Math.round(piso * CRECHE_PERC_2_5 * 100) / 100 };
}

/** Valor mensal do auxílio creche/babá pela idade da criança (0 = fora da faixa). */
export function calcularValorCreche(dataNascimento: string | Date, dataRef?: Date, piso: number = SALARIO_BASE_CRECHE): number {
  const f = faixaCreche(dataNascimento, dataRef);
  const v = valoresCreche(piso);
  return f === "0-24" ? v.ate24 : f === "24-60" ? v.ate60 : 0;
}

/** Babá fica marcada no começo da observação do registro ("[Babá] ..."). */
export const MARCA_BABA = "[Babá]";
export function modalidadeCreche(observacao: string | null | undefined): "creche" | "baba" {
  return String(observacao ?? "").trim().startsWith(MARCA_BABA) ? "baba" : "creche";
}
export function observacaoComModalidade(observacao: string | null | undefined, modalidade: "creche" | "baba"): string {
  const resto = String(observacao ?? "").replace(MARCA_BABA, "").trim();
  return modalidade === "baba" ? `${MARCA_BABA}${resto ? " " + resto : ""}` : resto;
}
