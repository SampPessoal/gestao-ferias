// Zorya › Folha (espelho de ponto): o que o RH registrou no Zorya em cada dia — abono do dia ou de horas,
// observação, feriado, folga, atestado. Vem da API oficial (GET /timesheet-days, "Dias da folha de ponto", v1.5.0),
// com a mesma chave das marcações: o sistema atualiza sozinho todo dia (últimos 40 dias) e dá para puxar o
// histórico inteiro pela página /zorya/importar-folha. A importação colando dados copiados do Zorya continua lá.
// Fica guardado por cadastro do Zorya (idfuncionario) na tabela "configuracao", só os dias que importam:
// dias COM batida que têm algo registrado (abono, observação, feriado, folga, ausência) e dias de trabalho
// SEM nenhuma batida (falta, ou abono/atestado). Folga, descanso, férias, feriado e afastamento sem batida não entram.
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { temTabela } from "./configIA";
import { configZorya, paraYYYYMMDD, ZORYA_API } from "./zorya";
import { hojeBahia, somarDias } from "./juliaDia";

/** Um dia da folha do Zorya. j = jornada do dia (ex.: "FERIADO NATAL", "(DIA ABONADO PARCIALMENTE)"); o = observação;
 *  a = abono ("dia" ou "horas", com h = horas abonadas); au = ausência; n = batidas que o Zorya mostra. */
export type DiaFolha = { j?: string; o?: string; a?: "dia" | "horas"; h?: string; au?: string; n?: number };
type Folha = { atualizadoEm: string; desde: string; ate: string; nome?: string; dias: Record<string, DiaFolha> };

const PREFIXO = "zoryaFolha:";
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const diaSchema = z.object({
  j: z.string().max(120).optional(), o: z.string().max(500).optional(), a: z.enum(["dia", "horas"]).optional(),
  h: z.string().max(10).optional(), au: z.string().max(200).optional(), n: z.number().int().min(0).max(50).optional(),
});

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { role?: string } | null };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores podem importar a folha do Zorya." });
}

/** Folhas guardadas dos cadastros do Zorya pedidos. */
export async function lerFolhas(cadastros: string[]): Promise<Map<string, Folha>> {
  const out = new Map<string, Folha>();
  const ids = Array.from(new Set(cadastros.filter(Boolean)));
  if (!ids.length || !(await temTabela())) return out;
  const db = (await getDb())!;
  const linhas = (await db.execute(sql`SELECT "chave", "valor" FROM "configuracao" WHERE "chave" IN (${sql.join(ids.map((i) => sql`${PREFIXO + i}`), sql`, `)})`)) as unknown as { chave: string; valor: string }[];
  for (const l of linhas) { try { out.set(l.chave.slice(PREFIXO.length), JSON.parse(l.valor) as Folha); } catch { /* ignora valor quebrado */ } }
  return out;
}

/**
 * O que o Zorya diz do dia: se o dia já está resolvido lá (abonado, feriado, folga, ausência ou com observação),
 * devolve o motivo para mostrar no lugar de "falta bater".
 */
export function justificativa(d: DiaFolha | undefined): string | null {
  if (!d) return null;
  const obs = d.o?.trim() ? ` — ${d.o.trim()}` : "";
  const j = (d.j ?? "").trim();
  if (d.a === "dia") return `Dia abonado no Zorya${obs}`;
  if (d.a === "horas") return `Abonado parcialmente no Zorya (${d.h ?? "horas"})${obs}`;
  if (d.au?.trim()) return `${d.au.trim()}${obs}`;
  if (/ABONAD/i.test(j)) return `Dia abonado no Zorya${obs}`;
  if (/FERIADO/i.test(j)) return `${j.replace(/\s+/g, " ")}${obs}`;
  if (/FOLGA/i.test(j)) return `${j.replace(/\s+/g, " ")}${d.n === 0 ? "" : " (trabalhou na folga)"}${obs}`;
  if (/ATEST|F[ÉE]RIAS|AFAST|LICEN/i.test(j)) return `${j.replace(/\s+/g, " ")}${obs}`;
  if (obs) return `Observação no Zorya${obs}`;
  return null;
}

/** Dia que não é de trabalho na escala (sem batida, não entra no relatório). */
const NAO_TRABALHA = /FOLGA|DESCANSO|DSR|F[ÉE]RIAS|FERIADO|AFAST|LICEN|SUSPEN|RECESSO|COMPENS/i;
const ESPECIAL = /FOLGA|FERIADO|ABONAD|ATEST|F[ÉE]RIAS|AFAST|LICEN|SUSPEN/i;

/** Vale guardar o dia? Com batida: só se tem algo registrado. Sem batida: só dia de trabalho (falta, abono, atestado). */
export function guardarDia(d: DiaFolha): boolean {
  const j = (d.j ?? "").trim();
  if ((d.n ?? 0) > 0) return !!(d.o?.trim() || d.a || d.au?.trim() || ESPECIAL.test(j));
  if (!j || NAO_TRABALHA.test(j)) return false;
  return true;
}

