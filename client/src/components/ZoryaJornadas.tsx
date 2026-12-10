// Zorya › Registros de Ponto › aba "Jornadas e pontualidade": jornada de cada colaborador e o resumo do período
// (atrasos, chegadas antes, saídas antes/depois, intervalo longo). Jornada editável em lote.
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { contemTexto } from "@/lib/busca";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { dataBR, diaSemana } from "@/lib/zorya";
import { fmtMin, type Jornada } from "@shared/jornada";
import { SelosPontualidade } from "@/components/ZoryaHoje";
import { BarraFiltros, BotaoRelatorio, Campo, Kpi, Quadro } from "@/components/PontoUI";
import { abrirRelatorioPDF, baixarExcel, textoPontualidade } from "@/lib/relatorioPonto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle2, CircleSlash, Clock3, Loader2, Search, Users, Wand2 } from "lucide-react";

const hojeBahia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
const inicioDoMes = () => `${hojeBahia().slice(0, 8)}01`;
const bonito = (n: string) => n.trim().toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (x) => x.toLowerCase());

type Linha = {
  id: number; nome: string; empresa: string | null; setor: string | null; vinculo: string | null; jornada: Jornada | null;
  dias: number; foraJornada: number; atrasos: number; minAtraso: number; adiantados: number; saidasAntes: number; minSaidaAntes: number;
  saidasDepois: number; minSaidaDepois: number; incompletos: number; ajustesManuais: number; repetidas: number; semEntrada: number; semIntervalo: number; semSaida: number; intervaloLongo: number; minTrabalhado: number; minPrevisto: number;
};

/** Colunas numéricas da tabela: [linha 1, linha 2, explicação]. */
const COLUNAS: [string, string, string][] = [
  ["Dias", "", "Dias com batida no período"],
  ["Atrasos", "", "Chegou mais de 5 min depois da entrada (vezes e total)"],
  ["Chegou", "antes", "Chegou mais de 5 min antes da entrada"],
  ["Saiu", "antes", "Saiu mais de 5 min antes do horário (vezes e total)"],
  ["Saiu", "depois", "Saiu mais de 5 min depois do horário (vezes e total)"],
  ["Intervalo", "longo", "Intervalo maior que o previsto"],
  ["Batidas", "faltando", "Dias sem a batida de entrada, do intervalo ou de saída"],
  ["Ajustes", "manuais", "Batidas lançadas por solicitação aprovada no Zorya"],
  ["Batidas", "repetidas", "A mesma batida entrou 2 vezes no mesmo minuto e o Zorya conta a cópia: desconsidere a cópia no Zorya"],
  ["Outro", "turno", "Dias em que bateu 3 h ou mais fora da jornada — confira a jornada da ficha"],
];

function Td({ children }: { children: ReactNode }) {
  return <td className="px-2 py-2.5 text-center tabular-nums align-middle">{children ?? <span className="text-muted-foreground/40">—</span>}</td>;
}
function Falta({ t, n }: { t: string; n: number }) {
  return <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">{t} {n}</span>;
}

function Num({ v, sub, cor }: { v: number; sub?: string; cor: string }) {
  if (!v) return <span className="text-muted-foreground/40">—</span>;
  return <span className={`font-semibold ${cor}`}>{v}{sub && <span className="block text-[10px] font-normal text-muted-foreground">{sub}</span>}</span>;
}

