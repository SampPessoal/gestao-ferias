// Envio de e-mail pela Resend (https://resend.com), usado pelo resumo semanal e pelos avisos automáticos.
// A chave pode vir do Railway (RESEND_API_KEY) ou ser colada na tela Avisos automáticos (fica na tabela "configuracao").
// Remetente: RESUMO_EMAIL_DE no Railway ou o informado na tela; padrão "Gestão RH <onboarding@resend.dev>"
// (esse remetente de teste só entrega para o e-mail dono da conta na Resend; para mandar aos colaboradores
// é preciso verificar o domínio da empresa na Resend e usar um remetente desse domínio).
import { sql } from "drizzle-orm";
import { getDb } from "./db";

const PADRAO_DE = "Gestão RH <onboarding@resend.dev>";
export const emailValido = (s: string | null | undefined) => !!s && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim());

async function lerConfig(chave: string): Promise<string | null> {
  const db = await getDb();
  if (!db) return null;
  const [r] = (await db.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${chave}`).catch(() => [])) as unknown as { valor: string }[];
  return r?.valor ?? null;
}
export async function gravarConfig(chave: string, valor: string | null, por: string | null) {
  const db = (await getDb())!;
  if (valor == null) { await db.execute(sql`DELETE FROM "configuracao" WHERE "chave" = ${chave}`); return; }
  await db.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${chave}, ${valor}, now(), ${por})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}

export type ConfigEmail = { pronto: boolean; chave: string | null; de: string; rh: string[]; origem: "railway" | "tela" | null };

/** Chave, remetente e e-mails do RH (resumo semanal e cópia dos avisos). */
export async function configEmail(): Promise<ConfigEmail> {
  const envChave = process.env.RESEND_API_KEY?.trim() || null;
  const telaChave = envChave ? null : await lerConfig("email.resendKey");
  const chave = envChave ?? telaChave;
  const de = process.env.RESUMO_EMAIL_DE?.trim() || (await lerConfig("email.remetente"))?.trim() || PADRAO_DE;
  const rhTexto = process.env.RESUMO_EMAIL_PARA ?? (await lerConfig("email.rh")) ?? "";
  const rh = rhTexto.split(",").map((s) => s.trim()).filter(emailValido);
  return { pronto: !!chave, chave, de, rh, origem: envChave ? "railway" : telaChave ? "tela" : null };
}

export async function enviarEmail(m: { para: string[]; assunto: string; html: string; texto: string }, cfg?: ConfigEmail): Promise<{ ok: boolean; erro?: string }> {
  const c = cfg ?? (await configEmail());
  if (!c.chave) return { ok: false, erro: "Serviço de e-mail não configurado." };
  const para = m.para.filter(emailValido);
  if (!para.length) return { ok: false, erro: "Sem e-mail de destino." };
  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${c.chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: c.de, to: para, subject: m.assunto, html: m.html, text: m.texto }),
    });
    if (!resp.ok) {
      const corpo = await resp.text().catch(() => "");
      console.error("[e-mail] Resend recusou:", resp.status, corpo.slice(0, 300));
      let msg = "";
      try { msg = (JSON.parse(corpo) as { message?: string }).message ?? ""; } catch { /* sem json */ }
      return { ok: false, erro: `O serviço de e-mail recusou (${resp.status})${msg ? `: ${msg}` : ""}.` };
    }
    return { ok: true };
  } catch (e) { return { ok: false, erro: (e as Error).message }; }
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const URL_SISTEMA = "https://gestao-ferias-app-production.up.railway.app";

/** Moldura simples dos e-mails (título, parágrafos e um botão opcional). */
export function emailSimples(titulo: string, paragrafos: string[], botao?: { texto: string; link: string }): string {
  return `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Segoe UI,Arial,sans-serif;color:#0f172a">
<div style="max-width:560px;margin:0 auto;padding:24px 16px">
<div style="background:#0f172a;color:#fff;border-radius:12px;padding:16px 20px;font-size:17px;font-weight:700">${esc(titulo)}</div>
<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px 20px;margin-top:12px;font-size:14px;line-height:1.6">
${paragrafos.map((p) => `<p style="margin:0 0 10px">${esc(p)}</p>`).join("")}
${botao ? `<a href="${botao.link}" style="display:inline-block;margin-top:6px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px;padding:8px 14px;font-size:13px">${esc(botao.texto)}</a>` : ""}
</div>
<div style="text-align:center;font-size:11px;color:#94a3b8;margin-top:14px">Aviso automático do RH. Dúvidas? Fale com o RH.</div>
</div></body></html>`;
}
