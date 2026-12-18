// Custos por mês: quanto cada empresa gasta em VR, VT, planos, seguro e auxílios.
import React, { useMemo, useState } from "react";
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
  const [visao, setVisao] = useState<"empresa" | "tipo" | "setor">("empresa");
  const porSetor = trpc.custos.porSetor.useQuery({ ano, mes }, { staleTime: 60_000, enabled: visao !== "empresa" });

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

  // Live / Fábrica: soma dos setores por tipo
  const porTipo = useMemo(() => {
    const m: Record<string, PorEmpresa> = {};
    for (const l of porSetor.data ?? []) for (const [k, v] of Object.entries(l.valores)) {
      m[k] = m[k] ?? {}; m[k][l.tipo] = Math.round(((m[k][l.tipo] ?? 0) + (v ?? 0)) * 100) / 100;
    }
    return m;
  }, [porSetor.data]);
  const temSemSetor = (porSetor.data ?? []).some((l) => l.tipo === "Sem setor");
  const colunas = visao === "tipo" ? ["Live", "Fábrica", ...(temSemSetor ? ["Sem setor"] : [])] : EMPRESAS;
  const valoresDa = (l: Linha): PorEmpresa | undefined => (visao === "tipo" ? porTipo[l.chave] : l.valores);
  const carregandoTipo = visao === "tipo" && porSetor.isLoading;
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

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground mr-1">Dividir por:</span>
        {([["empresa", "Empresa"], ["tipo", "Live e Fábrica"], ["setor", "Setor"]] as const).map(([v, r]) => (
          <button key={v} onClick={() => setVisao(v)}
            className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${visao === v ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted"}`}>{r}</button>
        ))}
      </div>

      {visao === "setor" ? <TabelaSetores dados={porSetor.data} carregando={porSetor.isLoading} /> : (
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/40 border-b">
                <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Custo</th>
                {colunas.map((e) => <th key={e} className="text-right px-3 py-3 text-xs font-semibold text-muted-foreground">{e === "Sem setor" ? "Sem setor*" : e}</th>)}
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
                    {colunas.map((e) => {
                      const v = valoresDa(l)?.[e] ?? 0;
                      return (
                        <td key={e} className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                          {l.carregando || carregandoTipo ? <Skeleton className="h-4 w-16 ml-auto" /> : v > 0 ? <PrivacyValue value={brl(v)} iconSize={10} /> : "—"}
                        </td>
                      );
                    })}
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
                {colunas.map((e) => <td key={e} className="px-3 py-3 text-right tabular-nums">{carregandoAlgo || carregandoTipo ? "…" : <PrivacyValue value={brl(linhas.reduce((t, l) => t + (valoresDa(l)?.[e] ?? 0), 0))} iconSize={10} />}</td>)}
                <td className="px-4 py-3 text-right tabular-nums">{carregandoAlgo ? "…" : <PrivacyValue value={brl(geral)} iconSize={10} />}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2.5 text-xs text-muted-foreground border-t">
          VR, VT e auxílio veículo Caju vêm da Planilha VR/VT do mês escolhido (com comparação com o mês anterior). Planos, seguro e os outros auxílios são os valores do cadastro hoje: o sistema não guarda o histórico mensal deles. Os planos aparecem pelo valor da fatura (sem descontar a parte do colaborador).
          {visao === "tipo" && <> Live = setores com "Live" no nome; Fábrica = os demais. Dependentes dos planos entram no setor do titular.{temSemSetor && <> *Sem setor = quem está na fatura do plano mas não está no cadastro de colaboradores (ex.: sócios).</>}</>}
        </p>
      </div>
      )}
    </div>
  );
}

// ─── Visão por setor: uma linha por setor, uma coluna por custo ───────────────
type LinhaSetor = { empresa: string; setor: string; tipo: "Live" | "Fábrica" | "Sem setor"; valores: Record<string, number | undefined> };
const COLS_SETOR: [string, string][] = [
  ["vr", "VR"], ["vt", "VT"], ["auxCaju", "Aux. veíc. Caju"], ["saude", "Plano saúde"], ["odonto", "Odonto"], ["seguro", "Seguro"],
  ["notebook", "Notebook"], ["creche", "Creche"], ["veicFolha", "Aux. veíc. folha"], ["celFolha", "Aux. celular"], ["bonus", "Bônus"],
];
const somaLinha = (l: LinhaSetor) => COLS_SETOR.reduce((t, [k]) => t + (l.valores[k] ?? 0), 0);

