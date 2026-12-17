// Admissão digital: convite com link (sem login) para o novo colaborador preencher os dados e mandar as fotos dos
// documentos pelo celular. O RH confere e cria o cadastro com um clique (com registro de empregado, banco e
// dependentes); a ficha de registro sai pronta no modelo da empresa.
// Guardado na tabela "configuracao": "admissao:<token>" (dados) e "admissaoDoc:<token>:<tipo>" (cada foto/PDF).
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { hojeBahia, somarDias } from "./juliaDia";
import { CAMPOS_ADMISSAO, cpfValido, DOCS_ADMISSAO, pendenciasAdmissao, so, type DependenteAdmissao, type StatusAdmissao } from "../shared/admissaoDigital";

const P = "admissao:";
const PD = "admissaoDoc:";
export const VALIDADE_DIAS = 15;
const MAX_DOC = 1_450_000; // o corpo da requisição tem limite de 2 MB

export type Convite = { nome: string; celular: string | null; email: string | null; empresaId: number | null; setorId: number | null; cargo: string | null; admissaoPrevista: string | null };
export type Admissao = {
  token: string; status: StatusAdmissao; criadoEm: string; criadoPor: string | null; validoAte: string;
  convite: Convite; dados: Record<string, string>; dependentes: DependenteAdmissao[];
  docs: Record<string, { nome: string; mime: string; tamanho: number; em: string }>;
  enviadoEm: string | null; colaboradorId: number | null; obsRH: string | null;
};

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { name?: string; role?: string } | null };
const quem = (ctx: unknown) => (ctx as Ctx).systemUser?.nome ?? (ctx as Ctx).user?.name ?? null;
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}
async function db() { const d = await getDb(); if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" }); return d; }
async function gravar(chave: string, valor: string, por: string | null) {
  const d = await db();
  await d.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${chave}, ${valor}, now(), ${por})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}
