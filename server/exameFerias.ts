import { eq, inArray } from "drizzle-orm";
import { colaboradores, examesPeriodicos } from "../drizzle/schema";
import { getDb } from "./db";
import type { ExameAno } from "../shared/examePeriodico";

const iso = (d: unknown): string | null => {
  if (!d) return null;
  const s = d instanceof Date ? d.toISOString() : String(d);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

/** Exames periódicos dos anos pedidos e quem é isento — base da coluna "Exame periódico". */
export async function examesDosAnos(anos: number[]): Promise<{ exames: ExameAno[]; isentos: number[] }> {
  const db = await getDb();
  if (!db || !anos.length) return { exames: [], isentos: [] };
  const vizinhos = Array.from(new Set(anos.flatMap((a) => [a - 1, a, a + 1]))); // exame lançado no "ano" errado mas com data no ano certo
  const [ex, isentos] = await Promise.all([
    db.select({ colaboradorId: examesPeriodicos.colaboradorId, ano: examesPeriodicos.ano, realizou: examesPeriodicos.realizou, dataExame: examesPeriodicos.dataExame })
      .from(examesPeriodicos).where(inArray(examesPeriodicos.ano, vizinhos)),
    db.select({ id: colaboradores.id }).from(colaboradores).where(eq(colaboradores.examePeriodicoIsento, true)),
  ]);
  return {
    exames: ex.map((e) => ({ colaboradorId: e.colaboradorId, ano: e.ano, realizou: e.realizou, dataExame: iso(e.dataExame) })),
    isentos: isentos.map((i) => i.id),
  };
}
