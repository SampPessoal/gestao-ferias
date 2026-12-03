// Aba "Relação Financeira" da Planilha VR/VT: VR e VT por núcleo, por quinzena, de cada empresa,
// no mesmo layout das planilhas "RELAÇÃO CAJU" que o RH manda ao financeiro.
import { useMemo, useState } from "react";
import { Download, CheckCircle2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrivacyValue } from "@/components/PrivacyValue";
import { montarRelacaoCaju, type EmpresaCaju, type QuinzenaCaju, type SetorCaju } from "@shared/relacaoCaju";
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

async function baixarExcelCaju(e: EmpresaCaju, mes: number, ano: number) {
  const buf = await gerarExcelCaju(e, mes, ano);
  baixarBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `RELAÇÃO CAJU - ${e.empresa} - ${MESES[mes - 1]} ${ano}.xlsx`);
}

/** Relação Veículo: auxílio veículo da Caju, à parte do VR/VT. */
function RelacaoVeiculo({ e }: { e: EmpresaCaju }) {
  return (
    <div className="mx-3 mb-3 rounded-lg border border-amber-800/60 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 bg-amber-950/40">
        <span className="text-xs font-bold uppercase tracking-wide text-amber-300">Relação Veículo — {e.empresa}</span>
        <span className="text-sm font-bold text-amber-300"><PrivacyValue value={brl(e.auxTotal)} iconSize={10} /></span>
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-slate-400 border-b border-slate-700">
            <th className="text-left font-semibold px-3 py-1.5">Colaborador</th>
            <th className="text-left font-semibold px-3 py-1.5">Núcleo</th>
            <th className="text-right font-semibold px-3 py-1.5">1ª quinzena</th>
            <th className="text-right font-semibold px-3 py-1.5">2ª quinzena</th>
            <th className="text-right font-semibold px-3 py-1.5">Total</th>
          </tr>
        </thead>
        <tbody>
          {e.veiculo.map((v) => (
            <tr key={v.nome + v.nucleo} className="border-b border-slate-800">
              <td className="px-3 py-1.5 font-medium text-slate-200">{v.nome}</td>
              <td className="px-3 py-1.5 text-slate-400">{v.nucleo}</td>
              <td className="px-3 py-1.5 text-right text-slate-300">{v.q1 ? <PrivacyValue value={brl(v.q1)} iconSize={10} /> : "—"}</td>
              <td className="px-3 py-1.5 text-right text-slate-300">{v.q2 ? <PrivacyValue value={brl(v.q2)} iconSize={10} /> : "—"}</td>
              <td className="px-3 py-1.5 text-right font-semibold text-amber-300"><PrivacyValue value={brl(v.total)} iconSize={10} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TabelaQuinzena({ q, num }: { q: QuinzenaCaju; num: 1 | 2 }) {
  const cor = num === 1 ? "text-blue-300" : "text-violet-300";
  return (
    <div className="rounded-lg border border-slate-700 overflow-hidden">
      <div className={`px-3 py-2 text-xs font-bold uppercase tracking-wide bg-slate-800 ${cor}`}>{num}ª quinzena</div>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-slate-400 border-b border-slate-700">
            <th className="text-left font-semibold px-3 py-1.5">Núcleo</th>
            <th className="text-right font-semibold px-3 py-1.5">R$ - VR</th>
            <th className="text-right font-semibold px-3 py-1.5">R$ - VT</th>
            <th className="text-right font-semibold px-3 py-1.5">Total</th>
          </tr>
        </thead>
        <tbody>
          {q.nucleos.map((n) => (
            <tr key={n.rotulo} className="border-b border-slate-800 hover:bg-slate-800/40">
              <td className="px-3 py-1.5 font-medium text-slate-200">{n.rotulo}</td>
              <td className="px-3 py-1.5 text-right text-slate-300"><PrivacyValue value={brl(n.vr)} iconSize={10} /></td>
              <td className="px-3 py-1.5 text-right text-slate-300"><PrivacyValue value={brl(n.vt)} iconSize={10} /></td>
              <td className="px-3 py-1.5 text-right font-semibold text-slate-100"><PrivacyValue value={brl(n.vr + n.vt)} iconSize={10} /></td>
            </tr>
          ))}
          <tr className="bg-slate-800/70">
            <td className={`px-3 py-2 font-bold ${cor}`}>TOTAL DA {num}ª QUINZENA</td>
            <td className="px-3 py-2 text-right font-semibold text-slate-200"><PrivacyValue value={brl(q.nucleos.reduce((t, n) => t + n.vr, 0))} iconSize={10} /></td>
            <td className="px-3 py-2 text-right font-semibold text-slate-200"><PrivacyValue value={brl(q.nucleos.reduce((t, n) => t + n.vt, 0))} iconSize={10} /></td>
            <td className={`px-3 py-2 text-right font-bold ${cor}`}><PrivacyValue value={brl(q.total - q.aux)} iconSize={10} /></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function RelacaoFinanceiraVRVT({ setores, mes, ano, totalContabilidade }: { setores: SetorCaju[]; mes: number; ano: number; totalContabilidade: number }) {
  const empresas = useMemo(() => montarRelacaoCaju(setores), [setores]);
  const [baixando, setBaixando] = useState<string | null>(null);
  const somaVrVt = empresas.reduce((t, e) => t + e.totalContabilidade, 0);
  const somaAux = empresas.reduce((t, e) => t + e.auxTotal, 0);
  const confere = Math.abs(somaVrVt - totalContabilidade) < 0.01;

  const baixar = async (lista: EmpresaCaju[], chave: string) => {
    setBaixando(chave);
    try {
      for (const e of lista) { await baixarExcelCaju(e, mes, ano); if (lista.length > 1) await new Promise((r) => setTimeout(r, 500)); }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível gerar o Excel.");
    } finally { setBaixando(null); }
  };

  if (!empresas.length) return <p className="text-sm text-slate-400 py-10 text-center">Sem dados neste mês.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-800/60 border border-slate-700/50 px-4 py-2.5">
        {confere ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />}
        <p className="text-xs text-slate-300 flex-1 min-w-[240px]">
          VR + VT das 4 empresas: <strong className="text-white"><PrivacyValue value={brl(somaVrVt)} iconSize={10} /></strong>
          {confere ? " — confere com o total da Relação da Contabilidade." : <> — <span className="text-amber-300">diferente da Relação da Contabilidade (<PrivacyValue value={brl(totalContabilidade)} iconSize={10} />).</span></>}
          {somaAux > 0 && <> Auxílio veículo à parte: <strong className="text-amber-300"><PrivacyValue value={brl(somaAux)} iconSize={10} /></strong>.</>}
        </p>
        <Button size="sm" className="h-8 text-xs gap-1.5" disabled={!!baixando} onClick={() => void baixar(empresas, "todas")}>
          <Download className="w-3.5 h-3.5" />{baixando === "todas" ? "Gerando..." : `Baixar as ${empresas.length} relações (Excel)`}
        </Button>
      </div>

      {empresas.map((e) => (
        <div key={e.empresa} className="rounded-lg border border-slate-700 bg-slate-900/40 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-800">
            <div>
              <p className="text-sm font-bold text-white">Relação Caju — {e.empresa}</p>
              <p className="text-[11px] text-slate-400">{MESES[mes - 1].charAt(0) + MESES[mes - 1].slice(1).toLowerCase()} {ano} · {e.q1.nucleos.length} núcleo{e.q1.nucleos.length > 1 ? "s" : ""}</p>
            </div>
            <div className="flex items-center gap-5">
              <div className="text-right">
                <p className="text-[9px] font-semibold text-emerald-400 uppercase tracking-wider">Contabilidade (VR + VT)</p>
                <p className="text-sm font-bold text-emerald-300"><PrivacyValue value={brl(e.totalContabilidade)} iconSize={12} /></p>
              </div>
              {e.auxTotal > 0 && (
                <div className="text-right">
                  <p className="text-[9px] font-semibold text-amber-400 uppercase tracking-wider">Aux. veículo</p>
                  <p className="text-sm font-bold text-amber-300"><PrivacyValue value={brl(e.auxTotal)} iconSize={12} /></p>
                </div>
              )}
              <div className="text-right">
                <p className="text-[9px] font-semibold text-blue-400 uppercase tracking-wider">Geral do pedido</p>
                <p className="text-sm font-bold text-blue-300"><PrivacyValue value={brl(e.geral)} iconSize={12} /></p>
              </div>
              <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5 border-slate-600 bg-slate-900 text-slate-200 hover:bg-slate-700" disabled={!!baixando} onClick={() => void baixar([e], e.empresa)}>
                <Download className="w-3.5 h-3.5" />{baixando === e.empresa ? "Gerando..." : "Excel"}
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3 p-3">
            <TabelaQuinzena q={e.q1} num={1} />
            <TabelaQuinzena q={e.q2} num={2} />
          </div>
          {e.veiculo.length > 0 && <RelacaoVeiculo e={e} />}
        </div>
      ))}

      {somaAux > 0 && (
        <div className="rounded-lg border border-amber-800/60 bg-slate-900/40 overflow-hidden">
          <div className="px-4 py-3 bg-amber-950/40">
            <p className="text-sm font-bold text-amber-300">Relação Veículo — todas as empresas</p>
            <p className="text-[11px] text-slate-400">Auxílio veículo pago pela Caju, à parte do VR e do VT.</p>
          </div>
          <table className="w-full text-xs">
            <tbody>
              {empresas.filter((e) => e.auxTotal > 0).map((e) => (
                <tr key={e.empresa} className="border-b border-slate-800">
                  <td className="px-4 py-2 font-medium text-slate-200">{e.empresa}</td>
                  <td className="px-4 py-2 text-slate-400">{e.veiculo.length} pessoa{e.veiculo.length > 1 ? "s" : ""}</td>
                  <td className="px-4 py-2 text-right font-semibold text-amber-300"><PrivacyValue value={brl(e.auxTotal)} iconSize={10} /></td>
                </tr>
              ))}
              <tr className="bg-slate-800/70">
                <td className="px-4 py-2 font-bold text-amber-300" colSpan={2}>TOTAL</td>
                <td className="px-4 py-2 text-right font-bold text-amber-300"><PrivacyValue value={brl(somaAux)} iconSize={10} /></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
