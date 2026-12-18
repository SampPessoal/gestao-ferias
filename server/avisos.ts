// Avisos automáticos por e-mail (todo dia):
//  Para o colaborador (8h): ponto esquecido ontem, férias começando em 7 dias, exame periódico vencendo em 15 dias
//  (e no dia), parabéns no aniversário.
//  Para o gestor do setor (10h, dias úteis): quem ainda não bateu ponto hoje. Sem gestor cadastrado, vai para o RH.
// Cada aviso começa desligado; o RH liga na tela Gestão › Avisos automáticos. Um aviso nunca sai duas vezes no mesmo dia.
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { hojeBahia, somarDias } from "./juliaDia";
import { configEmail, emailSimples, emailValido, enviarEmail, gravarConfig, URL_SISTEMA } from "./email";
import { naoComemora } from "../shared/naoComemora";

export const TIPOS_AVISO = [
  { chave: "pontoEsquecido", rotulo: "Ponto esquecido ontem", para: "colaborador", hora: 8, descricao: "Batida faltando ontem (entrada, almoço ou saída) ou dia de trabalho sem nenhuma batida no Zorya." },
  { chave: "feriasChegando", rotulo: "Férias chegando", para: "colaborador", hora: 8, descricao: "7 dias antes de sair de férias, com as datas de saída e volta." },
  { chave: "exameVencendo", rotulo: "Exame periódico vencendo", para: "colaborador", hora: 8, descricao: "15 dias antes e no dia em que o exame periódico vence." },
  { chave: "aniversario", rotulo: "Parabéns no aniversário", para: "colaborador", hora: 8, descricao: "Mensagem de parabéns no dia (quem não comemora por religião não recebe)." },
  { chave: "gestorNaoBateu", rotulo: "Gestor: quem não bateu ponto hoje", para: "gestor", hora: 10, descricao: "Dias úteis às 10h, para o gestor de cada setor (sem gestor cadastrado, vai para o RH)." },
] as const;
export type TipoAviso = (typeof TIPOS_AVISO)[number]["chave"];

export type ConfigAvisos = { ativos: Partial<Record<TipoAviso, boolean>>; gestores: Record<string, string>; copiaRH: boolean };
export type Aviso = { tipo: TipoAviso; chave: string; para: string[]; nome: string; assunto: string; texto: string[]; botao?: { texto: string; link: string }; semEmail?: boolean };
type Registro = { em: string; tipo: TipoAviso; nome: string; para: string; assunto: string; ok: boolean; erro?: string };

const nomeBonito = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (m) => m.toLowerCase());
const primeiro = (n: string) => nomeBonito(n).split(" ")[0];
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d).slice(0, 10) : "");
const SITUACOES_SEM_PONTO = new Set(["nao_bateu"]);

