// Zorya › Folha de ponto: a mesma tela "Ajustes da folha" do Zorya, para UM colaborador num período.
// Os números vêm prontos da API oficial do Zorya, então batem com o que o RH vê lá:
//   GET /timesheet       → totais (saldo, horas extras, faltas, carga cumprida, banco de horas)
//   GET /timesheet-days  → dia a dia (jornada, batidas com as regras da folha aplicadas, observação, abono)
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { configZorya, ligarColaboradores, paraYYYYMMDD, ZORYA_API } from "./zorya";
import { cadastrosGuardados } from "./zoryaFolha";
import { hojeBahia, somarDias } from "./juliaDia";
import { normalizarNome } from "../shared/zorya";

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

type RegApi = { time?: string; protocol?: string | null; origin?: number; disregardNightTime?: boolean; previousDay?: boolean };
type DiaApi = { date?: string; journeyName?: string; records?: RegApi[]; note?: string; allowance?: boolean; partialAllowance?: boolean; allowanceHours?: string; medicalLicense?: boolean };
type PessoaApi = { employeeId?: number | string; name?: string; days?: DiaApi[] };
export type TotaisApi = Record<string, unknown> & { colaborador?: number | string };

export type BatidaFolha = { hora: string; origem: number | null; pre: boolean; diaAnterior: boolean };
export type DiaEspelho = {
  data: string; jornada: string; batidas: BatidaFolha[]; trabalhadas: number | null;
  observacao: string | null; abono: "dia" | "horas" | null; horasAbonadas: string | null; atestado: boolean; cadastro: string;
};

