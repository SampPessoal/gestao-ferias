// Entrada e saída de colaborador com lista de benefícios:
// - Desligamento: mostra tudo o que a pessoa ainda tem e tira o que o RH marcar, lançando na Movimentação do Mês.
// - Admissão: VR/VT, seguro de vida, auxílio notebook e VT na Movimentação, com lembretes (exame, planos).
// Cada uma fica no Histórico de alterações (dá para desfazer).
import { and, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { colaboradores, empresas, movimentacaoBonusIndicacao, planoOdontologico, planoSaude, setores } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import {
  createMovimentacaoAuxilioCreche, createMovimentacaoAuxilioNotebook, createMovimentacaoSeguroVida, createMovimentacaoValeTransporte,
  getAuxilioCrecheAtivos, getAuxilioNotebookAtivos, getDb, toggleStatusColaborador, updateBeneficio, updateSeguroVida,
} from "./db";
import { hojeBahia } from "./juliaDia";

type Ctx = { systemUser?: { id?: number; nome?: string; role?: string } | null; user?: { id?: number; name?: string; role?: string } | null };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores podem fazer isso." });
}
const autor = (ctx: unknown) => {
  const c = ctx as Ctx;
  return { createdByUserId: c.systemUser?.id ?? c.user?.id, createdByNome: c.systemUser?.nome ?? c.user?.name ?? undefined };
};
const EMPRESAS = ["FREIRE", "JOANES", "SUDOESTE", "SOLAR"] as const;
const empresaEnum = (nome: string | null | undefined) => {
  const n = (nome ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  return EMPRESAS.find((e) => n.includes(e)) ?? "";
};
const num = (v: unknown) => { const n = Number(v); return isFinite(n) ? n : 0; };
const DATA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function dadosColaborador(id: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
  const [c] = await db.select({
    id: colaboradores.id, nome: colaboradores.nome, status: colaboradores.status, empresa: empresas.nome, setorId: colaboradores.setorId, setor: setores.nome,
    admissao: colaboradores.admissao, temSeguroVida: colaboradores.temSeguroVida, valorVR: colaboradores.valorVR, valorVT: colaboradores.valorVT,
    auxilioVeiculo: colaboradores.auxilioVeiculo, auxilioVeiculoFolha: colaboradores.auxilioVeiculoFolha, auxilioCelularFolha: colaboradores.auxilioCelularFolha,
  }).from(colaboradores).leftJoin(empresas, eq(colaboradores.empresaId, empresas.id)).leftJoin(setores, eq(colaboradores.setorId, setores.id)).where(eq(colaboradores.id, id));
  if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Colaborador não encontrado" });
  return { db, c };
}

/** Tudo o que o colaborador tem hoje (para a tela de desligamento). */
export async function beneficiosDoColaborador(id: number) {
  const { db, c } = await dadosColaborador(id);
  const { planosDoColaborador } = await import("./planosColaborador");
  const [planos, nb, cr, bonus] = await Promise.all([
    planosDoColaborador(id).catch(() => ({ saude: null, odonto: null })),
    getAuxilioNotebookAtivos({}),
    getAuxilioCrecheAtivos({}),
    db.select().from(movimentacaoBonusIndicacao).where(and(eq(movimentacaoBonusIndicacao.indicadorId, id), eq(movimentacaoBonusIndicacao.status, "pendente"))),
  ]);
  const notebook = nb.find((r: any) => r.colaboradorId === id) as any;
  return {
    id, nome: c.nome, status: c.status, empresa: c.empresa, setor: c.setor,
    planoSaude: planos.saude ? planos.saude.linhas.map((l) => `${l.nome}${l.tipo === "D" ? ` (${l.parentesco || "dependente"})` : ""}`) : [],
    odonto: planos.odonto ? planos.odonto.linhas.map((l) => `${l.nome}${l.tipo === "D" ? ` (${l.parentesco || "dependente"})` : ""}`) : [],
    seguro: !!c.temSeguroVida,
    notebook: notebook ? { valor: num(notebook.valor) } : null,
    creche: (cr as any[]).filter((r) => r.colaboradorId === id).map((r) => ({ registroId: r.id as number, filho: String(r.nomeFilho), valor: num(r.valor) })),
    vr: num(c.valorVR), vt: num(c.valorVT),
    folha: { auxilioVeiculo: num(c.auxilioVeiculoFolha), auxilioCelular: num(c.auxilioCelularFolha) },
    bonus: bonus.map((b) => ({ id: b.id, indicado: b.nomeIndicado, previsto: b.dataPagamentoPrevisto ? String(b.dataPagamentoPrevisto).slice(0, 10) : null })),
  };
}

/** Sugestão para a admissão: valores mais comuns no mesmo setor. */
export async function sugestaoAdmissao(id: number) {
  const { db, c } = await dadosColaborador(id);
  const mesmos = c.setorId ? await db.select({ vr: colaboradores.valorVR, vt: colaboradores.valorVT, seguro: colaboradores.temSeguroVida })
    .from(colaboradores).where(and(eq(colaboradores.setorId, c.setorId), eq(colaboradores.status, "ativo"))) : [];
  const moda = (l: number[]) => { const m = new Map<number, number>(); l.filter((x) => x > 0).forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)); return Array.from(m.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };
  const outros = mesmos.filter((x) => x !== undefined);
  return {
    nome: c.nome, empresa: c.empresa, setor: c.setor, admissao: c.admissao ? String(c.admissao).slice(0, 10) : null,
    vr: num(c.valorVR) || moda(outros.map((x) => num(x.vr))), vt: num(c.valorVT) || moda(outros.map((x) => num(x.vt))),
    seguro: !!c.temSeguroVida || (outros.length > 0 && outros.filter((x) => x.seguro).length / outros.length >= 0.5),
    pessoasNoSetor: outros.length,
  };
}

