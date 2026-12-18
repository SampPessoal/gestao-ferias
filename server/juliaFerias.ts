// Júlia — leitura de documentos de férias (Word/Excel convertidos em texto no navegador),
// conferência com o sistema e lançamento só depois da confirmação.
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod/v4";
import { colaboradores, empresas, historicoFerias } from "../drizzle/schema";
import { calcDataFim, calcRetorno, diasCorridos, lerLinhasFerias } from "../shared/feriasCalculo";
import { diasPerdidosAntecipacao, umMesAntesIso } from "../shared/penalidadeFerias";
import { protectedProcedure, router } from "./_core/trpc";
import { createHistoricoFerias, getDb } from "./db";
import { acharPorNome, normalizar, tokens } from "./julia";

const iso = (d: unknown): string | null => {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  const s = String(d); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};
const br = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const nomeBonito = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (m) => m.toLowerCase());

export type ItemFerias = {
  linha: string;
  status: "ok" | "aviso" | "ja_lancado" | "erro";
  mensagens: string[];
  colaboradorId?: number; nome?: string; empresa?: string; empresaId?: number | null; setorId?: number | null;
  dataSaida?: string; dataFim?: string; dataRetorno?: string;
  diasGozados?: number; venda10?: "SIM" | "NAO"; diasVendidos?: number; periodoRef?: string;
};

function exigirAdmin(ctx: any) {
  const role = ctx.systemUser?.role ?? (ctx.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "A Júlia está disponível só para administradores." });
}

export async function analisarFerias(texto: string): Promise<ItemFerias[]> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
  const cs = await db.select({
    id: colaboradores.id, nome: colaboradores.nome, status: colaboradores.status, empresaId: colaboradores.empresaId, setorId: colaboradores.setorId,
    periodoAquisitivo: colaboradores.periodoAquisitivo, vencimento: colaboradores.vencimento, dataLimite: colaboradores.dataLimite,
    saldo: colaboradores.saldo, diasDireito: colaboradores.diasDireito, empresa: empresas.nome,
  }).from(colaboradores).leftJoin(empresas, eq(colaboradores.empresaId, empresas.id));
  const lanc = await db.select({ colaboradorId: historicoFerias.colaboradorId, saida: historicoFerias.dataSaida, retorno: historicoFerias.dataRetorno })
    .from(historicoFerias);

  const linhas = lerLinhasFerias(texto);
  const itens: ItemFerias[] = [];
  const saldoUsado = new Map<number, number>(); // várias linhas da mesma pessoa no documento
  for (const l of linhas) {
    const msgs = [...l.avisos];
    const achados = acharPorNome(tokens(l.nome), cs);
    if (!achados.length) { itens.push({ linha: l.linha, status: "erro", mensagens: [...msgs, `não encontrei "${l.nome}" no sistema`] }); continue; }
    if (achados.length > 1) { itens.push({ linha: l.linha, status: "erro", mensagens: [...msgs, `nome ambíguo: ${achados.slice(0, 4).map((c) => nomeBonito(c.nome)).join(" / ")}`] }); continue; }
    const c = achados[0];
    if (normalizar(c.nome) !== normalizar(l.nome)) msgs.push(`no documento: "${l.nome}" → no sistema: ${nomeBonito(c.nome)}`);
    if (c.status !== "ativo") msgs.push("colaborador inativo");
    if (l.empresa && c.empresa && normalizar(l.empresa) !== normalizar(c.empresa)) msgs.push(`no documento está ${l.empresa}, no sistema é ${c.empresa}`);

    // Venda total ("VENDA 100%"): vende os 30 dias, sem gozo
    const vendaTotal = /VENDA\s*100\s*%/.test(l.obs);
    const vm = /VENDA\s*(\d+)\b(?!\s*%)/.exec(l.obs);
    const diasVendaInformados = !vendaTotal && vm ? Number(vm[1]) : 0;
    const direito = c.diasDireito ?? 30;
    let dias = l.dias ?? diasCorridos(l.inicio, l.fim);
    if (l.dias == null) msgs.push(`dias não informados — calculei ${dias} pelas datas`);
    else if (!vendaTotal && dias !== diasCorridos(l.inicio, l.fim)) msgs.push(`${dias} dias informados, mas as datas dão ${diasCorridos(l.inicio, l.fim)}`);
    const diasGozados = vendaTotal ? 0 : dias;
    const diasVendidos = vendaTotal ? direito : diasVendaInformados;
    const venda10 = diasVendidos > 0;
    const dataSaida = l.inicio;
    // Venda 100%: guarda as datas normais (saída, fim e retorno) só para registro; a pessoa trabalha nesse período
    const dataFim = vendaTotal ? (l.fim ?? calcDataFim(l.inicio, direito)) : calcDataFim(l.inicio, diasGozados);
    const dataRetorno = calcRetorno(dataFim);
    if (vendaTotal) msgs.push(`venda 100%: vendeu os ${direito} dias (continua trabalhando, não desconta VR/VT)`);

    // Já lançado? (mesma saída, ou período que se sobrepõe)
    const ja = lanc.find((x) => x.colaboradorId === c.id && (iso(x.saida) === dataSaida || ((iso(x.saida) ?? "") <= dataFim && (iso(x.retorno) ?? "") > dataSaida)));
    const pa = iso(c.periodoAquisitivo), venc = iso(c.vencimento), lim = iso(c.dataLimite);
    const periodoRef = pa && venc ? `${br(pa)} a ${br(venc)}` : undefined;
    if (ja) {
      itens.push({ linha: l.linha, status: "ja_lancado", mensagens: [`já lançado: ${br(iso(ja.saida))} a ${br(iso(ja.retorno))}`], colaboradorId: c.id, nome: nomeBonito(c.nome), empresa: c.empresa ?? "", dataSaida, dataFim, dataRetorno, diasGozados, diasVendidos });
      continue;
    }
    // Saldo e regras do período
    const consumo = diasGozados + diasVendidos;
    const disponivel = (c.saldo ?? direito) - (saldoUsado.get(c.id) ?? 0);
    let status: ItemFerias["status"] = "ok";
    if (/SALDO/.test(l.obs) && consumo !== disponivel) msgs.push(`documento diz "saldo", mas o saldo no sistema é ${disponivel} dia(s)`);
    if (consumo > disponivel) { msgs.push(`saldo insuficiente: usa ${consumo}, saldo ${disponivel}`); status = "erro"; }
    if (venc && dataSaida < venc) {
      if (dataSaida < umMesAntesIso(venc)) { msgs.push(`saída antes do permitido: o período só vence em ${br(venc)}`); status = "erro"; }
      else {
        const perde = diasPerdidosAntecipacao({ dataSaida, vencimento: venc, venda10: venda10 || vendaTotal, diasGozados, diasDireito: direito });
        if (perde) msgs.push(`saída no mês antes do vencimento (${br(venc)}): perde ${perde} dia(s)`);
      }
    }
    if (lim && dataSaida > lim) msgs.push(`saída depois da data limite (${br(lim)})`);
    if (status === "ok" && msgs.length) status = "aviso";
    saldoUsado.set(c.id, (saldoUsado.get(c.id) ?? 0) + consumo);
    itens.push({
      linha: l.linha, status, mensagens: msgs, colaboradorId: c.id, nome: nomeBonito(c.nome), empresa: c.empresa ?? "",
      empresaId: c.empresaId, setorId: c.setorId, dataSaida, dataFim, dataRetorno, diasGozados,
      venda10: diasVendidos > 0 ? "SIM" : "NAO", diasVendidos, periodoRef,
    });
  }
  return itens;
}

