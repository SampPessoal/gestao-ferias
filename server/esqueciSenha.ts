// "Esqueci minha senha": só usuários JÁ cadastrados recebem o e-mail, e sempre no e-mail do cadastro.
// O link leva um código de uso único que vale 30 minutos. Se o e-mail não for de ninguém, a tela avisa
// "E-mail não identificado" e nada é enviado.
import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { changeSystemUserPassword, getDb, getSystemUserByEmail } from "./db";
import { enviarEmail, URL_SISTEMA } from "./email";

const VALIDADE_MS = 30 * 60 * 1000;
const INTERVALO_MS = 2 * 60 * 1000; // no máximo um e-mail a cada 2 minutos por pessoa
const hash = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
const CH_TOKEN = "resetSenha:", CH_ULTIMO = "resetSenhaUltimo:";

async function lerConfig(chave: string): Promise<string | null> {
  const d = await getDb(); if (!d) throw new Error("Banco indisponível");
  const r = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${chave}`)) as unknown as { valor: string }[];
  return r[0]?.valor ?? null;
}
async function gravarConfig(chave: string, valor: string) {
  const d = await getDb(); if (!d) throw new Error("Banco indisponível");
  await d.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${chave}, ${valor}, now(), ${"esqueci-senha"})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now()`);
}
async function apagarConfig(chave: string) {
  const d = await getDb(); if (!d) return;
  await d.execute(sql`DELETE FROM "configuracao" WHERE "chave" = ${chave}`);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Pede o link. Só manda e-mail se o e-mail for de um usuário ativo do sistema. */
export type ResultadoPedido = "enviado" | "naoIdentificado" | "aguarde" | "falhaEnvio";
export async function pedirRedefinicao(email: string): Promise<ResultadoPedido> {
  const user = await getSystemUserByEmail(email);
  if (!user || !(user as any).ativo) return "naoIdentificado"; // não é usuário do sistema: não manda nada
  const ultimo = Number(await lerConfig(CH_ULTIMO + user.id).catch(() => null)) || 0;
  if (Date.now() - ultimo < INTERVALO_MS) return "aguarde";
  await gravarConfig(CH_ULTIMO + user.id, String(Date.now()));
  const token = crypto.randomBytes(32).toString("hex");
  await gravarConfig(CH_TOKEN + hash(token), JSON.stringify({ id: user.id, exp: Date.now() + VALIDADE_MS }));
  const link = `${URL_SISTEMA}/redefinir-senha?t=${token}`;
  const nome = esc(String(user.nome ?? "").split(" ")[0] || "");
  const envio = await enviarEmail({
    para: [user.email],
    assunto: "Gestão de RH — redefinir sua senha",
    texto: `Olá ${nome},\n\nRecebemos um pedido para criar uma nova senha no Gestão de RH.\nAbra o link abaixo (vale 30 minutos, uma vez só):\n${link}\n\nSe não foi você, ignore este e-mail: sua senha continua a mesma.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0f172a">
      <h2 style="color:#1e3a8a;margin-bottom:4px">Gestão de RH</h2>
      <p>Olá ${nome},</p>
      <p>Recebemos um pedido para criar uma <b>nova senha</b>. Clique no botão abaixo (vale <b>30 minutos</b> e só pode ser usado uma vez):</p>
      <p style="text-align:center;margin:28px 0"><a href="${link}" style="background:#1e3a8a;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold">Criar nova senha</a></p>
      <p style="font-size:12px;color:#64748b">Se não foi você, ignore este e-mail: sua senha continua a mesma.</p>
    </div>`,
  });
  return envio.ok ? "enviado" : "falhaEnvio";
}

/** Confere se o código ainda vale (para a tela mostrar o formulário ou o aviso de link vencido). */
export async function codigoValido(token: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(token)) return false;
  const v = await lerConfig(CH_TOKEN + hash(token)).catch(() => null);
  if (!v) return false;
  const { exp } = JSON.parse(v);
  return Date.now() < exp;
}

/** Troca a senha com o código do e-mail. O código some depois de usado; as sessões antigas caem. */
export async function redefinirComCodigo(token: string, novaSenha: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(token)) return false;
  const chave = CH_TOKEN + hash(token);
  const v = await lerConfig(chave);
  if (!v) return false;
  await apagarConfig(chave);
  const { id, exp } = JSON.parse(v) as { id: number; exp: number };
  if (Date.now() > exp) return false;
  await changeSystemUserPassword(id, novaSenha);
  return true;
}
