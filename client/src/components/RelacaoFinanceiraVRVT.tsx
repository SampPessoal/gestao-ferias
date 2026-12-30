// Aba "Relação Financeira" da Planilha VR/VT: VR e VT por núcleo, por quinzena, de cada empresa,
// no mesmo layout das planilhas "RELAÇÃO CAJU" que o RH manda ao financeiro.
import { useMemo, useState } from "react";
import { Download, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrivacyValue } from "@/components/PrivacyValue";
import { montarRelacaoCaju, type DivisaoCaju, type EmpresaCaju, type QuinzenaCaju, type SetorCaju } from "@shared/relacaoCaju";
import { gerarExcelCaju } from "@shared/excelCaju";

const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function baixarExcelCaju(e: EmpresaCaju, mes: number, ano: number, divisao: DivisaoCaju) {
  const buf = await gerarExcelCaju(e, mes, ano, { divisao });
  baixarBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `RELAÇÃO CAJU - ${e.empresa} - ${MESES[mes - 1]} ${ano}.xlsx`);
}

function TabelaQuinzena({ q, num, rotuloAux }: { q: QuinzenaCaju; num: 1 | 2; rotuloAux: string }) {
  const cor = num === 1 ? "text-blue-700" : "text-violet-700";
  return (
    <div className="rounded-lg border border-slate-200 overflow-hidden">
      <div className={`px-3 py-2 text-xs font-bold uppercase tracking-wide bg-slate-100 ${cor}`}>{num}ª quinzena</div>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-slate-500 border-b border-slate-200">
            <th className="text-left font-semibold px-3 py-1.5">Núcleo</th>
            <th className="text-right font-semibold px-3 py-1.5">R$ - VR</th>
            <th className="text-right font-semibold px-3 py-1.5">R$ - VT</th>
            <th className="text-right font-semibold px-3 py-1.5">Total</th>
          </tr>
        </thead>
        <tbody>
          {q.nucleos.map((n) => (
            <tr key={n.rotulo} className="border-b border-slate-100 hover:bg-slate-50">
              <td className="px-3 py-1.5 font-medium text-slate-800">{n.rotulo}</td>
              <td className="px-3 py-1.5 text-right text-slate-700"><PrivacyValue value={brl(n.vr)} iconSize={10} /></td>
              <td className="px-3 py-1.5 text-right text-slate-700"><PrivacyValue value={brl(n.vt)} iconSize={10} /></td>
              <td className="px-3 py-1.5 text-right font-semibold text-slate-800"><PrivacyValue value={brl(n.vr + n.vt)} iconSize={10} /></td>
            </tr>
          ))}
          {q.aux > 0 && (
            <tr className="border-b border-slate-100 bg-amber-50/60">
              <td className="px-3 py-1.5 font-medium text-amber-700">{rotuloAux}</td>
              <td className="px-3 py-1.5 text-right text-slate-500">—</td>
              <td className="px-3 py-1.5 text-right text-slate-500">—</td>
              <td className="px-3 py-1.5 text-right font-semibold text-amber-700"><PrivacyValue value={brl(q.aux)} iconSize={10} /></td>
            </tr>
          )}
          <tr className="bg-slate-100">
            <td className={`px-3 py-2 font-bold ${cor}`}>TOTAL DA {num}ª QUINZENA</td>
            <td className="px-3 py-2 text-right font-semibold text-slate-800"><PrivacyValue value={brl(q.nucleos.reduce((t, n) => t + n.vr, 0))} iconSize={10} /></td>
            <td className="px-3 py-2 text-right font-semibold text-slate-800"><PrivacyValue value={brl(q.nucleos.reduce((t, n) => t + n.vt, 0))} iconSize={10} /></td>
            <td className={`px-3 py-2 text-right font-bold ${cor}`}><PrivacyValue value={brl(q.total)} iconSize={10} /></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function RelacaoFinanceiraVRVT({ setores, mes, ano, totalContabilidade }: { setores: SetorCaju[]; mes: number; ano: number; totalContabilidade: number }) {
  const [divisao, setDivisao] = useState<DivisaoCaju>(() => {
    try { return localStorage.getItem("gf_caju_divisao") === "liveFabrica" ? "liveFabrica" : "nucleo"; } catch { return "nucleo"; }
  });
  const escolherDivisao = (d: DivisaoCaju) => { setDivisao(d); try { localStorage.setItem("gf_caju_divisao", d); } catch { /* sem armazenamento */ } };
  const empresas = useMemo(() => montarRelacaoCaju(setores, divisao), [setores, divisao]);
  const [baixando, setBaixando] = useState<string | null>(null);
  const somaVrVt = empresas.reduce((t, e) => t + e.totalContabilidade, 0);
  const somaAux = empresas.reduce((t, e) => t + e.auxTotal, 0);
  const confere = Math.abs(somaVrVt - totalContabilidade) < 0.01;

  const baixar = async (lista: EmpresaCaju[], chave: string) => {
    setBaixando(chave);
    try {
      for (const e of lista) { await baixarExcelCaju(e, mes, ano, divisao); if (lista.length > 1) await new Promise((r) => setTimeout(r, 500)); }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível gerar o Excel.");
    } finally { setBaixando(null); }
  };

  if (!empresas.length) return <p className="text-sm text-slate-500 py-10 text-center">Sem dados neste mês.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Dividir por</span>
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
          {([["nucleo", "Núcleos"], ["liveFabrica", "Live e Fábrica"]] as const).map(([v, r]) => (
            <button key={v} type="button" onClick={() => escolherDivisao(v)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition ${divisao === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
              {r}
            </button>
          ))}
        </div>
        {divisao === "liveFabrica" && <span className="text-[11px] text-slate-500">Setor com "Live" no nome entra em Live; os demais, em Fábrica.</span>}
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-100 border border-slate-200 px-4 py-2.5">
        {confere ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />}
        <p className="text-xs text-slate-700 flex-1 min-w-[240px]">
          VR + VT das 4 empresas: <strong className="text-slate-900"><PrivacyValue value={brl(somaVrVt)} iconSize={10} /></strong>
          {confere ? " — confere com o total da Relação da Contabilidade." : <> — <span className="text-amber-700">diferente da Relação da Contabilidade (<PrivacyValue value={brl(totalContabilidade)} iconSize={10} />).</span></>}
          {somaAux > 0 && <> Auxílio veículo (somado na 1ª quinzena): <strong className="text-amber-700"><PrivacyValue value={brl(somaAux)} iconSize={10} /></strong>.</>}
        </p>
        <Button size="sm" className="h-8 text-xs gap-1.5" disabled={!!baixando} onClick={() => void baixar(empresas, "todas")}>
          <Download className="w-3.5 h-3.5" />{baixando === "todas" ? "Gerando..." : `Baixar as ${empresas.length} relações (Excel)`}
        </Button>
      </div>

      {empresas.map((e) => (
        <div key={e.empresa} className="rounded-lg border border-slate-200 bg-white/40 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-100">
            <div>
              <p className="text-sm font-bold text-slate-900">Relação Caju — {e.empresa}</p>
              <p className="text-[11px] text-slate-500">{MESES[mes - 1].charAt(0) + MESES[mes - 1].slice(1).toLowerCase()} {ano} · {divisao === "liveFabrica" ? "Live e Fábrica" : `${e.q1.nucleos.length} núcleo${e.q1.nucleos.length > 1 ? "s" : ""}`}</p>
            </div>
            <div className="flex items-center gap-5">
              <div className="text-right">
                <p className="text-[9px] font-semibold text-emerald-600 uppercase tracking-wider">Contabilidade (VR + VT)</p>
                <p className="text-sm font-bold text-emerald-700"><PrivacyValue value={brl(e.totalContabilidade)} iconSize={12} /></p>
              </div>
              {e.auxTotal > 0 && (
                <div className="text-right">
                  <p className="text-[9px] font-semibold text-amber-600 uppercase tracking-wider">Aux. veículo</p>
                  <p className="text-sm font-bold text-amber-700"><PrivacyValue value={brl(e.auxTotal)} iconSize={12} /></p>
                </div>
              )}
              <div className="text-right">
                <p className="text-[9px] font-semibold text-blue-600 uppercase tracking-wider">Geral do pedido</p>
                <p className="text-sm font-bold text-blue-700"><PrivacyValue value={brl(e.geral)} iconSize={12} /></p>
              </div>
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5 border-slate-300 bg-white text-slate-800 hover:bg-slate-100" disabled={!!baixando} onClick={() => void baixar([e], e.empresa)}>
                <Download className="w-3.5 h-3.5" />{baixando === e.empresa ? "Gerando..." : "Excel"}
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 p-3">
            <TabelaQuinzena q={e.q1} num={1} rotuloAux={e.rotuloAux} />
            <TabelaQuinzena q={e.q2} num={2} rotuloAux={e.rotuloAux} />
          </div>
        </div>
      ))}

    </div>
  );
}
