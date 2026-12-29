// Custos por mês: quanto cada empresa gasta em VR, VT, planos, seguro e auxílios.
import React, { useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Award, CreditCard, FileSpreadsheet, FileText, Gift, HeartPulse, Loader2, PiggyBank, Wallet } from "lucide-react";
import { toast } from "sonner";
import { ExplicacaoCustos } from "@/components/ExplicacaoCustos";
import type { Explicacao } from "@/lib/custosExplicacao";
import { EMPRESAS, COLS_SETOR, abrirPdfCustos, baixarExcelCustos, brl, matrizEmpresa, matrizTipo, nomeEmpresa, setoresDa, soma, somaSetor,
  type LinhaCusto, type LinhaSetor, type Matriz, type PorEmpresa } from "@/lib/custosRelatorio";
import { trpc } from "@/lib/trpc";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { PrivacyValue } from "@/components/PrivacyValue";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export default function Custos() {
  const hoje = new Date();
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [ano, setAno] = useState(hoje.getFullYear());
  const [empresa, setEmpresa] = useState(""); // "" = todas (montante)
  const [exportando, setExportando] = useState<"" | "excel" | "pdf">("");
  const utils = trpc.useUtils();
  const fixos = trpc.custos.fixos.useQuery(undefined, { staleTime: 60_000 });
  const vrvt = trpc.custos.vrvt.useQuery({ ano, mes }, { staleTime: 60_000 });
  const bonus = trpc.custos.bonus.useQuery({ ano, mes }, { staleTime: 60_000 });
  const [visao, setVisao] = useState<"empresa" | "tipo" | "setor">("empresa");
  const ant = mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
  // Carrega tudo já na abertura (em segundo plano), para trocar Resumo / Live e Fábrica / Setor sem esperar
  const porSetor = trpc.custos.porSetor.useQuery({ ano, mes }, { staleTime: 120_000 });
  const porSetorAnt = trpc.custos.porSetor.useQuery(ant, { staleTime: 120_000 });
  const explicacao = trpc.custos.explicar.useQuery({ ano, mes }, { staleTime: 120_000 });

  const linhas: LinhaCusto[] = useMemo(() => [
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

  const mEmpresa = useMemo(() => matrizEmpresa(linhas, empresa), [linhas, empresa]);
  const mTipo = useMemo(() => matrizTipo(linhas, porSetor.data as LinhaSetor[] | undefined, porSetorAnt.data as LinhaSetor[] | undefined, empresa), [linhas, porSetor.data, porSetorAnt.data, empresa]);
  const setores = useMemo(() => setoresDa(porSetor.data as LinhaSetor[] | undefined, empresa), [porSetor.data, empresa]);

  // Cartões de cima: sempre da empresa escolhida (ou de todas)
  const daEmpresa = (p?: PorEmpresa) => (empresa ? p?.[empresa] ?? 0 : soma(p));
  const geral = linhas.reduce((t, l) => t + daEmpresa(l.valores), 0);
  const vrvtAtual = daEmpresa(vrvt.data?.atual.vr) + daEmpresa(vrvt.data?.atual.vt);
  const vrvtAnt = daEmpresa(vrvt.data?.anterior.vr) + daEmpresa(vrvt.data?.anterior.vt);
  const dif = vrvtAtual - vrvtAnt;
  const carregandoAlgo = linhas.some((l) => l.carregando);
  const anos = [hoje.getFullYear() - 1, hoje.getFullYear(), hoje.getFullYear() + 1];
  const mesAnteriorNome = MESES[(mes + 10) % 12];

  async function exportar(tipo: "excel" | "pdf") {
    setExportando(tipo);
    try {
      const [atualS, antS, expl] = await Promise.all([utils.custos.porSetor.fetch({ ano, mes }), utils.custos.porSetor.fetch(ant), utils.custos.explicar.fetch({ ano, mes })]);
      const rel = {
        mes: MESES[mes - 1], ano, empresa, mesAnterior: mesAnteriorNome.toLowerCase(),
        porEmpresa: mEmpresa, porTipo: matrizTipo(linhas, atualS as LinhaSetor[], antS as LinhaSetor[], empresa), setores: setoresDa(atualS as LinhaSetor[], empresa),
        explicacao: expl as Explicacao,
      };
      if (tipo === "excel") { await baixarExcelCustos(rel); toast.success("Excel baixado."); }
      else if (!abrirPdfCustos(rel)) toast.error("O navegador bloqueou a janela do PDF. Libere pop-ups para este site.");
    } catch {
      toast.error("Não consegui gerar o arquivo. Tente de novo.");
    } finally { setExportando(""); }
  }

  const mAtual = visao === "tipo" ? mTipo : mEmpresa;
  const carregandoTabela = carregandoAlgo || (visao !== "empresa" && porSetor.isLoading);
  const todasEmp = useMemo(() => matrizEmpresa(linhas, ""), [linhas]);
  const porGrupo = GRUPOS.map((g) => ({ ...g, valor: linhas.filter((l) => g.chaves.includes(l.chave)).reduce((t, l) => t + daEmpresa(l.valores), 0) }));
  const kpis = [
    { titulo: `Total em ${MESES[mes - 1].toLowerCase()}`, valor: geral, icone: Wallet, cor: "from-blue-600 to-indigo-600", extra: empresa ? `${((geral / Math.max(1, todasEmp.linhas.reduce((t, l) => t + soma(l.vals), 0))) * 100).toFixed(1).replace(".", ",")}% do grupo` : `${EMPRESAS.length} empresas` },
    { titulo: "VR + VT (Caju)", valor: vrvtAtual, icone: CreditCard, cor: "from-sky-500 to-blue-600", dif, base: vrvtAnt },
    { titulo: "Planos e seguro", valor: porGrupo[1].valor, icone: HeartPulse, cor: "from-violet-500 to-fuchsia-600", extra: `${geral ? ((porGrupo[1].valor / geral) * 100).toFixed(0) : 0}% do total` },
    { titulo: "Auxílios e bônus", valor: porGrupo[2].valor + porGrupo[3].valor, icone: Gift, cor: "from-amber-500 to-orange-600", extra: `${geral ? (((porGrupo[2].valor + porGrupo[3].valor) / geral) * 100).toFixed(0) : 0}% do total` },
  ];

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex flex-wrap items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <PiggyBank className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Custos do mês</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>{empresa ? `Tudo o que a ${nomeEmpresa(empresa)} gasta em benefícios` : "Quanto cada empresa gasta em benefícios"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Select value={String(mes)} onValueChange={(v) => setMes(Number(v))}>
              <SelectTrigger className="w-36 h-9 bg-white/10 border-white/20 text-white"><SelectValue /></SelectTrigger>
              <SelectContent>{MESES.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}</SelectContent>
            </Select>
            <Select value={String(ano)} onValueChange={(v) => setAno(Number(v))}>
              <SelectTrigger className="w-24 h-9 bg-white/10 border-white/20 text-white"><SelectValue /></SelectTrigger>
              <SelectContent>{anos.map((a) => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}</SelectContent>
            </Select>
            <button type="button" onClick={() => exportar("excel")} disabled={!!exportando || carregandoAlgo}
              className="h-9 px-3 rounded-md text-sm font-medium inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60">
              {exportando === "excel" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />} Excel
            </button>
            <button type="button" onClick={() => exportar("pdf")} disabled={!!exportando || carregandoAlgo}
              className="h-9 px-3 rounded-md text-sm font-medium inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 text-white disabled:opacity-60">
              {exportando === "pdf" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />} PDF
            </button>
          </div>
        </div>
        {/* Barra de filtros, colada no cabeçalho */}
        <div className="px-6 py-3 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 bg-black/20">
          <Segmentado rotulo="Empresa" valor={empresa} onChange={setEmpresa}
            opcoes={[["", "Todas"], ...EMPRESAS.map((e) => [e, nomeEmpresa(e)] as [string, string])]} />
          <Segmentado rotulo="Dividir por" valor={visao} onChange={(v) => setVisao(v as typeof visao)}
            opcoes={[["empresa", empresa ? "Resumo" : "Empresa"], ["tipo", "Live e Fábrica"], ["setor", "Setor"]]} />
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div key={k.titulo} className="relative overflow-hidden rounded-2xl border bg-card p-4 shadow-sm">
            <div className={`absolute -right-6 -top-6 h-20 w-20 rounded-full bg-gradient-to-br ${k.cor} opacity-10`} />
            <div className="flex items-center gap-2">
              <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br ${k.cor} text-white shadow-sm`}><k.icone className="h-4 w-4" /></span>
              <p className="text-xs font-medium text-muted-foreground leading-tight">{k.titulo}</p>
            </div>
            <div className="mt-3 text-xl sm:text-2xl font-bold tabular-nums tracking-tight">
              {carregandoAlgo ? <Skeleton className="h-7 w-32" /> : <PrivacyValue value={brl(k.valor)} />}
            </div>
            {!carregandoAlgo && ("dif" in k && k.dif !== undefined ? (
              <p className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${k.dif > 0 ? "bg-red-500/10 text-red-600" : k.dif < 0 ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"}`}>
                {k.dif > 0 ? <ArrowUpRight className="h-3 w-3" /> : k.dif < 0 ? <ArrowDownRight className="h-3 w-3" /> : null}
                <PrivacyValue value={`${k.dif > 0 ? "+" : ""}${brl(k.dif)}`} iconSize={9} />
                {k.base ? <span className="font-normal opacity-80">({k.dif >= 0 ? "+" : ""}{((k.dif / k.base) * 100).toFixed(1).replace(".", ",")}%) vs {mesAnteriorNome.slice(0, 3).toLowerCase()}</span> : null}
              </p>
            ) : <p className="mt-1 text-[11px] text-muted-foreground">{k.extra}</p>)}
          </div>
        ))}
      </div>

      {visao === "setor" ? <TabelaSetores dados={setores} carregando={porSetor.isLoading} /> : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
          <div className="xl:col-span-2">
            <PainelCustos m={mAtual} carregando={carregandoTabela} titulo={visao === "tipo" ? `Live × Fábrica${empresa ? ` · ${nomeEmpresa(empresa)}` : ""}` : empresa ? `Custos da ${nomeEmpresa(empresa)}` : "Custos por empresa"} />
          </div>
          <div className="space-y-4">
            <Composicao grupos={porGrupo} total={geral} carregando={carregandoAlgo} />
            <Distribuicao
              titulo={visao === "tipo" ? "Live × Fábrica" : "Por empresa"}
              itens={(visao === "tipo" ? mTipo : todasEmp).colunas.map((c) => ({ nome: EMPRESAS.includes(c) ? nomeEmpresa(c) : c, valor: (visao === "tipo" ? mTipo : todasEmp).linhas.reduce((t, l) => t + (l.vals[c] ?? 0), 0), ativo: visao === "tipo" || !empresa || c === empresa }))}
              carregando={carregandoTabela} />
          </div>
        </div>
      )}
      <ExplicacaoCustos dados={explicacao.data as Explicacao | undefined} carregando={explicacao.isLoading} empresa={empresa} visao={visao}
        mes={MESES[mes - 1].toLowerCase()} mesAnt={mesAnteriorNome.toLowerCase()} />
      <p className="text-[11px] text-muted-foreground px-1">
        VR, VT e auxílio veículo Caju vêm da Planilha VR/VT do mês (com comparação com {mesAnteriorNome.toLowerCase()}). Planos, seguro e auxílios são os valores do cadastro hoje; planos pelo valor da fatura.
        {visao === "tipo" && <> Live = setores com "Live" no nome; Fábrica = os demais.{mTipo.colunas.includes("Sem setor") && <> Sem setor = quem está na fatura do plano mas não no cadastro (ex.: sócios).</>}</>}
      </p>
    </div>
  );
}

