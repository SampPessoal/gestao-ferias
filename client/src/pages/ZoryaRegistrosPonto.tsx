// Zorya › Registros de ponto: consulta as marcações do Zorya (GET /attendance-records) por período e empregador.
import { useMemo, useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { contemTexto } from "@/lib/busca";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { dataBR, diaSemana, formatarMinutos, horasUnicas, minutosTrabalhados, rotuloOrigem, separarDataHora } from "@/lib/zorya";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ZoryaHoje } from "@/components/ZoryaHoje";
import { ZoryaJornadas } from "@/components/ZoryaJornadas";
import { ZoryaPontosCorrigir } from "@/components/ZoryaPontosCorrigir";
import { ZoryaFolhaPonto } from "@/components/ZoryaFolhaPonto";
import { BarraFiltros, BotaoRelatorio, Campo, Kpi } from "@/components/PontoUI";
import { abrirRelatorioPDF, baixarExcel, nomeBonito } from "@/lib/relatorioPonto";
import { AlertTriangle, Ban, ChevronDown, ChevronRight, Clock, ExternalLink, Fingerprint, MapPin, PenLine, RefreshCw, Search, Settings, Users, UserX } from "lucide-react";

type Marcacao = {
  datahora: string; dentrodoraio: boolean | null; latitude: string | null; longitude: string | null;
  origem: number; protocolo: string; status: boolean;
};
type Linha = {
  idfuncionario: string; matricula: string; nome: string; colaboradorId: number | null;
  empresa: string | null; setor: string | null; ativo?: boolean | null; registros: Marcacao[];
};
type MarcacaoDia = Marcacao & { hora: string; /** quantas vezes a mesma batida veio repetida (mesmo minuto) */ vezes: number };

const hojeBahia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
const inicioDoMes = () => `${hojeBahia().slice(0, 8)}01`;

/** Batidas por dia. A mesma batida repetida no mesmo minuto (ex.: ajuste lançado várias vezes) vira uma só, com "×N". */
function agruparPorDia(registros: Marcacao[]) {
  const m = new Map<string, MarcacaoDia[]>();
  for (const r of registros) {
    const { data, hora } = separarDataHora(r.datahora);
    const lista = m.get(data) ?? [];
    const igual = lista.find((x) => x.hora.slice(0, 5) === hora.slice(0, 5) && x.status === r.status && x.origem === r.origem);
    if (igual) igual.vezes++;
    else lista.push({ ...r, hora, vezes: 1 });
    // Uma considerada e outra desconsiderada no mesmo minuto: a desconsiderada some (é a cópia)
    m.set(data, lista.filter((x, _i, arr) => x.status || !arr.some((y) => y.status && y.hora.slice(0, 5) === x.hora.slice(0, 5))));
  }
  return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]))
    .map(([data, lista]) => ({ data, lista: lista.sort((a, b) => a.hora.localeCompare(b.hora)) }));
}

