// Júlia — histórico das alterações confirmadas e "desfazer".
// Antes de cada alteração, guarda uma foto das linhas afetadas; para desfazer, devolve as linhas ao estado
// anterior e apaga só o que a própria alteração criou. Tabela própria ("juliaHistorico"), criada na 1ª vez.
import { desc, inArray, sql } from "drizzle-orm";
import * as S from "../drizzle/schema";
import { getDb } from "./db";

type Escopo = { nome: keyof typeof S; col?: "id" | "colaboradorId"; ids?: number[]; colunas?: string[] };
type Foto = Escopo & { antes: Record<string, unknown>[]; depoisIds?: number[] };
type Item = { id: number; nome?: string; dados?: Record<string, unknown> };

const POR_COLAB: Record<string, (keyof typeof S)[]> = {
  desconto: ["ausenciasVRVT"], atestado: ["atestados"], abono: ["abonos"], exame: ["examesPeriodicos"],
  movNotebook: ["movimentacaoAuxilioNotebook"], movCreche: ["movimentacaoAuxilioCreche"], movSeguro: ["movimentacaoSeguroVida"], movVT: ["movimentacaoValeTransporte"],
  depIncluir: ["dependentes"], cancelarFerias: ["historicoFerias", "cancelamentoFerias"], ferias: ["historicoFerias"],
};
const TABELA_TODA: Record<string, (keyof typeof S)[]> = {
  folga: ["folgas"], folgaEditar: ["folgas"], folgaExcluir: ["folgas"], depExcluir: ["dependentes"],
  planoIncluir: ["planoSaude"], planoExcluir: ["planoSaude"], planoTrocar: ["planoSaude"],
  odontoIncluir: ["planoOdontologico"], odontoExcluir: ["planoOdontologico"], odontoTrocar: ["planoOdontologico"],
  seguroValor: ["empresas", "colaboradores"], movBonus: ["movimentacaoBonusIndicacao"], movBonusPago: ["movimentacaoBonusIndicacao"],
  setorCriar: ["setores"], setorRenomear: ["setores"], feriadoCriar: ["feriados"], feriadoExcluir: ["feriados"], status: ["planoSaude", "planoOdontologico"],
};
const MEXE_NO_COLAB = new Set(["vr", "vt", "editar", "status", "seguroIncluir", "seguroTirar", "cancelarFerias", "ferias", "planejamento"]);

export function escopo(tipo: string, colabIds: number[]): Escopo[] {
  const e: Escopo[] = [];
  if (MEXE_NO_COLAB.has(tipo)) e.push({ nome: "colaboradores", col: "id", ids: colabIds });
  for (const t of POR_COLAB[tipo] ?? []) e.push({ nome: t, col: "colaboradorId", ids: colabIds });
  for (const t of TABELA_TODA[tipo] ?? []) e.push({ nome: t });
  if (tipo === "usuarioAlterar") e.push({ nome: "systemUsers", col: "id", ids: colabIds, colunas: ["id", "role", "ativo"] });
  return e;
}

async function linhas(e: Escopo): Promise<Record<string, unknown>[]> {
  const db = (await getDb())!;
  const t = S[e.nome] as any;
  const sel = e.colunas ? db.select(Object.fromEntries(e.colunas.map((c) => [c, t[c]]))) : db.select();
  const q = sel.from(t);
  try { return (await (e.col && e.ids ? q.where(inArray(t[e.col], e.ids.length ? e.ids : [-1])) : q)) as Record<string, unknown>[]; }
  catch { return []; } // tabela ausente
}

export async function fotografar(esc: Escopo[]): Promise<Foto[]> {
  return Promise.all(esc.map(async (e) => ({ ...e, antes: await linhas(e) })));
}

