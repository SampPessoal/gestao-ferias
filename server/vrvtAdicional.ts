// Dias a MAIS de VR/VT num mês (ex.: trabalhou sábado, plantão): guardados na tabela "configuracao"
// (chave vrvtAdicional:<ano>-<mes>), um JSON { [colaboradorId]: { q1, q2, obs } }, sem mexer nas tabelas.
import { sql } from "drizzle-orm";
import { getDb } from "./db";

export type Adicional = { q1: number; q2: number; obs?: string };
const chave = (ano: number, mes: number) => `vrvtAdicional:${ano}-${String(mes).padStart(2, "0")}`;

export async function lerAdicionais(ano: number, mes: number): Promise<Record<number, Adicional>> {
  const d = await getDb();
  if (!d) return {};
  try {
    const r = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${chave(ano, mes)}`)) as unknown as { valor: string }[];
    return r[0]?.valor ? JSON.parse(r[0].valor) : {};
  } catch { return {}; }
}

async function gravar(ano: number, mes: number, dados: Record<number, Adicional>, por: string | null) {
  const d = await getDb();
  if (!d) throw new Error("DB not available");
  const limpo = Object.fromEntries(Object.entries(dados).filter(([, a]) => a.q1 > 0 || a.q2 > 0));
  if (!Object.keys(limpo).length) { await d.execute(sql`DELETE FROM "configuracao" WHERE "chave" = ${chave(ano, mes)}`); return; }
  await d.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${chave(ano, mes)}, ${JSON.stringify(limpo)}, now(), ${por})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}

/** Soma (ou tira) dias a mais de VR e VT para várias pessoas de uma vez. */
export async function adicionarDiasEmLote(input: {
  colaboradorIds: number[]; ano: number; mes: number; dias: number; modo: "adicionar" | "remover"; motivo?: string;
}, por: string | null): Promise<{ alterados: number }> {
  const atual = await lerAdicionais(input.ano, input.mes);
  const motivo = (input.motivo ?? "").trim();
  let alterados = 0;
  for (const id of Array.from(new Set(input.colaboradorIds))) {
    // Guarda só o total; a planilha decide a quinzena (2ª se a pessoa tem dias nela, senão 1ª)
    const a: Adicional = atual[id] ?? { q1: 0, q2: 0 };
    const antes = (a.q1 ?? 0) + (a.q2 ?? 0);
    const depois = input.modo === "adicionar" ? Math.min(20, antes + input.dias) : Math.max(0, antes - input.dias);
    if (depois === antes) continue;
    a.q1 = 0; a.q2 = depois;
    if (motivo) a.obs = `${a.obs ? `${a.obs} | ` : ""}${input.modo === "adicionar" ? "+" : "-"}${input.dias}d ${motivo}`.slice(-400);
    atual[id] = a;
    alterados++;
  }
  await gravar(input.ano, input.mes, atual, por);
  return { alterados };
}
