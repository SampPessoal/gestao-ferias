// Integração com o Zorya (controle de ponto) — https://api.usezorya.ai/v1
// O token fica guardado cifrado na tabela "configuracao" (mesmo esquema do token do Gemini);
// sem a tabela, aceita a variável ZORYA_API_TOKEN do Railway.
// Os empregadores (employerId do Zorya) ficam na mesma tabela, como JSON.
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { apagar, cifrar, decifrar, gravar, ler, temTabela } from "./configIA";
import { acharPorNome, normalizarNome } from "../shared/zorya";

export const ZORYA_API = "https://api.usezorya.ai/v1";

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { role?: string } | null };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}

// ── Tipos da API ──
export type ZoryaRegistro = {
  datahora: string;
  dentrodoraio: boolean | string | null;
  latitude: string | null;
  longitude: string | null;
  origem: number;
  protocolo: string;
  status: boolean;
};
export type ZoryaColaborador = { idfuncionario: string; matricula: string; nome: string; registros: ZoryaRegistro[] };
export type Empregador = { id: string; nome: string };

// ── Configuração ──
type ConfigZorya = { token: string | null; origem: "tela" | "ambiente" | null; empregadores: Empregador[]; atualizadoEm?: string; atualizadoPor?: string | null };
let _cache: { quando: number; cfg: ConfigZorya } | null = null;
const limparCache = () => { _cache = null; };

export function lerEmpregadores(json: string | null | undefined): Empregador[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    if (!Array.isArray(v)) return [];
    return v.filter((e) => e && typeof e.id === "string" && e.id.trim())
      .map((e) => ({ id: String(e.id).trim(), nome: String(e.nome ?? "").trim() || String(e.id).trim() }));
  } catch { return []; }
}

export async function configZorya(): Promise<ConfigZorya> {
  if (_cache && Date.now() - _cache.quando < 60_000) return _cache.cfg;
  let cfg: ConfigZorya = { token: null, origem: null, empregadores: [] };
  try {
    const t = await ler("zorya.token");
    const e = await ler("zorya.empregadores");
    cfg.empregadores = lerEmpregadores(e?.valor);
    const token = t ? decifrar(t.valor) : null;
    if (token) cfg = { ...cfg, token, origem: "tela", atualizadoEm: t!.atualizadoEm, atualizadoPor: t!.atualizadoPor };
  } catch (e) { console.error("[zorya] configuração:", (e as Error).message); }
  if (!cfg.token && process.env.ZORYA_API_TOKEN?.trim()) cfg = { ...cfg, token: process.env.ZORYA_API_TOKEN.trim(), origem: "ambiente" };
  _cache = { quando: Date.now(), cfg };
  return cfg;
}

// ── Chamada à API ──
/** "2024-01-31" → "20240131" */
export const paraYYYYMMDD = (iso: string) => iso.replace(/-/g, "");

export function urlRegistros(employerIds: string[], inicio: string, fim: string): string {
  const q = new URLSearchParams();
  for (const id of employerIds) q.append("employerId", id);
  q.set("startDate", paraYYYYMMDD(inicio));
  q.set("endDate", paraYYYYMMDD(fim));
  return `${ZORYA_API}/attendance-records?${q.toString()}`;
}

/** Busca os registros de um ou mais empregadores. O Zorya só aceita UM employerId por chamada
 *  (com dois ou mais responde "Não foi possível realizar essa ação."), então consulta um de cada vez e junta. */
export async function buscarRegistros(token: string, employerIds: string[], inicio: string, fim: string, ms = 30_000): Promise<ZoryaColaborador[]> {
  const ids = Array.from(new Set(employerIds.map((i) => i.trim()).filter(Boolean)));
  if (ids.length <= 1) return buscarDeUmEmpregador(token, ids, inicio, fim, ms);
  const todos: ZoryaColaborador[] = [];
  for (const id of ids) todos.push(...(await buscarDeUmEmpregador(token, [id], inicio, fim, ms)));
  return todos;
}

async function buscarDeUmEmpregador(token: string, employerIds: string[], inicio: string, fim: string, ms: number): Promise<ZoryaColaborador[]> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(urlRegistros(employerIds, inicio, fim), { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: ctl.signal });
    if (r.status === 404) return []; // nenhum registro no período
    const corpo = await r.json().catch(() => null);
    if (!r.ok) {
      const msg = (corpo as { message?: string } | null)?.message;
      throw new Error(r.status === 401 || r.status === 403 ? "Token do Zorya inválido ou sem permissão." : msg || `O Zorya respondeu com erro ${r.status}.`);
    }
    return Array.isArray(corpo) ? (corpo as ZoryaColaborador[]) : [];
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("O Zorya demorou demais para responder.");
    throw e;
  } finally { clearTimeout(t); }
}

const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
const empregadorSchema = z.object({ id: z.string().trim().min(1).max(100), nome: z.string().trim().max(100) });
const finalDo = (t: string) => `••••${t.slice(-4)}`;

