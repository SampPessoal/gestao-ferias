// Resumo semanal por e-mail (segunda-feira de manhã): aniversariantes, férias que começam/terminam,
// exames vencendo, bônus a pagar e desligados com benefício. Envio pela Resend (https://resend.com).
// Precisa das variáveis no Railway: RESEND_API_KEY e RESUMO_EMAIL_PARA (e-mails separados por vírgula);
// opcional RESUMO_EMAIL_DE (remetente; padrão "Gestão RH <onboarding@resend.dev>").
import { and, gte, lte } from "drizzle-orm";
import { naoComemora } from "../shared/naoComemora";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { colaboradores, historicoFerias } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { hojeBahia, somarDias } from "./juliaDia";
import { carregarPendencias } from "./pendencias";

const URL_SISTEMA = "https://gestao-ferias-app-production.up.railway.app";
const nomeBonito = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (m) => m.toLowerCase());
const br = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? "").slice(0, 10));
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function configEmail() {
  const chave = process.env.RESEND_API_KEY?.trim();
  const para = (process.env.RESUMO_EMAIL_PARA ?? "").split(",").map((s) => s.trim()).filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
  const de = process.env.RESUMO_EMAIL_DE?.trim() || "Gestão RH <onboarding@resend.dev>";
  return { pronto: !!chave && para.length > 0, chave, para, de };
}

type Bloco = { titulo: string; linhas: string[]; link: string };

export async function montarResumo(hoje = hojeBahia()): Promise<{ assunto: string; html: string; texto: string; blocos: Bloco[] }> {
  const db = (await getDb())!;
  const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  const seg = somarDias(hoje, -((dow + 6) % 7)), dom = somarDias(seg, 6);
  const [cs, ferias, pend] = await Promise.all([
    db.select({ id: colaboradores.id, nome: colaboradores.nome, status: colaboradores.status, nasc: colaboradores.dataNascimento }).from(colaboradores),
    db.select({ id: historicoFerias.colaboradorId, saida: historicoFerias.dataSaida, retorno: historicoFerias.dataRetorno }).from(historicoFerias)
      .where(and(lte(historicoFerias.dataSaida, dom as any), gte(historicoFerias.dataRetorno, seg as any))),
    carregarPendencias(),
  ]);
  const porId = new Map(cs.map((c) => [c.id, c]));
  const ativos = cs.filter((c) => c.status === "ativo");
  const dias = new Set<string>(); for (let d = seg; d <= dom; d = somarDias(d, 1)) dias.add(d.slice(5));
  const aniv = ativos.filter((c) => c.nasc && dias.has(iso(c.nasc).slice(5))).sort((a, b) => iso(a.nasc).slice(5).localeCompare(iso(b.nasc).slice(5)))
    .map((c) => `${br(`2000-${iso(c.nasc).slice(5)}`)} — ${nomeBonito(c.nome)}${naoComemora(c.id) ? " (não comemora aniversário — religião)" : ""}`);
  const fer = ferias.map((f) => ({ c: porId.get(f.id), s: iso(f.saida), r: iso(f.retorno) })).filter((f) => f.c?.status === "ativo");
  const saem = fer.filter((f) => f.s >= seg && f.s <= dom).sort((a, b) => a.s.localeCompare(b.s)).map((f) => `${br(f.s)} — ${nomeBonito(f.c!.nome)} (volta ${br(f.r)})`);
  const voltam = fer.filter((f) => f.r >= seg && f.r <= dom).sort((a, b) => a.r.localeCompare(b.r)).map((f) => `${br(f.r)} — ${nomeBonito(f.c!.nome)}`);
  const secao = (k: string) => pend.secoes.find((s) => s.chave === k);
  const itensDe = (k: string, max = 15) => (secao(k)?.itens ?? []).slice(0, max).map((i) => `${i.nome} — ${i.detalhe}`);

  const blocos: Bloco[] = [
    { titulo: `🎂 Aniversariantes da semana (${aniv.length})`, linhas: aniv, link: "/relacao-aniversarios" },
    { titulo: `🌴 Saem de férias (${saem.length})`, linhas: saem, link: "/relacao-ferias" },
    { titulo: `↩️ Voltam de férias (${voltam.length})`, linhas: voltam, link: "/relacao-ferias" },
    { titulo: `🩺 Exames periódicos vencidos ou vencendo (${secao("exames")?.itens.length ?? 0})`, linhas: itensDe("exames"), link: "/exames-periodicos" },
    { titulo: `🎁 Bônus por indicação a pagar (${secao("bonus")?.itens.length ?? 0})`, linhas: itensDe("bonus"), link: "/auxilios-bonus" },
    { titulo: `⚠️ Desligados ainda com benefício (${secao("desligados")?.itens.length ?? 0})`, linhas: itensDe("desligados"), link: "/pendencias" },
    { titulo: `📅 Férias perto da data limite (${secao("ferias")?.itens.length ?? 0})`, linhas: itensDe("ferias"), link: "/relacao-ferias" },
  ];
  const totalPend = pend.secoes.reduce((t, s) => t + s.itens.length, 0);
  const assunto = `Resumo da semana — ${br(seg)} a ${br(dom)} · ${totalPend} pendência(s)`;
  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:Segoe UI,Arial,sans-serif;color:#0f172a">
<div style="max-width:640px;margin:0 auto;padding:24px 16px">
<div style="background:#0f172a;color:#fff;border-radius:12px;padding:18px 20px"><div style="font-size:18px;font-weight:700">Resumo da semana — Gestão RH</div>
<div style="font-size:13px;opacity:.75;margin-top:4px">${br(seg)} a ${br(dom)} · ${totalPend} pendência(s) no sistema</div></div>
${blocos.map((b) => `<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px 18px;margin-top:12px">
<div style="font-weight:700;font-size:14px">${esc(b.titulo)}</div>
${b.linhas.length ? `<ul style="margin:8px 0 0;padding-left:18px;font-size:13px;line-height:1.6">${b.linhas.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : `<div style="font-size:13px;color:#64748b;margin-top:6px">Nada nesta semana.</div>`}
<a href="${URL_SISTEMA}${b.link}" style="display:inline-block;margin-top:8px;font-size:12px;color:#2563eb">Abrir no sistema →</a></div>`).join("")}
<div style="text-align:center;font-size:12px;color:#64748b;margin-top:16px"><a href="${URL_SISTEMA}/pendencias" style="color:#2563eb">Ver todas as pendências</a></div>
</div></body></html>`;
  const texto = [assunto, "", ...blocos.flatMap((b) => [b.titulo, ...(b.linhas.length ? b.linhas.map((l) => `- ${l}`) : ["Nada nesta semana."]), ""]), `${URL_SISTEMA}/pendencias`].join("\n");
  return { assunto, html, texto, blocos };
}

export async function enviarResumo(): Promise<{ enviado: boolean; motivo?: string; para?: string[] }> {
  const cfg = configEmail();
  if (!cfg.pronto) return { enviado: false, motivo: "O envio de e-mail ainda não foi configurado no Railway (RESEND_API_KEY e RESUMO_EMAIL_PARA)." };
  const r = await montarResumo();
  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: cfg.de, to: cfg.para, subject: r.assunto, html: r.html, text: r.texto }),
  });
  if (!resp.ok) {
    const corpo = await resp.text().catch(() => "");
    console.error("[resumo semanal] Resend recusou:", resp.status, corpo.slice(0, 300));
    return { enviado: false, motivo: `O serviço de e-mail recusou (${resp.status}).` };
  }
  return { enviado: true, para: cfg.para };
}

