// Júlia — conferência de faturas em PDF (AMIL, OdontoPrev, Zurich) com o sistema. Só leitura: não altera nada.
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod/v4";
import { planoOdontologico, planoSaude } from "../drizzle/schema";
import { lerFatura, PLANO_AMIL, type Fatura } from "../shared/faturas";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { acharPorNome, carregarColaboradores, nomeBonito, normalizar, type RespostaJulia } from "./julia";
import { textoDoPdf } from "./pdfTexto";

const reais = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const r2 = (v: number) => Math.round(v * 100) / 100;
const dig = (s: string | null | undefined) => (s || "").replace(/\D/g, "");
const nomeL = (n: string) => nomeBonito(n.replace(/\d+/g, " ").replace(/\s+/g, " ").trim());
const COD_NOME: Record<string, string> = { "967067": "Prata QC", "967068": "Prata QP", "967077": "Ouro QC", "967078": "Ouro QP", "963730": "AMIL S750" };

export async function conferirFatura(fa: Fatura): Promise<RespostaJulia> {
  const db = (await getDb())!;
  const emp = fa.empresa;
  const div: string[][] = [];
  const add = (situacao: string, nome: string, id: string, fatura: string, sistema: string) => div.push([situacao, nomeL(nome), id, fatura, sistema]);

  if (fa.tipo === "amil") {
    const sis = (await db.select().from(planoSaude).where(eq(planoSaude.ativo, true))).filter((b) => !emp || b.empresa === emp);
    const porNum = new Map(sis.map((b) => [b.numeroBeneficiario.padStart(9, "0"), b]));
    const usados = new Set<number>();
    for (const l of fa.linhas) {
      let b = porNum.get(l.numero);
      if (!b) b = sis.find((x) => dig(x.cpf) === l.cpf && !usados.has(x.id));
      if (!b) { add("Na fatura, não no sistema", l.nome, l.numero, `${l.tipo === "T" ? "Titular" : "Dependente"} · ${l.plano} · ${reais(l.mensalidade)}`, "—"); continue; }
      usados.add(b.id);
      if (b.numeroBeneficiario.padStart(9, "0") !== l.numero) add("Número diferente", l.nome, l.numero, `nº ${l.numero}`, `nº ${b.numeroBeneficiario}`);
      const cod = PLANO_AMIL[l.plano];
      if (cod && b.plano !== cod) add("Plano diferente", l.nome, l.numero, l.plano, COD_NOME[b.plano] ?? b.plano);
      const ms = Number(b.mensalidade);
      if (l.mensalidade && Math.abs(ms - l.mensalidade) > 0.01) add("Mensalidade diferente", l.nome, l.numero, reais(l.mensalidade), `${reais(ms)}${b.idade !== l.idade ? ` (idade ${b.idade} × ${l.idade})` : ""}`);
    }
    for (const b of sis) if (!usados.has(b.id)) add("No sistema, não na fatura", b.nome, b.numeroBeneficiario, "—", `${b.tipo === "T" ? "Titular" : "Dependente"} · ${COD_NOME[b.plano] ?? b.plano} · ${reais(Number(b.mensalidade))}`);
    const mensF = r2(fa.linhas.reduce((s, l) => s + l.mensalidade, 0)), copart = r2(fa.linhas.reduce((s, l) => s + l.copart, 0)), outros = r2(fa.linhas.reduce((s, l) => s + l.outros, 0));
    const mensS = r2(sis.reduce((s, b) => s + Number(b.mensalidade), 0));
    return resposta(`Fatura AMIL — ${emp ?? "?"} ${fa.competencia ?? ""}`, div, [
      ["Beneficiários", `fatura ${fa.linhas.length} · sistema ${sis.length}`],
      ["Mensalidades", `fatura ${reais(mensF)} · sistema ${reais(mensS)}${Math.abs(mensF - mensS) > 0.01 ? ` (diferença ${reais(r2(mensF - mensS))})` : " ✓"}`],
      ["Coparticipação", reais(copart)], ["Retroativos e descontos", reais(outros)], ["Total da fatura", reais(fa.totalGeral)],
    ]);
  }

  if (fa.tipo === "odonto") {
    const sis = (await db.select().from(planoOdontologico).where(eq(planoOdontologico.ativo, true))).filter((b) => !emp || b.empresa === emp);
    const porNum = new Map(sis.map((b) => [b.numeroOdontoprev, b]));
    const usados = new Set<number>();
    for (const l of fa.linhas) {
      const b = porNum.get(l.numero);
      if (!b) { add("Na fatura, não no sistema", l.nome, l.numero, `${l.tipo === "T" ? "Titular" : "Dependente"} · ${l.plano}`, "—"); continue; }
      usados.add(b.id);
      if (b.plano !== l.plano) add("Plano diferente", l.nome, l.numero, l.plano, b.plano);
      if (b.tipo !== l.tipo) add("Titular/dependente diferente", l.nome, l.numero, l.tipo === "T" ? "Titular" : "Dependente", b.tipo === "T" ? "Titular" : "Dependente");
    }
    for (const b of sis) if (!usados.has(b.id)) add("No sistema, não na fatura", b.nome, b.numeroOdontoprev, "—", `${b.tipo === "T" ? "Titular" : "Dependente"} · ${b.plano}`);
    const totS = r2(sis.reduce((s, b) => s + Number(b.valor), 0));
    return resposta(`Fatura OdontoPrev — ${emp ?? "?"} ${fa.competencia ?? ""}`, div, [
      ["Beneficiários", `fatura ${fa.linhas.length} · sistema ${sis.length}`],
      ["Total", `fatura ${reais(fa.total)} · sistema ${reais(totS)}${fa.total != null && Math.abs(fa.total - totS) > 0.01 ? ` (diferença ${reais(r2(fa.total - totS))})` : " ✓"}`],
      ...(fa.retroativo ? [["Inativações retroativas", reais(fa.retroativo)] as [string, string]] : []),
    ]);
  }

  // Zurich
  const cs = await carregarColaboradores();
  const daEmp = cs.filter((c) => !emp || c.empresa === emp);
  const usados = new Set<number>();
  for (const l of fa.linhas) {
    const tk = normalizar(l.nome).split(" ");
    let c = daEmp.find((x) => dig(x.cpf) === l.cpf && normalizar(x.nome).split(" ").some((p) => tk.includes(p) && p.length > 3));
    if (!c) { const a = acharPorNome(normalizar(l.nome).split(" ").filter((p) => p.length > 2), cs); if (a.length === 1) c = a[0]; }
    if (!c) { add("Na fatura, não no sistema", l.nome, l.certificado, reais(l.premio), "—"); continue; }
    usados.add(c.id);
    if (dig(c.cpf) !== l.cpf) add("CPF da matrícula é de outra pessoa", l.nome, l.certificado, `CPF ${l.cpf.slice(0, 3)}.***.***-${l.cpf.slice(9)}`, nomeBonito(c.nome));
    if (c.status !== "ativo") add("Desligado ainda na fatura", l.nome, l.certificado, reais(l.premio), "desligado — excluir da Zurich");
    else if (!c.temSeguroVida) add("Na fatura, sem seguro no sistema", l.nome, l.certificado, reais(l.premio), "sem seguro");
    else { const v = Number(String(c.valorSeguroVida ?? c.seguroEmpresa ?? "0").replace(",", ".")); if (Math.abs(v - l.premio) > 0.01) add("Valor diferente", l.nome, l.certificado, reais(l.premio), reais(v)); }
  }
  for (const c of daEmp) if (c.status === "ativo" && c.temSeguroVida && !usados.has(c.id)) add("Com seguro no sistema, fora da fatura", c.nome, "—", "—", "tem seguro");
  return resposta(`Fatura Zurich — ${emp ?? "?"} ${fa.competencia ?? ""}`, div, [
    ["Segurados", `fatura ${fa.linhas.length} · sistema ${daEmp.filter((c) => c.status === "ativo" && c.temSeguroVida).length}`],
    ["Prêmio total", reais(fa.premioTotal)],
  ]);
}

