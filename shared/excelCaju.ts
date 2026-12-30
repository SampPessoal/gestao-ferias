// Excel da Relação Financeira (Relação Caju) de uma empresa: VR e VT por núcleo, por quinzena,
// em layout formal (faixa de título, tabelas com cabeçalho, subtotais e resumo do mês), com fórmulas.
import type { EmpresaCaju, QuinzenaCaju } from "./relacaoCaju";

const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
const mesTitulo = (m: number) => MESES[m - 1].charAt(0) + MESES[m - 1].slice(1).toLowerCase();

// Paleta sóbria: azul-marinho institucional, cinzas neutros e um tom âmbar só para o auxílio veículo
const COR = {
  marinho: "FF14213D", marinhoTexto: "FFFFFFFF",
  faixa: "FFE8EDF5", faixaTexto: "FF14213D",
  cabecalho: "FF2B3A55",
  zebra: "FFF6F8FB", linha: "FFD5DBE5", texto: "FF1F2937", suave: "FF6B7280",
  subtotal: "FFDCE4F0",
  aux: "FFFFF7E6", auxTexto: "FF92400E",
};
const MOEDA = '"R$" #,##0.00;[Red]-"R$" #,##0.00;"–"';

export type OpcoesExcelCaju = { divisao?: "nucleo" | "liveFabrica" };