let _ultimaSemana = "";
let _agendado: ReturnType<typeof setInterval> | null = null;
/** Confere de hora em hora: segunda-feira, a partir das 7h (Salvador), manda uma vez por semana. */
export function agendarResumoSemanal() {
  if (_agendado || !configEmail().pronto) return;
  const conferir = async () => {
    const agora = new Date();
    const hoje = hojeBahia(agora);
    const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bahia", hour: "2-digit", hour12: false }).format(agora));
    const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
    if (dow !== 1 || hora < 7 || hora > 11 || _ultimaSemana === hoje) return;
    _ultimaSemana = hoje;
    const r = await enviarResumo().catch((e) => ({ enviado: false, motivo: String(e?.message ?? e) }));
    console.log("[resumo semanal]", r.enviado ? "enviado" : `não enviado: ${r.motivo}`);
  };
  _agendado = setInterval(() => { void conferir(); }, 60 * 60 * 1000);
  setTimeout(() => { void conferir(); }, 2 * 60_000);
}

function soAdmin(ctx: unknown) {
  const c = ctx as { systemUser?: { role?: string } | null; user?: { role?: string } | null };
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}

export const resumoRouter = router({
  previa: protectedProcedure.input(z.object({}).optional()).query(async ({ ctx }) => {
    soAdmin(ctx);
    const r = await montarResumo();
    const cfg = configEmail();
    return { assunto: r.assunto, blocos: r.blocos, configurado: cfg.pronto, para: cfg.para };
  }),
  enviarAgora: protectedProcedure.mutation(async ({ ctx }) => {
    soAdmin(ctx);
    return enviarResumo();
  }),
});