function TabelaSetores({ dados, carregando }: { dados?: LinhaSetor[]; carregando: boolean }) {
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});
  if (carregando) return <Skeleton className="h-80 rounded-xl" />;
  const lista = dados ?? [];
  const usadas = COLS_SETOR.filter(([k]) => lista.some((l) => (l.valores[k] ?? 0) > 0));
  const empresas = Array.from(new Set(lista.map((l) => l.empresa)));
  const somaCol = (ls: LinhaSetor[], k: string) => ls.reduce((t, l) => t + (l.valores[k] ?? 0), 0);
  const geral = lista.reduce((t, l) => t + somaLinha(l), 0);
  const cel = (v: number, forte = false) => <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap ${forte ? "font-semibold" : "text-muted-foreground"}`}>{v > 0 ? <PrivacyValue value={brl(v)} iconSize={10} /> : "—"}</td>;
  const corTipo = (t: string) => (t === "Live" ? "bg-blue-500/15 text-blue-700 dark:text-blue-300" : t === "Fábrica" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground");
  return (
    <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/40 border-b">
              <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground sticky left-0 bg-muted min-w-[230px]">Setor</th>
              {usadas.map(([k, r]) => <th key={k} className="text-right px-3 py-3 text-xs font-semibold text-muted-foreground whitespace-nowrap">{r}</th>)}
              <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Total</th>
              <th className="text-right px-3 py-3 text-xs font-semibold text-muted-foreground">%</th>
            </tr>
          </thead>
          <tbody>
            {empresas.map((e) => {
              const ls = lista.filter((l) => l.empresa === e);
              const tot = ls.reduce((t, l) => t + somaLinha(l), 0);
              const aberta = abertas[e] ?? true;
              return (
                <React.Fragment key={e}>
                  <tr className="bg-muted/30 border-b cursor-pointer hover:bg-muted/50" onClick={() => setAbertas((x) => ({ ...x, [e]: !aberta }))}>
                    <td className="px-4 py-2 font-bold sticky left-0 bg-muted">{aberta ? "▾" : "▸"} {e} <span className="text-xs font-normal text-muted-foreground">({ls.length} setores)</span></td>
                    {usadas.map(([k]) => <React.Fragment key={k}>{cel(somaCol(ls, k), true)}</React.Fragment>)}
                    {cel(tot, true)}
                    <td className="px-3 py-2 text-right tabular-nums text-xs font-semibold">{geral ? ((tot / geral) * 100).toFixed(1).replace(".", ",") : "0"}%</td>
                  </tr>
                  {aberta && ls.map((l) => {
                    const t = somaLinha(l);
                    return (
                      <tr key={l.setor} className="border-b border-border/40 hover:bg-muted/20">
                        <td className="px-4 py-2 pl-8 sticky left-0 bg-card">
                          <span className="font-medium">{l.setor}</span>
                          <span className={`ml-2 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${corTipo(l.tipo)}`}>{l.tipo}</span>
                        </td>
                        {usadas.map(([k]) => <React.Fragment key={k}>{cel(l.valores[k] ?? 0)}</React.Fragment>)}
                        {cel(t, true)}
                        <td className="px-3 py-2 text-right tabular-nums text-xs text-muted-foreground">{geral ? ((t / geral) * 100).toFixed(1).replace(".", ",") : "0"}%</td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
            <tr className="bg-muted/40 font-bold">
              <td className="px-4 py-3 sticky left-0 bg-muted">Total</td>
              {usadas.map(([k]) => <React.Fragment key={k}>{cel(somaCol(lista, k), true)}</React.Fragment>)}
              {cel(geral, true)}
              <td className="px-3 py-3 text-right text-xs">100%</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="px-4 py-2.5 text-xs text-muted-foreground border-t">
        Cada custo vai para o setor da pessoa no cadastro (dependentes dos planos entram no setor do titular; bônus no setor de quem indicou). Clique na empresa para abrir ou fechar os setores.
        {lista.some((l) => l.tipo === "Sem setor") && <> "Sem setor" = quem está na fatura do plano mas não está no cadastro de colaboradores (ex.: sócios).</>}
      </p>
    </div>
  );
}