const DATA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const juliaFeriasRouter = router({
  analisar: protectedProcedure
    .input(z.object({ texto: z.string().max(200_000) }))
    .mutation(async ({ input, ctx }) => { exigirAdmin(ctx); return analisarFerias(input.texto); }),

  /** Lança só o que o usuário confirmou; confere de novo se já não existe. */
  lancar: protectedProcedure
    .input(z.object({ itens: z.array(z.object({
      colaboradorId: z.number().int(), empresaId: z.number().int().nullable().optional(), setorId: z.number().int().nullable().optional(),
      dataSaida: DATA, dataFim: DATA, dataRetorno: DATA, diasGozados: z.number().int().min(0).max(60),
      venda10: z.enum(["SIM", "NAO"]), diasVendidos: z.number().int().min(0).max(30), periodoRef: z.string().max(30).optional(),
    })).max(200) }))
    .mutation(async ({ input, ctx }) => {
      exigirAdmin(ctx);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
      const resultado: { colaboradorId: number; ok: boolean; mensagem: string }[] = [];
      const H = await import("./juliaHistorico");
      const fotos = await H.fotografar(H.escopo("ferias", Array.from(new Set(input.itens.map((i) => i.colaboradorId))))).catch(() => null);
      for (const it of input.itens) {
        const existentes = await db.select({ saida: historicoFerias.dataSaida }).from(historicoFerias).where(eq(historicoFerias.colaboradorId, it.colaboradorId));
        if (existentes.some((x) => iso(x.saida) === it.dataSaida)) { resultado.push({ colaboradorId: it.colaboradorId, ok: false, mensagem: "já estava lançado" }); continue; }
        try {
          await createHistoricoFerias({
            colaboradorId: it.colaboradorId, empresaId: it.empresaId ?? undefined, setorId: it.setorId ?? undefined,
            dataSaida: it.dataSaida as any, dataFim: it.dataFim as any, dataRetorno: it.dataRetorno as any,
            diasGozados: it.diasGozados, venda10: it.venda10, diasVendidos: it.diasVendidos, periodoRef: it.periodoRef,
            observacao: it.diasGozados === 0 && it.diasVendidos > 0 ? `VENDA 100% (vendeu ${it.diasVendidos} dias) — lançado pela Júlia a partir de documento` : "Lançado pela Júlia a partir de documento",
            createdByUserId: (ctx as any).systemUser?.id ?? null, createdByNome: (ctx as any).systemUser?.nome ?? null,
          } as any);
          resultado.push({ colaboradorId: it.colaboradorId, ok: true, mensagem: "lançado" });
        } catch (e) {
          resultado.push({ colaboradorId: it.colaboradorId, ok: false, mensagem: e instanceof Error ? e.message.slice(0, 120) : "erro" });
        }
      }
      if (resultado.some((r) => r.ok)) (await import("./julia")).esquecerMemoriaJulia();
      if (fotos && resultado.some((r) => r.ok)) await H.registrar("ferias", input.itens.map((i) => ({ id: i.colaboradorId, nome: `${i.dataSaida.split("-").reverse().join("/")} (${i.diasGozados} dias)` })), fotos, (ctx as any).systemUser?.nome ?? null);
      return resultado;
    }),
});