/** Linhas ativas do plano de saúde e do odonto da família do colaborador (titular pelo vínculo ou CPF, e dependentes). */
async function idsDosPlanos(id: number): Promise<{ saude: number[]; odonto: number[] }> {
  const db = (await getDb())!;
  const [c] = await db.select({ cpf: colaboradores.cpf }).from(colaboradores).where(eq(colaboradores.id, id));
  const cpf = (c?.cpf ?? "").replace(/\D/g, "");
  const dono = (r: { colaboradorId: number | null; cpf: string | null }) => r.colaboradorId === id || (cpf.length === 11 && (r.cpf ?? "").replace(/\D/g, "") === cpf);
  const s = await db.select({ id: planoSaude.id, colaboradorId: planoSaude.colaboradorId, cpf: planoSaude.cpf, tipo: planoSaude.tipo, numero: planoSaude.numeroBeneficiario, titular: planoSaude.titularNumeroBeneficiario })
    .from(planoSaude).where(eq(planoSaude.ativo, true));
  const titS = new Set(s.filter((r) => r.tipo === "T" && dono(r)).map((r) => r.numero));
  const o = await db.select({ id: planoOdontologico.id, colaboradorId: planoOdontologico.colaboradorId, cpf: planoOdontologico.cpf, tipo: planoOdontologico.tipo, numero: planoOdontologico.numeroOdontoprev, titular: planoOdontologico.titularNumeroOdontoprev })
    .from(planoOdontologico).where(eq(planoOdontologico.ativo, true)).catch(() => []);
  const titO = new Set(o.filter((r) => r.tipo === "T" && dono(r)).map((r) => r.numero));
  return {
    saude: s.filter((r) => titS.has(r.numero) && r.tipo === "T" || (r.titular && titS.has(r.titular))).map((r) => r.id),
    odonto: o.filter((r) => titO.has(r.numero) && r.tipo === "T" || (r.titular && titO.has(r.titular))).map((r) => r.id),
  };
}

async function comHistorico<T>(ctx: unknown, tipo: string, id: number, nome: string, extras: { nome: string; col?: "id" | "colaboradorId"; ids?: number[] }[], fazer: () => Promise<T>): Promise<T> {
  const H = await import("./juliaHistorico");
  const esc = [{ nome: "colaboradores", col: "id" as const, ids: [id] }, ...extras] as Parameters<typeof H.fotografar>[0];
  const fotos = await H.fotografar(esc).catch(() => null);
  const r = await fazer();
  if (fotos) await H.registrar(tipo, [{ id, nome }], fotos, (ctx as Ctx).systemUser?.nome ?? null);
  (await import("./julia")).esquecerMemoriaJulia();
  return r;
}