function resposta(titulo: string, div: string[][], resumo: [string, string][]): RespostaJulia {
  return {
    titulo, texto: div.length ? `Conferi a fatura com o sistema: ${div.length} divergência(s). Nada foi alterado.` : "Conferi a fatura com o sistema: está tudo batendo ✓. Nada foi alterado.",
    linhas: resumo.map(([rotulo, valor]) => ({ rotulo, valor })),
    tabela: div.length ? { colunas: ["Situação", "Nome", "Nº", "Na fatura", "No sistema"], linhas: div } : undefined,
    planilha: div.length ? { arquivo: `Conferencia_${titulo.replace(/[^A-Za-z0-9]+/g, "_")}.xlsx`, titulo: `Conferência — ${titulo}`, colunas: ["Situação", "Nome", "Nº", "Na fatura", "No sistema"], linhas: div } : undefined,
  };
}

export const juliaFaturasRouter = router({
  conferir: protectedProcedure
    .input(z.object({ nome: z.string().max(300), base64: z.string().max(12_000_000) }))
    .mutation(async ({ input, ctx }) => {
      const role = (ctx as any).systemUser?.role ?? ((ctx as any).user?.role === "admin" ? "admin" : "usuario");
      if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
      const texto = textoDoPdf(Buffer.from(input.base64, "base64"));
      const fa = lerFatura(texto);
      if (!fa || !fa.linhas.length) return { texto: "Não reconheci esse PDF. Eu leio as faturas da AMIL (técnica ou completa), as relações da OdontoPrev e as relações da Zurich." } as RespostaJulia;
      return conferirFatura(fa);
    }),
});