export function ZoryaJornadas() {
  const { isAdmin } = useSystemAuth();
  const [inicio, setInicio] = useState(inicioDoMes);
  const [fim, setFim] = useState(hojeBahia);
  const q = trpc.jornada.listar.useQuery({ inicio, fim }, { enabled: fim >= inicio, staleTime: 60_000 });
  const utils = trpc.useUtils();
  const [busca, setBusca] = useState("");
  const [setor, setSetor] = useState("todos");
  const [filtro, setFiltro] = useState<"todos" | "atrasos" | "sem" | "estimada" | "antes" | "depois" | "fora" | "faltando" | "repetidas">("todos");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [editar, setEditar] = useState(false);
  const [form, setForm] = useState({ entrada: "08:00", saida: "17:00", intervalo: "1" });
  const [detalhe, setDetalhe] = useState<Linha | null>(null);

  const salvar = trpc.jornada.salvar.useMutation({
    onSuccess: (r) => { toast.success(`Jornada salva para ${r.atualizados} colaborador(es).`); setEditar(false); setSel(new Set()); utils.jornada.listar.invalidate(); utils.zoryaHoje.hoje.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const usarEstimada = trpc.jornada.salvar.useMutation({ onError: (e) => toast.error(e.message) });

  const linhas = (q.data?.linhas ?? []) as Linha[];
  const setores = useMemo(() => Array.from(new Set(linhas.map((l) => l.setor).filter(Boolean) as string[])).sort(), [linhas]);
  const lista = useMemo(() => linhas.filter((l) => (setor === "todos" || l.setor === setor) && (!busca.trim() || contemTexto(l.nome, busca))
    && (filtro === "todos" || (filtro === "atrasos" && l.atrasos > 0) || (filtro === "sem" && !l.jornada) || (filtro === "estimada" && l.jornada?.fonte === "estimada")
      || (filtro === "faltando" && l.incompletos > 0) || (filtro === "repetidas" && l.repetidas > 0) || (filtro === "fora" && l.foraJornada > 0) || (filtro === "antes" && l.saidasAntes > 0) || (filtro === "depois" && l.saidasDepois > 0)))
    .sort((a, b) => filtro === "atrasos" ? b.minAtraso - a.minAtraso : filtro === "antes" ? b.minSaidaAntes - a.minSaidaAntes : filtro === "depois" ? b.minSaidaDepois - a.minSaidaDepois : (Number(b.dias > 0) - Number(a.dias > 0)) || a.nome.localeCompare(b.nome, "pt-BR")),
  [linhas, setor, busca, filtro]);
  const tot = useMemo(() => ({
    cadastro: linhas.filter((l) => l.jornada?.fonte === "cadastro").length,
    estimada: linhas.filter((l) => l.jornada?.fonte === "estimada").length,
    sem: linhas.filter((l) => !l.jornada).length,
    atrasos: linhas.reduce((t, l) => t + l.atrasos, 0),
    pessoasAtraso: linhas.filter((l) => l.atrasos > 0).length,
  }), [linhas]);
  const todosMarcados = lista.length > 0 && lista.every((l) => sel.has(l.id));
  const estimadasSel = lista.filter((l) => sel.has(l.id) && l.jornada?.fonte === "estimada");

  async function confirmarEstimadas() {
    // agrupa pela mesma jornada estimada para salvar em poucas chamadas
    const grupos = new Map<string, number[]>();
    for (const l of estimadasSel) { const j = l.jornada!; const k = `${j.entrada}|${j.saida}|${j.intervalo ?? ""}`; grupos.set(k, [...(grupos.get(k) ?? []), l.id]); }
    let n = 0;
    for (const [k, ids] of Array.from(grupos.entries())) {
      const [entrada, saida, iv] = k.split("|");
      const r = await usarEstimada.mutateAsync({ ids, entrada, saida, intervalo: iv ? `${String(Math.floor(Number(iv) / 60)).padStart(2, "0")}:${String(Number(iv) % 60).padStart(2, "0")}` : null }).catch(() => null);
      n += r?.atualizados ?? 0;
    }
    if (n) toast.success(`Jornada estimada confirmada no cadastro de ${n} colaborador(es).`);
    setSel(new Set()); utils.jornada.listar.invalidate(); utils.zoryaHoje.hoje.invalidate();
  }

  const ROTULO_FILTRO: Record<typeof filtro, string> = { todos: "Todos", atrasos: "Com atrasos", faltando: "Batida faltando", repetidas: "Batidas repetidas", antes: "Saíram antes",
    depois: "Saíram depois", estimada: "Jornada estimada", sem: "Sem jornada", fora: "Outro turno" };
  const fimReal = q.data?.fim ?? fim;
  const jornadaTxt = (l: Linha) => l.jornada ? `${l.jornada.entrada}–${l.jornada.saida}${l.jornada.intervalo ? ` (int. ${fmtMin(l.jornada.intervalo)})` : ""}${l.jornada.fonte === "estimada" ? "*" : ""}` : "sem jornada";
  const vezMin = (n: number, m: number) => (n ? `${n}${m ? ` (${fmtMin(m)})` : ""}` : "");
  const faltasTxt = (l: Linha) => [l.semEntrada ? `Entrada ${l.semEntrada}` : "", l.semIntervalo ? `Intervalo ${l.semIntervalo}` : "", l.semSaida ? `Saída ${l.semSaida}` : ""].filter(Boolean).join(", ");

  function relatorioPdf() {
    return abrirRelatorioPDF({
      titulo: `Jornadas e pontualidade — ${ROTULO_FILTRO[filtro]}`,
      subtitulo: `${dataBR(inicio)} a ${dataBR(fimReal)} · ${setor !== "todos" ? setor : "todos os setores"}${busca.trim() ? ` · busca "${busca.trim()}"` : ""}`,
      resumo: [
        { rotulo: "Colaboradores", valor: lista.length },
        { rotulo: "Com atraso", valor: lista.filter((l) => l.atrasos > 0).length },
        { rotulo: "Atrasos", valor: lista.reduce((t, l) => t + l.atrasos, 0) },
        { rotulo: "Tempo de atraso", valor: fmtMin(lista.reduce((t, l) => t + l.minAtraso, 0)) || "0" },
        { rotulo: "Saídas antes", valor: lista.reduce((t, l) => t + l.saidasAntes, 0) },
        { rotulo: "Dias c/ batida faltando", valor: lista.reduce((t, l) => t + l.incompletos, 0) },
        { rotulo: "Ajustes manuais", valor: lista.reduce((t, l) => t + l.ajustesManuais, 0) },
        { rotulo: "Batidas repetidas", valor: lista.reduce((t, l) => t + l.repetidas, 0) },
      ],
      colunas: [{ titulo: "Colaborador", largura: "19%" }, { titulo: "Setor", largura: "13%" }, { titulo: "Jornada" }, { titulo: "Dias", alinhar: "centro" },
        { titulo: "Atrasos", alinhar: "centro" }, { titulo: "Chegou antes", alinhar: "centro" }, { titulo: "Saiu antes", alinhar: "centro" }, { titulo: "Saiu depois", alinhar: "centro" },
        { titulo: "Interv. longo", alinhar: "centro" }, { titulo: "Batidas faltando" }, { titulo: "Ajustes manuais", alinhar: "centro" }, { titulo: "Batidas repetidas", alinhar: "centro" }, { titulo: "Outro turno", alinhar: "centro" }],
      linhas: lista.map((l) => [bonito(l.nome) + (l.vinculo === "estagio" ? " (estágio)" : ""), l.setor ?? "", jornadaTxt(l), l.dias || "",
        vezMin(l.atrasos, l.minAtraso), l.adiantados || "", vezMin(l.saidasAntes, l.minSaidaAntes), vezMin(l.saidasDepois, l.minSaidaDepois),
        l.intervaloLongo || "", faltasTxt(l), l.ajustesManuais || "", l.repetidas || "", l.foraJornada || ""]),
      observacoes: ["Tolerância de 5 min por batida (CLT, art. 58). Entre parênteses, o tempo somado no período. * jornada estimada pelo histórico de batidas.",
        "Considera só dias já encerrados. Ajustes manuais = batidas lançadas por solicitação aprovada no Zorya."],
    });
  }
  function relatorioExcel() {
    baixarExcel(`pontualidade_${inicio}_a_${fimReal}.xlsx`, [{ nome: "Pontualidade", linhas: lista.map((l) => ({
      Colaborador: bonito(l.nome), Empresa: l.empresa ?? "", Setor: l.setor ?? "", Vínculo: l.vinculo ?? "",
      Jornada: l.jornada ? `${l.jornada.entrada}–${l.jornada.saida}` : "", "Intervalo previsto": l.jornada?.intervalo ? fmtMin(l.jornada.intervalo) : "",
      "Origem da jornada": l.jornada ? (l.jornada.fonte === "cadastro" ? "Cadastro" : "Estimada") : "Sem jornada",
      "Dias com ponto": l.dias, Atrasos: l.atrasos, "Minutos de atraso": l.minAtraso, "Chegou antes": l.adiantados,
      "Saiu antes": l.saidasAntes, "Minutos saindo antes": l.minSaidaAntes, "Saiu depois": l.saidasDepois, "Minutos saindo depois": l.minSaidaDepois,
      "Intervalo longo": l.intervaloLongo, "Dias sem entrada": l.semEntrada, "Dias sem intervalo": l.semIntervalo, "Dias sem saída": l.semSaida,
      "Ajustes manuais": l.ajustesManuais, "Batidas repetidas": l.repetidas, "Dias fora da jornada": l.foraJornada,
      "Horas trabalhadas": l.minTrabalhado ? fmtMin(l.minTrabalhado) : "", "Horas previstas": l.minPrevisto ? fmtMin(l.minPrevisto) : "",
    })) }]);
  }

  return (
    <div className="space-y-4">
      <BarraFiltros>
        <Campo rotulo="De"><Input type="date" value={inicio} max={fim} onChange={(e) => setInicio(e.target.value)} className="w-40" /></Campo>
        <Campo rotulo="Até"><Input type="date" value={fim} min={inicio} max={hojeBahia()} onChange={(e) => setFim(e.target.value)} className="w-40" /></Campo>
        <Campo rotulo="Setor">
          <Select value={setor} onValueChange={setSetor}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72"><SelectItem value="todos">Todos os setores</SelectItem>{setores.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
          </Select>
        </Campo>
        <Campo rotulo="Mostrar">
          <Select value={filtro} onValueChange={(v) => setFiltro(v as typeof filtro)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="atrasos">Com atrasos</SelectItem>
              <SelectItem value="faltando">Batida faltando</SelectItem>
              <SelectItem value="repetidas">Batidas repetidas</SelectItem>
              <SelectItem value="antes">Saíram antes</SelectItem>
              <SelectItem value="depois">Saíram depois</SelectItem>
              <SelectItem value="estimada">Jornada estimada</SelectItem>
              <SelectItem value="sem">Sem jornada</SelectItem>
              <SelectItem value="fora">Outro turno</SelectItem>
            </SelectContent>
          </Select>
        </Campo>
        <Campo rotulo="Buscar" className="flex-1 min-w-[200px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Nome do colaborador..." value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
          </div>
        </Campo>
        <BotaoRelatorio disabled={!lista.length} onPdf={relatorioPdf} onExcel={relatorioExcel} />
      </BarraFiltros>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <Kpi rotulo="Jornada no cadastro" valor={tot.cadastro} sub="horário da ficha" tom="verde" icone={CheckCircle2} carregando={q.isLoading} />
        <Kpi rotulo="Jornada estimada" valor={tot.estimada} sub="confirmar na ficha" tom="amarelo" icone={Wand2} carregando={q.isLoading} ativo={filtro === "estimada"} onClick={() => setFiltro(filtro === "estimada" ? "todos" : "estimada")} />
        <Kpi rotulo="Sem jornada" valor={tot.sem} sub="sem ficha nem histórico" tom="cinza" icone={CircleSlash} carregando={q.isLoading} ativo={filtro === "sem"} onClick={() => setFiltro(filtro === "sem" ? "todos" : "sem")} />
        <Kpi rotulo="Pessoas com atraso" valor={tot.pessoasAtraso} sub="no período" tom="laranja" icone={Users} carregando={q.isLoading} ativo={filtro === "atrasos"} onClick={() => setFiltro(filtro === "atrasos" ? "todos" : "atrasos")} />
        <Kpi rotulo="Atrasos no período" valor={tot.atrasos} sub="tolerância de 5 min" tom="vermelho" icone={Clock3} carregando={q.isLoading} ativo={filtro === "atrasos"} onClick={() => setFiltro(filtro === "atrasos" ? "todos" : "atrasos")} />
      </div>

      {isAdmin && sel.size > 0 && (
        <div className="sticky top-2 z-20 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 shadow-md flex flex-wrap items-center gap-3">
          <p className="text-sm font-semibold text-blue-900 flex-1">{sel.size} selecionado(s)</p>
          {estimadasSel.length > 0 && (
            <Button size="sm" variant="outline" className="h-8 gap-1.5 bg-white" disabled={usarEstimada.isPending} onClick={confirmarEstimadas}>
              {usarEstimada.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}Confirmar jornada estimada ({estimadasSel.length})
            </Button>
          )}
          <Button size="sm" className="h-8 gap-1.5 bg-blue-600 hover:bg-blue-500 text-white" onClick={() => setEditar(true)}><Clock3 className="w-3.5 h-3.5" />Definir jornada</Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => setSel(new Set())}>Limpar</Button>
        </div>
      )}

      <Quadro titulo={<>Colaboradores <span className="text-muted-foreground font-normal">({lista.length})</span></>}
        extra={<span>{dataBR(inicio)} a {dataBR(q.data?.fim ?? fim)} · dias já encerrados · clique numa linha para ver o dia a dia</span>}>
        {q.isLoading ? <div className="p-4 space-y-2">{[...Array(8)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <div className="overflow-x-auto max-h-[70vh]">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-muted z-10">
                <tr className="text-[10px] uppercase tracking-wide text-muted-foreground font-semibold">
                  {isAdmin && <th className="w-10 pl-4"><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={todosMarcados}
                    onChange={() => setSel(todosMarcados ? new Set() : new Set(lista.map((l) => l.id)))} /></th>}
                  <th className="text-left px-3 py-2.5 min-w-[230px]">Colaborador</th>
                  <th className="text-left px-3 py-2.5 whitespace-nowrap">Jornada</th>
                  {COLUNAS.map(([a, b, dica]) => (
                    <th key={a + b} title={dica} className="px-2 py-2.5 text-center leading-tight whitespace-nowrap">{a}{b && <><br />{b}</>}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {lista.map((l) => (
                  <tr key={l.id} className={`hover:bg-muted/30 cursor-pointer ${sel.has(l.id) ? "bg-blue-50/60" : ""}`} onClick={() => setDetalhe(l)}>
                    {isAdmin && <td className="pl-4" onClick={(e) => e.stopPropagation()}><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={sel.has(l.id)}
                      onChange={() => setSel((p) => { const n = new Set(p); n.has(l.id) ? n.delete(l.id) : n.add(l.id); return n; })} /></td>}
                    <td className="px-3 py-2.5 max-w-[280px]">
                      <p className="font-medium truncate">{bonito(l.nome)}{l.vinculo === "estagio" && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 align-middle">estágio</span>}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{[l.setor, l.empresa].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {l.jornada ? <>
                        <p className="font-mono text-[13px]">{l.jornada.entrada}–{l.jornada.saida}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {l.jornada.intervalo ? `intervalo ${fmtMin(l.jornada.intervalo)}` : "sem intervalo"}
                          {l.jornada.fonte === "estimada" && <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800" title="Estimada pelo histórico de batidas. Confirme ou defina a jornada.">estimada</span>}
                        </p>
                      </> : <span className="text-[11px] text-muted-foreground">sem jornada</span>}
                    </td>
                    <Td>{l.dias || null}</Td>
                    <Td><Num v={l.atrasos} sub={l.minAtraso ? fmtMin(l.minAtraso) : undefined} cor="text-red-700" /></Td>
                    <Td><Num v={l.adiantados} cor="text-sky-700" /></Td>
                    <Td><Num v={l.saidasAntes} sub={l.minSaidaAntes ? fmtMin(l.minSaidaAntes) : undefined} cor="text-orange-700" /></Td>
                    <Td><Num v={l.saidasDepois} sub={l.minSaidaDepois ? fmtMin(l.minSaidaDepois) : undefined} cor="text-indigo-700" /></Td>
                    <Td><Num v={l.intervaloLongo} cor="text-amber-700" /></Td>
                    <Td>
                      {l.semEntrada || l.semIntervalo || l.semSaida ? (
                        <div className="flex flex-col items-center gap-0.5">
                          {l.semEntrada > 0 && <Falta t="Entrada" n={l.semEntrada} />}
                          {l.semIntervalo > 0 && <Falta t="Intervalo" n={l.semIntervalo} />}
                          {l.semSaida > 0 && <Falta t="Saída" n={l.semSaida} />}
                        </div>
                      ) : null}
                    </Td>
                    <Td><Num v={l.ajustesManuais} cor="text-amber-700" /></Td>
                    <Td><Num v={l.repetidas} cor="text-cyan-700" /></Td>
                    <Td><Num v={l.foraJornada} cor="text-zinc-700" /></Td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!lista.length && <p className="py-12 text-center text-sm text-muted-foreground">Ninguém nesta lista.</p>}
          </div>
        )}
      </Quadro>

      {/* Definir jornada em lote */}
      <Dialog open={editar} onOpenChange={(o) => !salvar.isPending && setEditar(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Definir jornada · {sel.size} colaborador(es)</DialogTitle></DialogHeader>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1"><Label className="text-xs">Entrada</Label><Input type="time" value={form.entrada} onChange={(e) => setForm({ ...form, entrada: e.target.value })} /></div>
            <div className="space-y-1"><Label className="text-xs">Saída</Label><Input type="time" value={form.saida} onChange={(e) => setForm({ ...form, saida: e.target.value })} /></div>
            <div className="space-y-1"><Label className="text-xs">Intervalo (h)</Label><Input value={form.intervalo} placeholder="1" onChange={(e) => setForm({ ...form, intervalo: e.target.value })} /></div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[["08:00", "17:00", "1"], ["08:30", "17:30", "1"], ["08:00", "18:00", "1"], ["08:00", "12:00", ""], ["13:30", "17:30", ""], ["13:00", "19:00", ""]].map(([e, s, i]) => (
              <button key={e + s} type="button" className="text-xs px-2 py-1 rounded border hover:bg-muted" onClick={() => setForm({ entrada: e, saida: s, intervalo: i })}>{e}–{s}{i ? " (1h)" : ""}</button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Grava no cadastro (Registro de Empregado › Jornada). Fica no Histórico de alterações, com desfazer.</p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditar(false)}>Cancelar</Button>
            <Button className="gap-1.5" disabled={salvar.isPending} onClick={() => salvar.mutate({ ids: Array.from(sel), entrada: form.entrada, saida: form.saida, intervalo: form.intervalo.trim() || null })}>
              {salvar.isPending && <Loader2 className="w-4 h-4 animate-spin" />}Salvar jornada
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {detalhe && <DetalheDias linha={detalhe} inicio={inicio} fim={q.data?.fim ?? fim} onClose={() => setDetalhe(null)} />}
    </div>
  );
}

function DetalheDias({ linha, inicio, fim, onClose }: { linha: Linha; inicio: string; fim: string; onClose: () => void }) {
  const q = trpc.jornada.dias.useQuery({ colaboradorId: linha.id, inicio, fim: fim < inicio ? inicio : fim });
  type Dia = NonNullable<typeof q.data>["dias"][number];
  const batidasTxt = (d: Dia) => d.horas.map((h) => ((d as { manuais?: string[] }).manuais?.includes(h) ? `${h}✎` : h)).join("  ");
  const nomeArq = bonito(linha.nome).split(" ").slice(0, 2).join("_");
  function espelhoPdf() {
    const dias = q.data?.dias ?? [];
    const soma = dias.reduce((t, d) => t + (d.avaliacao?.trabalhado ?? 0), 0);
    return abrirRelatorioPDF({
      titulo: `Espelho de ponto — ${bonito(linha.nome)}`,
      subtitulo: `${[linha.setor, linha.empresa].filter(Boolean).join(" · ")} · ${dataBR(inicio)} a ${dataBR(fim)} · ${linha.jornada ? `jornada ${linha.jornada.entrada}–${linha.jornada.saida}${linha.jornada.intervalo ? `, intervalo ${fmtMin(linha.jornada.intervalo)}` : ""}${linha.jornada.fonte === "estimada" ? " (estimada)" : ""}` : "sem jornada definida"}`,
      resumo: [{ rotulo: "Dias com ponto", valor: dias.length }, { rotulo: "Horas trabalhadas", valor: fmtMin(soma) || "0" },
        { rotulo: "Atrasos", valor: linha.atrasos }, { rotulo: "Tempo de atraso", valor: fmtMin(linha.minAtraso) || "0" },
        { rotulo: "Saídas antes", valor: linha.saidasAntes }, { rotulo: "Batida faltando (dias)", valor: linha.incompletos }, { rotulo: "Ajustes manuais", valor: linha.ajustesManuais }],
      colunas: [{ titulo: "Data" }, { titulo: "Dia" }, { titulo: "Batidas", largura: "26%" }, { titulo: "Entrada" }, { titulo: "Intervalo" }, { titulo: "Saída" },
        { titulo: "Batida faltando" }, { titulo: "Trabalhado", alinhar: "centro" }],
      linhas: dias.map((d) => { const t = textoPontualidade(d.avaliacao); return [dataBR(d.data), diaSemana(d.data), batidasTxt(d), t.entrada, t.intervalo, t.saida, t.faltas,
        d.avaliacao?.trabalhado ? fmtMin(d.avaliacao.trabalhado) : ""]; }),
      observacoes: ["✎ = batida lançada manualmente (solicitação aprovada no Zorya). Tolerância de 5 min por batida (CLT, art. 58).",
        "", "Assinatura do colaborador: ____________________________________        Assinatura do RH: ____________________________________"],
      paisagem: false,
    });
  }
  function espelhoExcel() {
    baixarExcel(`espelho_ponto_${nomeArq}_${inicio}_a_${fim}.xlsx`, [{ nome: "Espelho de ponto", linhas: (q.data?.dias ?? []).map((d) => {
      const t = textoPontualidade(d.avaliacao);
      return { Colaborador: bonito(linha.nome), Data: dataBR(d.data), Dia: diaSemana(d.data), Batidas: batidasTxt(d), Entrada: t.entrada, Intervalo: t.intervalo,
        Saída: t.saida, "Batida faltando": t.faltas, Trabalhado: d.avaliacao?.trabalhado ? fmtMin(d.avaliacao.trabalhado) : "",
        "Ajustes manuais": ((d as { manuais?: string[] }).manuais ?? []).join(" ") };
    }) }]);
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0 pr-8">
          <DialogTitle>{bonito(linha.nome)}</DialogTitle>
          <BotaoRelatorio tamanho="sm" rotulo="Espelho de ponto" disabled={!q.data?.dias.length} onPdf={espelhoPdf} onExcel={espelhoExcel} />
        </DialogHeader>
        <p className="text-sm text-muted-foreground -mt-2">
          {linha.jornada ? <>Jornada <strong className="font-mono text-foreground">{linha.jornada.entrada}–{linha.jornada.saida}</strong>{linha.jornada.intervalo ? ` · intervalo ${fmtMin(linha.jornada.intervalo)}` : ""}{linha.jornada.fonte === "estimada" ? " (estimada)" : ""}</> : "Sem jornada definida"}
          {" · "}{dataBR(inicio)} a {dataBR(fim)}
        </p>
        {q.isLoading ? <Skeleton className="h-40" /> : !q.data?.dias.length ? <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma batida no período.</p> : (
          <div className="max-h-[60vh] overflow-y-auto divide-y border rounded-lg">
            {q.data.dias.map((d) => (
              <div key={d.data} className="px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="w-24 text-sm font-medium">{dataBR(d.data).slice(0, 5)} <span className="text-xs text-muted-foreground uppercase">{diaSemana(d.data)}</span></span>
                <span className="font-mono text-xs tabular-nums">
                  {d.horas.map((h, i) => <span key={h}>{i > 0 && " · "}{(d as { manuais?: string[] }).manuais?.includes(h)
                    ? <span className="text-amber-700 font-semibold" title="Lançamento manual (solicitação aprovada)">{h}✎</span> : h}</span>)}
                </span>
                <span className="flex flex-wrap gap-1 ml-auto">
                  <SelosPontualidade a={d.avaliacao} />
                  {((d as { repetidas?: { hora: string; vezes: number }[] }).repetidas ?? []).map((r) => (
                    <span key={r.hora} title="O Zorya conta a cópia: desconsidere-a no Zorya" className="text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap bg-cyan-100 text-cyan-800">
                      Repetida {r.hora} ({r.vezes}×)
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