function Chip({ r, onClick }: { r: MarcacaoDia; onClick: () => void }) {
  const cls = !r.status
    ? "bg-slate-100 text-slate-400 line-through border-slate-200 dark:bg-slate-800 dark:border-slate-700"
    : r.dentrodoraio === false
      ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900"
      : r.origem === 4
        ? "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900"
        : "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-900";
  const dica = [rotuloOrigem(r.origem), r.dentrodoraio === false ? "fora do raio" : null, !r.status ? "desconsiderada" : null,
    r.vezes > 1 ? `veio repetida ${r.vezes} vezes no Zorya (conta 1)` : null].filter(Boolean).join(" · ");
  return (
    <button type="button" onClick={onClick} title={dica}
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-mono font-semibold tabular-nums hover:ring-2 hover:ring-sky-300/60 transition ${cls}`}>
      {r.hora}
      {r.dentrodoraio === false && r.status && <MapPin className="w-3 h-3" />}
      {r.vezes > 1 && <span className="font-sans text-[10px] font-medium opacity-70">×{r.vezes}</span>}
    </button>
  );
}

export default function ZoryaRegistrosPonto() {
  const [, setLocation] = useLocation();
  const { isAdmin } = useSystemAuth();
  const statusQ = trpc.zorya.status.useQuery();
  const empregadores = statusQ.data?.empregadores ?? [];

  const [inicio, setInicio] = useState(inicioDoMes);
  const [fim, setFim] = useState(hojeBahia);
  const [empregador, setEmpregador] = useState("all");
  const [filtro, setFiltro] = useState<{ inicio: string; fim: string; empregadores?: string[] } | null>(null);
  const [busca, setBusca] = useState("");
  const [soRH, setSoRH] = useState(true);
  const [situacao, setSituacao] = useState<"todas" | "fora" | "desconsideradas" | "manuais">("todas");
  const [abertos, setAbertos] = useState<Set<string>>(new Set());
  const [detalhe, setDetalhe] = useState<{ pessoa: Linha; r: MarcacaoDia; data: string } | null>(null);

  const regQ = trpc.zorya.registros.useQuery(filtro ?? { inicio, fim }, { enabled: !!filtro && !!statusQ.data?.configurado, retry: false, staleTime: 60_000 });
  const syncQ = trpc.zoryaSync.status.useQuery(undefined, { staleTime: 60_000 });
  const ultimaSync = syncQ.data?.ultima;

  const consultar = () => {
    if (fim < inicio) return;
    setFiltro({ inicio, fim, empregadores: empregador === "all" ? undefined : [empregador] });
    setAbertos(new Set());
  };

  const filtrar = (r: Marcacao) =>
    situacao === "todas" ? true
      : situacao === "fora" ? r.dentrodoraio === false
        : situacao === "desconsideradas" ? !r.status
          : r.origem === 4;

  const lista = useMemo(() => {
    const dados = (regQ.data?.colaboradores ?? []) as Linha[];
    return dados
      .filter((p) => p.registros.length > 0) // só quem bateu ponto no período
      .filter((p) => !soRH || (p.colaboradorId != null && p.ativo !== false))
      .filter((p) => !busca.trim() || contemTexto(p.nome, busca) || p.matricula.includes(busca.trim()))
      .map((p) => ({ ...p, registros: p.registros.filter(filtrar) }))
      .filter((p) => situacao === "todas" || p.registros.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regQ.data, busca, situacao, soRH]);

  const totais = useMemo(() => {
    // Mesma base da lista: só quem bateu ponto no período e, com o filtro ligado, só ativos do RH
    const comBatida = ((regQ.data?.colaboradores ?? []) as Linha[]).filter((p) => p.registros.length > 0);
    const noRH = (p: Linha) => p.colaboradorId != null && p.ativo !== false;
    const todos = soRH ? comBatida.filter(noRH) : comBatida;
    const regs = todos.flatMap((p) => p.registros);
    return {
      pessoas: todos.length,
      marcacoes: regs.length,
      fora: regs.filter((r) => r.dentrodoraio === false).length,
      desconsideradas: regs.filter((r) => !r.status).length,
      manuais: regs.filter((r) => r.origem === 4).length,
      semCadastro: comBatida.filter((p) => !noRH(p)).length,
    };
  }, [regQ.data, soRH]);

  const alternar = (id: string) => setAbertos((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const todosAbertos = lista.length > 0 && lista.every((p) => abertos.has(p.idfuncionario));

  // ---- Relatório (o que está na tela, com os filtros) ----
  const ROT_SIT = { todas: "Todas as marcações", fora: "Só fora do raio", manuais: "Só lançamentos manuais", desconsideradas: "Só desconsideradas" } as const;
  const resumoPessoa = (p: Linha) => {
    const dias = agruparPorDia(p.registros);
    const min = dias.reduce((t, d) => t + (minutosTrabalhados(horasUnicas(d.lista.filter((r) => r.status).map((r) => r.hora))) ?? 0), 0);
    const incompletos = dias.filter((d) => horasUnicas(d.lista.filter((r) => r.status).map((r) => r.hora)).length % 2 === 1).length;
    return { dias: dias.length, marcacoes: p.registros.length, min, incompletos,
      fora: p.registros.filter((r) => r.dentrodoraio === false && r.status).length,
      manuais: p.registros.filter((r) => r.origem === 4).length, desconsideradas: p.registros.filter((r) => !r.status).length };
  };
  const periodoTxt = `${dataBR(filtro?.inicio ?? inicio)} a ${dataBR(filtro?.fim ?? fim)}`;
  const empregadorTxt = filtro?.empregadores?.length ? empregadores.find((e) => e.id === filtro.empregadores![0])?.nome ?? "1 empregador" : "Todos os empregadores";
  const relatorioPdf = () => {
    const rs = lista.map((p) => ({ p, r: resumoPessoa(p) }));
    return abrirRelatorioPDF({
      titulo: `Registros de ponto — ${periodoTxt}`,
      subtitulo: [empregadorTxt, ROT_SIT[situacao], soRH ? "só ativos do RH" : "inclui quem não está no RH", busca.trim() ? `busca "${busca.trim()}"` : ""].filter(Boolean).join(" · "),
      resumo: [{ rotulo: "Colaboradores", valor: lista.length }, { rotulo: "Marcações", valor: rs.reduce((t, x) => t + x.r.marcacoes, 0).toLocaleString("pt-BR") },
        { rotulo: "Fora do raio", valor: rs.reduce((t, x) => t + x.r.fora, 0) }, { rotulo: "Lançamentos manuais", valor: rs.reduce((t, x) => t + x.r.manuais, 0) },
        { rotulo: "Desconsideradas", valor: rs.reduce((t, x) => t + x.r.desconsideradas, 0) }],
      colunas: [{ titulo: "Colaborador", largura: "24%" }, { titulo: "Setor / empresa", largura: "20%" }, { titulo: "Dias", alinhar: "centro" },
        { titulo: "Marcações", alinhar: "centro" }, { titulo: "Horas (pares completos)", alinhar: "centro" }, { titulo: "Dias com nº ímpar", alinhar: "centro" },
        { titulo: "Fora do raio", alinhar: "centro" }, { titulo: "Manuais", alinhar: "centro" }, { titulo: "Desconsid.", alinhar: "centro" }],
      linhas: rs.map(({ p, r }) => [nomeBonito(p.nome) + (!p.colaboradorId ? " (sem cadastro no RH)" : ""), [p.setor, p.empresa].filter(Boolean).join(" · "),
        r.dias, r.marcacoes, r.min ? formatarMinutos(r.min) : "", r.incompletos || "", r.fora || "", r.manuais || "", r.desconsideradas || ""]),
      observacoes: ["Horas: soma dos dias com número par de batidas consideradas (entrada/saída fechando). Dias com nº ímpar de batidas não entram na soma.",
        "Para atrasos e saídas antes do horário, use o relatório da aba Jornadas e pontualidade."],
    });
  };
  const relatorioExcel = () => baixarExcel(`ponto_zorya_${filtro?.inicio ?? inicio}_a_${filtro?.fim ?? fim}.xlsx`, [
    { nome: "Resumo por colaborador", linhas: lista.map((p) => { const r = resumoPessoa(p); return {
      Colaborador: nomeBonito(p.nome), Empresa: p.empresa ?? "", Setor: p.setor ?? "", "No RH": p.colaboradorId ? "Sim" : "Não",
      Dias: r.dias, Marcações: r.marcacoes, Horas: r.min ? formatarMinutos(r.min) : "", "Dias com nº ímpar": r.incompletos,
      "Fora do raio": r.fora, "Lançamentos manuais": r.manuais, Desconsideradas: r.desconsideradas }; }) },
    { nome: "Marcações", linhas: lista.flatMap((p) => p.registros.map((r) => {
      const { data, hora } = separarDataHora(r.datahora);
      return {
        Matrícula: p.matricula, Nome: p.nome, Empresa: p.empresa ?? "", Setor: p.setor ?? "",
        Data: dataBR(data), Hora: hora, Origem: rotuloOrigem(r.origem),
        "Dentro do raio": r.dentrodoraio === null ? "N/A" : r.dentrodoraio ? "Sim" : "Não",
        Considerada: r.status ? "Sim" : "Não", Latitude: r.latitude ?? "", Longitude: r.longitude ?? "", Protocolo: r.protocolo,
      };
    })) },
  ]);

  const Cab = ({ children, className = "" }: { children?: React.ReactNode; className?: string }) =>
    <TableHead className={`text-xs font-bold uppercase tracking-wide ${className}`}>{children}</TableHead>;

  const naoConfigurado = statusQ.data && (!statusQ.data.configurado || empregadores.length === 0);

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{
        background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)",
        border: "1px solid oklch(0.25 0.09 252)", boxShadow: "0 4px 24px oklch(0.12 0.015 240 / 0.18)",
      }}>
        <div className="px-7 py-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
              style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))", boxShadow: "0 4px 12px oklch(0.45 0.18 250 / 0.30)" }}>
              <Fingerprint className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Registros de Ponto</h1>
              <p className="text-sm mt-1" style={{ color: "oklch(0.65 0.008 240)" }}>Batidas do Zorya ao vivo e por período</p>
            </div>
          </div>
          {isAdmin && (
            <Button variant="outline" className="gap-2 shrink-0 bg-transparent text-white border-white/20 hover:bg-white/10 hover:text-white" onClick={() => setLocation("/zorya/configuracao")}>
              <Settings className="w-4 h-4" />Configurar
            </Button>
          )}
        </div>
      </div>

      {statusQ.isLoading ? <Skeleton className="h-24" /> : naoConfigurado ? (
        <Card><CardContent className="py-10 text-center space-y-3">
          <p className="font-semibold">A integração com o Zorya ainda não está configurada.</p>
          <p className="text-sm text-muted-foreground">
            {!statusQ.data!.configurado ? "Falta informar o token da API do Zorya." : "Falta cadastrar ao menos um empregador (employerId) do Zorya."}
            {!isAdmin && " Peça a um administrador para configurar."}
          </p>
          {isAdmin && <Button onClick={() => setLocation("/zorya/configuracao")} className="gap-2"><Settings className="w-4 h-4" />Configurar agora</Button>}
        </CardContent></Card>
      ) : (<Tabs defaultValue="hoje" className="space-y-4">
        <TabsList>
          <TabsTrigger value="hoje">Hoje (ao vivo)</TabsTrigger>
          <TabsTrigger value="jornadas">Jornadas e pontualidade</TabsTrigger>
          <TabsTrigger value="periodo">Por período</TabsTrigger>
          <TabsTrigger value="folha">Folha de ponto</TabsTrigger>
          <TabsTrigger value="corrigir">Pontos a corrigir</TabsTrigger>
        </TabsList>
        <TabsContent value="hoje"><ZoryaHoje /></TabsContent>
        <TabsContent value="jornadas"><ZoryaJornadas /></TabsContent>
        <TabsContent value="folha"><ZoryaFolhaPonto /></TabsContent>
        <TabsContent value="corrigir"><ZoryaPontosCorrigir /></TabsContent>
        <TabsContent value="periodo" className="space-y-4">
        <BarraFiltros rodape={<>
          {fim < inicio && <p className="text-red-600 mb-1">A data final é anterior à inicial.</p>}
          {syncQ.data?.tabela && (
            <span className="flex items-center gap-1.5">
              <RefreshCw className="w-3 h-3" />Sincronização automática a cada 30 min
              {ultimaSync
                ? <> · última em {new Date(ultimaSync.quando).toLocaleString("pt-BR", { timeZone: "America/Bahia" })}{ultimaSync.ok ? ` (${ultimaSync.marcacoes} marcações)` : <span className="text-red-600"> — falhou: {ultimaSync.erro}</span>}</>
                : " · ainda não rodou"}
            </span>
          )}
        </>}>
          <Campo rotulo="De"><Input type="date" value={inicio} max={fim} onChange={(e) => setInicio(e.target.value)} className="w-40" /></Campo>
          <Campo rotulo="Até"><Input type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)} className="w-40" /></Campo>
          <Campo rotulo="Empregador">
            <Select value={empregador} onValueChange={setEmpregador}>
              <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os empregadores</SelectItem>
                {empregadores.map((e) => <SelectItem key={e.id} value={e.id}>{e.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </Campo>
          <Button onClick={consultar} disabled={fim < inicio || regQ.isFetching} className="gap-2">
            {regQ.isFetching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}Consultar
          </Button>
          {filtro && regQ.data && (
            <Button variant="outline" className="gap-1.5" onClick={() => regQ.refetch()} disabled={regQ.isFetching}>
              <RefreshCw className="w-4 h-4" />Atualizar
            </Button>
          )}
        </BarraFiltros>

        {!filtro ? (
          <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">
            <Clock className="w-8 h-8 mx-auto mb-2 opacity-40" />Escolha o período e clique em <strong>Consultar</strong> para buscar as marcações no Zorya.
          </CardContent></Card>
        ) : regQ.isLoading ? (
          <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : regQ.error ? (
          <Card><CardContent className="py-10 text-center space-y-2">
            <AlertTriangle className="w-8 h-8 mx-auto text-amber-500" />
            <p className="font-semibold">Não foi possível consultar o Zorya.</p>
            <p className="text-sm text-muted-foreground">{regQ.error.message}</p>
          </CardContent></Card>
        ) : (<>
          {regQ.data?.aviso && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2 text-sm dark:bg-amber-950/30 dark:border-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />{regQ.data.aviso}
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <Kpi rotulo="Colaboradores" valor={totais.pessoas} sub="com marcação" tom="neutro" icone={Users} />
            <Kpi rotulo="Marcações" valor={totais.marcacoes.toLocaleString("pt-BR")} sub="no período" tom="azul" icone={Fingerprint} />
            <Kpi rotulo="Fora do raio" valor={totais.fora} sub="clique para filtrar" tom="vermelho" icone={MapPin} ativo={situacao === "fora"} onClick={() => setSituacao((x) => (x === "fora" ? "todas" : "fora"))} />
            <Kpi rotulo="Lançamentos manuais" valor={totais.manuais.toLocaleString("pt-BR")} sub="ajustes aprovados" tom="amarelo" icone={PenLine} ativo={situacao === "manuais"} onClick={() => setSituacao((x) => (x === "manuais" ? "todas" : "manuais"))} />
            <Kpi rotulo="Desconsideradas" valor={totais.desconsideradas} sub="anuladas no Zorya" tom="cinza" icone={Ban} ativo={situacao === "desconsideradas"} onClick={() => setSituacao((x) => (x === "desconsideradas" ? "todas" : "desconsideradas"))} />
            <Kpi rotulo="Fora do RH" valor={totais.semCadastro} sub={soRH ? "ocultos pelo filtro" : "sem cadastro ativo"} tom="roxo" icone={UserX} />
          </div>

          <div className="rounded-xl bg-card overflow-hidden" style={{ border: "1px solid oklch(0.885 0.006 240)", boxShadow: "0 1px 4px oklch(0.12 0.015 240 / 0.06)" }}>
            <div className="flex flex-wrap items-center gap-3 p-4 border-b">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input placeholder="Buscar por nome..." value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                <input type="checkbox" className="h-4 w-4 accent-sky-600" checked={soRH} onChange={(e) => setSoRH(e.target.checked)} />
                Só colaboradores ativos do RH
              </label>
              <Select value={situacao} onValueChange={(v) => setSituacao(v as typeof situacao)}>
                <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as marcações</SelectItem>
                  <SelectItem value="fora">Só fora do raio</SelectItem>
                  <SelectItem value="manuais">Só lançamentos manuais</SelectItem>
                  <SelectItem value="desconsideradas">Só desconsideradas</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" onClick={() => setAbertos(todosAbertos ? new Set() : new Set(lista.map((p) => p.idfuncionario)))} disabled={!lista.length}>
                {todosAbertos ? "Recolher todos" : "Expandir todos"}
              </Button>
              <BotaoRelatorio tamanho="sm" disabled={!lista.length} onPdf={relatorioPdf} onExcel={relatorioExcel} />
            </div>

            <div className="flex flex-wrap gap-3 px-4 py-2 text-[11px] text-muted-foreground border-b bg-muted/20">
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm border bg-sky-50 border-sky-200" />Normal</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm border bg-red-50 border-red-200" />Fora do raio</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm border bg-amber-50 border-amber-200" />Lançamento manual</span>
              <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded-sm border bg-slate-100 border-slate-200" /><span className="line-through">Desconsiderada</span></span>
              <span className="ml-auto">Clique numa marcação para ver os detalhes.</span>
            </div>

            {lista.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">Nenhuma marcação encontrada para os filtros escolhidos.</p>
            ) : (
              <div className="divide-y">
                {lista.map((p) => {
                  const aberto = abertos.has(p.idfuncionario);
                  const dias = aberto ? agruparPorDia(p.registros) : [];
                  const qtdDias = new Set(p.registros.map((r) => separarDataHora(r.datahora).data)).size;
                  const alertas = p.registros.filter((r) => r.dentrodoraio === false && r.status).length;
                  return (
                    <div key={p.idfuncionario}>
                      <button type="button" onClick={() => alternar(p.idfuncionario)} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/40 text-left">
                        {aberto ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm truncate">{p.nome}</span>
                            {!p.colaboradorId && (
                              <Badge variant="secondary" className="border-0 bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200 gap-1 text-[10px]">
                                <UserX className="w-3 h-3" />Sem cadastro no RH
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            {[p.setor, p.empresa].filter(Boolean).join(" · ") || (p.matricula ? `Matrícula ${p.matricula}` : "Não encontrado no cadastro do RH")}
                          </p>
                        </div>
                        {alertas > 0 && <Badge variant="secondary" className="border-0 bg-red-100 text-red-700 gap-1 text-[10px]"><MapPin className="w-3 h-3" />{alertas} fora do raio</Badge>}
                        <span className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">{p.registros.length} marcações · {qtdDias} {qtdDias === 1 ? "dia" : "dias"}</span>
                        {p.colaboradorId && (
                          <span role="link" tabIndex={0} title="Abrir colaborador" className="text-muted-foreground hover:text-foreground p-1"
                            onClick={(e) => { e.stopPropagation(); setLocation(`/colaboradores/${p.colaboradorId}`); }}
                            onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); setLocation(`/colaboradores/${p.colaboradorId}`); } }}>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </button>
                      {aberto && (
                        <div className="px-4 pb-4 pl-11">
                          <div className="rounded-lg border overflow-hidden">
                            <Table>
                              <TableHeader><TableRow className="bg-muted/30">
                                <Cab className="w-32">Data</Cab><Cab className="w-14">Dia</Cab><Cab>Marcações</Cab><Cab className="w-24 text-right">Horas</Cab>
                              </TableRow></TableHeader>
                              <TableBody>
                                {dias.map(({ data, lista: regs }) => {
                                  const consideradas = horasUnicas(regs.filter((r) => r.status).map((r) => r.hora));
                                  const min = situacao === "todas" ? minutosTrabalhados(consideradas) : null;
                                  return (
                                    <TableRow key={data}>
                                      <TableCell className="text-sm tabular-nums">{dataBR(data)}</TableCell>
                                      <TableCell className="text-xs text-muted-foreground uppercase">{diaSemana(data)}</TableCell>
                                      <TableCell>
                                        <div className="flex flex-wrap gap-1.5">
                                          {regs.map((r, i) => <Chip key={`${r.protocolo}-${i}`} r={r} onClick={() => setDetalhe({ pessoa: p, r, data })} />)}
                                        </div>
                                      </TableCell>
                                      <TableCell className="text-right text-sm tabular-nums">
                                        {min !== null ? formatarMinutos(min)
                                          : situacao === "todas" && consideradas.length % 2 === 1
                                            ? <span className="text-xs text-amber-600" title="Número ímpar de marcações consideradas">ímpar</span>
                                            : <span className="text-muted-foreground">—</span>}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>)}
        </TabsContent>
      </Tabs>)}

      <Dialog open={!!detalhe} onOpenChange={(o) => !o && setDetalhe(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Marcação de {detalhe?.pessoa.nome}</DialogTitle></DialogHeader>
          {detalhe && (
            <dl className="grid grid-cols-[130px_1fr] gap-y-2 text-sm">
              <dt className="text-muted-foreground">Data e hora</dt><dd className="font-medium">{dataBR(detalhe.data)} às {detalhe.r.hora}</dd>
              <dt className="text-muted-foreground">Origem</dt><dd>{rotuloOrigem(detalhe.r.origem)}</dd>
              <dt className="text-muted-foreground">Situação</dt>
              <dd>{detalhe.r.status ? <span className="text-emerald-700 font-medium">Considerada</span> : <span className="text-slate-500 font-medium">Desconsiderada</span>}</dd>
              <dt className="text-muted-foreground">Dentro do raio</dt>
              <dd>{detalhe.r.dentrodoraio === null ? <span className="text-muted-foreground">Não se aplica</span> : detalhe.r.dentrodoraio ? "Sim" : <span className="text-red-600 font-medium">Não</span>}</dd>
              <dt className="text-muted-foreground">Localização</dt>
              <dd>
                {detalhe.r.latitude && detalhe.r.longitude ? (
                  <a className="inline-flex items-center gap-1 text-blue-600 hover:underline" target="_blank" rel="noreferrer"
                    href={`https://www.google.com/maps?q=${encodeURIComponent(detalhe.r.latitude)},${encodeURIComponent(detalhe.r.longitude)}`}>
                    {detalhe.r.latitude}, {detalhe.r.longitude}<ExternalLink className="w-3 h-3" />
                  </a>
                ) : <span className="text-muted-foreground">Sem localização</span>}
              </dd>
              <dt className="text-muted-foreground">Protocolo</dt><dd className="font-mono text-xs break-all">{detalhe.r.protocolo || "—"}</dd>
              <dt className="text-muted-foreground">Registro original</dt><dd className="font-mono text-xs break-all">{detalhe.r.datahora}</dd>
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