export const cicloColaboradorRouter = router({
  beneficios: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(({ input }) => beneficiosDoColaborador(input.id)),
  sugestaoAdmissao: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(({ input }) => sugestaoAdmissao(input.id)),

  /** Desliga o colaborador e tira os benefícios marcados (plano de saúde e odonto saem sempre, como antes). */
  desligar: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(),
      dataDemissao: DATA,
      tirar: z.object({ seguro: z.boolean(), notebook: z.boolean(), creche: z.boolean(), vt: z.boolean(), bonusCancelar: z.array(z.number().int().positive()).max(50) }),
    }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const antes = await beneficiosDoColaborador(input.id);
      if (antes.status !== "ativo") throw new TRPCError({ code: "BAD_REQUEST", message: "Esse colaborador já está inativo." });
      const emp = empresaEnum(antes.empresa);
      const [ano, mes] = input.dataDemissao.split("-").map(Number);
      const quem = autor(ctx);
      const feito: string[] = [];
      const planos = await idsDosPlanos(input.id);
      await comHistorico(ctx, "desligamento", input.id, antes.nome, [
        { nome: "planoSaude", col: "id", ids: planos.saude }, { nome: "planoOdontologico", col: "id", ids: planos.odonto },
        { nome: "movimentacaoSeguroVida", col: "colaboradorId", ids: [input.id] }, { nome: "movimentacaoAuxilioNotebook", col: "colaboradorId", ids: [input.id] },
        { nome: "movimentacaoAuxilioCreche", col: "colaboradorId", ids: [input.id] }, { nome: "movimentacaoValeTransporte", col: "colaboradorId", ids: [input.id] },
        { nome: "movimentacaoBonusIndicacao", col: "id", ids: input.tirar.bonusCancelar },
      ], async () => {
        await toggleStatusColaborador(input.id, "inativo", input.dataDemissao);
        feito.push("inativado");
        const { inativarPlanoDoColaborador } = await import("./planoSaudeExclusao");
        const ex = (await inativarPlanoDoColaborador(input.id)).excluidos;
        if (ex.length) feito.push(`plano(s): ${ex.length} pessoa(s)`);
        if (input.tirar.seguro && antes.seguro) {
          await updateSeguroVida(input.id, { temSeguroVida: false, valorSeguroVida: null });
          if (emp) await createMovimentacaoSeguroVida({ colaboradorId: input.id, nomeColaborador: antes.nome, empresa: emp, tipo: "excluir", data: input.dataDemissao, observacao: "Desligamento", ...quem });
          feito.push("seguro de vida");
        }
        if (input.tirar.notebook && antes.notebook && emp) {
          await createMovimentacaoAuxilioNotebook({ colaboradorId: input.id, nomeColaborador: antes.nome, empresa: emp, tipo: "excluir", dataInicio: input.dataDemissao, valor: antes.notebook.valor, observacao: "Desligamento", ...quem });
          feito.push("auxílio notebook");
        }
        if (input.tirar.creche && emp) for (const f of antes.creche) {
          await createMovimentacaoAuxilioCreche({ colaboradorId: input.id, nomeColaborador: antes.nome, empresa: emp, tipo: "excluir", nomeFilho: f.filho, valor: f.valor, observacao: "Desligamento", competenciaMes: mes, competenciaAno: ano, ...quem });
          feito.push(`auxílio creche (${f.filho})`);
        }
        if (input.tirar.vt && antes.vt > 0 && emp) {
          await createMovimentacaoValeTransporte({ colaboradorId: input.id, nomeColaborador: antes.nome, empresa: emp, tipo: "excluir", observacao: "Desligamento", competenciaMes: mes, competenciaAno: ano, ...quem });
          feito.push("VT (movimentação)");
        }
        const validos = antes.bonus.map((b) => b.id).filter((b) => input.tirar.bonusCancelar.includes(b));
        if (validos.length) {
          const db = (await getDb())!;
          await db.update(movimentacaoBonusIndicacao).set({ status: "cancelado" }).where(inArray(movimentacaoBonusIndicacao.id, validos));
          feito.push(`${validos.length} bônus cancelado(s)`);
        }
      });
      return { feito };
    }),

  /** Primeiros passos da admissão. */
  admitir: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(),
      data: DATA,
      vr: z.number().min(0).max(5000).nullable(),
      vt: z.number().min(0).max(5000).nullable(),
      vtMovimentacao: z.boolean(),
      seguro: z.boolean(),
      notebook: z.number().min(0).max(100000).nullable(),
    }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const { c } = await dadosColaborador(input.id);
      const emp = empresaEnum(c.empresa);
      const [ano, mes] = input.data.split("-").map(Number);
      const quem = autor(ctx);
      const feito: string[] = [];
      await comHistorico(ctx, "admissao", input.id, c.nome, [
        { nome: "movimentacaoSeguroVida", col: "colaboradorId", ids: [input.id] }, { nome: "movimentacaoAuxilioNotebook", col: "colaboradorId", ids: [input.id] },
        { nome: "movimentacaoValeTransporte", col: "colaboradorId", ids: [input.id] },
      ], async () => {
        const ben: Record<string, string | null> = {};
        if (input.vr != null) ben.valorVR = input.vr > 0 ? input.vr.toFixed(2) : null;
        if (input.vt != null) ben.valorVT = input.vt > 0 ? input.vt.toFixed(2) : null;
        if (Object.keys(ben).length) { await updateBeneficio(input.id, ben as any); feito.push("VR/VT"); }
        if (input.seguro && !c.temSeguroVida) {
          await updateSeguroVida(input.id, { temSeguroVida: true, valorSeguroVida: null });
          if (emp) await createMovimentacaoSeguroVida({ colaboradorId: input.id, nomeColaborador: c.nome, empresa: emp, tipo: "incluir", data: input.data, observacao: "Admissão", ...quem });
          feito.push("seguro de vida");
        }
        if (input.notebook && input.notebook > 0 && emp) {
          await createMovimentacaoAuxilioNotebook({ colaboradorId: input.id, nomeColaborador: c.nome, empresa: emp, tipo: "incluir", dataInicio: input.data, valor: input.notebook, observacao: "Admissão", ...quem });
          feito.push("auxílio notebook");
        }
        if (input.vtMovimentacao && (input.vt ?? 0) > 0 && emp) {
          await createMovimentacaoValeTransporte({ colaboradorId: input.id, nomeColaborador: c.nome, empresa: emp, tipo: "incluir", observacao: "Admissão", competenciaMes: mes, competenciaAno: ano, ...quem });
          feito.push("VT (movimentação)");
        }
      });
      return { feito };
    }),
});

export { hojeBahia };
