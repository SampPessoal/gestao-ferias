// "Foto" dos benefícios no dia do desligamento: o que a pessoa tinha (planos com nº do beneficiário, dependentes e
// valores, seguro, VR/VT, auxílios), guardada em "configuracao" como "beneficiosFoto:<id>".
// A pessoa sai de tudo no sistema, mas a ficha dela de desligado continua mostrando isso.
import { eq, sql } from "drizzle-orm";
import { colaboradores } from "../drizzle/schema";
import { getDb } from "./db";
import type { PlanoDoColaborador } from "./planosColaborador";

const P = "beneficiosFoto:";
export type FotoBeneficios = {
  em: string;
  saude: PlanoDoColaborador | null;
  odonto: PlanoDoColaborador | null;
  seguro: { valor: number | null } | null;
  vr: number | null;
  vt: number | null;
  auxilioVeiculo: number | null;
  auxilioCelular: number | null;
  notebook: number | null;
  creche: { filho: string; valor: number }[];
};

const num = (v: unknown) => { const n = Number(String(v ?? "").replace(",", ".")); return isFinite(n) && n > 0 ? n : null; };

export async function lerFoto(id: number): Promise<FotoBeneficios | null> {
  const db = await getDb();
  if (!db) return null;
  const [r] = (await db.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${P + id}`)) as unknown as { valor: string }[];
  if (!r) return null;
  try { return JSON.parse(r.valor) as FotoBeneficios; } catch { return null; }
}

/** Tira a foto antes de tirar a pessoa dos benefícios. Se já existe uma recente (acerto depois do desligamento), completa. */
export async function fotografarBeneficios(id: number, por: string | null) {
  const db = await getDb();
  if (!db) return;
  const { planosDoColaborador } = await import("./planosColaborador");
  const { beneficiosDoColaborador } = await import("./cicloColaborador");
  const [planos, b, [c]] = await Promise.all([
    planosDoColaborador(id).catch(() => ({ saude: null, odonto: null })),
    beneficiosDoColaborador(id, true),
    db.select({ seguro: colaboradores.temSeguroVida, valorSeguro: colaboradores.valorSeguroVida }).from(colaboradores).where(eq(colaboradores.id, id)),
  ]);
  const nova: FotoBeneficios = {
    em: new Date().toISOString(),
    saude: planos.saude, odonto: planos.odonto,
    seguro: c?.seguro ? { valor: num(c.valorSeguro) } : null,
    vr: num(b.vr), vt: num(b.vt),
    auxilioVeiculo: num(b.folha.auxilioVeiculo), auxilioCelular: num(b.folha.auxilioCelular),
    notebook: b.notebook ? num(b.notebook.valor) : null,
    creche: b.creche.map((x) => ({ filho: x.filho, valor: x.valor })),
  };
  const antiga = await lerFoto(id);
  const recente = antiga && Date.now() - Date.parse(antiga.em) < 60 * 86_400_000;
  const foto: FotoBeneficios = recente ? {
    em: antiga.em,
    saude: antiga.saude ?? nova.saude, odonto: antiga.odonto ?? nova.odonto, seguro: antiga.seguro ?? nova.seguro,
    vr: antiga.vr ?? nova.vr, vt: antiga.vt ?? nova.vt, auxilioVeiculo: antiga.auxilioVeiculo ?? nova.auxilioVeiculo,
    auxilioCelular: antiga.auxilioCelular ?? nova.auxilioCelular, notebook: antiga.notebook ?? nova.notebook,
    creche: antiga.creche.length ? antiga.creche : nova.creche,
  } : nova;
  await db.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${P + id}, ${JSON.stringify(foto)}, now(), ${por})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}
