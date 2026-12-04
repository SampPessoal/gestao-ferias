// Conferências na hora de lançar: férias que batem com outras da mesma pessoa e atestado repetido.
import { and, eq, ne } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { atestados, historicoFerias } from "../drizzle/schema";
import { getDb } from "./db";

const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? "").slice(0, 10));
const br = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

/** Períodos de férias [saída, retorno) se cruzam? (no dia do retorno a pessoa já trabalha) */
export function sobrepoe(a: { saida: string; retorno: string }, b: { saida: string; retorno: string }) {
  return a.saida < b.retorno && b.saida < a.retorno;
}

export async function conferirFerias(colaboradorId: number, saida: string, retorno: string, ignorarId?: number) {
  const db = await getDb();
  if (!db || !saida || !retorno) return;
  const cond = ignorarId ? and(eq(historicoFerias.colaboradorId, colaboradorId), ne(historicoFerias.id, ignorarId)) : eq(historicoFerias.colaboradorId, colaboradorId);
  const outras = await db.select({ saida: historicoFerias.dataSaida, retorno: historicoFerias.dataRetorno }).from(historicoFerias).where(cond);
  const bate = outras.map((o) => ({ saida: iso(o.saida), retorno: iso(o.retorno) })).find((o) => o.saida && o.retorno && sobrepoe(o, { saida, retorno }));
  if (bate) throw new TRPCError({ code: "BAD_REQUEST", message: `Essas férias batem com outras já lançadas (${br(bate.saida)} a ${br(bate.retorno)}). Confira as datas.` });
}

export async function conferirAtestadoRepetido(colaboradorId: number, inicio: string, fim: string, ignorarId?: number) {
  const db = await getDb();
  if (!db || !inicio || !fim) return;
  const cond = ignorarId ? and(eq(atestados.colaboradorId, colaboradorId), ne(atestados.id, ignorarId)) : eq(atestados.colaboradorId, colaboradorId);
  const outros = await db.select({ ini: atestados.dataInicio, fim: atestados.dataFim }).from(atestados).where(cond);
  if (outros.some((o) => iso(o.ini) === inicio && iso(o.fim) === fim)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Já existe um atestado dessa pessoa de ${br(inicio)} a ${br(fim)}.` });
  }
}

export async function colaboradorDoAtestado(id: number) {
  const db = await getDb();
  if (!db) return null;
  const [r] = await db.select({ c: atestados.colaboradorId, ini: atestados.dataInicio, fim: atestados.dataFim }).from(atestados).where(eq(atestados.id, id));
  return r ? { colaboradorId: r.c, inicio: iso(r.ini), fim: iso(r.fim) } : null;
}
export async function feriasPorId(id: number) {
  const db = await getDb();
  if (!db) return null;
  const [r] = await db.select({ saida: historicoFerias.dataSaida, retorno: historicoFerias.dataRetorno }).from(historicoFerias).where(eq(historicoFerias.id, id));
  return r ? { saida: iso(r.saida), retorno: iso(r.retorno) } : null;
}