/** Dia de trabalho em que a pessoa não bateu nenhum ponto e o RH não abonou/justificou no Zorya. */
export function semNenhumPonto(d: DiaFolha | undefined): boolean {
  return !!d && d.n === 0 && guardarDia(d) && !justificativa(d);
}

// ── Sincronização pela API oficial (GET /timesheet-days) ──
type DiaApi = { date?: string; journeyName?: string; records?: unknown[]; note?: string; allowance?: boolean; partialAllowance?: boolean; allowanceHours?: string; medicalLicense?: boolean };
type PessoaApi = { employeeId?: number | string; name?: string; days?: DiaApi[] };
/** Dias com batida que têm algo registrado no Zorya, e dias de trabalho sem nenhuma batida (regra em guardarDia). */
export function diasDaApi(dias: DiaApi[]): Record<string, DiaFolha> {
  const out: Record<string, DiaFolha> = {};
  for (const d of dias) {
    const data = String(d.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) continue;
    const n = Array.isArray(d.records) ? d.records.length : 0;
    const j = (d.journeyName ?? "").trim(), o = (d.note ?? "").trim();
    const x: DiaFolha = { n };
    if (j) x.j = j.slice(0, 120);
    if (o) x.o = o.slice(0, 500);
    if (d.allowance) x.a = "dia";
    else if (d.partialAllowance) { x.a = "horas"; if (d.allowanceHours) x.h = String(d.allowanceHours).slice(0, 10); }
    if (d.medicalLicense) x.au = "Atestado médico";
    if (guardarDia(x)) out[data] = x;
  }
  return out;
}

