// Zorya › Registros de Ponto › aba "Hoje": acompanhamento ao vivo das batidas, parecido com o painel do Zorya.
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { contemTexto } from "@/lib/busca";
import { rotuloOrigem } from "@/lib/zorya";
import { fmtMin, ROTULO_FALTA, type Avaliacao, type Jornada } from "@shared/jornada";
import { BarraFiltros, BotaoRelatorio, Campo, Kpi, Quadro } from "@/components/PontoUI";
import { abrirRelatorioPDF, baixarExcel, dataBRr, textoPontualidade } from "@/lib/relatorioPonto";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertTriangle, Clock, Coffee, ExternalLink, LogIn, LogOut, MapPin, PenLine, RefreshCw, Search, UserCheck, UserMinus, UserX, CircleSlash, Fingerprint } from "lucide-react";

type Situacao = "trabalhando" | "intervalo" | "saiu" | "nao_bateu" | "ausente" | "nao_bate_ponto" | "entra_depois";
type Batida = { hora: string; tipo: string; origem: number; dentrodoraio: boolean | null; status: boolean; latitude: string | null; longitude: string | null; protocolo: string; datahora: string; conta: boolean; cadastro: string };
type Pessoa = { chave: string; colaboradorId: number | null; nome: string; empresa: string | null; setor: string | null; noRH: boolean;
  empregador: string | null; batidas: Batida[]; situacao: Situacao; ausencia: string | null; ultima: string | null; alertas: number;
  jornada?: Jornada | null; avaliacao?: Avaliacao | null };

const hojeBahia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
const bonito = (n: string) => n.trim().toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (x) => x.toLowerCase());

const SITUACOES: { k: Situacao | "bateram" | "atrasados" | "faltando"; rotulo: string; icone: typeof LogIn; cor: string; fundo: string }[] = [
  { k: "bateram", rotulo: "Bateram hoje", icone: Clock, cor: "text-blue-700", fundo: "bg-blue-50 border-blue-200" },
  { k: "trabalhando", rotulo: "Trabalhando agora", icone: UserCheck, cor: "text-emerald-700", fundo: "bg-emerald-50 border-emerald-200" },
  { k: "intervalo", rotulo: "Em intervalo", icone: Coffee, cor: "text-amber-700", fundo: "bg-amber-50 border-amber-200" },
  { k: "saiu", rotulo: "Já saíram", icone: LogOut, cor: "text-slate-700", fundo: "bg-slate-50 border-slate-200" },
  { k: "atrasados", rotulo: "Chegaram atrasados", icone: AlertTriangle, cor: "text-orange-700", fundo: "bg-orange-50 border-orange-200" },
  { k: "faltando", rotulo: "Batida faltando", icone: AlertTriangle, cor: "text-rose-700", fundo: "bg-rose-50 border-rose-200" },
  { k: "nao_bateu", rotulo: "Ainda não bateram", icone: UserX, cor: "text-red-700", fundo: "bg-red-50 border-red-200" },
  { k: "ausente", rotulo: "Férias / atestado / folga", icone: UserMinus, cor: "text-violet-700", fundo: "bg-violet-50 border-violet-200" },
  { k: "nao_bate_ponto", rotulo: "Não batem ponto", icone: CircleSlash, cor: "text-zinc-600", fundo: "bg-zinc-50 border-zinc-200" },
];