async function ler(token: string): Promise<Admissao | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const d = await db();
  const [r] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${P + token}`)) as unknown as { valor: string }[];
  if (!r) return null;
  try { return JSON.parse(r.valor) as Admissao; } catch { return null; }
}
const salvar = (a: Admissao, por: string | null) => gravar(P + a.token, JSON.stringify(a), por);

/** Convite aberto para o candidato? (não cancelado, não concluído, dentro da validade). */
function aberto(a: Admissao | null): a is Admissao {
  return !!a && a.status !== "cancelado" && a.status !== "concluido" && a.validoAte >= hojeBahia();
}
async function abertoOuErro(token: string): Promise<Admissao> {
  const a = await ler(token);
  if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Link inválido. Peça um novo link ao RH." });
  if (a.status === "concluido") throw new TRPCError({ code: "BAD_REQUEST", message: "Esta admissão já foi concluída pelo RH. Obrigado!" });
  if (!aberto(a)) throw new TRPCError({ code: "BAD_REQUEST", message: "Este link venceu ou foi cancelado. Peça um novo link ao RH." });
  return a;
}

const dadosSchema = z.record(z.string().max(60), z.string().max(300));
const depSchema = z.object({
  nome: z.string().trim().min(2).max(200),
  parentesco: z.enum(["conjuge", "filho", "filha", "enteado", "outro"]),
  dataNascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  cpf: z.string().max(14).nullable(),
});
const limparDados = (d: Record<string, string>) => {
  const ok = new Set(CAMPOS_ADMISSAO.map((c) => c.chave));
  return Object.fromEntries(Object.entries(d).filter(([k]) => ok.has(k)).map(([k, v]) => [k, v.trim()]));
};
const ARQUIVO = z.string().max(MAX_DOC, "Arquivo grande demais (até ~1 MB).").regex(/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/, "Envie uma foto (JPG/PNG) ou PDF.");

/** O que o candidato vê (sem dados internos). */
function visaoPublica(a: Admissao, empresa: string | null) {
  return {
    nome: a.convite.nome, empresa, cargo: a.convite.cargo, validoAte: a.validoAte, status: a.status,
    dados: a.dados, dependentes: a.dependentes, docs: Object.fromEntries(Object.entries(a.docs).map(([k, v]) => [k, { nome: v.nome, em: v.em }])),
    falta: pendenciasAdmissao(a.dados, a.docs),
  };
}
async function nomeEmpresa(id: number | null) {
  if (!id) return null;
  const d = await db();
  const [e] = (await d.execute(sql`SELECT "nome" FROM "empresas" WHERE "id" = ${id}`)) as unknown as { nome: string }[];
  return e?.nome ?? null;
}

// ── Público (link do candidato) ──
export const admissaoPublicaRouter = router({
  ver: publicProcedure.input(z.object({ token: z.string().max(64) })).query(async ({ input }) => {
    const a = await abertoOuErro(input.token);
    return visaoPublica(a, await nomeEmpresa(a.convite.empresaId));
  }),
  salvar: publicProcedure.input(z.object({ token: z.string().max(64), dados: dadosSchema, dependentes: z.array(depSchema).max(15) })).mutation(async ({ input }) => {
    const a = await abertoOuErro(input.token);
    if (a.status === "enviado") throw new TRPCError({ code: "BAD_REQUEST", message: "Você já enviou. Se precisar corrigir algo, fale com o RH." });
    a.dados = { ...a.dados, ...limparDados(input.dados) };
    a.dependentes = input.dependentes.map((d) => ({ ...d, cpf: d.cpf ? so(d.cpf) : null }));
    if (a.status === "aguardando") a.status = "preenchendo";
    await salvar(a, `Candidato: ${a.convite.nome}`);
    return { falta: pendenciasAdmissao(a.dados, a.docs) };
  }),
  enviarDoc: publicProcedure.input(z.object({ token: z.string().max(64), tipo: z.string().max(40), nome: z.string().max(120), arquivo: ARQUIVO })).mutation(async ({ input }) => {
    const a = await abertoOuErro(input.token);
    if (a.status === "enviado") throw new TRPCError({ code: "BAD_REQUEST", message: "Você já enviou. Se precisar corrigir algo, fale com o RH." });
    if (!DOCS_ADMISSAO.some((d) => d.tipo === input.tipo)) throw new TRPCError({ code: "BAD_REQUEST", message: "Documento desconhecido." });
    const mime = input.arquivo.slice(5, input.arquivo.indexOf(";"));
    await gravar(`${PD}${a.token}:${input.tipo}`, input.arquivo, `Candidato: ${a.convite.nome}`);
    a.docs[input.tipo] = { nome: input.nome, mime, tamanho: input.arquivo.length, em: new Date().toISOString() };
    if (a.status === "aguardando") a.status = "preenchendo";
    await salvar(a, `Candidato: ${a.convite.nome}`);
    return { falta: pendenciasAdmissao(a.dados, a.docs) };
  }),
  removerDoc: publicProcedure.input(z.object({ token: z.string().max(64), tipo: z.string().max(40) })).mutation(async ({ input }) => {
    const a = await abertoOuErro(input.token);
    if (a.status === "enviado") throw new TRPCError({ code: "BAD_REQUEST", message: "Você já enviou." });
    delete a.docs[input.tipo];
    const d = await db();
    await d.execute(sql`DELETE FROM "configuracao" WHERE "chave" = ${`${PD}${a.token}:${input.tipo}`}`);
    await salvar(a, `Candidato: ${a.convite.nome}`);
    return { falta: pendenciasAdmissao(a.dados, a.docs) };
  }),
  concluir: publicProcedure.input(z.object({ token: z.string().max(64) })).mutation(async ({ input }) => {
    const a = await abertoOuErro(input.token);
    const falta = pendenciasAdmissao(a.dados, a.docs);
    if (falta.length) throw new TRPCError({ code: "BAD_REQUEST", message: `Ainda falta: ${falta.slice(0, 6).join(", ")}${falta.length > 6 ? "…" : ""}` });
    a.status = "enviado";
    a.enviadoEm = new Date().toISOString();
    await salvar(a, `Candidato: ${a.convite.nome}`);
    // Avisa o RH por e-mail, se o envio estiver configurado
    try {
      const { configEmail, enviarEmail, emailSimples, URL_SISTEMA } = await import("./email");
      const c = await configEmail();
      if (c.pronto && c.rh.length) await enviarEmail({ para: c.rh, assunto: `Admissão digital: ${a.convite.nome} enviou os dados`, html: emailSimples("Admissão digital", [`${a.convite.nome} terminou de preencher os dados e mandou os documentos.`, "Confira e crie o cadastro."], { texto: "Abrir admissão digital", link: `${URL_SISTEMA}/admissao-digital` }), texto: `${a.convite.nome} enviou os dados da admissão. ${URL_SISTEMA}/admissao-digital` }, c);
    } catch { /* sem e-mail */ }
    return { ok: true };
  }),
});

// ── RH ──
const conviteSchema = z.object({
  nome: z.string().trim().min(3).max(150),
  celular: z.string().max(30).nullable(),
  email: z.string().max(200).nullable(),
  empresaId: z.number().int().positive().nullable(),
  setorId: z.number().int().positive().nullable(),
  cargo: z.string().max(150).nullable(),
  admissaoPrevista: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

export async function listarAdmissoes(): Promise<Admissao[]> {
  const d = await db();
  const linhas = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" LIKE ${P + "%"}`)) as unknown as { valor: string }[];
  const out: Admissao[] = [];
  for (const l of linhas) { try { out.push(JSON.parse(l.valor) as Admissao); } catch { /* ignora */ } }
  return out.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