// ─── Peças do layout ──────────────────────────────────────────────────────────
const GRUPOS = [
  { id: "caju", nome: "Caju (VR e VT)", chaves: ["vr", "vt", "auxCaju"], cor: "#2563eb", icone: CreditCard },
  { id: "planos", nome: "Planos e seguro", chaves: ["saude", "odonto", "seguro"], cor: "#9333ea", icone: HeartPulse },
  { id: "auxilios", nome: "Auxílios", chaves: ["notebook", "creche", "veicFolha", "celFolha"], cor: "#f59e0b", icone: Gift },
  { id: "bonus", nome: "Bônus", chaves: ["bonus"], cor: "#10b981", icone: Award },
];

function Segmentado({ rotulo, valor, opcoes, onChange }: { rotulo: string; valor: string; opcoes: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">{rotulo}</span>
      <div className="inline-flex flex-wrap rounded-lg bg-white/10 p-0.5">
        {opcoes.map(([v, r]) => (
          <button key={v || "todas"} type="button" onClick={() => onChange(v)}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${valor === v ? "bg-white text-slate-900 shadow" : "text-white/75 hover:text-white hover:bg-white/10"}`}>{r}</button>
        ))}
      </div>
    </div>
  );
}

function Delta({ atual, antes, pequeno }: { atual: number; antes?: number | null; pequeno?: boolean }) {
  if (antes == null || antes <= 0 || Math.abs(atual - antes) < 0.01) return null;
  const sobe = atual > antes;
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-px ${pequeno ? "text-[9px]" : "text-[10px]"} font-semibold ${sobe ? "bg-red-500/10 text-red-600" : "bg-emerald-500/10 text-emerald-600"}`}>
      {sobe ? "▲" : "▼"} <PrivacyValue value={brl(Math.abs(atual - antes))} iconSize={8} />
    </span>
  );
}

/** Custos agrupados (Caju, Planos, Auxílios, Bônus); com várias colunas vira tabela compacta. */
function PainelCustos({ m, carregando, titulo }: { m: Matriz; carregando: boolean; titulo: string }) {
  const [verZerados, setVerZerados] = useState(false);
  const geral = m.linhas.reduce((t, l) => t + soma(l.vals), 0);
  const umaColuna = m.colunas.length === 1;
  const zerados = m.linhas.filter((l) => soma(l.vals) === 0 && !l.carregando);
  const totCol = (c: string) => m.linhas.reduce((t, l) => t + (l.vals[c] ?? 0), 0);
  const cab = (c: string) => (c === "Sem setor" ? "Sem setor" : EMPRESAS.includes(c) ? nomeEmpresa(c) : c);
  return (
    <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b">
        <h2 className="font-semibold text-sm">{titulo}</h2>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Total</p>
          <p className="font-bold tabular-nums">{carregando ? "…" : <PrivacyValue value={brl(geral)} iconSize={10} />}</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          {!umaColuna && (
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground border-b bg-muted/30">
                <th className="text-left font-semibold px-5 py-2">Custo</th>
                {m.colunas.map((c) => <th key={c} className="text-right font-semibold px-3 py-2 whitespace-nowrap">{cab(c)}</th>)}
                <th className="text-right font-semibold px-5 py-2">Total</th>
              </tr>
            </thead>
          )}
          <tbody>
            {GRUPOS.map((g) => {
              const ls = m.linhas.filter((l) => g.chaves.includes(l.chave) && (verZerados || soma(l.vals) > 0 || l.carregando || carregando));
              if (!ls.length) return null;
              const tg = ls.reduce((t, l) => t + soma(l.vals), 0);
              return (
                <React.Fragment key={g.id}>
                  <tr className="bg-muted/40">
                    <td colSpan={umaColuna ? 3 : m.colunas.length + 2} className="px-5 py-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-md text-white" style={{ background: g.cor }}><g.icone className="h-3.5 w-3.5" /></span>
                        <span className="text-xs font-bold uppercase tracking-wider">{g.nome}</span>
                        <span className="ml-auto text-xs font-semibold tabular-nums text-muted-foreground">{carregando ? "" : <PrivacyValue value={brl(tg)} iconSize={9} />}{!carregando && geral > 0 && <span className="ml-1.5 opacity-70">· {((tg / geral) * 100).toFixed(1).replace(".", ",")}%</span>}</span>
                      </div>
                    </td>
                  </tr>
                  {ls.map((l) => {
                    const t = soma(l.vals), ta = l.ant ? soma(l.ant) : null;
                    const carr = carregando || l.carregando;
                    return umaColuna ? (
                      <tr key={l.chave} className="border-t border-border/50 hover:bg-muted/20">
                        <td className="px-5 py-3 w-[42%]">
                          <p className="font-medium leading-tight">{l.rotulo}</p>
                          <p className="text-[11px] text-muted-foreground">{l.nota}</p>
                        </td>
                        <td className="px-3 py-3">
                          {!carr && t > 0 && (
                            <div className="flex items-center gap-2">
                              <div className="h-2 flex-1 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.max(2, (t / Math.max(geral, 1)) * 100)}%`, background: g.cor }} /></div>
                              <span className="w-12 text-right text-[11px] tabular-nums text-muted-foreground">{((t / Math.max(geral, 1)) * 100).toFixed(1).replace(".", ",")}%</span>
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {carr ? <Skeleton className="h-4 w-24 ml-auto" /> : <>
                            <p className="font-semibold tabular-nums">{t > 0 ? <PrivacyValue value={brl(t)} iconSize={10} /> : <span className="text-muted-foreground">—</span>}</p>
                            <Delta atual={t} antes={ta} />
                          </>}
                        </td>
                      </tr>
                    ) : (
                      <tr key={l.chave} className="border-t border-border/50 hover:bg-muted/20">
                        <td className="px-5 py-2.5"><p className="font-medium leading-tight">{l.rotulo}</p><p className="text-[10px] text-muted-foreground">{l.nota}</p></td>
                        {m.colunas.map((c) => {
                          const v = l.vals[c] ?? 0;
                          return (
                            <td key={c} className="px-3 py-2.5 text-right tabular-nums whitespace-nowrap text-muted-foreground">
                              {carr ? <Skeleton className="h-4 w-16 ml-auto" /> : v > 0 ? <PrivacyValue value={brl(v)} iconSize={9} /> : "—"}
                              {!carr && <div><Delta atual={v} antes={l.ant?.[c]} pequeno /></div>}
                            </td>
                          );
                        })}
                        <td className="px-5 py-2.5 text-right tabular-nums whitespace-nowrap font-semibold">
                          {carr ? <Skeleton className="h-4 w-20 ml-auto" /> : <><PrivacyValue value={brl(t)} iconSize={9} /><div><Delta atual={t} antes={ta} pequeno /></div></>}
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              );
            })}
            {!umaColuna && (
              <tr className="border-t-2 bg-muted/40 font-bold">
                <td className="px-5 py-3">Total</td>
                {m.colunas.map((c) => <td key={c} className="px-3 py-3 text-right tabular-nums whitespace-nowrap">{carregando ? "…" : <PrivacyValue value={brl(totCol(c))} iconSize={9} />}</td>)}
                <td className="px-5 py-3 text-right tabular-nums whitespace-nowrap">{carregando ? "…" : <PrivacyValue value={brl(geral)} iconSize={9} />}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {!carregando && zerados.length > 0 && (
        <button type="button" onClick={() => setVerZerados((x) => !x)} className="w-full border-t px-5 py-2 text-left text-[11px] text-muted-foreground hover:bg-muted/30">
          {verZerados ? "Esconder custos zerados" : `Sem custo este mês: ${zerados.map((l) => l.rotulo).join(", ")} — mostrar`}
        </button>
      )}
    </div>
  );
}

/** Rosca: para onde vai o dinheiro (Caju, Planos, Auxílios, Bônus). */
function Composicao({ grupos, total, carregando }: { grupos: { id: string; nome: string; cor: string; valor: number }[]; total: number; carregando: boolean }) {
  let acc = 0;
  const fatias = grupos.filter((g) => g.valor > 0).map((g) => { const ini = acc; acc += (g.valor / Math.max(total, 1)) * 100; return `${g.cor} ${ini}% ${acc}%`; });
  return (
    <div className="rounded-2xl border bg-card shadow-sm p-5">
      <h2 className="font-semibold text-sm">Para onde vai o dinheiro</h2>
      {carregando ? <Skeleton className="h-40 mt-4 rounded-xl" /> : (
        <div className="mt-4 flex items-center gap-5">
          <div className="relative h-32 w-32 shrink-0 rounded-full" style={{ background: total > 0 ? `conic-gradient(${fatias.join(", ")})` : "var(--muted)" }}>
            <div className="absolute inset-[18%] rounded-full bg-card flex flex-col items-center justify-center text-center">
              <span className="text-[9px] uppercase tracking-wider text-muted-foreground">Total</span>
              <span className="text-[11px] font-bold tabular-nums leading-tight"><PrivacyValue value={brl(total).replace(/,\d{2}$/, "")} iconSize={8} /></span>
            </div>
          </div>
          <ul className="flex-1 space-y-2 min-w-0">
            {grupos.map((g) => (
              <li key={g.id} className="flex items-center gap-2 text-xs">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: g.cor }} />
                <span className="truncate">{g.nome}</span>
                <span className="ml-auto font-semibold tabular-nums">{total ? ((g.valor / total) * 100).toFixed(0) : 0}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Barras: quanto cada empresa (ou Live/Fábrica) gasta; a empresa escolhida fica destacada. */
function Distribuicao({ titulo, itens, carregando }: { titulo: string; itens: { nome: string; valor: number; ativo: boolean }[]; carregando: boolean }) {
  const maior = Math.max(1, ...itens.map((i) => i.valor));
  const tot = itens.reduce((t, i) => t + i.valor, 0);
  return (
    <div className="rounded-2xl border bg-card shadow-sm p-5">
      <h2 className="font-semibold text-sm">{titulo}</h2>
      {carregando ? <Skeleton className="h-32 mt-4 rounded-xl" /> : (
        <ul className="mt-4 space-y-3">
          {itens.map((i) => (
            <li key={i.nome} className={i.ativo ? "" : "opacity-45"}>
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-medium">{i.nome}</span>
                <span className="tabular-nums"><PrivacyValue value={brl(i.valor)} iconSize={9} /> <span className="text-muted-foreground">· {tot ? ((i.valor / tot) * 100).toFixed(0) : 0}%</span></span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-muted overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500" style={{ width: `${Math.max(2, (i.valor / maior) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Visão por setor: uma linha por setor, uma coluna por custo ───────────────
const somaLinha = somaSetor;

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
    <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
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
                    <td className="px-4 py-2 font-bold sticky left-0 bg-muted">{aberta ? "▾" : "▸"} {nomeEmpresa(e)} <span className="text-xs font-normal text-muted-foreground">({ls.length} setores)</span></td>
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

