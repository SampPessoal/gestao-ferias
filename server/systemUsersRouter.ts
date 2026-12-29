import { z } from "zod/v4";
import { parse as parseCookieHeader } from "cookie";
import { TRPCError } from "@trpc/server";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import { getSessionCookieOptions } from "./_core/cookies";
import { ENV } from "./_core/env";
import {
  getSystemUsers,
  createSystemUser,
  updateSystemUser,
  deleteSystemUser,
  resetSystemUserPassword,
  verifySystemUserPassword,
  countSystemAdmins,
  getSystemUserById,
  changeSystemUserPassword,
  revokeSystemUserSessions,
} from "./db";
import {
  createSystemSessionToken,
  isSystemSessionCurrent,
  SYSTEM_SESSION_MAX_AGE_MS,
  verifySystemSessionToken,
} from "./systemSession";

const SYS_COOKIE = "gf_sys_session";

async function getSystemUserForSession(id: number) {
  try {
    const timeout = new Promise<null>((_, reject) =>
      setTimeout(() => reject(new Error('DB timeout')), 5000)
    );
    return await Promise.race([getSystemUserById(id), timeout]);
  } catch {
    return null;
  }
}

// Uma consulta por requisição: a mesma requisição (contexto + rota) reaproveita o resultado.
// Cada requisição nova consulta o banco de novo — a revogação de acesso continua imediata.
const usuarioDaRequisicao = new WeakMap<object, Promise<Awaited<ReturnType<typeof buscarSystemUserDaRequisicao>>>>();
export function getSystemUserFromRequest(req: any) {
  if (!req || typeof req !== "object") return buscarSystemUserDaRequisicao(req);
  let p = usuarioDaRequisicao.get(req);
  if (!p) { p = buscarSystemUserDaRequisicao(req); usuarioDaRequisicao.set(req, p); }
  return p;
}

// Helper: lê o usuário do sistema a partir do cookie JWT próprio
async function buscarSystemUserDaRequisicao(req: any) {
  try {
    // Usa req.headers.cookie diretamente (sem depender do cookie-parser middleware)
    const rawCookies = parseCookieHeader(req.headers?.cookie ?? "");
    // Fallback: aceitar token via Authorization header (para preview em iframe onde cookies são bloqueados)
    const authHeader = req.headers?.authorization;
    const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined;
    const token = rawCookies[SYS_COOKIE] || bearerToken;
    if (!token) return null;
    const payload = verifySystemSessionToken(token, ENV.cookieSecret);
    // Consulta deliberadamente sem cache: uma revogação seletiva precisa valer
    // imediatamente em todas as instâncias, sem reiniciar o serviço.
    const user = await getSystemUserForSession(payload.id);
    if (!user || !user.ativo) return null;
    if (!isSystemSessionCurrent(payload, user)) return null;
    return user;
  } catch {
    return null;
  }
}

