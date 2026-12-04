// Custos por mês: quanto cada empresa gasta em VR, VT, planos, seguro e auxílios.
import { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, PiggyBank } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { PrivacyValue } from "@/components/PrivacyValue";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const EMPRESAS = ["FREIRE", "JOANES", "SOLAR", "SUDOESTE"];
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
type PorEmpresa = Record<string, number>;
const total = (p: PorEmpresa | undefined) => Object.values(p ?? {}).reduce((t, v) => t + v, 0);

type Linha = { chave: string; rotulo: string; nota?: string; valores?: PorEmpresa; anterior?: PorEmpresa; carregando?: boolean };

export default function Custos() {
  const hoje = new Date();
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [ano, setAno] = useState(hoje.getFullYear());
  const fixos = trpc.custos.fixos.useQuery(undefined, { staleTime: 60_000 });
  const vrvt = trpc.custos.vrvt.useQuery({ ano, mes }, { staleTime: 60_000 });
  const bonus = trpc.custos.bonus.useQuery({ ano, mes }, { staleTime: 60_000 });

  const linhas: Linha[] = useMemo(() => [
    { chave: "vr", rotulo: "VR (Caju)", nota: "Planilha VR/VT do mês", valores: vrvt.data?.atual.vr, anterior: vrvt.data?.anterior.vr, carregando: vrvt.isLoading },
    { chave: "vt", rotulo: "VT (Caju)", nota: "Planilha VR/VT do mês", valores: vrvt.data?.atual.vt, anterior: vrvt.data?.anterior.vt, carregando: vrvt.isLoading },
    { chave: "auxCaju", rotulo: "Auxílio veículo (Caju)", nota: "Planilha VR/VT do mês", valores: vrvt.data?.atual.auxVeiculoCaju, anterior: vrvt.data?.anterior.auxVeiculoCaju, carregando: vrvt.isLoading },
    { chave: "saude", rotulo: "Plano de saúde", nota: "Fatura atual (titulares + dependentes)", valores: fixos.data?.planoSaude, carregando: fixos.isLoading },
    { chave: "odonto", rotulo: "Plano odontológico", nota: "Fatura atual", valores: fixos.data?.odonto, carregando: fixos.isLoading },
    { chave: "seguro", rotulo: "Seguro de vida", nota: "Valor atual por mês", valores: fixos.data?.seguro, carregando: fixos.isLoading },
    { chave: "notebook", rotulo: "Auxílio notebook", nota: "Quem recebe hoje", valores: fixos.data?.notebook, carregando: fixos.isLoading },
    { chave: "creche", rotulo: "Auxílio creche", nota: "Quem recebe hoje", valores: fixos.data?.creche, carregando: fixos.isLoading },
    { chave: "veicFolha", rotulo: "Auxílio veículo (folha)", nota: "Cadastro atual", valores: fixos.data?.auxVeiculoFolha, carregando: fixos.isLoading },
    { chave: "celFolha", rotulo: "Auxílio celular (folha)", nota: "Cadastro atual", valores: fixos.data?.auxCelularFolha, carregando: fixos.isLoading },
    { chave: "bonus", rotulo: "Bônus por indicação pagos", nota: "Pagos no mês", valores: bonus.data, carregando: bonus.isLoading },
  ], [vrvt.data, vrvt.isLoading, fixos.data, fixos.isLoading, bonus.data, bonus.isLoading]);

  const porEmpresa = (e: string) => linhas.reduce((t, l) => t + (l.valores?.[e] ?? 0), 0);
  const geral = linhas.reduce((t, l) => t + total(l.valores), 0);
  const maior = Math.max(1, ...linhas.map((l) => total(l.valores)));
  const vrvtAtual = total(vrvt.data?.atual.vr) + total(vrvt.data?.atual.vt);
  const vrvtAnt = total(vrvt.data?.anterior.vr) + total(vrvt.data?.anterior.vt);
  const dif = vrvtAtual - vrvtAnt;
  const carregandoAlgo = linhas.some((l) => l.carregando);
  const anos = [hoje.getFullYear() - 1, hoje.getFullYear(), hoje.getFullYear() + 1];

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex flex-wrap items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <PiggyBank className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Custos do mês</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>Quanto cada empresa gasta em benefícios</p>
          </div>
          <div className="flex gap-2">
            <Select value={String(mes)} onValueChange={(v) => setMes(Number(v))}>
              <SelectTrigger className="w-36 h-9 bg-white/10 border-white/20 text-white"><SelectValue /></SelectTrigger>
              <SelectContent>{MESES.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
              <SelectTrigger className="w-24 h-9 bg-white/10 border-white/20 text-white"><SelectValue /></SelectTrigger>
              <SelectContent>{anos.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border bg-card px-4 py-3 shadow-sm">
          <p className="text-xs text-muted-foreground">Total em {MESES[mes - 1].toLowerCase()}</p>
          <div className="text-2xl font-bold tabular-nums mt-1">{carregandoAlgo ? <Skeleton className="h-8 w-40" /> : <PrivacyValue value={brl(geral)} />}</div>
        </div>
        <div className="rounded-xl border bg-card px-4 py-3 shadow-sm">
          <p className="text-xs text-muted-foreground">VR + VT (Caju)</p>
          <div className="text-2xl font-bold tabular-nums mt-1">{vrvt.isLoading ? <Skeleton className="h-8 w-40" /> : <PrivacyValue value={brl(vrvtAtual)} />}</div>
        </div>
        <div className="rounded-xl border bg-card px-4 py-3 shadow-sm">
          <p className="text-xs text-muted-foreground">VR + VT comparado com {MESES[(mes + 10) % 12].toLowerCase()}</p>
          {vrvt.isLoading ? <Skeleton className="h-8 w-40 mt-1" /> : (
            <p className={`text-2xl font-bold tabular-nums mt-1 flex items-center gap-1 ${dif > 0 ? "text-red-600" : dif < 0 ? "text-emerald-600" : ""}`}>
              {dif > 0 ? <ArrowUpRight className="w-5 h-5" /> : dif < 0 ? <ArrowDownRight className="w-5 h-5" /> : null}
              <PrivacyValue value={`${dif > 0 ? "+" : ""}${brl(dif)}`} />
              {vrvtAnt > 0 && <span className="text-sm font-medium text-muted-foreground ml-1">({dif >= 0 ? "+" : ""}{((dif / vrvtAnt) * 100).toFixed(1).replace(".", ",")}%)</span>}
            </p>
          )}
        </div>
      </div>

      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/40 border-b">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Custo</th>
                {EMPRESAS.map((e) => <th key={e} className="text-right px-3 py-3 text-xs font-semibold text-muted-foreground">{e}</th>)}
                <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Total</th>
                <th className="w-40 px-4 py-3 text-xs font-semibold text-muted-foreground text-left">Peso</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => {
                const t = total(l.valores);
                const ta = l.anterior ? total(l.anterior) : null;
                return (
                  <tr key={l.chave} className="border-b border-border/40">
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-foreground">{l.rotulo}</span>
                      {l.nota && <span className="block text-[11px] text-muted-foreground">{l.nota}</span>}
                    </td>
                    {EMPRESAS.map((e) => (
                      <td key={e} className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                        {l.carregando ? <Skeleton className="h-4 w-16 ml-auto" /> : (l.valores?.[e] ?? 0) > 0 ? <PrivacyValue value={brl(l.valores![e])} iconSize={10} /> : "—"}
                      </td>
                    ))}
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">
                      {l.carregando ? <Skeleton className="h-4 w-20 ml-auto" /> : <>
                        <PrivacyValue value={brl(t)} iconSize={10} />
                        {ta != null && ta > 0 && Math.abs(t - ta) >= 0.01 && (
                          <span className={`block text-[11px] font-medium ${t > ta ? "text-red-600" : "text-emerald-600"}`}>{t > ta ? "▲" : "▼"} {brl(Math.abs(t - ta))} vs mês anterior</span>
                        )}
                      </>}
                    </td>
                    <td className="px-4 py-2.5">
                      {!l.carregando && t > 0 && (
                        <div className="h-2 rounded bg-muted overflow-hidden" title={`${((t / Math.max(geral, 1)) * 100).toFixed(1)}% do total`}>
                          <div className="h-full rounded bg-blue-600" style={{ width: `${Math.max(2, (t / maior) * 100)}%` }} />
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-muted/40 font-bold">
                <td className="px-4 py-3">Total</td>
                {EMPRESAS.map((e) => <td key={e} className="px-3 py-3 text-right tabular-nums">{carregandoAlgo ? "…" : <PrivacyValue value={brl(porEmpresa(e))} iconSize={10} />}</td>)}
                <td className="px-4 py-3 text-right tabular-nums">{carregandoAlgo ? "…" : <PrivacyValue value={brl(geral)} iconSize={10} />}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2.5 text-xs text-muted-foreground border-t">
          VR, VT e auxílio veículo Caju vêm da Planilha VR/VT do mês escolhido (com comparação com o mês anterior). Planos, seguro e os outros auxílios são os valores do cadastro hoje: o sistema não guarda o histórico mensal deles. Os planos aparecem pelo valor da fatura (sem descontar a parte do colaborador).
        </p>
      </div>
    </div>
  );
}
