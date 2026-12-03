// PDF de relatório em tabela (Relação de Férias, relatórios da Júlia): A4 deitado,
// cabeçalho azul, linhas zebradas, cabeçalho da tabela repetido em cada página e numeração.
import type { Express, NextFunction, Request, Response } from "express";
import PDFDocument from "pdfkit";
import { z } from "zod/v4";
import { textoPdf } from "./fichaExport";

export type TabelaPdf = { titulo: string; colunas: string[]; linhas: (string | number | null)[][]; subtitulo?: string };

const celula = (v: string | number | null) => (v == null ? "" : typeof v === "number" && !Number.isInteger(v) ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v));

export async function gerarTabelaPdf(t: TabelaPdf): Promise<Buffer> {
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margins: { top: 36, bottom: 40, left: 30, right: 30 }, bufferPages: true,
    info: { Title: textoPdf(t.titulo), Author: "Gestão RH", Creator: "Gestão RH" } });
  const partes: Buffer[] = [];
  doc.on("data", (c: Buffer) => partes.push(c));
  const fim = new Promise<Buffer>((ok) => doc.on("end", () => ok(Buffer.concat(partes))));

  const esq = doc.page.margins.left;
  const largura = doc.page.width - esq - doc.page.margins.right;
  const baixo = () => doc.page.height - doc.page.margins.bottom;
  const azul = "#1E3A8A";
  const FONTE = 8, PAD = 4;

  // Largura das colunas pelo conteúdo (cabeçalho e até 300 linhas), dentro da largura da página
  doc.font("Helvetica").fontSize(FONTE);
  const medir = (s: string, negrito = false) => { doc.font(negrito ? "Helvetica-Bold" : "Helvetica"); return doc.widthOfString(textoPdf(s)); };
  const desejada = t.colunas.map((c, i) => Math.min(220, Math.max(medir(c, true), ...t.linhas.slice(0, 300).map((l) => medir(celula(l[i] ?? null)))) + PAD * 2 + 2));
  const soma = desejada.reduce((a, b) => a + b, 0);
  const larg = soma <= largura ? desejada.map((w) => w + (largura - soma) / desejada.length) : desejada.map((w) => (w / soma) * largura);

  const cabecalhoPagina = (primeira: boolean) => {
    let y = doc.page.margins.top;
    if (primeira) {
      doc.rect(esq, y, largura, 34).fill(azul);
      doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(13).text(textoPdf(t.titulo), esq + 10, y + 6, { width: largura - 20 });
      doc.font("Helvetica").fontSize(8).text(textoPdf(t.subtitulo ?? `Gestão RH — gerado em ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Bahia" })} · ${t.linhas.length} registro(s)`), esq + 10, y + 22, { width: largura - 20 });
      y += 42;
    }
    // Cabeçalho da tabela
    doc.font("Helvetica-Bold").fontSize(FONTE);
    const alturas = t.colunas.map((c, i) => doc.heightOfString(textoPdf(c), { width: larg[i] - PAD * 2 }));
    const h = Math.max(...alturas) + PAD * 2;
    let x = esq;
    doc.rect(esq, y, largura, h).fill("#E2E8F0");
    doc.fillColor("#0F172A");
    t.colunas.forEach((c, i) => { doc.text(textoPdf(c), x + PAD, y + PAD, { width: larg[i] - PAD * 2 }); x += larg[i]; });
    return y + h;
  };

  let y = cabecalhoPagina(true);
  t.linhas.forEach((l, r) => {
    doc.font("Helvetica").fontSize(FONTE);
    const textos = t.colunas.map((_, i) => textoPdf(celula(l[i] ?? null)));
    const h = Math.max(...textos.map((s, i) => doc.heightOfString(s || " ", { width: larg[i] - PAD * 2 }))) + PAD * 2;
    if (y + h > baixo()) { doc.addPage(); y = cabecalhoPagina(false); doc.font("Helvetica").fontSize(FONTE); }
    if (r % 2 === 1) doc.rect(esq, y, largura, h).fill("#F1F5F9");
    doc.fillColor("#1F2937");
    let x = esq;
    textos.forEach((s, i) => { doc.text(s, x + PAD, y + PAD, { width: larg[i] - PAD * 2 }); x += larg[i]; });
    doc.moveTo(esq, y + h).lineTo(esq + largura, y + h).lineWidth(0.3).strokeColor("#CBD5E1").stroke();
    y += h;
  });
  if (!t.linhas.length) doc.font("Helvetica").fontSize(10).fillColor("#64748B").text("Sem registros.", esq, y + 12);

  const paginas = doc.bufferedPageRange();
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(i);
    doc.font("Helvetica").fontSize(7).fillColor("#64748B")
      .text(`Página ${i + 1} de ${paginas.count}`, esq, doc.page.height - 28, { width: largura, align: "right", lineBreak: false });
  }
  doc.end();
  return fim;
}

const Entrada = z.object({
  titulo: z.string().min(1).max(150),
  subtitulo: z.string().max(200).optional(),
  colunas: z.array(z.string().max(60)).min(1).max(16),
  linhas: z.array(z.array(z.union([z.string().max(300), z.number(), z.null()])).max(16)).max(5000),
});

/** POST /api/relatorio/pdf — o navegador manda a tabela que está na tela e recebe o PDF. Exige login. */
export function registerTabelaPdfRoute(app: Express, requireAuth: (req: Request, res: Response, next: NextFunction) => unknown) {
  app.post("/api/relatorio/pdf", requireAuth, async (req: Request, res: Response) => {
    const p = Entrada.safeParse(req.body);
    if (!p.success) return res.status(400).json({ error: "Tabela inválida" });
    try {
      const pdf = await gerarTabelaPdf(p.data);
      const nome = p.data.titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "Relatorio";
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${nome}.pdf"`);
      res.setHeader("Cache-Control", "no-store");
      res.send(pdf);
    } catch (e) {
      console.error("[relatorio/pdf]", e);
      res.status(500).json({ error: "Não foi possível gerar o PDF" });
    }
  });
}