/** Monta o cadastro do colaborador a partir do que o candidato preencheu. */
export function montarCadastro(a: Admissao, extra: { admissao: string; empresaId: number; setorId: number | null; cargo: string | null }) {
  const v = (k: string) => (a.dados[k] ?? "").trim() || null;
  const filhos = a.dependentes.filter((d) => d.parentesco === "filho" || d.parentesco === "filha" || d.parentesco === "enteado").length;
  const nasc = v("dataNascimento");
  const idade = nasc ? Math.floor((Date.parse(extra.admissao) - Date.parse(nasc)) / (365.25 * 86_400_000)) : null;
  return {
    nome: (v("nome") ?? a.convite.nome).toUpperCase(), empresaId: extra.empresaId, setorId: extra.setorId, admissao: extra.admissao, cargo: extra.cargo,
    cpf: so(v("cpf")) || null, rg: v("rg"), dataNascimento: nasc, celular: v("celular"), sexo: v("sexo") as never, estadoCivil: v("estadoCivil") as never,
    nacionalidade: v("nacionalidade") ?? "Brasileira", naturalidade: v("naturalidade"), temFilhos: filhos > 0, qtdFilhos: filhos, idadeAdmissao: idade,
    nomePai: v("nomePai"), nomeMae: v("nomeMae"), contatoEmergenciaNome: v("contatoEmergenciaNome"), contatoEmergenciaTelefone: v("contatoEmergenciaTelefone"),
    rgExpedicao: v("rgExpedicao"), rgOrgaoExpedidor: v("rgOrgaoExpedidor"),
    enderecoLogradouro: v("enderecoLogradouro"), enderecoNumero: v("enderecoNumero"), enderecoComplemento: v("enderecoComplemento"), enderecoBairro: v("enderecoBairro"),
    enderecoCidade: v("enderecoCidade"), enderecoEstado: v("enderecoEstado"), enderecoCep: v("enderecoCep"),
    tituloEleitor: v("tituloEleitor"), zonaEleitoral: v("zonaEleitoral"), secaoEleitoral: v("secaoEleitoral"), pis: v("pis"), ctpsNumero: v("ctpsNumero"), ctpsSerie: v("ctpsSerie"),
    registro: {
      campos: Object.fromEntries(([["raca", v("raca")], ["grauInstrucao", v("grauInstrucao")], ["emailPessoal", v("emailPessoal")], ["ctpsUf", v("ctpsUf")]] as const).filter(([, x]) => x)),
      dependentes: a.dependentes.map((d) => ({ nome: d.nome, parentesco: d.parentesco, dataNascimento: d.dataNascimento, cpf: d.cpf && so(d.cpf).length === 11 ? so(d.cpf) : null, rg: null, dependenteIR: false })),
      complementos: Object.fromEntries(([["estado", v("estado")], ["bancoNome", v("bancoNome")], ["bancoAgencia", v("bancoAgencia")], ["bancoConta", v("bancoConta")],
        ["bancoTipoConta", v("bancoTipoConta")], ["bancoChavePix", v("bancoChavePix")], ["bancoTipoChavePix", v("bancoTipoChavePix")]] as const).filter(([, x]) => x)),
    },
  };
}