function SeloSituacao({ p }: { p: Pessoa }) {
  const m: Record<Situacao, [string, string]> = {
    trabalhando: ["Trabalhando", "bg-emerald-100 text-emerald-800"],
    intervalo: ["Em intervalo", "bg-amber-100 text-amber-800"],
    saiu: ["Saiu", "bg-slate-100 text-slate-700"],
    nao_bateu: ["Não bateu", "bg-red-100 text-red-700"],
    ausente: [p.ausencia ?? "Ausente", "bg-violet-100 text-violet-800"],
    nao_bate_ponto: ["Não bate ponto", "bg-zinc-100 text-zinc-600"],
    entra_depois: [p.jornada ? `Entra às ${p.jornada.entrada}` : "Entra mais tarde", "bg-sky-50 text-sky-700"],
  };
  const [t, c] = m[p.situacao];
  return <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${c}`}>{t}</span>;
}

/** Selos de pontualidade: entrada (atrasado / no horário / adiantado) e saída (antes / depois). */
export function SelosPontualidade({ a }: { a?: Avaliacao | null }) {
  if (!a) return null;
  const selos: [string, string][] = [];
  if (a.entrada?.status === "fora_jornada") selos.push([`Fora da jornada (bateu ${a.entrada.hora})`, "bg-zinc-200 text-zinc-700"]);
  else if (a.entrada) selos.push(a.entrada.status === "atrasado" ? [`Atrasou ${fmtMin(a.entrada.min)}`, "bg-red-100 text-red-700"]
    : a.entrada.status === "adiantado" ? [`Chegou ${fmtMin(a.entrada.min)} antes`, "bg-sky-100 text-sky-800"] : ["Chegou no horário", "bg-emerald-100 text-emerald-800"]);
  if (a.intervalo && a.intervalo.excedeu > 0) selos.push([`Intervalo +${fmtMin(a.intervalo.excedeu)}`, "bg-amber-100 text-amber-800"]);
  if (a.saida) selos.push(a.saida.status === "antes" ? [`Saiu ${fmtMin(a.saida.min)} antes`, "bg-orange-100 text-orange-800"]
    : a.saida.status === "depois" ? [`Saiu ${fmtMin(a.saida.min)} depois`, "bg-indigo-100 text-indigo-800"] : ["Saiu no horário", "bg-emerald-100 text-emerald-800"]);
  for (const f of a.faltas ?? []) selos.push([ROTULO_FALTA[f], "bg-white text-red-700 border border-red-300"]);
  return <>{selos.map(([t, c]) => <span key={t} className={`text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${c}`}>{t}</span>)}</>;
}

function ChipBatida({ b, onClick }: { b: Batida; onClick: () => void }) {
  const fora = b.conta && b.dentrodoraio === false;
  const manual = b.conta && b.origem === 4;
  const cls = !b.conta ? "line-through text-slate-400 border-slate-200 bg-slate-50"
    : fora ? "border-red-300 bg-red-50 text-red-700" : manual ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-800";
  return (
    <button type="button" onClick={onClick} title={`${b.tipo} · ${rotuloOrigem(b.origem)}${fora ? " · fora do raio" : ""}`}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-mono tabular-nums hover:ring-2 hover:ring-blue-200 ${cls}`}>
      {b.hora}{fora && <MapPin className="w-3 h-3" />}{manual && <PenLine className="w-3 h-3" />}
    </button>
  );
}

