// Relatórios das telas do Zorya: PDF (janela de impressão — "Salvar como PDF") e Excel.
// Mesmo padrão de impressão da Folha do Mês: abre uma janela com o relatório e chama a impressão.
import * as XLSX from "xlsx";
import { fmtMin, ROTULO_FALTA, type Avaliacao } from "@shared/jornada";

export type Celula = string | number | null | undefined;
export type RelatorioPDF = {
  titulo: string;
  subtitulo?: string;
  resumo?: { rotulo: string; valor: Celula }[];
  colunas: { titulo: string; alinhar?: "esq" | "centro" | "dir"; largura?: string }[];
  linhas: Celula[][];
  /** Linhas que abrem um grupo (ex.: nome do setor) — índice da linha em `linhas` → texto */
  grupos?: Record<number, string>;
  observacoes?: string[];
  paisagem?: boolean;
};

const esc = (v: Celula) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Abre o relatório numa janela pronta para imprimir ou salvar como PDF. */
export function abrirRelatorioPDF(r: RelatorioPDF): boolean {
  const alinhar = (a?: string) => (a === "dir" ? "right" : a === "centro" ? "center" : "left");
  const cab = r.colunas.map((c) => `<th style="text-align:${alinhar(c.alinhar)}${c.largura ? `;width:${c.largura}` : ""}">${esc(c.titulo)}</th>`).join("");
  const corpo = r.linhas.map((l, i) => {
    const grupo = r.grupos?.[i] ? `<tr class="grupo"><td colspan="${r.colunas.length}">${esc(r.grupos[i])}</td></tr>` : "";
    return `${grupo}<tr>${l.map((v, j) => `<td style="text-align:${alinhar(r.colunas[j]?.alinhar)}">${esc(v) || "<span class='vazio'>—</span>"}</td>`).join("")}</tr>`;
  }).join("");
  const resumo = r.resumo?.length
    ? `<div class="resumo">${r.resumo.map((x) => `<div><div class="rot">${esc(x.rotulo)}</div><div class="val">${esc(x.valor)}</div></div>`).join("")}</div>` : "";
  const obs = r.observacoes?.length ? `<div class="obs">${r.observacoes.map((o) => `<p>${esc(o)}</p>`).join("")}</div>` : "";
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(r.titulo)}</title>
<style>
  @page { size: A4 ${r.paisagem === false ? "portrait" : "landscape"}; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 11px; }
  .topo { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; }
  h1 { font-size: 17px; margin: 0; }
  .sub { color: #475569; margin-top: 3px; font-size: 11px; }
  .marca { font-size: 10px; color: #64748b; text-align: right; }
  .resumo { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
  .resumo > div { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 10px; min-width: 110px; }
  .rot { font-size: 9px; text-transform: uppercase; letter-spacing: .04em; color: #64748b; }
  .val { font-size: 15px; font-weight: 700; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #0f172a; color: #fff; font-size: 9.5px; text-transform: uppercase; letter-spacing: .03em; padding: 6px 6px; }
  td { border-bottom: 1px solid #e2e8f0; padding: 5px 6px; vertical-align: top; }
  tr:nth-child(even) td { background: #f8fafc; }
  tr.grupo td { background: #e2e8f0 !important; font-weight: 700; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; }
  .vazio { color: #cbd5e1; }
  .obs { margin-top: 10px; color: #475569; font-size: 10px; }
  .obs p { margin: 2px 0; white-space: pre-wrap; }
  .rodape { margin-top: 14px; font-size: 9.5px; color: #94a3b8; text-align: right; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
</style></head><body>
  <div class="topo"><div><h1>${esc(r.titulo)}</h1>${r.subtitulo ? `<div class="sub">${esc(r.subtitulo)}</div>` : ""}</div>
  <div class="marca">Gestão de RH<br>${r.linhas.length} linha(s)</div></div>
  ${resumo}
  <table><thead><tr>${cab}</tr></thead><tbody>${corpo}</tbody></table>
  ${obs}
  <div class="rodape">Gerado em ${new Date().toLocaleString("pt-BR", { timeZone: "America/Bahia" })} · Gestão de RH · dados do Zorya</div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };<\/script>
</body></html>`;
  const win = window.open("", "_blank", "width=1100,height=750");
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  return true;
}

/** Gera um Excel com uma ou mais abas (cada aba = lista de objetos; as chaves viram as colunas). */
export function baixarExcel(nomeArquivo: string, abas: { nome: string; linhas: Record<string, Celula>[] }[]) {
  const wb = XLSX.utils.book_new();
  for (const a of abas) {
    const ws = XLSX.utils.json_to_sheet(a.linhas.length ? a.linhas : [{ Aviso: "Sem dados para os filtros escolhidos" }]);
    // largura das colunas pelo maior conteúdo
    const chaves = Object.keys(a.linhas[0] ?? { Aviso: "" });
    ws["!cols"] = chaves.map((k) => ({ wch: Math.min(60, Math.max(k.length, ...a.linhas.map((l) => String(l[k] ?? "").length)) + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, a.nome.slice(0, 31));
  }
  XLSX.writeFile(wb, nomeArquivo.endsWith(".xlsx") ? nomeArquivo : `${nomeArquivo}.xlsx`);
}

export const dataBRr = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso);
export const nomeBonito = (n: string) => n.trim().toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (x) => x.toLowerCase());

/** Pontualidade em texto (para relatórios): "Atrasou 12 min; Saiu no horário; Faltou: Intervalo". */
export function textoPontualidade(a?: Avaliacao | null): { entrada: string; saida: string; intervalo: string; faltas: string } {
  const r = { entrada: "", saida: "", intervalo: "", faltas: "" };
  if (!a) return r;
  if (a.entrada?.status === "fora_jornada") r.entrada = `Fora da jornada (${a.entrada.hora})`;
  else if (a.entrada) r.entrada = a.entrada.status === "atrasado" ? `Atrasou ${fmtMin(a.entrada.min)}`
    : a.entrada.status === "adiantado" ? `Chegou ${fmtMin(a.entrada.min)} antes` : "No horário";
  if (a.saida) r.saida = a.saida.status === "antes" ? `Saiu ${fmtMin(a.saida.min)} antes`
    : a.saida.status === "depois" ? `Saiu ${fmtMin(a.saida.min)} depois` : "No horário";
  if (a.intervalo) r.intervalo = `${fmtMin(a.intervalo.min)}${a.intervalo.excedeu > 0 ? ` (+${fmtMin(a.intervalo.excedeu)})` : ""}`;
  r.faltas = (a.faltas ?? []).map((f) => ROTULO_FALTA[f]).join(", ");
  return r;
}