async function db() { const d = await getDb(); if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" }); return d; }
async function ler<T>(chave: string, padrao: T): Promise<T> {
  const d = await db();
  const [r] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${chave}`)) as unknown as { valor: string }[];
  if (!r) return padrao;
  try { return JSON.parse(r.valor) as T; } catch { return padrao; }
}
export const lerConfigAvisos = () => ler<ConfigAvisos>("avisos.config", { ativos: {}, gestores: {}, copiaRH: false });

/** Caller interno (as rotinas das telas pedem um usuário logado). */
async function chamador() {
  const { appRouter } = await import("./routers");
  const ctx = { user: { id: 0, role: "admin", name: "Avisos automáticos" }, systemUser: { id: 0, role: "admin", nome: "Avisos automáticos" } };
  return appRouter.createCaller(ctx as never);
}

type Colab = { id: number; nome: string; email: string | null; setorId: number | null; setor: string | null; nasc: string | null };
async function ativos(): Promise<Colab[]> {
  const d = await db();
  return (await d.execute(sql`SELECT c."id", c."nome", COALESCE(NULLIF(trim(c."emailCorporativo"), ''), NULLIF(trim(c."emailPessoal"), '')) AS email,
      c."setorId", s."nome" AS setor, to_char(c."dataNascimento", 'YYYY-MM-DD') AS nasc
    FROM "colaboradores" c LEFT JOIN "setores" s ON s."id" = c."setorId" WHERE c."status" = 'ativo'`)) as unknown as Colab[];
}

/** Avisos aos colaboradores de um dia (sem enviar). */
export async function avisosDoColaborador(hoje: string, tipos: Set<TipoAviso>): Promise<Aviso[]> {
  const cs = await ativos();
  const porId = new Map(cs.map((c) => [c.id, c]));
  const out: Aviso[] = [];
  const add = (tipo: TipoAviso, c: Colab, assunto: string, texto: string[]) =>
    out.push({ tipo, chave: `${tipo}:${c.id}`, para: c.email && emailValido(c.email) ? [c.email.trim()] : [], semEmail: !(c.email && emailValido(c.email)), nome: nomeBonito(c.nome), assunto, texto });

  if (tipos.has("pontoEsquecido")) {
    const ontem = somarDias(hoje, -1);
    try {
      const api = await chamador();
      const h = await api.zoryaHoje.hoje({ dia: ontem });
      for (const p of h.pessoas) {
        const c = p.colaboradorId ? porId.get(p.colaboradorId) : undefined;
        const faltas = p.avaliacao?.faltas ?? [];
        if (!c || !faltas.length) continue;
        add("pontoEsquecido", c, `Ponto de ${br(ontem).slice(0, 5)}: faltou bater`, [
          `Olá, ${primeiro(c.nome)}!`,
          `No dia ${br(ontem)} ficou faltando bater: ${faltas.join(", ").toLowerCase()}. Suas batidas: ${p.batidas.filter((b) => b.conta).map((b) => b.hora.slice(0, 5)).join(", ") || "nenhuma"}.`,
          "Se esqueceu, peça o ajuste no app do Zorya ou fale com o RH.",
        ]);
      }
    } catch (e) { console.error("[avisos] ponto de ontem:", (e as Error).message); }
    // Dia de trabalho sem nenhuma batida (pela folha do Zorya, que conhece a escala)
    try {
      const { cadastrosGuardados, lerFolhas, semNenhumPonto } = await import("./zoryaFolha");
      const { ligarColaboradores } = await import("./zorya");
      const { normalizarNome } = await import("../shared/zorya");
      const cads = await cadastrosGuardados();
      const lig = await ligarColaboradores(cads.map((x) => x.nome));
      const folhas = await lerFolhas(cads.map((x) => x.id));
      const ja = new Set(out.filter((a) => a.tipo === "pontoEsquecido").map((a) => a.chave));
      for (const cad of cads) {
        const id = lig.get(normalizarNome(cad.nome))?.id;
        const c = id ? porId.get(id) : undefined;
        const dia = folhas.get(cad.id)?.dias?.[ontem];
        if (!c || ja.has(`pontoEsquecido:${c.id}`) || !semNenhumPonto(dia)) continue;
        ja.add(`pontoEsquecido:${c.id}`);
        add("pontoEsquecido", c, `Ponto de ${br(ontem).slice(0, 5)}: nenhuma batida`, [
          `Olá, ${primeiro(c.nome)}!`,
          `Não encontramos nenhuma batida sua no dia ${br(ontem)} (escala ${dia?.j?.trim() || "do dia"}).`,
          "Se trabalhou, peça o ajuste no app do Zorya. Se faltou, envie o atestado ou a justificativa ao RH.",
        ]);
      }
    } catch (e) { console.error("[avisos] folha do Zorya:", (e as Error).message); }
  }

  if (tipos.has("feriasChegando")) {
    const daqui7 = somarDias(hoje, 7);
    const d = await db();
    const fer = (await d.execute(sql`SELECT "colaboradorId" AS id, to_char("dataSaida", 'YYYY-MM-DD') AS saida, to_char("dataRetorno", 'YYYY-MM-DD') AS volta
      FROM "historicoFerias" WHERE "dataSaida" = ${daqui7}::date AND COALESCE("diasGozados", 1) > 0`)) as unknown as { id: number; saida: string; volta: string | null }[];
    for (const f of fer) {
      const c = porId.get(Number(f.id));
      if (!c) continue;
      add("feriasChegando", c, "Suas férias começam em 7 dias", [
        `Olá, ${primeiro(c.nome)}!`,
        `Suas férias começam em ${br(f.saida)}${f.volta ? ` e você volta em ${br(f.volta)}` : ""}.`,
        "Deixe suas pendências organizadas e combine com seu gestor quem cobre suas atividades. Boas férias!",
      ]);
    }
  }

  if (tipos.has("exameVencendo")) {
    const { getExamesPeriodicos } = await import("./db");
    const alvo = new Set([somarDias(hoje, 15), hoje]);
    const anos = Array.from(new Set([hoje.slice(0, 4), somarDias(hoje, 15).slice(0, 4)])).map(Number);
    const vistos = new Set<number>();
    for (const ano of anos) {
      for (const e of await getExamesPeriodicos(ano)) {
        const c = porId.get(e.colaboradorId);
        if (!c || vistos.has(c.id) || !e.proximoExame || !alvo.has(e.proximoExame) || e.realizou) continue;
        vistos.add(c.id);
        const hojeVence = e.proximoExame === hoje;
        add("exameVencendo", c, hojeVence ? "Seu exame periódico vence hoje" : "Seu exame periódico vence em 15 dias", [
          `Olá, ${primeiro(c.nome)}!`,
          `Seu exame periódico ${hojeVence ? "vence hoje" : `vence em ${br(e.proximoExame)}`}. Procure o RH para agendar.`,
        ]);
      }
    }
  }

  if (tipos.has("aniversario")) {
    for (const c of cs) {
      if (!c.nasc || c.nasc.slice(5) !== hoje.slice(5) || naoComemora(c.id)) continue;
      add("aniversario", c, `Feliz aniversário, ${primeiro(c.nome)}! 🎉`, [
        `Parabéns, ${primeiro(c.nome)}!`,
        "Toda a equipe deseja um dia muito especial e um novo ano cheio de saúde, alegria e conquistas.",
      ]);
    }
  }
  return out;
}

/** Aviso aos gestores: quem ainda não bateu ponto hoje, por setor. */
export async function avisosDoGestor(hoje: string, cfgAv: ConfigAvisos, rh: string[]): Promise<Aviso[]> {
  const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  if (dow === 0 || dow === 6) return [];
  const cs = await ativos();
  const porId = new Map(cs.map((c) => [c.id, c]));
  const api = await chamador();
  const h = await api.zoryaHoje.hoje({ dia: hoje });
  const porSetor = new Map<string, { setorId: number | null; setor: string; nomes: string[] }>();
  for (const p of h.pessoas) {
    if (!p.noRH || !SITUACOES_SEM_PONTO.has(p.situacao)) continue;
    const c = p.colaboradorId ? porId.get(p.colaboradorId) : undefined;
    const k = String(c?.setorId ?? "sem");
    const g = porSetor.get(k) ?? { setorId: c?.setorId ?? null, setor: c?.setor ?? "Sem setor", nomes: [] };
    g.nomes.push(nomeBonito(p.nome));
    porSetor.set(k, g);
  }
  // Junta setores do mesmo gestor num e-mail só
  const porEmail = new Map<string, { setores: string[]; nomes: string[]; doRH: boolean }>();
  for (const g of Array.from(porSetor.values())) {
    const gestor = g.setorId != null ? cfgAv.gestores[String(g.setorId)] : undefined;
    const destinos = gestor && emailValido(gestor) ? [gestor.trim()] : rh;
    for (const e of destinos) {
      const x = porEmail.get(e) ?? { setores: [], nomes: [], doRH: !gestor };
      x.setores.push(g.setor);
      x.nomes.push(...g.nomes.map((n) => `${n} (${g.setor})`));
      porEmail.set(e, x);
    }
  }
  return Array.from(porEmail.entries()).map(([email, x]) => ({
    tipo: "gestorNaoBateu" as const, chave: `gestorNaoBateu:${email}`, para: [email], nome: x.doRH ? "RH" : `Gestor de ${x.setores.join(", ")}`,
    assunto: `Ponto de hoje: ${x.nomes.length} pessoa(s) ainda não bateram`,
    texto: [`Até agora, ${x.nomes.length} pessoa(s) ${x.setores.length > 1 ? "dos setores" : "do setor"} ${x.setores.join(", ")} ainda não bateram o ponto hoje (${br(hoje)}):`, x.nomes.sort().join(" · ")],
    botao: { texto: "Ver o ponto de hoje", link: `${URL_SISTEMA}/zorya/registros-ponto` },
  }));
}

/** Monta os avisos de agora (tipos ligados e da hora certa), tirando os que já saíram hoje. */
export async function avisosPendentes(hoje = hojeBahia(), opts: { todos?: boolean; horaAgora?: number } = {}) {
  const cfgAv = await lerConfigAvisos();
  const email = await configEmail();
  const hora = opts.horaAgora ?? 24;
  const ligados = new Set<TipoAviso>(TIPOS_AVISO.filter((t) => (opts.todos || cfgAv.ativos[t.chave]) && hora >= t.hora).map((t) => t.chave));
  const enviados = new Set(await ler<string[]>(`avisos.enviados:${hoje}`, []));
  const lista = [
    ...(await avisosDoColaborador(hoje, ligados)),
    ...(ligados.has("gestorNaoBateu") ? await avisosDoGestor(hoje, cfgAv, email.rh).catch((e) => { console.error("[avisos] gestor:", (e as Error).message); return []; }) : []),
  ];
  return { lista: lista.filter((a) => !enviados.has(a.chave)), jaEnviados: enviados.size, cfgAv, email };
}

let _rodando = false;
/** Envia os avisos pendentes de hoje (cópia para o RH quando marcado). */
export async function enviarAvisos(horaAgora?: number): Promise<{ enviados: number; falhas: number; semEmail: number }> {
  if (_rodando) return { enviados: 0, falhas: 0, semEmail: 0 };
  _rodando = true;
  try {
    const hoje = hojeBahia();
    const { lista, cfgAv, email } = await avisosPendentes(hoje, { horaAgora });
    if (!email.pronto || !lista.length) return { enviados: 0, falhas: 0, semEmail: 0 };
    const enviados = new Set(await ler<string[]>(`avisos.enviados:${hoje}`, []));
    const hist = await ler<Registro[]>("avisos.historico", []);
    let ok = 0, falhas = 0, semEmail = 0;
    for (const a of lista) {
      if (!a.para.length) { semEmail++; enviados.add(a.chave); hist.unshift({ em: new Date().toISOString(), tipo: a.tipo, nome: a.nome, para: "—", assunto: a.assunto, ok: false, erro: "Sem e-mail no cadastro" }); continue; }
      const cc = cfgAv.copiaRH && a.tipo !== "gestorNaoBateu" ? email.rh : [];
      const r = await enviarEmail({ para: [...a.para, ...cc], assunto: a.assunto, html: emailSimples(a.assunto, a.texto, a.botao), texto: [...a.texto, a.botao?.link ?? ""].join("\n") }, email);
      hist.unshift({ em: new Date().toISOString(), tipo: a.tipo, nome: a.nome, para: a.para.join(", "), assunto: a.assunto, ok: r.ok, erro: r.erro });
      if (r.ok) { ok++; enviados.add(a.chave); } else falhas++;
      await new Promise((res) => setTimeout(res, 600)); // a Resend aceita poucos envios por segundo
    }
    await gravarConfig(`avisos.enviados:${hoje}`, JSON.stringify(Array.from(enviados)), "Avisos automáticos");
    await gravarConfig("avisos.historico", JSON.stringify(hist.slice(0, 300)), "Avisos automáticos");
    console.log(`[avisos] ${ok} enviado(s), ${falhas} falha(s), ${semEmail} sem e-mail`);
    return { enviados: ok, falhas, semEmail };
  } finally { _rodando = false; }
}

let _agendado: ReturnType<typeof setInterval> | null = null;
/** Confere a cada 30 min; os avisos do colaborador saem a partir das 8h e o do gestor a partir das 10h (Salvador). */
export function agendarAvisos() {
  if (_agendado) return;
  const conferir = async () => {
    const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bahia", hour: "2-digit", hour12: false }).format(new Date()));
    if (hora < 8 || hora > 18) return;
    const cfgAv = await lerConfigAvisos().catch(() => null);
    if (!cfgAv || !Object.values(cfgAv.ativos).some(Boolean)) return;
    await enviarAvisos(hora).catch((e) => console.error("[avisos]", (e as Error).message));
  };
  _agendado = setInterval(() => { void conferir(); }, 30 * 60_000);
  setTimeout(() => { void conferir(); }, 3 * 60_000);
}

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { name?: string; role?: string } | null };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}
const quem = (ctx: unknown) => (ctx as Ctx).systemUser?.nome ?? (ctx as Ctx).user?.name ?? null;

export const avisosRouter = router({
  config: protectedProcedure.query(async ({ ctx }) => {
    soAdmin(ctx);
    const [cfgAv, email, hist, d] = await Promise.all([lerConfigAvisos(), configEmail(), ler<Registro[]>("avisos.historico", []), db()]);
    const setores = (await d.execute(sql`SELECT s."id", s."nome", e."nome" AS empresa, (SELECT count(*)::int FROM "colaboradores" c WHERE c."setorId" = s."id" AND c."status" = 'ativo') AS ativos
      FROM "setores" s LEFT JOIN "empresas" e ON e."id" = s."empresaId" ORDER BY s."nome"`)) as unknown as { id: number; nome: string; empresa: string | null; ativos: number }[];
    const [semEmail] = (await d.execute(sql`SELECT count(*)::int AS n FROM "colaboradores" WHERE "status" = 'ativo'
      AND COALESCE(NULLIF(trim("emailCorporativo"), ''), NULLIF(trim("emailPessoal"), '')) IS NULL`)) as unknown as { n: number }[];
    return {
      tipos: TIPOS_AVISO, ativos: cfgAv.ativos, gestores: cfgAv.gestores, copiaRH: cfgAv.copiaRH,
      email: { pronto: email.pronto, origem: email.origem, de: email.de, rh: email.rh, remetenteTeste: /resend\.dev/i.test(email.de) },
      setores: setores.filter((s) => Number(s.ativos) > 0), semEmail: Number(semEmail?.n ?? 0), historico: hist.slice(0, 60),
    };
  }),
  salvar: protectedProcedure.input(z.object({
    ativos: z.record(z.string(), z.boolean()).optional(),
    gestores: z.record(z.string(), z.string().max(200)).optional(),
    copiaRH: z.boolean().optional(),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const atual = await lerConfigAvisos();
    const gestores = input.gestores ? Object.fromEntries(Object.entries(input.gestores).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)) : atual.gestores;
    const ruim = Object.values(gestores).map(String).find((e) => !emailValido(e));
    if (ruim) throw new TRPCError({ code: "BAD_REQUEST", message: `E-mail inválido: ${ruim}` });
    const novo: ConfigAvisos = { ativos: { ...atual.ativos, ...(input.ativos ?? {}) }, gestores, copiaRH: input.copiaRH ?? atual.copiaRH };
    await gravarConfig("avisos.config", JSON.stringify(novo), quem(ctx));
    return novo;
  }),
  salvarEmail: protectedProcedure.input(z.object({
    chave: z.string().max(200).nullable().optional(),
    remetente: z.string().max(200).nullable().optional(),
    rh: z.string().max(1000).nullable().optional(),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    if (input.chave !== undefined) {
      const k = input.chave?.trim() || null;
      if (k && !/^re_[A-Za-z0-9_]{10,}$/.test(k)) throw new TRPCError({ code: "BAD_REQUEST", message: "A chave da Resend começa com \"re_\"." });
      await gravarConfig("email.resendKey", k, quem(ctx));
    }
    if (input.remetente !== undefined) await gravarConfig("email.remetente", input.remetente?.trim() || null, quem(ctx));
    if (input.rh !== undefined) {
      const lista = (input.rh ?? "").split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
      const ruim = lista.find((e) => !emailValido(e));
      if (ruim) throw new TRPCError({ code: "BAD_REQUEST", message: `E-mail inválido: ${ruim}` });
      await gravarConfig("email.rh", lista.length ? lista.join(",") : null, quem(ctx));
    }
    return { ok: true };
  }),
  /** O que sairia hoje (todos os tipos, ligados ou não), sem enviar. */
  previa: protectedProcedure.query(async ({ ctx }) => {
    soAdmin(ctx);
    const { lista, jaEnviados, cfgAv } = await avisosPendentes(hojeBahia(), { todos: true });
    return { jaEnviados, avisos: lista.map((a) => ({ tipo: a.tipo, ligado: !!cfgAv.ativos[a.tipo], nome: a.nome, para: a.para.join(", "), semEmail: !!a.semEmail, assunto: a.assunto, texto: a.texto.join(" ") })) };
  }),
  enviarAgora: protectedProcedure.mutation(async ({ ctx }) => {
    soAdmin(ctx);
    const email = await configEmail();
    if (!email.pronto) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Falta a chave do serviço de e-mail (Resend)." });
    return enviarAvisos();
  }),
  testar: protectedProcedure.input(z.object({ para: z.string().max(200) })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    if (!emailValido(input.para)) throw new TRPCError({ code: "BAD_REQUEST", message: "E-mail inválido." });
    const r = await enviarEmail({ para: [input.para.trim()], assunto: "Teste do Gestão RH", html: emailSimples("Teste do Gestão RH", ["Se você recebeu este e-mail, o envio está funcionando. ✓"]), texto: "Se você recebeu este e-mail, o envio está funcionando." });
    if (!r.ok) throw new TRPCError({ code: "BAD_REQUEST", message: r.erro ?? "Não foi enviado." });
    return { ok: true };
  }),
});
