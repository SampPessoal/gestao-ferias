// Entrada e saída de colaborador com lista de benefícios:
// - Desligamento: mostra tudo o que a pessoa ainda tem e tira o que o RH marcar, lançando na Movimentação do Mês.
// - Admissão: VR/VT, seguro de vida, auxílio notebook e VT na Movimentação, com lembretes (exame, planos).
// Cada uma fica no Histórico de alterações (dá para desfazer).
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { colaboradores, empresas, movimentacaoAuxilioCreche, movimentacaoAuxilioNotebook, movimentacaoBonusIndicacao, planoOdontologico, planoSaude, setores } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import {
  createMovimentacaoAuxilioCreche, createMovimentacaoAuxilioNotebook, createMovimentacaoSeguroVida, createMovimentacaoValeTransporte,
  getAuxilioCrecheAtivos, getAuxilioNotebookAtivos, getDb, toggleStatusColaborador, updateBeneficio, updateSeguroVida,
} from "./db";
import { hojeBahia } from "./juliaDia";
import { MOTIVOS_DESLIGAMENTO, type MotivoDesligamento } from "../shared/desligamento";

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
export async function beneficiosDoColaborador(id: number, inclusiveInativo = false) {
  const { db, c } = await dadosColaborador(id);
  const { planosDoColaborador } = await import("./planosColaborador");
  // Quem já está inativo some das listas de auxílio; para o lembrete, lê o último lançamento dele direto
  const ultimos = async <T extends { colaboradorId: number; tipo: string; createdAt: Date }>(linhas: T[], chave: (r: T) => string) => {
    const m = new Map<string, T>();
    for (const r of linhas.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))) if (!m.has(chave(r))) m.set(chave(r), r);
    return Array.from(m.values()).filter((r) => r.tipo === "incluir");
  };
  const [planos, nb, cr, bonus] = await Promise.all([
    planosDoColaborador(id).catch(() => ({ saude: null, odonto: null })),
    inclusiveInativo ? db.select().from(movimentacaoAuxilioNotebook).where(eq(movimentacaoAuxilioNotebook.colaboradorId, id)).then((l) => ultimos(l, () => "nb")) : getAuxilioNotebookAtivos({}),
    inclusiveInativo ? db.select().from(movimentacaoAuxilioCreche).where(eq(movimentacaoAuxilioCreche.colaboradorId, id)).then((l) => ultimos(l, (r) => r.nomeFilho)) : getAuxilioCrecheAtivos({}),
    db.select().from(movimentacaoBonusIndicacao).where(and(eq(movimentacaoBonusIndicacao.indicadorId, id), eq(movimentacaoBonusIndicacao.status, "pendente"))),
  ]);
  const notebook = nb.find((r: any) => r.colaboradorId === id) as any;
  return {
    id, nome: c.nome, status: c.status, empresa: c.empresa, setor: c.setor,
    planoSaude: planos.saude ? planos.saude.linhas.map((l) => `${l.nome}${l.tipo === "D" ? ` (${l.parentesco || "dependente"})` : ""}`) : [],
    odonto: planos.odonto ? planos.odonto.linhas.map((l) => `${l.nome}${l.tipo === "D" ? ` (${l.parentesco || "dependente"})` : ""}`) : [],
    seguro: !!c.temSeguroVida,
    notebook: notebook ? { valor: num(notebook.valor) } : null,
    creche: (cr as any[]).filter((r) => r.colaboradorId === id).map((r) => ({ registroId: r.id as number, filho: String(r.nomeFilho), valor: num(r.valorAtual ?? r.valor) })),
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

/** Texto curto do que a pessoa tinha (vai para o lembrete). */
export function resumoDoQueTinha(b: Awaited<ReturnType<typeof beneficiosDoColaborador>>): string[] {
  const t: string[] = [];
  const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
  if (b.planoSaude.length) t.push(`plano de saúde (${b.planoSaude.join(", ")})`);
  if (b.odonto.length) t.push(`plano odontológico (${b.odonto.join(", ")})`);
  if (b.seguro) t.push("seguro de vida");
  if (b.notebook) t.push(`auxílio notebook ${brl(b.notebook.valor)}`);
  for (const c of b.creche) t.push(`auxílio creche de ${c.filho} ${brl(c.valor)}`);
  if (b.vr > 0) t.push(`VR ${brl(b.vr)}/dia`);
  if (b.vt > 0) t.push(`VT ${brl(b.vt)}/dia`);
  if (b.folha.auxilioVeiculo > 0) t.push(`auxílio veículo na folha ${brl(b.folha.auxilioVeiculo)}`);
  if (b.folha.auxilioCelular > 0) t.push(`auxílio celular na folha ${brl(b.folha.auxilioCelular)}`);
  return t;
}

/** Inativa (se ainda estiver ativo), tira do plano de saúde, do odonto e do seguro. Auxílios, VR/VT e folha
 *  só consideram ativos, então somem sozinhos. Guarda no Histórico o "antes" e o lembrete do que tinha. */
async function desligarDeTudo(ctx: unknown, id: number, nome: string, tinha: string[], dataDemissao: string | null) {
  // Guarda o que ele tinha (planos com nº do beneficiário e valores, seguro, VR/VT…) antes de tirar de tudo
  const { fotografarBeneficios } = await import("./beneficiosFoto");
  await fotografarBeneficios(id, (ctx as Ctx).systemUser?.nome ?? null).catch((e) => console.error("[desligamento] foto dos benefícios:", e));
  const planos = await idsDosPlanos(id);
  const H = await import("./juliaHistorico");
  const fotos = await H.fotografar([
    { nome: "colaboradores", col: "id", ids: [id] },
    { nome: "planoSaude", col: "id", ids: planos.saude }, { nome: "planoOdontologico", col: "id", ids: planos.odonto },
  ] as any).catch(() => null);
  if (dataDemissao) await toggleStatusColaborador(id, "inativo", dataDemissao);
  const { inativarPlanoDoColaborador } = await import("./planoSaudeExclusao");
  await inativarPlanoDoColaborador(id);
  await updateSeguroVida(id, { temSeguroVida: false, valorSeguroVida: null });
  if (fotos) await H.registrar("desligamento", [{ id, nome }], fotos, (ctx as Ctx).systemUser?.nome ?? null, tinha.length ? `tinha: ${tinha.join("; ")}` : "sem benefícios");
  (await import("./julia")).esquecerMemoriaJulia();
}

export const cicloColaboradorRouter = router({
  beneficios: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(({ input }) => beneficiosDoColaborador(input.id)),
  sugestaoAdmissao: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(({ input }) => sugestaoAdmissao(input.id)),

  /** Inativa e tira de tudo (planos, seguro, auxílios saem das listas sozinhos). Nada vai para a Movimentação do Mês;
   *  fica só um lembrete do que a pessoa tinha (no Histórico e na ficha dela). */
  desligar: protectedProcedure
    .input(z.object({
      id: z.number().int().positive(), dataDemissao: DATA,
      motivo: z.enum(MOTIVOS_DESLIGAMENTO.map((m) => m.valor) as [MotivoDesligamento, ...MotivoDesligamento[]]).nullable().optional(),
      obs: z.string().max(1000).nullable().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const antes = await beneficiosDoColaborador(input.id);
      if (antes.status !== "ativo") throw new TRPCError({ code: "BAD_REQUEST", message: "Esse colaborador já está inativo." });
      const tinha = resumoDoQueTinha(antes);
      await desligarDeTudo(ctx, input.id, antes.nome, tinha, input.dataDemissao);
      // Abre o checklist de desligamento (motivo + tarefas: equipamentos, acessos, exame, entrevista, rescisão)
      const { abrirChecklist } = await import("./desligamento");
      await abrirChecklist(input.id, input.dataDemissao, input.motivo ?? null, input.obs?.trim() || null, autor(ctx).createdByNome ?? null).catch((e) => console.error("[desligamento] checklist:", e));
      return { tinha };
    }),

  /** O que a pessoa tinha quando foi inativada (lembrete na ficha dos inativos). */
  oQueTinha: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
    const db = (await getDb())!;
    try {
      const filtro = JSON.stringify([{ nome: "colaboradores", ids: [input.id] }]);
      const rs = (await db.execute(sql`SELECT "descricao", "criadoEm", "usuario" FROM "juliaHistorico" WHERE "tipo" = 'desligamento' AND "desfeito" = false AND "dados" @> ${filtro}::jsonb ORDER BY "id" DESC LIMIT 10`)) as unknown as { descricao: string; criadoEm: unknown; usuario: string | null }[];
      if (!rs.length) return null;
      const quando = (x: unknown) => (x instanceof Date ? x.toISOString() : String(x));
      // Junta o desligamento com os acertos feitos depois (até 60 dias), para a lista ficar completa
      const t0 = Date.parse(quando(rs[0].criadoEm));
      const doMesmo = rs.filter((x) => t0 - Date.parse(quando(x.criadoEm)) <= 60 * 86_400_000);
      const itens = Array.from(new Set(doMesmo.flatMap((x) => { const m = /\(tinha: (.*)\):/.exec(x.descricao); return m ? m[1].split("; ") : []; })));
      const primeiro = doMesmo[doMesmo.length - 1];
      return { itens, quando: quando(primeiro.criadoEm), usuario: primeiro.usuario };
    } catch { return null; }
  }),

  /** Arruma quem já estava inativo e continuava marcado com plano, odonto ou seguro (uma vez só). */
  limparInativos: protectedProcedure.input(z.object({ simular: z.boolean().optional() }).optional()).mutation(async ({ ctx, input }) => {
    soAdmin(ctx);
    const db = (await getDb())!;
    const inativos = await db.select({ id: colaboradores.id, nome: colaboradores.nome, seguro: colaboradores.temSeguroVida }).from(colaboradores).where(eq(colaboradores.status, "inativo"));
    const arrumados: string[] = [];
    for (const c of inativos) {
      const b = await beneficiosDoColaborador(c.id, true);
      if (!b.planoSaude.length && !b.odonto.length && !b.seguro) continue; // o resto já some sozinho
      const tinha = resumoDoQueTinha(b);
      if (!input?.simular) await desligarDeTudo(ctx, c.id, c.nome, tinha, null);
      arrumados.push(`${c.nome}: ${tinha.join(", ")}`);
    }
    return { arrumados };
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
