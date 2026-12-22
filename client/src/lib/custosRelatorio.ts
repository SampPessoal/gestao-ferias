// Custos do mês: monta as tabelas (por empresa, Live/Fábrica e setor) já filtradas pela empresa
// escolhida, e exporta essas mesmas tabelas em Excel e PDF.
export type PorEmpresa = Record<string, number>;
export type LinhaCusto = { chave: string; rotulo: string; nota?: string; valores?: PorEmpresa; anterior?: PorEmpresa; carregando?: boolean };
export type LinhaSetor = { empresa: string; setor: string; tipo: "Live" | "Fábrica" | "Sem setor"; valores: Record<string, number | undefined> };
export type LinhaMatriz = { chave: string; rotulo: string; nota?: string; vals: Record<string, number>; ant?: Record<string, number>; carregando?: boolean };
export type Matriz = { colunas: string[]; linhas: LinhaMatriz[] };

export const EMPRESAS = ["FREIRE", "JOANES", "SOLAR", "SUDOESTE"];
export const COLS_SETOR: [string, string][] = [
  ["vr", "VR"], ["vt", "VT"], ["auxCaju", "Aux. veíc. Caju"], ["saude", "Plano saúde"], ["odonto", "Odonto"], ["seguro", "Seguro"],
  ["notebook", "Notebook"], ["creche", "Creche"], ["veicFolha", "Aux. veíc. folha"], ["celFolha", "Aux. celular"], ["bonus", "Bônus"],
];
/** Só estes custos têm valor do mês anterior (os outros são o cadastro de hoje) */
export const COM_COMPARACAO = new Set(["vr", "vt", "auxCaju"]);

const r2 = (v: number) => Math.round(v * 100) / 100;
export const soma = (o: Record<string, number> | undefined) => Object.values(o ?? {}).reduce((t, v) => t + (v || 0), 0);
export const nomeEmpresa = (e: string) => (e ? e.charAt(0) + e.slice(1).toLowerCase() : "Todas as empresas");
export const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Uma coluna por empresa (ou só a empresa escolhida). */
export function matrizEmpresa(linhas: LinhaCusto[], empresa: string): Matriz {
  const colunas = empresa ? [empresa] : EMPRESAS;
  const pegar = (p?: PorEmpresa) => (p ? Object.fromEntries(colunas.map((c) => [c, p[c] ?? 0])) : undefined);
  return { colunas, linhas: linhas.map((l) => ({ chave: l.chave, rotulo: l.rotulo, nota: l.nota, vals: pegar(l.valores) ?? {}, ant: pegar(l.anterior), carregando: l.carregando })) };
}

function somarTipo(setores: LinhaSetor[] | undefined, empresa: string) {
  const m: Record<string, Record<string, number>> = {};
  for (const l of setores ?? []) {
    if (empresa && l.empresa !== empresa) continue;
    for (const [k, v] of Object.entries(l.valores)) { m[k] = m[k] ?? {}; m[k][l.tipo] = r2((m[k][l.tipo] ?? 0) + (v ?? 0)); }
  }
  return m;
}
/** Live × Fábrica (× Sem setor) da empresa escolhida, com o mês anterior para VR/VT/aux. Caju. */
export function matrizTipo(linhas: LinhaCusto[], setores: LinhaSetor[] | undefined, setoresAnt: LinhaSetor[] | undefined, empresa: string): Matriz {
  const atual = somarTipo(setores, empresa), ant = somarTipo(setoresAnt, empresa);
  const temSem = (setores ?? []).some((l) => l.tipo === "Sem setor" && (!empresa || l.empresa === empresa));
  const colunas = ["Live", "Fábrica", ...(temSem ? ["Sem setor"] : [])];
  return {
    colunas,
    linhas: linhas.map((l) => ({
      chave: l.chave, rotulo: l.rotulo, nota: l.nota,
      vals: Object.fromEntries(colunas.map((c) => [c, atual[l.chave]?.[c] ?? 0])),
      ant: COM_COMPARACAO.has(l.chave) && setoresAnt ? Object.fromEntries(colunas.map((c) => [c, ant[l.chave]?.[c] ?? 0])) : undefined,
    })),
  };
}
export const setoresDa = (setores: LinhaSetor[] | undefined, empresa: string) => (setores ?? []).filter((l) => !empresa || l.empresa === empresa);
export const somaSetor = (l: LinhaSetor) => COLS_SETOR.reduce((t, [k]) => t + (l.valores[k] ?? 0), 0);

