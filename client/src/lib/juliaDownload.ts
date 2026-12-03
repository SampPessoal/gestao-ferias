// Downloads pedidos à Júlia: relatórios em Excel (montados no navegador) ou PDF (gerado no servidor) e a ficha do colaborador.
type Planilha = { arquivo: string; titulo: string; colunas: string[]; linhas: (string | number | null)[][]; formato?: "xlsx" | "pdf" };

function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const MOEDA = /^(vr|vt|valor|mensalidade|empresa paga|colaborador paga)$/i;

/** Relatório em PDF: o servidor monta a tabela (A4 deitado) e devolve o arquivo. */
export async function baixarTabelaPdf(p: Planilha): Promise<void> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = localStorage.getItem("gf_sys_token");
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch("/api/relatorio/pdf", {
    method: "POST", credentials: "include", headers, cache: "no-store",
    body: JSON.stringify({ titulo: p.titulo, colunas: p.colunas, linhas: p.linhas }),
  });
  if (!resp.ok) throw new Error(resp.status === 401 ? "Sua sessão expirou. Entre novamente." : "Não foi possível gerar o PDF.");
  baixarBlob(await resp.blob(), p.arquivo.replace(/\.xlsx$/i, "") + (p.arquivo.toLowerCase().endsWith(".pdf") ? "" : ".pdf"));
}

export async function baixarPlanilhaJulia(p: Planilha): Promise<void> {
  if (p.formato === "pdf") return baixarTabelaPdf(p);
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Júlia — Gestão de RH";
  const ws = wb.addWorksheet(p.titulo.slice(0, 31).replace(/[\\/?*[\]:]/g, " "), { views: [{ state: "frozen", ySplit: 2 }] });
  ws.mergeCells(1, 1, 1, Math.max(1, p.colunas.length));
  const t = ws.getCell(1, 1);
  t.value = `${p.titulo} — gerado em ${new Date().toLocaleDateString("pt-BR")}`;
  t.font = { bold: true, size: 13, color: { argb: "FF0B1F3A" } };
  ws.getRow(1).height = 22;
  const cab = ws.getRow(2);
  p.colunas.forEach((c, i) => {
    const cell = cab.getCell(i + 1);
    cell.value = c;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
    cell.alignment = { vertical: "middle" };
  });
  cab.height = 20;
  p.linhas.forEach((l, r) => {
    const row = ws.getRow(r + 3);
    l.forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.value = v ?? "";
      if (typeof v === "number" && MOEDA.test(p.colunas[i])) cell.numFmt = '"R$" #,##0.00';
      if (r % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    });
  });
  if (p.linhas.length) ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2 + p.linhas.length, column: p.colunas.length } };
  p.colunas.forEach((c, i) => {
    const maior = Math.max(c.length, ...p.linhas.slice(0, 300).map((l) => String(l[i] ?? "").length));
    ws.getColumn(i + 1).width = Math.min(45, Math.max(10, maior + 2));
  });
  const buf = await wb.xlsx.writeBuffer();
  baixarBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), p.arquivo);
}

export async function baixarFichaJulia(colaboradorId: number, formato: "pdf" | "docx" | "xlsx"): Promise<string> {
  const headers: Record<string, string> = {};
  const token = localStorage.getItem("gf_sys_token");
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(`/api/colaboradores/${colaboradorId}/ficha?formato=${formato}`, { credentials: "include", headers, cache: "no-store" });
  if (!resp.ok) throw new Error(resp.status === 401 ? "Sua sessão expirou. Entre novamente." : resp.status === 404 ? "Colaborador não encontrado." : "Não foi possível gerar a ficha.");
  const disp = resp.headers.get("Content-Disposition") ?? "";
  const nome = /filename="([^"]+)"/.exec(disp)?.[1] ?? `Ficha.${formato}`;
  baixarBlob(await resp.blob(), nome);
  return nome;
}