export const systemUsersRouter = router({
  // Login com e-mail e senha
  login: publicProcedure
    .input(z.object({
      email: z.string().email().max(254).trim().toLowerCase(),
      senha: z.string().min(1).max(128),
    }))
    .mutation(async ({ input, ctx }) => {
      const timeout = new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error('DB timeout')), 15000)
      );
      const user = await Promise.race([verifySystemUserPassword(input.email, input.senha), timeout]).catch(async () => {
        // Banco travado: troca as conexões para a próxima tentativa já funcionar
        const { reconectarBanco } = await import("./db");
        void reconectarBanco("login sem resposta do banco");
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível. Tente novamente em instantes." });
      });
      if (!user) {
        throw new TRPCError({ code: "UNAUTHORIZED", message: "E-mail ou senha incorretos." });
      }
      const token = createSystemSessionToken(user, ENV.cookieSecret);
      const cookieOpts = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(SYS_COOKIE, token, { ...cookieOpts, maxAge: SYSTEM_SESSION_MAX_AGE_MS });
      return {
        id: user.id,
        nome: user.nome,
        email: user.email,
        role: user.role,
        token,
      };
    }),

  // Esqueci minha senha: manda o link só para usuário cadastrado (resposta sempre igual)
  esqueciSenha: publicProcedure
    .input(z.object({ email: z.string().email().max(254).trim().toLowerCase() }))
    .mutation(async ({ input }) => {
      const { pedirRedefinicao } = await import("./esqueciSenha");
      // Pequena espera fixa: deixa mais lento quem tenta adivinhar e-mails em sequência
      await new Promise((r) => setTimeout(r, 800));
      try {
        return { status: await pedirRedefinicao(input.email) };
      } catch (e: any) {
        console.warn("[esqueci-senha]", e?.message);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não consegui conferir agora. Tente de novo em instantes." });
      }
    }),
  codigoSenhaValido: publicProcedure
    .input(z.object({ token: z.string().max(100) }))
    .query(async ({ input }) => {
      const { codigoValido } = await import("./esqueciSenha");
      return { valido: await codigoValido(input.token) };
    }),
  redefinirSenha: publicProcedure
    .input(z.object({
      token: z.string().max(100),
      novaSenha: z.string().min(8).max(128)
        .regex(/[A-Z]/, "A senha deve conter ao menos uma letra maiúscula")
        .regex(/[0-9]/, "A senha deve conter ao menos um número"),
    }))
    .mutation(async ({ input }) => {
      const { redefinirComCodigo } = await import("./esqueciSenha");
      const ok = await redefinirComCodigo(input.token, input.novaSenha);
      if (!ok) throw new TRPCError({ code: "BAD_REQUEST", message: "Este link venceu ou já foi usado. Peça um novo em \"Esqueci minha senha\"." });
      return { ok: true };
    }),

  // Retorna usuário logado (lê cookie próprio)
  me: publicProcedure.query(async ({ ctx }) => {
    const user = await getSystemUserFromRequest(ctx.req);
    if (!user) return null;
    return { id: user.id, nome: user.nome, email: user.email, role: user.role };
  }),

  // Logout
  logout: publicProcedure.mutation(({ ctx }) => {
    const cookieOpts = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(SYS_COOKIE, { ...cookieOpts, maxAge: -1 });
    return { success: true };
  }),

  // Listar usuários (admin only — verificado via cookie próprio)
  list: publicProcedure.query(async ({ ctx }) => {
    const me = await getSystemUserFromRequest(ctx.req);
    if (!me || me.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    return getSystemUsers();
  }),

  // Criar usuário (admin only)
  create: publicProcedure
    .input(z.object({
      nome: z.string().min(2).max(120).trim(),
      email: z.string().email().max(254).trim().toLowerCase(),
      role: z.enum(["admin", "usuario"]),
    }))
    .mutation(async ({ input, ctx }) => {
      const me = await getSystemUserFromRequest(ctx.req);
      if (!me || me.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const { senhaGerada } = await createSystemUser(input);
      return { senhaGerada };
    }),

  // Editar usuário (admin only)
  update: publicProcedure
    .input(z.object({
      id: z.number().int().positive(),
      nome: z.string().min(2).max(120).trim().optional(),
      email: z.string().email().max(254).trim().toLowerCase().optional(),
      role: z.enum(["admin", "usuario"]).optional(),
      ativo: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const me = await getSystemUserFromRequest(ctx.req);
      if (!me || me.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      // Impede remover o último admin
      if (input.role === "usuario" || input.ativo === false) {
        const target = await getSystemUserById(input.id);
        if (target?.role === "admin") {
          const totalAdmins = await countSystemAdmins();
          if (totalAdmins <= 1) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Não é possível rebaixar o único administrador." });
          }
        }
      }
      const { id, ...data } = input;
      await updateSystemUser(id, data);
      return { success: true };
    }),

  // Resetar senha (admin only)
  resetPassword: publicProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const me = await getSystemUserFromRequest(ctx.req);
      if (!me || me.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const { novaSenha } = await resetSystemUserPassword(input.id);
      return { novaSenha };
    }),

  // Revoga somente as sessões do usuário alvo, sem alterar JWT_SECRET nem outros usuários.
  revokeSessions: publicProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const me = await getSystemUserFromRequest(ctx.req);
      if (!me || me.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      await revokeSystemUserSessions(input.id);
      return { success: true };
    }),

  // Alterar própria senha (qualquer usuário logado)
  changePassword: publicProcedure
    .input(z.object({
      senhaAtual: z.string().min(1).max(128),
      novaSenha: z.string().min(8).max(128)
        .regex(/[A-Z]/, "A senha deve conter ao menos uma letra maiúscula")
        .regex(/[0-9]/, "A senha deve conter ao menos um número"),
    }))
    .mutation(async ({ input, ctx }) => {
      const me = await getSystemUserFromRequest(ctx.req);
      if (!me) throw new TRPCError({ code: "UNAUTHORIZED" });
      // Verifica a senha atual
      const valid = await verifySystemUserPassword(me.email, input.senhaAtual);
      if (!valid) throw new TRPCError({ code: "BAD_REQUEST", message: "Senha atual incorreta." });
      // Aplica a nova senha usando função dedicada (updateSystemUser ignora passwordHash por segurança)
      const sessionVersion = await changeSystemUserPassword(me.id, input.novaSenha);
      const token = createSystemSessionToken({ id: me.id, sessionVersion }, ENV.cookieSecret);
      const cookieOpts = getSessionCookieOptions(ctx.req);
      ctx.res.cookie(SYS_COOKIE, token, { ...cookieOpts, maxAge: SYSTEM_SESSION_MAX_AGE_MS });
      return { success: true, token };
    }),

  // Editar próprio perfil: nome e e-mail (qualquer usuário logado)
  updateProfile: publicProcedure
    .input(z.object({
      nome: z.string().min(2).max(120).trim().optional(),
      email: z.string().email().max(254).trim().toLowerCase().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const me = await getSystemUserFromRequest(ctx.req);
      if (!me) throw new TRPCError({ code: "UNAUTHORIZED" });
      await updateSystemUser(me.id, input);
      return { success: true };
    }),

  // Remover usuário (admin only)
  delete: publicProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const me = await getSystemUserFromRequest(ctx.req);
      if (!me || me.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      // Impede remover o último admin
      const target = await getSystemUserById(input.id);
      if (target?.role === "admin") {
        const totalAdmins = await countSystemAdmins();
        if (totalAdmins <= 1) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Não é possível remover o único administrador." });
        }
      }
      await deleteSystemUser(input.id);
      return { success: true };
    }),
});
