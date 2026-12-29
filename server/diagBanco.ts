// Diagnóstico do banco: guarda os últimos eventos (falhas, reconexões, pedidos lentos)
// e mostra o estado das conexões, para descobrir por que o banco "cai".
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "./_core/trpc";

type Evento = { em: string; tipo: string; msg: string };
const eventos: Evento[] = [];
const MAX = 120;

export function registrarEventoBanco(tipo: string, msg: string) {
  eventos.push({ em: new Date().toISOString(), tipo, msg: msg.slice(0, 300) });
  if (eventos.length > MAX) eventos.splice(0, eventos.length - MAX);
}

// Pedidos em andamento agora (para ver o que está preso quando trava)
const emAndamento = new Map<number, { rota: string; desde: number }>();
let seq = 0;
export function inicioPedido(rota: string) { const id = ++seq; emAndamento.set(id, { rota, desde: Date.now() }); return id; }
export function fimPedido(id: number, status: number) {
  const p = emAndamento.get(id);
  emAndamento.delete(id);
  if (!p) return;
  const ms = Date.now() - p.desde;
  if (ms >= 8000 || status >= 500) registrarEventoBanco(status >= 500 ? "erro" : "lento", `${p.rota} ${status} ${ms}ms`);
}

// Rotas que podem demorar por esperar serviços de fora (Zorya, IA), não o banco
const LENTAS_OK = /^(zorya|ia|julia|avisos|admissao)/i;
/** Pedidos parados há mais de `ms` que não são de serviços externos. */
export function pedidosPresos(ms: number): string[] {
  const agora = Date.now();
  return Array.from(emAndamento.values()).filter((p) => agora - p.desde > ms && !p.rota.split(",").every((r) => LENTAS_OK.test(r))).map((p) => p.rota);
}

// Últimas consultas enviadas ao banco por conexão (para ver onde trava)
const enviadas = new Map<number, { consulta: string; em: number }>();
export function anotarConsulta(conexao: number, consulta: string) {
  enviadas.set(conexao, { consulta: consulta.replace(/\s+/g, " ").slice(0, 120), em: Date.now() });
}

async function medir<T>(f: () => Promise<T>, ms = 10_000): Promise<{ ms: number; ok: boolean; r?: T; erro?: string }> {
  const t0 = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([f(), new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), ms); })]);
    return { ms: Date.now() - t0, ok: true, r };
  } catch (e) {
    return { ms: Date.now() - t0, ok: false, erro: (e as Error).message };
  } finally { if (timer) clearTimeout(timer); }
}

export async function diagnosticoBanco() {
  const { clienteAtual, modoBanco } = await import("./db");
  const c = clienteAtual();
  const agora = Date.now();
  const base = {
    servidor: {
      noArDesde: new Date(agora - process.uptime() * 1000).toISOString(),
      memoriaMB: Math.round(process.memoryUsage().rss / 1048576),
      bancoHost: (() => { try { const u = new URL(process.env.DATABASE_URL ?? ""); return `${u.hostname}:${u.port || "5432"}`; } catch { return "?"; } })(),
      ultimasConsultas: Array.from(enviadas.entries()).map(([c, v]) => ({ conexao: c, segundos: Math.round((agora - v.em) / 1000), consulta: v.consulta })).sort((a, b) => b.segundos - a.segundos),
      modo: modoBanco(),
      pedidosEmAndamento: Array.from(emAndamento.values()).map((p) => ({ rota: p.rota, segundos: Math.round((agora - p.desde) / 1000) })),
    },
    eventos: eventos.slice().reverse(),
  };
  if (!c) return { ...base, banco: { conectado: false } };
  const latencias = [];
  for (let i = 0; i < 3; i++) latencias.push(await medir(() => c`select 1`));
  const info = await medir(async () => {
    const [mx] = await c`show max_connections`;
    const [tot] = await c`select count(*)::int as n from pg_stat_activity`;
    const porEstado = await c`select coalesce(state,'?') as estado, count(*)::int as n from pg_stat_activity where datname = current_database() group by 1 order by 2 desc`;
    const longas = await c`select round(extract(epoch from now() - query_start))::int as segundos, state as estado, wait_event_type as espera, left(query, 140) as consulta
      from pg_stat_activity where datname = current_database() and state <> 'idle' and pid <> pg_backend_pid() order by query_start limit 8`;
    const [v] = await c`select version() as v, pg_postmaster_start_time() as inicio`;
    return { maxConexoes: Number((mx as any).max_connections), conexoesNoServidor: (tot as any).n, porEstado, longas, versao: String((v as any).v).slice(0, 40), bancoLigadoDesde: (v as any).inicio };
  }, 15_000);
  return { ...base, banco: { conectado: true, latenciasMs: latencias.map((l) => (l.ok ? l.ms : `falhou ${l.erro} ${l.ms}`)), ...(info.ok ? info.r : { erro: info.erro }) } };
}

export const diagRouter = router({
  banco: protectedProcedure.query(async ({ ctx }) => {
    const role = (ctx as any).systemUser?.role ?? ((ctx as any).user?.role === "admin" ? "admin" : "usuario");
    if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administrador" });
    return diagnosticoBanco();
  }),
});