async function buscarFolhaApi(token: string, employerId: string, inicio: string, fim: string, page: number): Promise<PessoaApi[]> {
  const q = new URLSearchParams({ startDate: paraYYYYMMDD(inicio), endDate: paraYYYYMMDD(fim), employerId, page: String(page), limit: "50" });
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 90_000);
  try {
    const r = await fetch(`${ZORYA_API}/timesheet-days?${q.toString()}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: ctl.signal });
    if (r.status === 404) return [];
    const corpo = await r.json().catch(() => null);
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? "Token do Zorya inválido ou sem permissão para a folha (Dias da folha de ponto)." : (corpo as { message?: string } | null)?.message || `O Zorya respondeu com erro ${r.status}.`);
    return Array.isArray(corpo) ? (corpo as PessoaApi[]) : [];
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("O Zorya demorou demais para responder (folha).");
    throw e;
  } finally { clearTimeout(t); }
}

// Cadastros do Zorya guardados e o nome de cada um (para achar a folha de quem não bateu nada no mês)
let _nomes: { quando: number; lista: { id: string; nome: string }[] } | null = null;
export async function cadastrosGuardados(): Promise<{ id: string; nome: string }[]> {
  if (_nomes && Date.now() - _nomes.quando < 10 * 60_000) return _nomes.lista;
  if (!(await temTabela())) return [];
  const db = (await getDb())!;
  const linhas = (await db.execute(sql`SELECT substring("chave" from ${PREFIXO.length + 1}) AS id, ("valor"::jsonb ->> 'nome') AS nome FROM "configuracao" WHERE "chave" LIKE ${PREFIXO + "%"}`)) as unknown as { id: string; nome: string | null }[];
  _nomes = { quando: Date.now(), lista: linhas.filter((l) => l.nome).map((l) => ({ id: l.id, nome: l.nome! })) };
  return _nomes.lista;
}

/** Guarda a folha de várias pessoas, trocando só o período informado (o resto do histórico fica). */
async function gravarFolhas(pessoas: { idfuncionario: string; nome?: string; desde: string; ate: string; dias: Record<string, DiaFolha> }[], quem: string | null) {
  if (!pessoas.length) return 0;
  if (!(await temTabela(true))) throw new Error("Tabela de configuração indisponível.");
  const atuais = await lerFolhas(pessoas.map((p) => p.idfuncionario));
  const db = (await getDb())!;
  _nomes = null;
  let dias = 0;
  for (const p of pessoas) {
    const velho = atuais.get(p.idfuncionario);
    const manter = Object.fromEntries(Object.entries(velho?.dias ?? {}).filter(([d]) => d < p.desde || d > p.ate));
    const folha: Folha = {
      atualizadoEm: new Date().toISOString(), nome: p.nome ?? velho?.nome,
      desde: velho?.desde && velho.desde < p.desde ? velho.desde : p.desde, ate: velho?.ate && velho.ate > p.ate ? velho.ate : p.ate,
      dias: { ...manter, ...p.dias },
    };
    dias += Object.keys(p.dias).length;
    await db.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${PREFIXO + p.idfuncionario}, ${JSON.stringify(folha)}, now(), ${quem})
      ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
  }
  return dias;
}

/** Quebra o período em meses (pedidos menores para o Zorya). */
function meses(inicio: string, fim: string): [string, string][] {
  const out: [string, string][] = [];
  let a = inicio;
  while (a <= fim) {
    const [y, m] = [Number(a.slice(0, 4)), Number(a.slice(5, 7))];
    const ult = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    out.push([a, ult < fim ? ult : fim]);
    a = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  }
  return out;
}

export type ProgressoFolha = { rodando: boolean; inicio: string; fim: string; feitos: number; total: number; pessoas: number; dias: number; erro: string | null; terminouEm: string | null; origem: "automatica" | "manual" | null };
let _prog: ProgressoFolha = { rodando: false, inicio: "", fim: "", feitos: 0, total: 0, pessoas: 0, dias: 0, erro: null, terminouEm: null, origem: null };
export const progressoFolha = () => _prog;

/** Puxa a folha do Zorya (todos os empregadores) no período e guarda. Um mês por vez, 50 pessoas por página. */
export async function sincronizarFolha(inicio: string, fim: string, origem: "automatica" | "manual", quem: string | null = null): Promise<ProgressoFolha> {
  if (_prog.rodando) throw new Error("Já existe uma atualização da folha em andamento.");
  const cfg = await configZorya();
  if (!cfg.token || !cfg.empregadores.length) throw new Error("A integração com o Zorya não está configurada.");
  const partes = meses(inicio, fim);
  _prog = { rodando: true, inicio, fim, feitos: 0, total: partes.length * cfg.empregadores.length, pessoas: 0, dias: 0, erro: null, terminouEm: null, origem };
  try {
    for (const emp of cfg.empregadores) {
      for (const [a, b] of partes) {
        for (let page = 1; page <= 50; page++) {
          const lista = await buscarFolhaApi(cfg.token, emp.id, a, b, page);
          const pessoas = lista.filter((p) => p.employeeId != null).map((p) => ({ idfuncionario: String(p.employeeId), nome: p.name, desde: a, ate: b, dias: diasDaApi(p.days ?? []) }));
          _prog.dias += await gravarFolhas(pessoas, quem ?? (origem === "automatica" ? "sincronização automática" : null));
          _prog.pessoas += pessoas.length;
          if (lista.length < 50) break;
        }
        _prog.feitos++;
      }
    }
  } catch (e) {
    _prog.erro = (e as Error).message;
  } finally {
    _prog.rodando = false;
    _prog.terminouEm = new Date().toISOString();
  }
  return _prog;
}

export const zoryaFolhaRouter = router({
  /** Recebe a folha lida do Zorya (lotes de pessoas) e guarda. Substitui o período enviado de cada pessoa. */
  importar: protectedProcedure.input(z.object({
    pessoas: z.array(z.object({
      idfuncionario: z.string().regex(/^\d{1,12}$/), nome: z.string().max(200).optional(),
      desde: dataISO, ate: dataISO, dias: z.record(dataISO, diaSchema),
    })).min(1).max(60),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const pessoas = input.pessoas.map((p) => ({ ...p, dias: Object.fromEntries(Object.entries(p.dias).filter(([, d]) => guardarDia(d))) }));
    const dias = await gravarFolhas(pessoas, (ctx as Ctx).systemUser?.nome ?? null);
    return { pessoas: input.pessoas.length, dias };
  }),

  /** Puxa a folha pela API do Zorya. Período longo roda em segundo plano (acompanhe em status). */
  sincronizar: protectedProcedure.input(z.object({ inicio: dataISO, fim: dataISO })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    if (input.fim < input.inicio) throw new TRPCError({ code: "BAD_REQUEST", message: "A data final é anterior à inicial." });
    if (progressoFolha().rodando) throw new TRPCError({ code: "CONFLICT", message: "Já existe uma atualização da folha em andamento." });
    const fim = input.fim > hojeBahia() ? hojeBahia() : input.fim;
    const quem = (ctx as Ctx).systemUser?.nome ?? null;
    const p = sincronizarFolha(input.inicio, fim, "manual", quem).catch((e) => console.error("[zorya] folha:", (e as Error).message));
    if (somarDias(input.inicio, 62) >= fim) { await p; return progressoFolha(); }
    return progressoFolha();
  }),

  /** Resumo do que está guardado. */
  status: protectedProcedure.query(async () => {
    if (!(await temTabela())) return { pessoas: 0, dias: 0, atualizadoEm: null as string | null, progresso: progressoFolha() };
    const db = (await getDb())!;
    const [r] = (await db.execute(sql`SELECT count(*)::int AS n, max("atualizadoEm") AS quando FROM "configuracao" WHERE "chave" LIKE ${PREFIXO + "%"}`)) as unknown as { n: number; quando: unknown }[];
    return { pessoas: Number(r?.n ?? 0), dias: 0, atualizadoEm: r?.quando ? (r.quando instanceof Date ? r.quando.toISOString() : String(r.quando)) : null, progresso: progressoFolha() };
  }),
});