export async function chamar<T>(token: string, rota: string, q: URLSearchParams, ms = 60_000): Promise<T | null> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(`${ZORYA_API}${rota}?${q.toString()}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: ctl.signal });
    if (r.status === 404) return null;
    const corpo = await r.json().catch(() => null);
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? "Token do Zorya sem permissão para a folha de ponto." : (corpo as { message?: string } | null)?.message || `O Zorya respondeu com erro ${r.status}.`);
    return corpo as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("O Zorya demorou demais para responder.");
    throw e;
  } finally { clearTimeout(t); }
}

const paraMin = (h: string) => { const m = /^(-)?(\d+):(\d{2})/.exec(h.trim()); if (!m) return null; const v = Number(m[2]) * 60 + Number(m[3]); return m[1] ? -v : v; };
const hhmm = (s: string | undefined) => { const m = /(\d{2}):(\d{2})/.exec(String(s ?? "")); return m ? `${m[1]}:${m[2]}` : null; };

/** Horas trabalhadas no dia: soma dos pares (entrada → saída), virando a meia-noite quando a saída é menor. */
export function horasDosPares(horas: string[]): number | null {
  if (horas.length < 2) return null;
  let total = 0;
  for (let i = 0; i + 1 < horas.length; i += 2) {
    const a = paraMin(horas[i]), b = paraMin(horas[i + 1]);
    if (a == null || b == null) continue;
    total += b >= a ? b - a : b + 1440 - a;
  }
  return total;
}

/** Junta os dias de um ou mais cadastros do Zorya da mesma pessoa (recadastro): no dia, vale o que tem batida/jornada. */
export function montarDias(pessoas: PessoaApi[]): DiaEspelho[] {
  const porData = new Map<string, DiaEspelho>();
  for (const p of pessoas) for (const d of p.days ?? []) {
    const dataD = String(d.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataD)) continue;
    const batidas: BatidaFolha[] = (d.records ?? []).map((r) => ({ hora: hhmm(r.time) ?? "", origem: r.origin ?? null, pre: r.protocol == null, diaAnterior: !!r.previousDay })).filter((b) => b.hora);
    const novo: DiaEspelho = {
      data: dataD, jornada: (d.journeyName ?? "").trim(), batidas, trabalhadas: horasDosPares(batidas.map((b) => b.hora)),
      observacao: d.note?.trim() || null, abono: d.allowance ? "dia" : d.partialAllowance ? "horas" : null,
      horasAbonadas: d.partialAllowance && d.allowanceHours ? String(d.allowanceHours) : null, atestado: !!d.medicalLicense, cadastro: String(p.employeeId ?? ""),
    };
    const velho = porData.get(dataD);
    const peso = (x: DiaEspelho) => x.batidas.length * 10 + (x.abono || x.observacao || x.atestado ? 5 : 0) + (x.jornada ? 1 : 0);
    if (!velho || peso(novo) > peso(velho)) porData.set(dataD, novo);
  }
  return Array.from(porData.values()).sort((a, b) => a.data.localeCompare(b.data));
}

/** Totais do Zorya (/timesheet), somando quando a pessoa tem mais de um cadastro no período. */
export function montarTotais(lista: TotaisApi[], principal: string | null) {
  const txt = (t: TotaisApi | undefined, k: string) => (t && t[k] != null ? String(t[k]) : null);
  const somaHoras = (k: string) => { let v = 0, achou = false; for (const t of lista) { const m = t[k] != null ? paraMin(String(t[k])) : null; if (m != null) { v += m; achou = true; } } return achou ? v : null; };
  const somaNum = (k: string) => { let v = 0, achou = false; for (const t of lista) { const n = Number(t[k]); if (t[k] != null && Number.isFinite(n)) { v += n; achou = true; } } return achou ? v : null; };
  const p = lista.find((t) => String(t.colaborador) === principal) ?? lista[0];
  return {
    saldoPeriodo: somaHoras("saldo-total"), saldoAnterior: txt(p, "saldo-anterior"), saldoInicial: txt(p, "saldo-inicial"), saldoAtual: txt(p, "saldo-atual"),
    he1: somaHoras("horas-extras-1"), he2: somaHoras("horas-extras-2"), he3: somaHoras("horas-extras-3"), noturnas: somaHoras("horas-noturnas"),
    cargaCumprida: somaHoras("carga-horaria-cumprida"), faltas: somaNum("faltas"), faltasJustificadas: somaNum("faltas-justificadas"),
    diasTrabalhados: somaNum("dias-trabalhos"), usaBanco: p ? p["usa-banco-de-horas"] === true || p["usa-banco-de-horas"] === "true" || p["usa-banco-de-horas"] === 1 : null,
  };
}

/** A folha de ponto do colaborador no período (mesmos números da tela Ajustes da folha do Zorya). */
export async function verEspelho(input: { colaboradorId: number; inicio: string; fim: string }) {
  if (input.fim < input.inicio) throw new TRPCError({ code: "BAD_REQUEST", message: "A data final é anterior à inicial." });
  if (somarDias(input.inicio, 92) < input.fim) throw new TRPCError({ code: "BAD_REQUEST", message: "Escolha um período de até 3 meses." });
  const cfg = await configZorya();
  if (!cfg.token) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A integração com o Zorya não está configurada." });
  const fim = input.fim > hojeBahia() ? hojeBahia() : input.fim;

  // Quem é a pessoa no Zorya: pelo CPF (traz todos os cadastros dela, inclusive recadastro); sem CPF, pelos
  // cadastros guardados com o mesmo nome (regra do sistema), um por vez (um id de fora faz o Zorya recusar o pedido).
  const db = await getDb();
  const [c] = db ? ((await db.execute(sql`SELECT "cpf" FROM "colaboradores" WHERE "id" = ${input.colaboradorId}`)) as unknown as { cpf: string | null }[]) : [];
  const cpf = (c?.cpf ?? "").replace(/\D/g, "");
  const base = () => new URLSearchParams({ startDate: paraYYYYMMDD(input.inicio), endDate: paraYYYYMMDD(fim) });
  const buscar = async (filtro: (p: URLSearchParams) => void) => {
    const qd = base(); qd.set("limit", "50"); qd.set("page", "1"); filtro(qd);
    const qt = base(); filtro(qt);
    const [p, t] = await Promise.all([chamar<PessoaApi[]>(cfg.token!, "/timesheet-days", qd), chamar<TotaisApi[]>(cfg.token!, "/timesheet", qt)]);
    return { pessoas: Array.isArray(p) ? p : [], totais: Array.isArray(t) ? t : [] };
  };
  let pessoas: PessoaApi[] = [], totais: TotaisApi[] = [];
  let erro: string | null = null;
  if (cpf.length === 11) {
    try { ({ pessoas, totais } = await buscar((q) => q.append("employeesCpf", cpf))); } catch (e) { erro = (e as Error).message; }
  }
  if (!pessoas.length) {
    const guardados = await cadastrosGuardados();
    const mapa = await ligarColaboradores(guardados.map((g) => g.nome));
    const ids = Array.from(new Set(guardados.filter((g) => mapa.get(normalizarNome(g.nome))?.id === input.colaboradorId).map((g) => g.id))).slice(0, 5);
    const res = await Promise.allSettled(ids.map((id) => buscar((q) => q.append("employeesId", id))));
    for (const r of res) {
      if (r.status === "fulfilled") { pessoas.push(...r.value.pessoas); totais.push(...r.value.totais); }
      else erro = erro ?? (r.reason as Error).message;
    }
  }
  if (!pessoas.length) {
    if (erro) throw new TRPCError({ code: "BAD_GATEWAY", message: `Não consegui buscar a folha no Zorya: ${erro}` });
    return { achou: false as const, cadastros: [] as string[], nomeZorya: null as string | null, dias: [] as DiaEspelho[], totais: null };
  }
  const ids = Array.from(new Set(pessoas.map((p) => String(p.employeeId ?? "")).filter(Boolean)));
  const dias = montarDias(pessoas).filter((d) => d.data >= input.inicio && d.data <= fim);
  // Cadastro principal: o que mais tem batidas no período
  const conta = new Map<string, number>();
  for (const d of dias) conta.set(d.cadastro, (conta.get(d.cadastro) ?? 0) + d.batidas.length);
  const principal = Array.from(conta.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ids[0];
  const ativos = totais.filter((t) => conta.has(String(t.colaborador)) || String(t.colaborador) === principal);
  return {
    achou: true as const, cadastros: ids, nomeZorya: pessoas.find((p) => String(p.employeeId) === principal)?.name ?? pessoas[0]?.name ?? null,
    dias, totais: montarTotais(ativos.length ? ativos : totais, principal),
  };
}

export const zoryaEspelhoRouter = router({
  /** A folha de ponto do colaborador no período, igual à tela "Ajustes da folha" do Zorya. */
  ver: protectedProcedure.input(z.object({ colaboradorId: z.number().int().positive(), inicio: data, fim: data })).query(({ input }) => verEspelho(input)),
});