export async function gerarExcelCaju(e: EmpresaCaju, mes: number, ano: number, opcoes: OpcoesExcelCaju = {}): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Gestão de RH";
  wb.created = new Date();
  const ws = wb.addWorksheet("CAJU", {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.5, right: 0.5, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
    },
    headerFooter: { oddFooter: `&L&8Relação Caju — ${e.empresa} — ${mesTitulo(mes)}/${ano}&R&8Página &P de &N` },
  });
  ws.columns = [{ width: 2 }, { width: 40 }, { width: 17 }, { width: 17 }, { width: 18 }, { width: 2 }];

  const fino = (argb = COR.linha) => ({ style: "thin" as const, color: { argb } });
  const preencher = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
  type Estilo = { negrito?: boolean; italico?: boolean; tam?: number; cor?: string; fundo?: string; alinhar?: "left" | "center" | "right"; moeda?: boolean; borda?: boolean; bordaTopo?: "thin" | "medium" };
  const cel = (ref: string, valor: unknown, o: Estilo = {}) => {
    const c = ws.getCell(ref);
    c.value = valor as never;
    c.font = { name: "Calibri", size: o.tam ?? 10, bold: !!o.negrito, italic: !!o.italico, color: { argb: o.cor ?? COR.texto } };
    const h = o.alinhar ?? (o.moeda ? "right" : "left");
    c.alignment = { horizontal: h, vertical: "middle", indent: h === "center" ? 0 : 1 };
    if (o.fundo) c.fill = preencher(o.fundo);
    if (o.moeda) c.numFmt = MOEDA;
    if (o.borda !== false) {
      c.border = {
        top: o.bordaTopo ? { style: o.bordaTopo, color: { argb: COR.marinho } } : fino(),
        bottom: fino(), left: fino(), right: fino(),
      };
    }
    return c;
  };
  const altura = (l: number, h: number) => { ws.getRow(l).height = h; };

  let l = 1;
  altura(l, 8); l++;

  // ── Faixa de título ─────────────────────────────────────────────
  ws.mergeCells(`B${l}:E${l}`);
  cel(`B${l}`, `RELAÇÃO CAJU — ${e.empresa}`, { negrito: true, tam: 16, cor: COR.marinhoTexto, fundo: COR.marinho, borda: false });
  altura(l, 30); l++;
  ws.mergeCells(`B${l}:E${l}`);
  const divisaoTxt = opcoes.divisao === "liveFabrica" ? "Divisão por Live e Fábrica" : "Divisão por núcleo";
  cel(`B${l}`, `Pedido de Vale-Refeição (VR) e Vale-Transporte (VT)  ·  ${mesTitulo(mes)} de ${ano}  ·  ${divisaoTxt}`,
    { tam: 10, cor: COR.faixaTexto, fundo: COR.faixa, borda: false });
  altura(l, 20); l++;
  altura(l, 10); l++;

  // ── Tabela de uma quinzena ──────────────────────────────────────
  const quinzena = (q: QuinzenaCaju, num: 1 | 2) => {
    ws.mergeCells(`B${l}:E${l}`);
    cel(`B${l}`, `${num}ª QUINZENA  —  ${MESES[mes - 1]} ${ano}`, { negrito: true, tam: 11, cor: COR.marinho, borda: false });
    ws.getCell(`B${l}`).border = { bottom: { style: "medium", color: { argb: COR.marinho } } };
    for (const col of ["C", "D", "E"]) ws.getCell(`${col}${l}`).border = { bottom: { style: "medium", color: { argb: COR.marinho } } };
    altura(l, 22); l++;

    const cab = { negrito: true, cor: COR.marinhoTexto, fundo: COR.cabecalho, tam: 10 } as const;
    cel(`B${l}`, opcoes.divisao === "liveFabrica" ? "LIVE / FÁBRICA" : "NÚCLEO", cab);
    cel(`C${l}`, "R$ - VR", { ...cab, alinhar: "right" });
    cel(`D${l}`, "R$ - VT", { ...cab, alinhar: "right" });
    cel(`E${l}`, "TOTAL", { ...cab, alinhar: "right" });
    altura(l, 20); l++;

    const primeira = l;
    q.nucleos.forEach((n, i) => {
      const fundo = i % 2 === 1 ? COR.zebra : undefined;
      cel(`B${l}`, n.rotulo, { fundo });
      cel(`C${l}`, n.vr, { moeda: true, fundo });
      cel(`D${l}`, n.vt, { moeda: true, fundo });
      cel(`E${l}`, { formula: `C${l}+D${l}`, result: Math.round((n.vr + n.vt) * 100) / 100 }, { moeda: true, negrito: true, fundo });
      altura(l, 18); l++;
    });
    if (q.aux > 0) {
      const o = { fundo: COR.aux, cor: COR.auxTexto };
      cel(`B${l}`, `${e.rotuloAux} (fora do VR/VT)`, { ...o, italico: true });
      cel(`C${l}`, null, { ...o, moeda: true });
      cel(`D${l}`, null, { ...o, moeda: true });
      cel(`E${l}`, q.aux, { ...o, moeda: true, negrito: true });
      altura(l, 18); l++;
    }
    const ultima = l - 1;
    const sub = { negrito: true, fundo: COR.subtotal, cor: COR.marinho, bordaTopo: "medium" as const };
    cel(`B${l}`, `TOTAL DA ${num}ª QUINZENA`, sub);
    cel(`C${l}`, { formula: `SUM(C${primeira}:C${ultima})`, result: q.nucleos.reduce((t, n) => t + n.vr, 0) }, { ...sub, moeda: true });
    cel(`D${l}`, { formula: `SUM(D${primeira}:D${ultima})`, result: q.nucleos.reduce((t, n) => t + n.vt, 0) }, { ...sub, moeda: true });
    cel(`E${l}`, { formula: `SUM(E${primeira}:E${ultima})`, result: q.total }, { ...sub, moeda: true });
    altura(l, 20);
    const linhaTotal = l;
    l++;
    altura(l, 14); l++;
    return linhaTotal;
  };

  const t1 = quinzena(e.q1, 1);
  const t2 = quinzena(e.q2, 2);

  // ── Resumo do mês ───────────────────────────────────────────────
  ws.mergeCells(`B${l}:E${l}`);
  cel(`B${l}`, `RESUMO DO MÊS  —  ${MESES[mes - 1]} ${ano}`, { negrito: true, tam: 11, cor: COR.marinho, borda: false });
  for (const col of ["B", "C", "D", "E"]) ws.getCell(`${col}${l}`).border = { bottom: { style: "medium", color: { argb: COR.marinho } } };
  altura(l, 22); l++;
  const cab = { negrito: true, cor: COR.marinhoTexto, fundo: COR.cabecalho } as const;
  cel(`B${l}`, "", cab); cel(`C${l}`, "R$ - VR", { ...cab, alinhar: "right" }); cel(`D${l}`, "R$ - VT", { ...cab, alinhar: "right" }); cel(`E${l}`, "TOTAL", { ...cab, alinhar: "right" });
  altura(l, 20); l++;
  const r1 = l;
  for (const [i, t] of Array.from([t1, t2].entries())) {
    const fundo = i === 1 ? COR.zebra : undefined;
    cel(`B${l}`, `${i + 1}ª quinzena`, { fundo });
    cel(`C${l}`, { formula: `C${t}` }, { moeda: true, fundo });
    cel(`D${l}`, { formula: `D${t}` }, { moeda: true, fundo });
    cel(`E${l}`, { formula: `E${t}` }, { moeda: true, negrito: true, fundo });
    altura(l, 18); l++;
  }
  const vr = e.q1.nucleos.concat(e.q2.nucleos).reduce((t, n) => t + n.vr, 0);
  const vt = e.q1.nucleos.concat(e.q2.nucleos).reduce((t, n) => t + n.vt, 0);
  if (e.auxTotal > 0) {
    cel(`B${l}`, "VR + VT (Relação da Contabilidade)", { italico: true, cor: COR.suave });
    cel(`C${l}`, { formula: `C${r1}+C${r1 + 1}`, result: vr }, { moeda: true, cor: COR.suave });
    cel(`D${l}`, { formula: `D${r1}+D${r1 + 1}`, result: vt }, { moeda: true, cor: COR.suave });
    cel(`E${l}`, { formula: `C${l}+D${l}`, result: e.totalContabilidade }, { moeda: true, cor: COR.suave });
    altura(l, 18); l++;
    cel(`B${l}`, `${e.rotuloAux} (fora do VR/VT)`, { italico: true, fundo: COR.aux, cor: COR.auxTexto });
    cel(`C${l}`, null, { moeda: true, fundo: COR.aux }); cel(`D${l}`, null, { moeda: true, fundo: COR.aux });
    cel(`E${l}`, e.auxTotal, { moeda: true, fundo: COR.aux, cor: COR.auxTexto });
    altura(l, 18); l++;
  }
  const geral = { negrito: true, tam: 11, cor: COR.marinhoTexto, fundo: COR.marinho };
  cel(`B${l}`, "TOTAL GERAL DO PEDIDO", geral);
  cel(`C${l}`, { formula: `C${r1}+C${r1 + 1}`, result: vr }, { ...geral, moeda: true });
  cel(`D${l}`, { formula: `D${r1}+D${r1 + 1}`, result: vt }, { ...geral, moeda: true });
  cel(`E${l}`, { formula: `E${r1}+E${r1 + 1}`, result: e.geral }, { ...geral, moeda: true });
  altura(l, 24); l++;

  // ── Quem recebe auxílio veículo ─────────────────────────────────
  if (e.veiculo.length) {
    altura(l, 14); l++;
    ws.mergeCells(`B${l}:E${l}`);
    cel(`B${l}`, "AUXÍLIO VEÍCULO — BENEFICIÁRIOS", { negrito: true, tam: 11, cor: COR.auxTexto, borda: false });
    for (const col of ["B", "C", "D", "E"]) ws.getCell(`${col}${l}`).border = { bottom: { style: "medium", color: { argb: COR.auxTexto } } };
    altura(l, 22); l++;
    const cabA = { negrito: true, cor: COR.marinhoTexto, fundo: COR.cabecalho } as const;
    cel(`B${l}`, "COLABORADOR", cabA); cel(`C${l}`, "1ª QUINZENA", { ...cabA, alinhar: "right" }); cel(`D${l}`, "2ª QUINZENA", { ...cabA, alinhar: "right" }); cel(`E${l}`, "TOTAL", { ...cabA, alinhar: "right" });
    altura(l, 20); l++;
    e.veiculo.forEach((v, i) => {
      const fundo = i % 2 === 1 ? COR.zebra : undefined;
      cel(`B${l}`, v.nome, { fundo });
      cel(`C${l}`, v.q1, { moeda: true, fundo });
      cel(`D${l}`, v.q2, { moeda: true, fundo });
      cel(`E${l}`, { formula: `C${l}+D${l}`, result: v.total }, { moeda: true, negrito: true, fundo });
      altura(l, 18); l++;
    });
  }

  altura(l, 14); l++;
  ws.mergeCells(`B${l}:E${l}`);
  const hoje = new Date();
  cel(`B${l}`, `Gerado pelo Gestão de RH em ${hoje.toLocaleDateString("pt-BR")} às ${hoje.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}. Valores conforme a Planilha VR/VT do mês.`,
    { italico: true, tam: 8, cor: COR.suave, borda: false });

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