export class HistoricoAusente extends Error { constructor() { super("TABELA_HISTORICO_AUSENTE"); } }
let tabelaOk = false;
async function garantirTabela() {
  if (tabelaOk) return;
  const db = (await getDb())!;
  const [r] = (await db.execute(sql`SELECT to_regclass('public."juliaHistorico"') IS NOT NULL AS existe`)) as unknown as { existe: boolean }[];
  if (r?.existe) { tabelaOk = true; return; }
  try {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS "juliaHistorico" (
      "id" serial PRIMARY KEY, "criadoEm" timestamptz NOT NULL DEFAULT now(), "usuario" varchar(200), "tipo" varchar(40) NOT NULL,
      "descricao" varchar(500) NOT NULL, "dados" jsonb NOT NULL, "desfeito" boolean NOT NULL DEFAULT false, "desfeitoEm" timestamptz)`);
    tabelaOk = true;
  } catch { throw new HistoricoAusente(); } // sem permissão para criar: precisa da migração 20261130_julia_historico.sql
}

const NOMES: Record<string, string> = {
  vr: "Alterar VR", vt: "Alterar VT", desconto: "Desconto na Planilha VR/VT", folga: "Registrar folga", seguroIncluir: "Incluir no seguro", seguroTirar: "Tirar do seguro",
  editar: "Editar cadastro", status: "Desligar/reativar", cancelarFerias: "Cancelar férias", atestado: "Lançar atestado", abono: "Lançar abono", exame: "Registrar exame",
  planoIncluir: "Incluir no plano de saúde", planoExcluir: "Excluir do plano de saúde", planoTrocar: "Trocar plano de saúde", odontoIncluir: "Incluir no odonto", odontoExcluir: "Excluir do odonto",
  odontoTrocar: "Trocar plano odonto", seguroValor: "Valor do seguro da empresa", movBonus: "Lançar bônus", movBonusPago: "Bônus pago", movNotebook: "Auxílio notebook", movCreche: "Auxílio creche", pisoCreche: "Piso da creche/babá",
  movSeguro: "Movimentação de seguro", movVT: "Movimentação de VT", folgaEditar: "Remarcar folga", folgaExcluir: "Excluir folga", depIncluir: "Cadastrar dependente", depExcluir: "Remover dependente",
  setorCriar: "Criar setor", setorRenomear: "Renomear setor", feriadoCriar: "Cadastrar feriado", feriadoExcluir: "Excluir feriado", usuarioAlterar: "Alterar usuário", ferias: "Lançar férias (documento)",
  desligamento: "Desligamento", admissao: "Admissão (primeiros passos)", loteBeneficios: "Benefícios em lote", loteAuxilios: "Auxílios em lote", trocarSetor: "Trocar de setor", jornada: "Definir jornada", planejamento: "Planejamento de férias",
};

export async function registrar(tipo: string, itens: Item[], fotos: Foto[], usuario: string | null, detalhe?: string) {
  try {
    await garantirTabela();
    const comDepois = await Promise.all(fotos.map(async (f) => ({ ...f, depoisIds: (await linhas({ ...f, colunas: ["id"] })).map((r) => Number(r.id)) })));
    const nomes = itens.map((i) => i.nome).filter(Boolean);
    const descricao = `${NOMES[tipo] ?? tipo}${detalhe ? ` (${detalhe})` : ""}: ${nomes.slice(0, 4).join(", ")}${nomes.length > 4 ? ` e mais ${nomes.length - 4}` : ""}`.slice(0, 480);
    const db = (await getDb())!;
    await db.execute(sql`INSERT INTO "juliaHistorico" ("usuario", "tipo", "descricao", "dados") VALUES (${usuario}, ${tipo}, ${descricao}, ${JSON.stringify(comDepois)}::jsonb)`);
  } catch (e) { console.error("[julia] histórico não gravado", e); }
}

export type Registro = { id: number; criadoEm: string; usuario: string | null; tipo: string; descricao: string; desfeito: boolean; dados?: Foto[] };
export async function ultimos(n = 15, comDados = false): Promise<Registro[]> {
  await garantirTabela();
  const db = (await getDb())!;
  const r = await db.execute(sql`SELECT "id", "criadoEm", "usuario", "tipo", "descricao", "desfeito" ${comDados ? sql`, "dados"` : sql``} FROM "juliaHistorico" ORDER BY "id" DESC LIMIT ${n}`);
  return (r as unknown as Registro[]).map((x) => ({ ...x, criadoEm: String((x.criadoEm as unknown) instanceof Date ? (x.criadoEm as unknown as Date).toISOString() : x.criadoEm) }));
}

/** O que fazer para voltar ao "antes": apagar o que a alteração criou (e ainda existe), atualizar o que existe, recriar o que sumiu. */
export function planejarDesfazer(antes: { id: unknown }[], depoisIds: number[], agoraIds: number[], parcial = false) {
  const agora = new Set(agoraIds), antesIds = new Set(antes.map((r) => Number(r.id)));
  return {
    apagar: depoisIds.filter((i) => !antesIds.has(i) && agora.has(i)),
    atualizar: antes.filter((r) => agora.has(Number(r.id))),
    recriar: parcial ? [] : antes.filter((r) => !agora.has(Number(r.id))),
  };
}

const reviver = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? new Date(v) : v);

/** Desfaz uma alteração: só a mais recente ainda não desfeita (para não atropelar alterações posteriores). */
export async function desfazer(id: number): Promise<{ restauradas: number; removidas: number }> {
  await garantirTabela();
  const db = (await getDb())!;
  const [reg] = (await db.execute(sql`SELECT "id", "desfeito", "dados" FROM "juliaHistorico" WHERE "id" = ${id}`)) as unknown as { id: number; desfeito: boolean; dados: Foto[] }[];
  if (!reg) throw new Error("registro não encontrado");
  if (reg.desfeito) throw new Error("essa alteração já foi desfeita");
  const [ult] = (await db.execute(sql`SELECT "id" FROM "juliaHistorico" WHERE "desfeito" = false ORDER BY "id" DESC LIMIT 1`)) as unknown as { id: number }[];
  if (ult && ult.id !== id) throw new Error("desfaça primeiro as alterações mais recentes");
  let restauradas = 0, removidas = 0;
  for (const f of reg.dados) {
    const t = S[f.nome] as any;
    const agoraIds = (await linhas({ ...f, colunas: ["id"] })).map((r) => Number(r.id));
    const plano = planejarDesfazer(f.antes as { id: unknown }[], f.depoisIds ?? [], agoraIds, !!f.colunas);
    if (plano.apagar.length) { await db.delete(t).where(inArray(t.id, plano.apagar)); removidas += plano.apagar.length; }
    const valores = (linha: Record<string, unknown>) => Object.fromEntries(Object.entries(linha).filter(([k]) => k !== "id").map(([k, x]) => [k, reviver(x)]));
    for (const linha of plano.atualizar as Record<string, unknown>[]) { await db.update(t).set(valores(linha)).where(inArray(t.id, [Number(linha.id)])); restauradas++; }
    for (const linha of plano.recriar as Record<string, unknown>[]) { await db.insert(t).values({ id: Number(linha.id), ...valores(linha) }); restauradas++; }
  }
  await db.execute(sql`UPDATE "juliaHistorico" SET "desfeito" = true, "desfeitoEm" = now() WHERE "id" = ${id}`);
  return { restauradas, removidas };
}