type Relatorio = { mes: string; ano: number; empresa: string; mesAnterior: string; porEmpresa: Matriz; porTipo: Matriz; setores: LinhaSetor[] };

// ─── Excel ────────────────────────────────────────────────────────────────────
export async function baixarExcelCustos(r: Relatorio) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Gestão de RH";
  const titulo = `CUSTOS DO MÊS — ${r.mes.toUpperCase()} / ${r.ano} — ${nomeEmpresa(r.empresa).toUpperCase()}`;
  const MOEDA = '"R$" #,##0.00';
  const azul = "FF1E3A8A", cinza = "FFF1F5F9";
  const borda = { top: { style: "thin" as const, color: { argb: "FFCBD5E1" } }, bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } }, left: { style: "thin" as const, color: { argb: "FFCBD5E1" } }, right: { style: "thin" as const, color: { argb: "FFCBD5E1" } } };

  const abaMatriz = (nome: string, m: Matriz, subtitulo: string) => {
    const ws = wb.addWorksheet(nome, { views: [{ state: "frozen", ySplit: 4 }] });
    const cab = ["Custo", ...m.colunas.map((c) => (EMPRESAS.includes(c) ? nomeEmpresa(c) : c)), "Total", `Total ${r.mesAnterior}`, "Diferença"];
    ws.mergeCells(1, 1, 1, cab.length); ws.getCell(1, 1).value = titulo; ws.getCell(1, 1).font = { bold: true, size: 13, color: { argb: azul } };
    ws.mergeCells(2, 1, 2, cab.length); ws.getCell(2, 1).value = subtitulo; ws.getCell(2, 1).font = { italic: true, size: 9, color: { argb: "FF64748B" } };
    const h = ws.getRow(4); cab.forEach((c, i) => { const cel = h.getCell(i + 1); cel.value = c; cel.font = { bold: true, color: { argb: "FFFFFFFF" } }; cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: azul } }; cel.alignment = { horizontal: i ? "right" : "left" }; cel.border = borda; });
    let lin = 5;
    const nC = m.colunas.length;
    for (const l of m.linhas) {
      const row = ws.getRow(lin);
      row.getCell(1).value = l.rotulo;
      m.colunas.forEach((c, i) => { row.getCell(i + 2).value = l.vals[c] ?? 0; });
      row.getCell(nC + 2).value = { formula: `SUM(${ws.getCell(lin, 2).address}:${ws.getCell(lin, nC + 1).address})` };
      if (l.ant) { row.getCell(nC + 3).value = r2(soma(l.ant)); row.getCell(nC + 4).value = { formula: `${ws.getCell(lin, nC + 2).address}-${ws.getCell(lin, nC + 3).address}` }; }
      for (let i = 1; i <= cab.length; i++) { const cel = row.getCell(i); cel.border = borda; if (i > 1) cel.numFmt = MOEDA; }
      lin++;
    }
    const tot = ws.getRow(lin); tot.getCell(1).value = "TOTAL";
    for (let i = 2; i <= cab.length; i++) {
      const L = ws.getCell(5, i).address.replace(/\d+/, ""); tot.getCell(i).value = { formula: `SUM(${L}5:${L}${lin - 1})` }; tot.getCell(i).numFmt = MOEDA;
    }
    for (let i = 1; i <= cab.length; i++) { const cel = tot.getCell(i); cel.font = { bold: true }; cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: cinza } }; cel.border = borda; }
    ws.getColumn(1).width = 30; for (let i = 2; i <= cab.length; i++) ws.getColumn(i).width = 17;
    ws.getCell(lin + 2, 1).value = "Comparação com o mês anterior só para VR, VT e auxílio veículo (Caju). Planos, seguro e auxílios são os valores do cadastro hoje.";
    ws.getCell(lin + 2, 1).font = { italic: true, size: 8, color: { argb: "FF64748B" } };
  };
  abaMatriz("Por empresa", r.porEmpresa, r.empresa ? `Só a empresa ${nomeEmpresa(r.empresa)}` : "Todas as empresas (montante)");
  abaMatriz("Live e Fábrica", r.porTipo, `${nomeEmpresa(r.empresa)} — Live = setores com "Live" no nome; Fábrica = os demais`);

  // Setores
  const ws = wb.addWorksheet("Por setor", { views: [{ state: "frozen", ySplit: 4 }] });
  const usadas = COLS_SETOR.filter(([k]) => r.setores.some((l) => (l.valores[k] ?? 0) > 0));
  const cab = ["Empresa", "Setor", "Tipo", ...usadas.map(([, n]) => n), "Total"];
  ws.mergeCells(1, 1, 1, cab.length); ws.getCell(1, 1).value = titulo; ws.getCell(1, 1).font = { bold: true, size: 13, color: { argb: azul } };
  const h = ws.getRow(4); cab.forEach((c, i) => { const cel = h.getCell(i + 1); cel.value = c; cel.font = { bold: true, color: { argb: "FFFFFFFF" } }; cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: azul } }; cel.border = borda; });
  let lin = 5;
  for (const l of r.setores) {
    const row = ws.getRow(lin);
    row.getCell(1).value = nomeEmpresa(l.empresa); row.getCell(2).value = l.setor; row.getCell(3).value = l.tipo;
    usadas.forEach(([k], i) => { row.getCell(i + 4).value = l.valores[k] ?? 0; row.getCell(i + 4).numFmt = MOEDA; });
    const c = cab.length; row.getCell(c).value = { formula: `SUM(${ws.getCell(lin, 4).address}:${ws.getCell(lin, c - 1).address})` }; row.getCell(c).numFmt = MOEDA;
    for (let i = 1; i <= c; i++) row.getCell(i).border = borda;
    lin++;
  }
  const tot = ws.getRow(lin); tot.getCell(1).value = "TOTAL";
  for (let i = 4; i <= cab.length; i++) { const L = ws.getCell(5, i).address.replace(/\d+/, ""); tot.getCell(i).value = { formula: `SUM(${L}5:${L}${lin - 1})` }; tot.getCell(i).numFmt = MOEDA; }
  for (let i = 1; i <= cab.length; i++) { const cel = tot.getCell(i); cel.font = { bold: true }; cel.fill = { type: "pattern", pattern: "solid", fgColor: { argb: cinza } }; cel.border = borda; }
  ws.getColumn(1).width = 12; ws.getColumn(2).width = 30; ws.getColumn(3).width = 10; for (let i = 4; i <= cab.length; i++) ws.getColumn(i).width = 15;

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a"); a.href = url;
  a.download = `Custos - ${r.mes} ${r.ano} - ${nomeEmpresa(r.empresa)}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ─── PDF (janela de impressão) ────────────────────────────────────────────────
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
function htmlMatriz(titulo: string, m: Matriz, mesAnt: string) {
  const tot = (c: string) => m.linhas.reduce((t, l) => t + (l.vals[c] ?? 0), 0);
  const geral = m.linhas.reduce((t, l) => t + soma(l.vals), 0);
  const geralAnt = m.linhas.reduce((t, l) => t + (l.ant ? soma(l.ant) : 0), 0);
  return `<h2>${esc(titulo)}</h2><table><thead><tr><th>Custo</th>${m.colunas.map((c) => `<th class="n">${esc(EMPRESAS.includes(c) ? nomeEmpresa(c) : c)}</th>`).join("")}<th class="n">Total</th><th class="n">vs ${esc(mesAnt)}</th></tr></thead><tbody>${
    m.linhas.map((l) => {
      const t = soma(l.vals), a = l.ant ? soma(l.ant) : null, d = a != null && a > 0 ? t - a : null;
      return `<tr><td>${esc(l.rotulo)}</td>${m.colunas.map((c) => `<td class="n">${l.vals[c] ? brl(l.vals[c]) : "—"}</td>`).join("")}<td class="n b">${brl(t)}</td><td class="n ${d == null ? "" : d > 0 ? "up" : "down"}">${d == null || Math.abs(d) < 0.01 ? "—" : `${d > 0 ? "▲ +" : "▼ "}${brl(d)}`}</td></tr>`;
    }).join("")
  }<tr class="tot"><td>Total</td>${m.colunas.map((c) => `<td class="n">${brl(tot(c))}</td>`).join("")}<td class="n">${brl(geral)}</td><td class="n">${geralAnt ? `${geral - geralAnt >= 0 ? "+" : ""}${brl(geral - geralAnt)}*` : ""}</td></tr></tbody></table>`;
}
export function abrirPdfCustos(r: Relatorio) {
  const usadas = COLS_SETOR.filter(([k]) => r.setores.some((l) => (l.valores[k] ?? 0) > 0));
  const geralSetor = r.setores.reduce((t, l) => t + somaSetor(l), 0);
  const setoresHtml = `<h2>Por setor</h2><table class="pq"><thead><tr><th>Setor</th>${usadas.map(([, n]) => `<th class="n">${esc(n)}</th>`).join("")}<th class="n">Total</th></tr></thead><tbody>${
    Array.from(new Set(r.setores.map((l) => l.empresa))).map((e) => {
      const ls = r.setores.filter((l) => l.empresa === e);
      return `<tr class="emp"><td>${esc(nomeEmpresa(e))}</td>${usadas.map(([k]) => `<td class="n">${brl(ls.reduce((t, l) => t + (l.valores[k] ?? 0), 0))}</td>`).join("")}<td class="n">${brl(ls.reduce((t, l) => t + somaSetor(l), 0))}</td></tr>` +
        ls.map((l) => `<tr><td style="padding-left:14px">${esc(l.setor)} <span class="tag">${l.tipo}</span></td>${usadas.map(([k]) => `<td class="n">${l.valores[k] ? brl(l.valores[k]!) : "—"}</td>`).join("")}<td class="n b">${brl(somaSetor(l))}</td></tr>`).join("");
    }).join("")
  }<tr class="tot"><td>Total</td>${usadas.map(([k]) => `<td class="n">${brl(r.setores.reduce((t, l) => t + (l.valores[k] ?? 0), 0))}</td>`).join("")}<td class="n">${brl(geralSetor)}</td></tr></tbody></table>`;
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Custos ${esc(r.mes)} ${r.ano} - ${esc(nomeEmpresa(r.empresa))}</title><style>
    @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#0f172a;font-size:10.5px}
    h1{font-size:17px;margin:0 0 2px;color:#1e3a8a}.sub{color:#64748b;font-size:10px;margin-bottom:10px}h2{font-size:13px;margin:16px 0 6px;color:#1e3a8a}
    table{width:100%;border-collapse:collapse;margin-bottom:4px;page-break-inside:auto}tr{page-break-inside:avoid}th{background:#1e3a8a;color:#fff;text-align:left;padding:5px 6px;font-size:10px}
    td{border-bottom:1px solid #e2e8f0;padding:4px 6px}.n{text-align:right;white-space:nowrap}.b{font-weight:bold}.tot td{background:#f1f5f9;font-weight:bold;border-top:2px solid #94a3b8}
    .emp td{background:#eef2ff;font-weight:bold}.up{color:#dc2626}.down{color:#059669}.tag{font-size:8.5px;color:#64748b}.pq td,.pq th{font-size:9px;padding:3px 4px}.nota{color:#64748b;font-size:9px;margin-top:10px}
  </style></head><body>
  <h1>Custos do mês — ${esc(r.mes)} ${r.ano}</h1><div class="sub">${esc(nomeEmpresa(r.empresa))} · Gestão de RH · gerado em ${new Date().toLocaleString("pt-BR")}</div>
  ${htmlMatriz(r.empresa ? `Custos da ${nomeEmpresa(r.empresa)}` : "Por empresa", r.porEmpresa, r.mesAnterior)}
  ${htmlMatriz("Live e Fábrica", r.porTipo, r.mesAnterior)}
  ${setoresHtml}
  <p class="nota">Comparação com ${esc(r.mesAnterior)} só para VR, VT e auxílio veículo (Caju); *diferença do total considera só esses itens. Planos, seguro e outros auxílios são os valores do cadastro hoje. Planos pelo valor da fatura.</p>
  </body></html>`;
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.write(html); win.document.close();
  setTimeout(() => win.print(), 400);
  return true;
}
