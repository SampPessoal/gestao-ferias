// Atestado de comparecimento: horário (das HH:MM às HH:MM) e local (clínica, hospital…), guardados na tabela
// "configuracao" em "atestadoHoras:<id>" (a tabela de atestados não pode ganhar colunas).
// Aparece na Relação de Atestados, na ficha do colaborador e justifica o ponto daquele dia em "Pontos a corrigir".
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { getDb } from "./db";

const P = "atestadoHoras:";
export type HorasAtestado = { inicio: string; fim: string; local: string | null };
export const horasSchema = z.object({
  inicio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora de início inválida"),
  fim: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Hora de fim inválida"),
  local: z.string().max(150).nullable(),
}).refine((h) => h.fim > h.inicio, { message: "A hora de fim precisa ser depois da hora de início." });

export async function gravarHoras(id: number, h: HorasAtestado | null, por: string | null) {
  const db = await getDb();
  if (!db) return;
  if (!h) { await db.execute(sql`DELETE FROM "configuracao" WHERE "chave" = ${P + id}`); return; }
  const v = JSON.stringify({ inicio: h.inicio, fim: h.fim, local: h.local?.trim() || null });
  await db.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${P + id}, ${v}, now(), ${por})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}

export async function lerHoras(ids: number[]): Promise<Map<number, HorasAtestado>> {
  const out = new Map<number, HorasAtestado>();
  const db = await getDb();
  if (!db || !ids.length) return out;
  const chaves = ids.map((i) => P + i);
  const ls = (await db.execute(sql`SELECT "chave", "valor" FROM "configuracao" WHERE "chave" IN (${sql.join(chaves.map((c) => sql`${c}`), sql`, `)})`)) as unknown as { chave: string; valor: string }[];
  for (const l of ls) { try { out.set(Number(l.chave.slice(P.length)), JSON.parse(l.valor)); } catch { /* ignora */ } }
  return out;
}

/** "das 08:00 às 11:00 · Clínica X" */
export const textoHoras = (h: HorasAtestado) => `das ${h.inicio} às ${h.fim}${h.local ? ` · ${h.local}` : ""}`;

const ROTULO_TIPO: Record<string, string> = { medico: "médico", odontologico: "odontológico", acompanhante: "de acompanhante", outros: "" };

/** Atestados do colaborador que cobrem cada dia do período (para justificar o ponto). */
export async function atestadosPorDia(colaboradorId: number, inicio: string, fim: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const db = await getDb();
  if (!db) return out;
  const rs = (await db.execute(sql`SELECT "id", to_char("dataInicio", 'YYYY-MM-DD') AS ini, to_char("dataFim", 'YYYY-MM-DD') AS fim, "tipo", "tipoAfastamento"
    FROM "atestados" WHERE "colaboradorId" = ${colaboradorId} AND "dataInicio" <= ${fim}::date AND "dataFim" >= ${inicio}::date`)) as unknown as { id: number; ini: string; fim: string; tipo: string; tipoAfastamento: string | null }[];
  const horas = await lerHoras(rs.map((r) => Number(r.id)));
  for (const r of rs) {
    const h = horas.get(Number(r.id));
    const tipo = ROTULO_TIPO[r.tipo] ?? "";
    const texto = r.tipoAfastamento === "comparecimento"
      ? `Atestado de comparecimento${tipo ? ` ${tipo}` : ""}${h ? ` ${textoHoras(h)}` : ""}`
      : `Atestado${tipo ? ` ${tipo}` : ""} (afastamento)`;
    for (let d = r.ini < inicio ? inicio : r.ini; d <= (r.fim > fim ? fim : r.fim); d = new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) out.set(d, texto);
  }
  return out;
}