export const zoryaRouter = router({
  status: protectedProcedure.query(async () => {
    const cfg = await configZorya();
    return { configurado: !!cfg.token, empregadores: cfg.empregadores };
  }),

  config: protectedProcedure.query(async ({ ctx }) => {
    soAdmin(ctx);
    const cfg = await configZorya();
    return { configurado: !!cfg.token, origem: cfg.origem, final: cfg.token ? finalDo(cfg.token) : null, empregadores: cfg.empregadores,
      atualizadoEm: cfg.atualizadoEm ?? null, atualizadoPor: cfg.atualizadoPor ?? null, tabela: await temTabela() };
  }),

  /** Testa o token (novo ou guardado) buscando os registros de hoje dos empregadores informados. */
  /** Diagnóstico (só leitura, só admin): que campos o Zorya manda por funcionário e quais rotas de funcionários existem. */
  diagnostico: protectedProcedure.query(async ({ ctx }) => {
    soAdmin(ctx);
    const cfg = await configZorya();
    if (!cfg.token || !cfg.empregadores.length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Zorya não configurado." });
    const emp = cfg.empregadores[0].id;
    const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
    const get = async (caminho: string) => {
      try {
        const r = await fetch(`${ZORYA_API}${caminho}`, { headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
        const txt = await r.text();
        let corpo: unknown = null; try { corpo = JSON.parse(txt); } catch { /* texto */ }
        const lista = Array.isArray(corpo) ? corpo : Array.isArray((corpo as any)?.data) ? (corpo as any).data : null;
        const primeiro = lista?.[0] ?? (corpo && typeof corpo === "object" ? corpo : null);
        const exemplo = primeiro && typeof primeiro === "object"
          ? Object.fromEntries(Object.entries(primeiro as Record<string, unknown>).map(([k, v]) => [k, Array.isArray(v) ? `[lista ${v.length}]` : v && typeof v === "object" ? `{${Object.keys(v).join(",")}}` : typeof v === "string" && v.length > 40 ? `${v.slice(0, 40)}…` : v]))
          : null;
        // valores distintos de campos que parecem situação
        const situacoes: Record<string, Record<string, number>> = {};
        for (const it of (lista ?? []) as Record<string, unknown>[]) for (const [k, v] of Object.entries(it ?? {})) {
          if (/ativ|status|situa|demiss|deslig|inativ|bloq|excl/i.test(k) && (typeof v !== "object" || v === null)) { (situacoes[k] ??= {})[String(v)] = ((situacoes[k] ??= {})[String(v)] ?? 0) + 1; }
        }
        return { caminho, status: r.status, total: lista?.length ?? null, chaves: exemplo ? Object.keys(exemplo) : null, exemplo, situacoes, texto: corpo ? undefined : txt.slice(0, 200) };
      } catch (e) { return { caminho, erro: (e as Error).message }; }
    };
    const q = (extra = "") => `?employerId=${encodeURIComponent(emp)}${extra}`;
    const d = `&startDate=${hoje.replace(/-/g, "")}&endDate=${hoje.replace(/-/g, "")}`;
    const rotas = [`/attendance-records${q(d)}`, `/employees${q()}`, `/employees`, `/employers/${emp}/employees`, `/collaborators${q()}`, `/workers${q()}`, `/users${q()}`, `/employers`];
    const resultados = [];
    for (const r of rotas) resultados.push(await get(r));
    return resultados;
  }),

  testar: protectedProcedure.input(z.object({ token: z.string().trim().max(500).optional(), empregadores: z.array(z.string().trim().min(1)).min(1, "Informe ao menos um empregador.") }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const token = input.token || (await configZorya()).token;
      if (!token) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o token." });
      const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
      try {
        const r = await buscarRegistros(token, input.empregadores, hoje, hoje);
        return { ok: true, colaboradores: r.length, registros: r.reduce((t, c) => t + (c.registros?.length ?? 0), 0) };
      } catch (e) {
        throw new TRPCError({ code: "BAD_REQUEST", message: (e as Error).message });
      }
    }),

  salvar: protectedProcedure.input(z.object({
    token: z.string().trim().min(10, "Token muito curto").max(500).optional(),
    empregadores: z.array(empregadorSchema).max(50),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    if (!(await temTabela(true))) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Falta criar a tabela \"configuracao\" no banco (migração 20261204_configuracao.sql)." });
    const quem = (ctx as Ctx).systemUser?.nome ?? null;
    const cfg = await configZorya();
    if (input.token) await gravar("zorya.token", cifrar(input.token), quem);
    else if (!cfg.token) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o token." });
    const ids = new Set<string>();
    const lista = input.empregadores.filter((e) => !ids.has(e.id) && ids.add(e.id)).map((e) => ({ id: e.id, nome: e.nome || e.id }));
    await gravar("zorya.empregadores", JSON.stringify(lista), quem);
    limparCache();
    return { ok: true };
  }),

  remover: protectedProcedure.mutation(async ({ ctx }) => {
    soAdmin(ctx);
    if (await temTabela()) await apagar("zorya.token");
    limparCache();
    return { ok: true };
  }),

  /** Registros de ponto do período, com o colaborador do sistema ligado pelo nome. */
  registros: protectedProcedure.input(z.object({
    empregadores: z.array(z.string().trim().min(1)).optional(),
    inicio: dataISO,
    fim: dataISO,
  })).query(async ({ input }) => {
    if (input.fim < input.inicio) throw new TRPCError({ code: "BAD_REQUEST", message: "A data final é anterior à inicial." });
    const cfg = await configZorya();
    if (!cfg.token) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A integração com o Zorya não está configurada." });
    const ids = input.empregadores?.length ? input.empregadores : cfg.empregadores.map((e) => e.id);
    if (!ids.length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Nenhum empregador do Zorya cadastrado." });

    let dados: ZoryaColaborador[];
    let fonte: "zorya" | "copia" = "zorya";
    let aviso: string | null = null;
    try { dados = await buscarRegistros(cfg.token, ids, input.inicio, input.fim); }
    catch (e) {
      // Zorya fora do ar ou com erro: usa a cópia guardada pela sincronização automática, se houver
      const { lerCopia } = await import("./zoryaSync");
      const copia = await lerCopia(input.inicio, input.fim, input.empregadores?.length ? input.empregadores : null).catch(() => null);
      if (!copia) throw new TRPCError({ code: "BAD_REQUEST", message: (e as Error).message });
      dados = copia.dados;
      fonte = "copia";
      aviso = `O Zorya não respondeu agora (${(e as Error).message}). Mostrando a cópia guardada pelo sistema${copia.ultima ? `, sincronizada em ${new Date(copia.ultima).toLocaleString("pt-BR", { timeZone: "America/Bahia" })}` : ""}.`;
    }

    const mapa = await ligarColaboradores(dados.map((d) => d.nome ?? ""));
    return { fonte, aviso, colaboradores: montarColaboradores(dados, mapa) };
  }),
});

export type LigacaoRH = { id: number; nome: string; empresa: string | null; setor: string | null; ativo: boolean };

/**
 * Liga as pessoas do Zorya ao cadastro do RH SEMPRE PELO NOME (sem acentos/maiúsculas/espaços extras).
 * A matrícula do Zorya vem quase sempre vazia, então não é usada. Se houver dois cadastros com o mesmo nome,
 * vale o ativo. Chave do mapa: normalizarNome(nome).
 */
export async function ligarColaboradores(nomesBrutos: string[]): Promise<Map<string, LigacaoRH>> {
  const mapa = new Map<string, LigacaoRH>();
  const nomes = Array.from(new Set(nomesBrutos.map((n) => (n ?? "").trim()).filter(Boolean)));
  if (!nomes.length) return mapa;
  try {
    const db = await getDb();
    if (db) {
      const linhas = (await db.execute(sql`SELECT c."id", c."nome", c."status", e."nome" AS empresa, s."nome" AS setor FROM "colaboradores" c
        LEFT JOIN "empresas" e ON e."id" = c."empresaId" LEFT JOIN "setores" s ON s."id" = c."setorId"`)) as unknown as { id: number; nome: string; status: string; empresa: string | null; setor: string | null }[];
      // Procura primeiro entre os ativos; só cai nos inativos se não achar
      const ativos = linhas.filter((l) => l.status === "ativo");
      const inativos = linhas.filter((l) => l.status !== "ativo");
      for (const n of nomes) {
        const l = acharPorNome(n, ativos) ?? acharPorNome(n, inativos);
        if (l) mapa.set(normalizarNome(n), { id: l.id, nome: l.nome, empresa: l.empresa, setor: l.setor, ativo: l.status === "ativo" });
      }
    }
  } catch (e) { console.error("[zorya] ligação com colaboradores:", (e as Error).message); }
  return mapa;
}

function montarColaboradores(dados: ZoryaColaborador[], mapa: Awaited<ReturnType<typeof ligarColaboradores>>) {
    return dados.map((d) => {
      const local = mapa.get(normalizarNome(d.nome)) ?? null;
      return {
        idfuncionario: d.idfuncionario,
        matricula: d.matricula ?? "",
        nome: d.nome ?? "",
        colaboradorId: local?.id ?? null,
        empresa: local?.empresa ?? null,
        setor: local?.setor ?? null,
        ativo: local ? local.ativo : null,
        registros: (d.registros ?? []).map((r) => ({
          datahora: r.datahora,
          dentrodoraio: typeof r.dentrodoraio === "boolean" ? r.dentrodoraio : null,
          latitude: r.latitude || null,
          longitude: r.longitude || null,
          origem: Number(r.origem),
          protocolo: r.protocolo ?? "",
          status: r.status !== false,
        })).sort((a, b) => String(a.datahora).localeCompare(String(b.datahora))),
      };
    }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
