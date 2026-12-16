// "Foto" dos benefícios no dia do desligamento: o que a pessoa tinha (planos com nº do beneficiário, dependentes e
// valores, seguro, VR/VT, auxílios), guardada em "configuracao" como "beneficiosFoto:<id>".
// A pessoa sai de tudo no sistema, mas a ficha dela de desligado continua mostrando isso.
import { eq, sql } from "drizzle-orm";
import { colaboradores, empresas } from "../drizzle/schema";
import { getDb } from "./db";
import type { PlanoDoColaborador } from "./planosColaborador";

const P = "beneficiosFoto:";
export type FotoBeneficios = {
  em: string;
  saude: PlanoDoColaborador | null;
  odonto: PlanoDoColaborador | null;
  seguro: { valor: number | null; origem?: "cadastro" | "historico" | "empresa" } | null;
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

/** Valor do seguro de vida que a pessoa tinha antes de sair: primeiro o cadastro guardado no Histórico
 *  (foto tirada antes do desligamento), senão o valor padrão do seguro da empresa dela. */
export async function seguroDeAntes(id: number, jaSeiQueTinha = false): Promise<{ tinha: boolean; valor: number | null; origem: "historico" | "empresa" | null }> {
  const db = await getDb();
  if (!db) return { tinha: false, valor: null, origem: null };
  // Só as entradas do Histórico que mexeram nesta pessoa (o filtro @> usa o índice e evita abrir o histórico todo)
  const filtro = JSON.stringify([{ nome: "colaboradores", ids: [id] }]);
  const hist = (await db.execute(sql`
    SELECT r->>'temSeguroVida' AS tem, r->>'valorSeguroVida' AS valor
    FROM (SELECT "id", "dados" FROM "juliaHistorico" WHERE "dados" @> ${filtro}::jsonb ORDER BY "id" DESC LIMIT 50) h,
      jsonb_array_elements(h."dados") f, jsonb_array_elements(f->'antes') r
    WHERE f->>'nome' = 'colaboradores' AND r->>'id' = ${String(id)} AND r->>'temSeguroVida' = 'true'
    ORDER BY (NULLIF(r->>'valorSeguroVida', '') IS NOT NULL) DESC, h."id" DESC LIMIT 1`).catch(() => [])) as unknown as { tem: string; valor: string | null }[];
  // Também conta o lembrete do desligamento ("tinha: ...; seguro de vida")
  const lembrete = (await db.execute(sql`SELECT 1 AS ok FROM "juliaHistorico" WHERE "tipo" = 'desligamento' AND "desfeito" = false
    AND "dados" @> ${filtro}::jsonb AND "descricao" ILIKE '%seguro de vida%' LIMIT 1`).catch(() => [])) as unknown as unknown[];
  const tinha = jaSeiQueTinha || hist.length > 0 || lembrete.length > 0;
  const v = num(hist[0]?.valor);
  if (v) return { tinha, valor: v, origem: "historico" };
  const [e] = await db.select({ valor: empresas.valorSeguroVida }).from(colaboradores)
    .leftJoin(empresas, eq(colaboradores.empresaId, empresas.id)).where(eq(colaboradores.id, id)).catch(() => []);
  const ve = num(e?.valor);
  return { tinha, valor: tinha ? ve : null, origem: tinha && ve ? "empresa" : null };
}

/** Completa o seguro de uma foto sem valor (desligados antes da foto guardar o valor) e grava. */
export async function completarSeguroDaFoto(id: number, foto: FotoBeneficios | null, tinhaSeguro = false): Promise<FotoBeneficios | null> {
  if (foto?.seguro?.valor) return foto;
  const antes = await seguroDeAntes(id, tinhaSeguro || !!foto?.seguro);
  if (!antes.tinha) return foto;
  if (!antes.valor) return foto ? { ...foto, seguro: foto.seguro ?? { valor: null } } : foto;
  const base: FotoBeneficios = foto ?? { em: new Date().toISOString(), saude: null, odonto: null, seguro: null, vr: null, vt: null, auxilioVeiculo: null, auxilioCelular: null, notebook: null, creche: [] };
  const nova: FotoBeneficios = { ...base, seguro: { valor: antes.valor, origem: antes.origem ?? undefined } };
  const db = await getDb();
  if (db) await db.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${P + id}, ${JSON.stringify(nova)}, now(), ${"correção do seguro"})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`).catch(() => {});
  return nova;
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
    seguro: c?.seguro ? { valor: num(c.valorSeguro), origem: "cadastro" } : null,
    vr: num(b.vr), vt: num(b.vt),
    auxilioVeiculo: num(b.folha.auxilioVeiculo), auxilioCelular: num(b.folha.auxilioCelular),
    notebook: b.notebook ? num(b.notebook.valor) : null,
    creche: b.creche.map((x) => ({ filho: x.filho, valor: x.valor })),
  };
  // Tinha seguro mas o cadastro não tinha o valor: guarda o valor padrão da empresa
  if (nova.seguro && !nova.seguro.valor) {
    const antes = await seguroDeAntes(id, true).catch(() => null);
    if (antes?.valor) nova.seguro = { valor: antes.valor, origem: antes.origem ?? undefined };
  }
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
