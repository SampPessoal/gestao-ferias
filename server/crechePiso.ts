// Piso da categoria usado no auxílio creche/babá. O RH troca na tela (Auxílios & Bônus) ou pela Júlia.
import { sql } from "drizzle-orm";
import { SALARIO_BASE_CRECHE } from "../shared/const";
import { getDb } from "./db";
import { gravarConfig } from "./email";

const CHAVE = "creche.piso";

export type PisoCreche = { piso: number; atualizadoEm: string | null; atualizadoPor: string | null };

export async function lerPisoCreche(): Promise<PisoCreche> {
  const db = await getDb();
  if (!db) return { piso: SALARIO_BASE_CRECHE, atualizadoEm: null, atualizadoPor: null };
  const [r] = (await db.execute(sql`SELECT "valor", "atualizadoEm", "atualizadoPor" FROM "configuracao" WHERE "chave" = ${CHAVE}`).catch(() => [])) as unknown as { valor: string; atualizadoEm: Date | string | null; atualizadoPor: string | null }[];
  const n = r ? Number(r.valor) : NaN;
  return {
    piso: Number.isFinite(n) && n > 0 ? n : SALARIO_BASE_CRECHE,
    atualizadoEm: r?.atualizadoEm ? new Date(r.atualizadoEm).toISOString() : null,
    atualizadoPor: r?.atualizadoPor ?? null,
  };
}

export function pisoValido(v: number): boolean {
  return Number.isFinite(v) && v >= 500 && v <= 20000;
}

export async function gravarPisoCreche(piso: number, por: string | null) {
  if (!pisoValido(piso)) throw new Error("Piso inválido (use um valor entre R$ 500 e R$ 20.000).");
  await gravarConfig(CHAVE, (Math.round(piso * 100) / 100).toFixed(2), por);
}
