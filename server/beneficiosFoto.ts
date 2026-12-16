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

/** Lê o lembrete do desligamento ("tinha: VR R$ 41,22/dia; VT R$ 11,80/dia; auxílio notebook R$ 150,00 ...")
 *  e devolve os valores, para completar fotos de quem saiu antes de a foto guardar tudo. */
export function valoresDoLembrete(itens: string[]): Partial<Pick<FotoBeneficios, "vr" | "vt" | "notebook" | "auxilioVeiculo" | "auxilioCelular" | "creche">> {
  const v = (t: string) => { const m = /R\$\s*([\d.]+,\d{2})/.exec(t); return m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : null; };
  const out: ReturnType<typeof valoresDoLembrete> = {};
  const creche: { filho: string; valor: number }[] = [];
  for (const it of itens) {
    const x = it.trim();
    if (/^VR\b/i.test(x)) out.vr = v(x);
    else if (/^VT\b/i.test(x)) out.vt = v(x);
    else if (/^aux[ií]lio notebook/i.test(x)) out.notebook = v(x);
    else if (/^aux[ií]lio ve[ií]culo/i.test(x)) out.auxilioVeiculo = v(x);
    else if (/^aux[ií]lio celular/i.test(x)) out.auxilioCelular = v(x);
    else if (/^aux[ií]lio creche de /i.test(x)) { const val = v(x); const filho = x.replace(/^aux[ií]lio creche de /i, "").replace(/\s*R\$.*$/, "").trim(); if (val) creche.push({ filho, valor: val }); }
  }
  if (creche.length) out.creche = creche;
  return out;
}

async function itensDoLembrete(id: number): Promise<string[]> {
  const db = await getDb();
  if (!db) return [];
  const filtro = JSON.stringify([{ nome: "colaboradores", ids: [id] }]);
  const rs = (await db.execute(sql`SELECT "descricao" FROM "juliaHistorico" WHERE "tipo" = 'desligamento' AND "desfeito" = false
    AND "dados" @> ${filtro}::jsonb ORDER BY "id" DESC LIMIT 10`).catch(() => [])) as unknown as { descricao: string }[];
  return Array.from(new Set(rs.flatMap((x) => { const m = /\(tinha: (.*)\):/.exec(x.descricao); return m ? m[1].split("; ") : []; })));
}

/** Completa o seguro de uma foto sem valor (desligados antes da foto guardar o valor) e grava. */
export async function completarSeguroDaFoto(id: number, foto: FotoBeneficios | null, tinhaSeguro = false): Promise<FotoBeneficios | null> {
  // VR, VT e auxílios que faltam na foto: vêm do lembrete do desligamento
  if (foto && [foto.vr, foto.vt, foto.notebook, foto.auxilioVeiculo, foto.auxilioCelular].some((x) => x == null)) {
    const f0 = foto;
    const lemb = valoresDoLembrete(await itensDoLembrete(id));
    const faltava = (Object.keys(lemb) as (keyof typeof lemb)[]).some((k) => k === "creche" ? !f0.creche?.length : f0[k] == null && lemb[k] != null);
    if (faltava) {
      foto = { ...foto, vr: foto.vr ?? lemb.vr ?? null, vt: foto.vt ?? lemb.vt ?? null, notebook: foto.notebook ?? lemb.notebook ?? null,
        auxilioVeiculo: foto.auxilioVeiculo ?? lemb.auxilioVeiculo ?? null, auxilioCelular: foto.auxilioCelular ?? lemb.auxilioCelular ?? null,
        creche: foto.creche?.length ? foto.creche : lemb.creche ?? [] };
      const db = await getDb();
      if (db) await db.execute(sql`UPDATE "configuracao" SET "valor" = ${JSON.stringify(foto)}, "atualizadoEm" = now() WHERE "chave" = ${P + id}`).catch(() => {});
    }
  }
  if (foto?.seguro?.valor) return foto;
  const antes = await seguroDeAntes(id, tinhaSeguro || !!foto?.seguro);
  if (!antes.tinha) return foto;
  if (!antes.valor) return foto ? { ...foto, seguro: foto.seguro ?? { valor: null } } : foto;
  const lemb = foto ? {} : valoresDoLembrete(await itensDoLembrete(id));
  const base: FotoBeneficios = foto ?? { em: new Date().toISOString(), saude: null, odonto: null, seguro: null, vr: lemb.vr ?? null, vt: lemb.vt ?? null,
    auxilioVeiculo: lemb.auxilioVeiculo ?? null, auxilioCelular: lemb.auxilioCelular ?? null, notebook: lemb.notebook ?? null, creche: lemb.creche ?? [] };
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