export const admissaoDigitalRouter = router({
  listar: protectedProcedure.query(async ({ ctx }) => {
    soAdmin(ctx);
    const hoje = hojeBahia();
    return (await listarAdmissoes()).map((a) => ({
      token: a.token, nome: a.convite.nome, cargo: a.convite.cargo, empresaId: a.convite.empresaId, setorId: a.convite.setorId, celular: a.convite.celular, email: a.convite.email,
      admissaoPrevista: a.convite.admissaoPrevista, status: a.status, criadoEm: a.criadoEm, criadoPor: a.criadoPor, validoAte: a.validoAte, vencido: a.validoAte < hoje,
      enviadoEm: a.enviadoEm, colaboradorId: a.colaboradorId, docs: Object.keys(a.docs).length, falta: pendenciasAdmissao(a.dados, a.docs).length,
    }));
  }),
  criar: protectedProcedure.input(conviteSchema).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const token = randomBytes(18).toString("base64url");
    const a: Admissao = {
      token, status: "aguardando", criadoEm: new Date().toISOString(), criadoPor: quem(ctx), validoAte: somarDias(hojeBahia(), VALIDADE_DIAS),
      convite: { ...input, nome: input.nome.trim() }, dados: { nome: input.nome.trim(), ...(input.celular ? { celular: input.celular } : {}), ...(input.email ? { emailPessoal: input.email } : {}) },
      dependentes: [], docs: {}, enviadoEm: null, colaboradorId: null, obsRH: null,
    };
    await salvar(a, quem(ctx));
    return { token };
  }),
  ver: protectedProcedure.input(z.object({ token: z.string().max(64) })).query(async ({ input, ctx }) => {
    soAdmin(ctx);
    const a = await ler(input.token);
    if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Admissão não encontrada." });
    return { ...a, falta: pendenciasAdmissao(a.dados, a.docs), cpfOk: cpfValido(a.dados.cpf) };
  }),
  doc: protectedProcedure.input(z.object({ token: z.string().max(64), tipo: z.string().max(40) })).query(async ({ input, ctx }) => {
    soAdmin(ctx);
    const d = await db();
    const [r] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${`${PD}${input.token}:${input.tipo}`}`)) as unknown as { valor: string }[];
    return { arquivo: r?.valor ?? null };
  }),
  /** Reabre para o candidato corrigir (volta para "preenchendo") e renova a validade. */
  reabrir: protectedProcedure.input(z.object({ token: z.string().max(64), obs: z.string().max(500).nullable() })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const a = await ler(input.token);
    if (!a || a.status === "concluido") throw new TRPCError({ code: "BAD_REQUEST", message: "Não dá para reabrir." });
    a.status = "preenchendo"; a.validoAte = somarDias(hojeBahia(), VALIDADE_DIAS); a.obsRH = input.obs?.trim() || null;
    await salvar(a, quem(ctx));
    return { ok: true };
  }),
  cancelar: protectedProcedure.input(z.object({ token: z.string().max(64) })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const a = await ler(input.token);
    if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Admissão não encontrada." });
    a.status = "cancelado";
    await salvar(a, quem(ctx));
    return { ok: true };
  }),
  /** Cria o colaborador com tudo o que o candidato mandou (mesma rotina do cadastro normal). */
  efetivar: protectedProcedure.input(z.object({
    token: z.string().max(64), admissao: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), empresaId: z.number().int().positive(),
    setorId: z.number().int().positive().nullable(), cargo: z.string().max(150).nullable(),
  })).mutation(async ({ input, ctx }): Promise<{ colaboradorId: number }> => {
    soAdmin(ctx);
    const a = await ler(input.token);
    if (!a) throw new TRPCError({ code: "NOT_FOUND", message: "Admissão não encontrada." });
    if (a.status === "concluido" && a.colaboradorId) return { colaboradorId: a.colaboradorId };
    const d = await db();
    const cpf = so(a.dados.cpf);
    if (cpf.length === 11) {
      const [ja] = (await d.execute(sql`SELECT "id", "nome", "status" FROM "colaboradores" WHERE regexp_replace(coalesce("cpf", ''), '[^0-9]', '', 'g') = ${cpf} LIMIT 1`)) as unknown as { id: number; nome: string; status: string }[];
      if (ja) throw new TRPCError({ code: "CONFLICT", message: `Já existe um cadastro com esse CPF: ${ja.nome} (${ja.status}). Se for recontratação, reative o cadastro antigo.` });
    }
    // Mesma rotina do cadastro normal (import dinâmico tipado à parte para não criar referência circular)
    const { appRouter } = (await import("./routers")) as unknown as { appRouter: { createCaller: (c: unknown) => { colaboradores: { create: (x: unknown) => Promise<{ id?: number } | null> } } } };
    const novo = await appRouter.createCaller(ctx).colaboradores.create(montarCadastro(a, input));
    const id: number | null = novo?.id ?? null;
    if (!id) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não consegui criar o cadastro." });
    a.status = "concluido"; a.colaboradorId = id;
    await salvar(a, quem(ctx));
    // Foto 3x4 vira a foto do card de aniversário (se for imagem)
    try {
      const [f] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${`${PD}${a.token}:foto3x4`}`)) as unknown as { valor: string }[];
      if (f?.valor?.startsWith("data:image/") && f.valor.length < 1_500_000) {
        await d.execute(sql`INSERT INTO "aniversarioFoto" ("colaboradorId", "foto", "atualizadoEm", "enviadoPor") VALUES (${id}, ${f.valor}, now(), ${quem(ctx)})
          ON CONFLICT ("colaboradorId") DO NOTHING`);
      }
    } catch { /* tabela das fotos pode não existir */ }
    // Documentos que o candidato mandou vão para a aba Documentos da ficha
    try { await (await import("./documentosColaborador")).copiarDaAdmissao(a.token, id, quem(ctx)); } catch (e) { console.error("[admissao] copiar documentos:", e); }
    return { colaboradorId: id };
  }),
});