export function ZoryaHoje() {
  const [dia, setDia] = useState(hojeBahia);
  const ehHoje = dia === hojeBahia();
  const q = trpc.zoryaHoje.hoje.useQuery({ dia }, { refetchInterval: ehHoje ? 120_000 : false, refetchOnWindowFocus: ehHoje, retry: false, staleTime: 30_000 });
  const [filtro, setFiltro] = useState<Situacao | "bateram" | "atrasados" | "faltando" | "todos">("todos");
  const [empresa, setEmpresa] = useState("todas");
  const [setor, setSetor] = useState("todos");
  const [busca, setBusca] = useState("");
  const [foraDoRH, setForaDoRH] = useState(false);
  const [detalhe, setDetalhe] = useState<{ p: Pessoa; b: Batida } | null>(null);

  const base = useMemo(() => (q.data?.pessoas ?? []).filter((p) => (foraDoRH || p.noRH)
    && (empresa === "todas" || (p.empresa ?? p.empregador) === empresa)
    && (setor === "todos" || p.setor === setor)
    && (!busca.trim() || contemTexto(p.nome, busca))), [q.data, foraDoRH, empresa, setor, busca]);
  const contagem = useMemo(() => {
    const c: Record<string, number> = { bateram: 0, atrasados: 0, faltando: 0, trabalhando: 0, intervalo: 0, saiu: 0, nao_bateu: 0, ausente: 0, nao_bate_ponto: 0, entra_depois: 0, repetidas: 0 };
    for (const p of base) { c[p.situacao]++; if (p.batidas.length) c.bateram++; if (p.avaliacao?.entrada?.status === "atrasado") c.atrasados++; if (p.avaliacao?.faltas?.length) c.faltando++; if (p.batidas.some((b) => b.status && !b.conta)) c.repetidas++; }
    return c;
  }, [base]);
  const lista = useMemo(() => {
    const l = base.filter((p) => filtro === "todos" ? p.situacao !== "nao_bate_ponto" : filtro === "bateram" ? p.batidas.length > 0
      : filtro === "atrasados" ? p.avaliacao?.entrada?.status === "atrasado" : filtro === "faltando" ? !!p.avaliacao?.faltas?.length : p.situacao === filtro);
    if (filtro === "atrasados") return l.sort((a, b) => (b.avaliacao?.entrada?.min ?? 0) - (a.avaliacao?.entrada?.min ?? 0));
    // quem bateu por último primeiro; depois quem não bateu, por nome
    return l.sort((a, b) => (b.ultima ?? "").localeCompare(a.ultima ?? "") || a.nome.localeCompare(b.nome, "pt-BR"));
  }, [base, filtro]);
  const feed = useMemo(() => base.flatMap((p) => p.batidas.filter((b) => b.conta).map((b) => ({ p, b })))
    .sort((x, y) => y.b.hora.localeCompare(x.b.hora)).slice(0, 40), [base]);
  const empresas = useMemo(() => Array.from(new Set((q.data?.pessoas ?? []).map((p) => p.empresa ?? p.empregador).filter(Boolean) as string[])).sort(), [q.data]);
  const setores = useMemo(() => Array.from(new Set((q.data?.pessoas ?? []).filter((p) => empresa === "todas" || p.empresa === empresa).map((p) => p.setor).filter(Boolean) as string[])).sort(), [q.data, empresa]);
  const foraRH = (q.data?.pessoas ?? []).filter((p) => !p.noRH).length;

  const atualizado = q.data ? new Date(q.data.atualizadoEm).toLocaleTimeString("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit" }) : null;
  const alternar = (k: typeof filtro) => setFiltro(filtro === k ? "todos" : k);
  const tituloLista = filtro === "todos" ? "Todos" : SITUACOES.find((s) => s.k === filtro)?.rotulo ?? "Todos";

  // ---- Relatório (o que está na tela, com os filtros) ----
  const TXT_SIT: Record<Situacao, string> = { trabalhando: "Trabalhando", intervalo: "Em intervalo", saiu: "Saiu", nao_bateu: "Não bateu",
    ausente: "Ausente", nao_bate_ponto: "Não bate ponto", entra_depois: "Entra mais tarde" };
  const sitTexto = (p: Pessoa) => p.situacao === "ausente" ? (p.ausencia ?? "Ausente") : p.situacao === "entra_depois" && p.jornada ? `Entra às ${p.jornada.entrada}` : TXT_SIT[p.situacao];
  const batidasTexto = (p: Pessoa) => p.batidas.map((b) => `${b.hora}${!b.status ? " (desc.)" : !b.conta ? " (repetida)" : b.origem === 4 ? " (manual)" : b.dentrodoraio === false ? " (fora do raio)" : ""}`).join("  ");
  const filtrosTexto = [empresa !== "todas" ? empresa : "Todas as empresas", setor !== "todos" ? setor : "todos os setores", busca.trim() ? `busca "${busca.trim()}"` : ""].filter(Boolean).join(" · ");
  const resumoRel = [
    { rotulo: "Bateram", valor: contagem.bateram }, { rotulo: "Trabalhando", valor: contagem.trabalhando }, { rotulo: "Em intervalo", valor: contagem.intervalo },
    { rotulo: "Já saíram", valor: contagem.saiu }, { rotulo: "Não bateram", valor: contagem.nao_bateu }, { rotulo: "Atrasados", valor: contagem.atrasados },
    { rotulo: "Batida faltando", valor: contagem.faltando }, { rotulo: "Férias/atestado/folga", valor: contagem.ausente },
  ];
  const relatorioPdf = () => abrirRelatorioPDF({
    titulo: `Ponto do dia ${dataBRr(dia)} — ${tituloLista}`,
    subtitulo: `${filtrosTexto}${atualizado ? ` · dados do Zorya às ${atualizado}` : ""}`,
    resumo: resumoRel,
    colunas: [{ titulo: "Colaborador", largura: "20%" }, { titulo: "Setor / empresa", largura: "15%" }, { titulo: "Jornada", alinhar: "centro" },
      { titulo: "Batidas" }, { titulo: "Entrada" }, { titulo: "Saída" }, { titulo: "Intervalo" }, { titulo: "Faltando" }, { titulo: "Situação" }],
    linhas: lista.map((p) => { const t = textoPontualidade(p.avaliacao); return [bonito(p.nome), [p.setor, p.empresa ?? p.empregador].filter(Boolean).join(" · "),
      p.jornada ? `${p.jornada.entrada}–${p.jornada.saida}${p.jornada.fonte === "estimada" ? "*" : ""}` : "", batidasTexto(p), t.entrada, t.saida, t.intervalo, t.faltas, sitTexto(p)]; }),
    observacoes: ["Tolerância de 5 min por batida (CLT, art. 58). * jornada estimada pelo histórico de batidas.", "(manual) = lançamento manual · (fora do raio) = batida fora do local · (desc.) = desconsiderada"],
  });
  const relatorioExcel = () => baixarExcel(`ponto_${dia}${filtro !== "todos" ? `_${filtro}` : ""}.xlsx`, [
    { nome: "Resumo do dia", linhas: lista.map((p) => { const t = textoPontualidade(p.avaliacao); return {
      Colaborador: bonito(p.nome), Empresa: p.empresa ?? p.empregador ?? "", Setor: p.setor ?? "", "No RH": p.noRH ? "Sim" : "Não",
      Jornada: p.jornada ? `${p.jornada.entrada}–${p.jornada.saida}` : "", "Jornada estimada": p.jornada?.fonte === "estimada" ? "Sim" : "",
      Batidas: batidasTexto(p), Entrada: t.entrada, Saída: t.saida, Intervalo: t.intervalo, "Batida faltando": t.faltas, Situação: sitTexto(p) }; }) },
    { nome: "Batidas", linhas: lista.flatMap((p) => p.batidas.map((b) => ({ Data: dataBRr(dia), Hora: b.hora, Colaborador: bonito(p.nome), Setor: p.setor ?? "",
      Empresa: p.empresa ?? p.empregador ?? "", Tipo: b.tipo, Origem: rotuloOrigem(b.origem), "Dentro do raio": b.dentrodoraio === null ? "" : b.dentrodoraio ? "Sim" : "Não",
      Considerada: b.status ? "Sim" : "Não", Conta: b.conta ? "Sim" : `Não (${b.tipo})`, Latitude: b.latitude ?? "", Longitude: b.longitude ?? "", Protocolo: b.protocolo }))) },
  ]);

  return (
    <div className="space-y-4">
      {/* Filtros */}
      <BarraFiltros>
        <Campo rotulo="Dia"><Input type="date" value={dia} max={hojeBahia()} onChange={(e) => e.target.value && setDia(e.target.value)} className="w-40" /></Campo>
        <Campo rotulo="Empresa">
          <Select value={empresa} onValueChange={(v) => { setEmpresa(v); setSetor("todos"); }}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="todas">Todas as empresas</SelectItem>{empresas.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
          </Select>
        </Campo>
        <Campo rotulo="Setor">
          <Select value={setor} onValueChange={setSetor}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72"><SelectItem value="todos">Todos os setores</SelectItem>{setores.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
          </Select>
        </Campo>
        <Campo rotulo="Buscar" className="flex-1 min-w-[200px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Nome do colaborador..." value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
          </div>
        </Campo>
        <Button variant="outline" className="gap-1.5" onClick={() => q.refetch()} disabled={q.isFetching}>
          <RefreshCw className={`w-4 h-4 ${q.isFetching ? "animate-spin" : ""}`} />Atualizar
        </Button>
        <BotaoRelatorio disabled={!q.data} onPdf={relatorioPdf} onExcel={relatorioExcel} />
      </BarraFiltros>

      {q.data?.aviso && <p className="text-sm rounded-lg border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2 flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{q.data.aviso}</p>}
      {q.error && <p className="text-sm rounded-lg border border-red-200 bg-red-50 text-red-700 px-3 py-2">{q.error.message}</p>}

      {/* Situação agora (clique para filtrar a lista) */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <Kpi rotulo="Bateram hoje" valor={contagem.bateram} sub="pelo menos uma batida" tom="azul" icone={Fingerprint} carregando={q.isLoading} ativo={filtro === "bateram"} onClick={() => alternar("bateram")} />
        <Kpi rotulo="Trabalhando agora" valor={contagem.trabalhando} sub="entrada ou volta batida" tom="verde" icone={UserCheck} carregando={q.isLoading} ativo={filtro === "trabalhando"} onClick={() => alternar("trabalhando")} />
        <Kpi rotulo="Em intervalo" valor={contagem.intervalo} sub="saíram para o intervalo" tom="amarelo" icone={Coffee} carregando={q.isLoading} ativo={filtro === "intervalo"} onClick={() => alternar("intervalo")} />
        <Kpi rotulo="Já saíram" valor={contagem.saiu} sub="bateram a saída" tom="neutro" icone={LogOut} carregando={q.isLoading} ativo={filtro === "saiu"} onClick={() => alternar("saiu")} />
        <Kpi rotulo="Ainda não bateram" valor={contagem.nao_bateu} tom="vermelho" icone={UserX} carregando={q.isLoading} ativo={filtro === "nao_bateu"} onClick={() => alternar("nao_bateu")}
          sub={contagem.entra_depois ? `+${contagem.entra_depois} entram mais tarde` : "costumam bater ponto"} />
      </div>
      {/* Ocorrências */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <Kpi rotulo="Chegaram atrasados" valor={contagem.atrasados} sub="tolerância de 5 min" tom="laranja" icone={Clock} carregando={q.isLoading} ativo={filtro === "atrasados"} onClick={() => alternar("atrasados")} />
        <Kpi rotulo="Batida faltando" valor={contagem.faltando} sub="entrada, intervalo ou saída" tom="vermelho" icone={AlertTriangle} carregando={q.isLoading} ativo={filtro === "faltando"} onClick={() => alternar("faltando")} />
        <Kpi rotulo="Férias, atestado ou folga" valor={contagem.ausente} sub="não contam como falta" tom="roxo" icone={UserMinus} carregando={q.isLoading} ativo={filtro === "ausente"} onClick={() => alternar("ausente")} />
        <Kpi rotulo="Não batem ponto" valor={contagem.nao_bate_ponto} sub={q.data?.criterioBatePonto ? `sem batida em ${q.data.criterioBatePonto} dias` : "sem batidas recentes"} tom="cinza" icone={CircleSlash} carregando={q.isLoading} ativo={filtro === "nao_bate_ponto"} onClick={() => alternar("nao_bate_ponto")} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
        {/* Lista de pessoas */}
        <Quadro className="xl:col-span-2"
          titulo={<>{tituloLista} <span className="text-muted-foreground font-normal">({lista.length})</span>
            {filtro !== "todos" && <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setFiltro("todos")}>Ver todos</Button>}</>}
          extra={<>
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input type="checkbox" className="h-3.5 w-3.5 accent-blue-600" checked={foraDoRH} onChange={(e) => setForaDoRH(e.target.checked)} />
              Incluir quem não está no RH{foraRH ? ` (${foraRH})` : ""}
            </label>
            {atualizado && <span>· {ehHoje ? "atualiza a cada 2 min · " : ""}atualizado às {atualizado}</span>}
          </>}>
          {q.isLoading ? <div className="p-4 space-y-2">{[...Array(8)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : lista.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">Ninguém nesta lista.</p>
          ) : (
            <div className="divide-y max-h-[70vh] overflow-y-auto">
              {lista.map((p) => (
                <div key={p.chave} className="px-4 py-3 grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_14rem_8rem] items-center gap-x-4 gap-y-2 hover:bg-muted/30">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-sm truncate">{bonito(p.nome)}</span>
                      {!p.noRH && <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 shrink-0">fora do RH</span>}
                      {p.alertas > 0 && <span title="Batidas fora do raio ou lançadas à mão" className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 inline-flex items-center gap-1 shrink-0"><AlertTriangle className="w-3 h-3" />{p.alertas}</span>}
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {[p.setor, p.empresa ?? p.empregador].filter(Boolean).join(" · ") || "—"}
                      {p.jornada && <> · <span title={p.jornada.fonte === "estimada" ? "Jornada estimada pelo histórico de batidas (confirme na aba Jornadas)" : "Jornada do cadastro"}>
                        jornada {p.jornada.entrada}–{p.jornada.saida}{p.jornada.fonte === "estimada" ? "*" : ""}</span></>}
                    </p>
                    {(p.avaliacao || p.batidas.some((b) => b.status && !b.conta)) && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        <SelosPontualidade a={p.avaliacao} />
                        {p.batidas.some((b) => b.status && !b.conta) && (
                          <span title="A mesma batida entrou mais de uma vez no Zorya e ele conta a cópia. Desconsidere a cópia no Zorya para o banco de horas não errar."
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap bg-cyan-100 text-cyan-800">
                            Batida repetida: {Array.from(new Set(p.batidas.filter((b) => b.status && !b.conta).map((b) => b.hora.slice(0, 5)))).join(", ")}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="hidden md:flex flex-wrap gap-1">
                    {p.batidas.length ? p.batidas.map((b, i) => <ChipBatida key={i} b={b} onClick={() => setDetalhe({ p, b })} />) : <span className="text-xs text-muted-foreground/60">—</span>}
                  </div>
                  <div className="flex justify-end"><SeloSituacao p={p} /></div>
                  <div className="md:hidden col-span-2 flex flex-wrap gap-1">
                    {p.batidas.map((b, i) => <ChipBatida key={i} b={b} onClick={() => setDetalhe({ p, b })} />)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Quadro>

        {/* Últimas batidas */}
        <Quadro titulo={<><span className={`w-2 h-2 rounded-full ${ehHoje ? "bg-emerald-500 animate-pulse" : "bg-slate-400"}`} />Últimas batidas</>}
          extra={feed.length ? <span>{feed.length === 40 ? "40 mais recentes" : `${feed.length} batidas`}</span> : undefined}>
          {q.isLoading ? <div className="p-4 space-y-2">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-9" />)}</div> : feed.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Nenhuma batida ainda.</p>
          ) : (
            <div className="divide-y max-h-[70vh] overflow-y-auto">
              {feed.map(({ p, b }, i) => {
                const saida = /Saída/.test(b.tipo);
                return (
                  <button key={i} type="button" onClick={() => setDetalhe({ p, b })} className="w-full px-4 py-2 flex items-center gap-3 text-left hover:bg-muted/30">
                    <span className="font-mono text-sm font-semibold tabular-nums w-12">{b.hora}</span>
                    <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${saida ? "bg-slate-100 text-slate-600" : "bg-emerald-100 text-emerald-700"}`}>
                      {saida ? <LogOut className="w-3.5 h-3.5" /> : <LogIn className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{bonito(p.nome)}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{b.tipo} · {p.setor ?? p.empregador ?? ""}</p>
                    </div>
                    {b.dentrodoraio === false && <MapPin className="w-3.5 h-3.5 text-red-600 shrink-0" />}
                    {b.origem === 4 && <PenLine className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </Quadro>
      </div>

      {/* Legenda */}
      <div className="rounded-xl border bg-muted/20 px-4 py-3 text-[11px] text-muted-foreground space-y-1.5">
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          <span className="inline-flex items-center gap-1.5"><span className="font-mono rounded border border-slate-200 bg-white px-1 text-slate-800">08:00</span>Batida normal</span>
          <span className="inline-flex items-center gap-1.5"><span className="font-mono rounded border border-red-300 bg-red-50 px-1 text-red-700 inline-flex items-center gap-0.5">08:00<MapPin className="w-3 h-3" /></span>Fora do raio</span>
          <span className="inline-flex items-center gap-1.5"><span className="font-mono rounded border border-amber-300 bg-amber-50 px-1 text-amber-800 inline-flex items-center gap-0.5">08:00<PenLine className="w-3 h-3" /></span>Lançamento manual</span>
          <span className="inline-flex items-center gap-1.5"><span className="font-mono rounded border border-slate-200 bg-slate-50 px-1 text-slate-400 line-through">08:00</span>Desconsiderada</span>
          <span>* jornada estimada pelo histórico</span>
        </div>
        <p>Tolerância de 5 min por batida (CLT, art. 58). "Ainda não bateram" não inclui férias, atestado, folga, abono{q.data?.criterioBatePonto ? " nem quem não bate ponto" : ""}. Clique numa batida para ver os detalhes.</p>
      </div>

      <Dialog open={!!detalhe} onOpenChange={(o) => !o && setDetalhe(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{detalhe && bonito(detalhe.p.nome)}</DialogTitle></DialogHeader>
          {detalhe && (
            <dl className="grid grid-cols-[130px_1fr] gap-y-2 text-sm">
              <dt className="text-muted-foreground">Hora</dt><dd className="font-medium">{detalhe.b.hora} · {detalhe.b.tipo}</dd>
              <dt className="text-muted-foreground">Origem</dt><dd>{rotuloOrigem(detalhe.b.origem)}</dd>
              <dt className="text-muted-foreground">Situação</dt><dd>{!detalhe.b.status ? "Desconsiderada no Zorya" : detalhe.b.conta ? "Considerada" : detalhe.b.tipo}</dd>
              <dt className="text-muted-foreground">Dentro do raio</dt>
              <dd>{detalhe.b.dentrodoraio === null ? <span className="text-muted-foreground">Não se aplica</span> : detalhe.b.dentrodoraio ? "Sim" : <span className="text-red-600 font-medium">Não</span>}</dd>
              <dt className="text-muted-foreground">Localização</dt>
              <dd>{detalhe.b.latitude && detalhe.b.longitude ? (
                <a className="inline-flex items-center gap-1 text-blue-600 hover:underline" target="_blank" rel="noreferrer"
                  href={`https://www.google.com/maps?q=${encodeURIComponent(detalhe.b.latitude)},${encodeURIComponent(detalhe.b.longitude)}`}>
                  Ver no mapa<ExternalLink className="w-3 h-3" />
                </a>) : <span className="text-muted-foreground">Sem localização</span>}</dd>
              <dt className="text-muted-foreground">Setor</dt><dd>{[detalhe.p.setor, detalhe.p.empresa ?? detalhe.p.empregador].filter(Boolean).join(" · ") || "—"}</dd>
              <dt className="text-muted-foreground">Todas de hoje</dt><dd className="font-mono text-xs">{detalhe.p.batidas.map((b) => b.hora).join(" · ")}</dd>
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
