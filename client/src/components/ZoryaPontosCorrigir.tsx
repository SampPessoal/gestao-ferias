// Zorya › Registros de Ponto › aba "Pontos a corrigir": para um colaborador, lista desde o começo do Zorya os dias
// em que ele bateu só parte do ponto (entrada, almoço ou saída) e os dias de trabalho em que não bateu nenhum ponto,
// para ele pedir o ajuste (ou o RH tratar a falta) e o banco de horas ficar certo.
import { useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { contemTexto } from "@/lib/busca";
import { dataBR } from "@/lib/zorya";
import { fmtMin, type ItemCorrecao } from "@shared/jornada";
import { abrirRelatorioPDF, baixarExcel, nomeBonito } from "@/lib/relatorioPonto";
import { BarraFiltros, BotaoRelatorio, Campo, Kpi, Quadro } from "@/components/PontoUI";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertTriangle, Ban, CalendarX2, Coffee, Copy, LogIn, LogOut, Loader2, PenLine, Play, Search, ShieldCheck, Square, X } from "lucide-react";

type Dia = { data: string; horas: string[]; manuais: string[]; itens: ItemCorrecao[] };
/** Dia que pareceria incompleto, mas o RH já resolveu no Zorya (abono, feriado, folga, observação). */
type Justificado = { data: string; horas: string[]; motivo: string; itens: ItemCorrecao[] };
type Tipo = ItemCorrecao["tipo"] | "todos";

const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const diaDaSemana = (iso: string) => DIAS[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const nomeMes = (iso: string) => `${MESES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;
const COR: Record<ItemCorrecao["tipo"], string> = {
  impar: "bg-slate-50 text-slate-700 border-slate-300",
  repetida: "bg-cyan-50 text-cyan-800 border-cyan-200",
  semPonto: "bg-rose-100 text-rose-800 border-rose-300",
  entrada: "bg-red-50 text-red-700 border-red-200", almoco: "bg-amber-50 text-amber-800 border-amber-200",
  almoco1: "bg-orange-50 text-orange-800 border-orange-200", saida: "bg-violet-50 text-violet-800 border-violet-200",
};

/** Quebra o período em meses (o Zorya responde um mês por vez). */
function meses(inicio: string, fim: string) {
  const out: [string, string][] = [];
  let a = inicio;
  while (a <= fim) {
    const [y, m] = [Number(a.slice(0, 4)), Number(a.slice(5, 7))];
    const ultimo = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    out.push([a, ultimo < fim ? ultimo : fim]);
    a = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  }
  return out;
}

export function ZoryaPontosCorrigir() {
  const utils = trpc.useUtils();
  const ativosQ = trpc.colaboradores.listAtivos.useQuery(undefined, { staleTime: 5 * 60_000 });
  const [busca, setBusca] = useState("");
  const [colabId, setColabId] = useState<number | null>(null);
  const prep = trpc.pontosCorrigir.preparar.useQuery({ colaboradorId: colabId ?? 0 }, { enabled: !!colabId });
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");
  const [todasEmpresas, setTodasEmpresas] = useState(false);
  const [rodando, setRodando] = useState(false);
  const [progresso, setProgresso] = useState({ feitos: 0, total: 0, atual: "" });
  const [dias, setDias] = useState<Dia[] | null>(null);
  const [info, setInfo] = useState({ diasComPonto: 0, erros: [] as string[], periodo: ["", ""] as [string, string] });
  const [justificados, setJustificados] = useState<Justificado[]>([]);
  const [folhaEm, setFolhaEm] = useState<string | null>(null);
  const [verJust, setVerJust] = useState(false);
  const [filtro, setFiltro] = useState<Tipo>("todos");
  const parar = useRef(false);

  const sugestoes = useMemo(() => busca.trim().length < 2 ? [] : (ativosQ.data ?? []).filter((c) => contemTexto(c.nome, busca)).slice(0, 8), [ativosQ.data, busca]);
  const p = prep.data;
  const de = inicio || p?.desde || "";
  const ate = fim || p?.ate || "";

  function escolher(id: number) { setColabId(id); setBusca(""); setInicio(""); setFim(""); setDias(null); setFiltro("todos"); }

  async function gerar() {
    if (!p || !de || !ate || ate < de) return;
    const emps = todasEmpresas || !p.empregador ? p.empregadores.map((e) => e.id) : [p.empregador.id];
    const pedacos = meses(de, ate).reverse(); // do mais recente para o mais antigo
    parar.current = false;
    setRodando(true); setDias([]); setFiltro("todos"); setJustificados([]); setFolhaEm(null); setVerJust(false);
    setProgresso({ feitos: 0, total: pedacos.length, atual: "" });
    const acumulado: Dia[] = []; const just: Justificado[] = []; let comPonto = 0; const erros: string[] = []; let folha: string | null = null;
    let i = 0;
    const trabalhador = async () => {
      while (i < pedacos.length && !parar.current) {
        const [a, b] = pedacos[i++];
        setProgresso((x) => ({ ...x, atual: nomeMes(a) }));
        let r = null;
        for (let tentativa = 0; tentativa < 2 && !r; tentativa++) {
          r = await utils.client.pontosCorrigir.trecho.query({ colaboradorId: p.id, inicio: a, fim: b, empregadores: emps,
            jornada: p.jornada ? { entrada: p.jornada.entrada, saida: p.jornada.saida, intervalo: p.jornada.intervalo } : null })
            .catch((e: Error) => { if (tentativa === 1) erros.push(`${nomeMes(a)}: ${e.message}`); return null; });
        }
        if (r) {
          acumulado.push(...r.dias); comPonto += r.diasComPonto;
          just.push(...(r.justificados ?? [])); if (r.folha?.atualizadoEm && (!folha || r.folha.atualizadoEm > folha)) folha = r.folha.atualizadoEm;
          setJustificados([...just].sort((x, y) => y.data.localeCompare(x.data))); setFolhaEm(folha);
        }
        setDias([...acumulado].sort((x, y) => x.data.localeCompare(y.data)));
        setProgresso((x) => ({ ...x, feitos: x.feitos + 1 }));
      }
    };
    await Promise.all([trabalhador(), trabalhador(), trabalhador()]); // 3 meses ao mesmo tempo
    setInfo({ diasComPonto: comPonto, erros, periodo: [de, ate] });
    setRodando(false);
  }

  const conta = useMemo(() => {
    const c = { entrada: 0, almoco: 0, almoco1: 0, saida: 0, impar: 0, repetida: 0, semPonto: 0 };
    for (const d of dias ?? []) for (const it of d.itens) c[it.tipo]++;
    return c;
  }, [dias]);
  const lista = useMemo(() => (dias ?? []).filter((d) => filtro === "todos" || d.itens.some((i) => i.tipo === filtro)), [dias, filtro]);
  const porMes = useMemo(() => {
    const m = new Map<string, Dia[]>();
    for (const d of lista) m.set(d.data.slice(0, 7), [...(m.get(d.data.slice(0, 7)) ?? []), d]);
    return Array.from(m.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [lista]);

  const nome = p ? nomeBonito(p.nome) : "";
  const jornadaTxt = p?.jornada ? `${p.jornada.entrada} às ${p.jornada.saida}${p.jornada.intervalo ? `, almoço de ${fmtMin(p.jornada.intervalo)}` : ""}${p.jornada.fonte === "estimada" ? " (estimada pelas batidas)" : ""}` : "sem jornada (estimada mês a mês)";
  const batidasTxt = (d: Dia) => (d.horas.length ? d.horas.map((h) => (d.manuais.includes(h) ? `${h}✎` : h)).join("  ") : "nenhuma batida");
  const rotFiltro = { todos: "Todos os dias", entrada: "Sem entrada", almoco: "Sem almoço", almoco1: "1 batida do almoço", saida: "Sem saída", impar: "Número ímpar", repetida: "Batidas repetidas", semPonto: "Sem nenhum ponto" }[filtro];

  function relatorioPdf() {
    const linhas: (string | number)[][] = []; const grupos: Record<number, string> = {};
    for (const [mes, ds] of [...porMes].reverse()) {
      grupos[linhas.length] = `${nomeMes(`${mes}-01`)} — ${ds.length} ${ds.length === 1 ? "dia" : "dias"}`;
      for (const d of ds) linhas.push([dataBR(d.data), diaDaSemana(d.data), batidasTxt(d), d.itens.map((i) => i.texto).join("; "), d.itens.map((i) => i.previsto ?? "").filter(Boolean).join(" / ")]);
    }
    return abrirRelatorioPDF({
      titulo: `Pontos a corrigir — ${nome}`,
      subtitulo: `${[p?.setor, p?.empresa].filter(Boolean).join(" · ")} · jornada ${jornadaTxt} · período ${dataBR(info.periodo[0])} a ${dataBR(info.periodo[1])}${filtro !== "todos" ? ` · ${rotFiltro}` : ""}`,
      resumo: [{ rotulo: "Dias para corrigir", valor: lista.length }, { rotulo: "Sem entrada", valor: conta.entrada }, { rotulo: "Sem almoço", valor: conta.almoco },
        { rotulo: "1 batida do almoço", valor: conta.almoco1 + conta.impar }, { rotulo: "Sem saída", valor: conta.saida }, { rotulo: "Batidas repetidas", valor: conta.repetida }, { rotulo: "Sem nenhum ponto", valor: conta.semPonto }],
      colunas: [{ titulo: "Data", largura: "11%" }, { titulo: "Dia", largura: "13%" }, { titulo: "Batidas registradas", largura: "22%" }, { titulo: "O que corrigir" }, { titulo: "Horário previsto", largura: "15%" }],
      linhas, grupos, paisagem: false,
      observacoes: [
        "Nos dias acima o ponto ficou incompleto no Zorya. Peça o ajuste de cada batida que falta pelo aplicativo do Zorya, informando o horário real. Depois que o RH aprovar, o banco de horas é recalculado. Batida repetida: a mesma batida entrou duas vezes no mesmo minuto; o RH desconsidera a cópia no Zorya. Sem nenhum ponto: dia de trabalho na escala do Zorya sem batida e sem abono; justifique (atestado, abono) ou o dia fica como falta.",
        "Horário previsto = seu horário de costume naquele mês, só como referência. Informe o horário real. ✎ = batida já lançada por ajuste.",
        "",
        "Ciente: ____________________________________  Data: ___/___/______          RH: ____________________________________",
      ],
    });
  }
  function relatorioExcel() {
    const corrigir = { nome: "Pontos a corrigir", linhas: lista.map((d) => ({
      Colaborador: nome, Data: dataBR(d.data), Dia: diaDaSemana(d.data), "Batidas registradas": batidasTxt(d),
      "O que corrigir": d.itens.map((i) => i.texto).join("; "), "Horário previsto": d.itens.map((i) => i.previsto ?? "").filter(Boolean).join(" / "),
      "Sem entrada": d.itens.some((i) => i.tipo === "entrada") ? "Sim" : "", "Sem almoço": d.itens.some((i) => i.tipo === "almoco" || i.tipo === "almoco1") ? "Sim" : "",
      "Sem saída": d.itens.some((i) => i.tipo === "saida") ? "Sim" : "",
      "Sem nenhum ponto": d.itens.some((i) => i.tipo === "semPonto") ? "Sim" : "",
      "Batida repetida": d.itens.filter((i) => i.tipo === "repetida").map((i) => i.texto.replace(/^Desconsiderar no Zorya a batida repetida das /, "")).join("; "),
    })) };
    const just = { nome: "Justificados no Zorya", linhas: justificados.map((d) => ({
      Colaborador: nome, Data: dataBR(d.data), Dia: diaDaSemana(d.data), "Batidas registradas": d.horas.join("  "), "Motivo no Zorya": d.motivo,
      "Sem isso faltaria": d.itens.map((i) => i.texto).join("; "),
    })) };
    baixarExcel(`pontos_a_corrigir_${nome.split(" ").slice(0, 2).join("_")}.xlsx`, justificados.length ? [corrigir, just] : [corrigir]);
  }

  const pct = progresso.total ? Math.round((progresso.feitos / progresso.total) * 100) : 0;

  return (
    <div className="space-y-4">
      <BarraFiltros rodape={p ? <>Jornada usada: <strong>{jornadaTxt}</strong> · Empresa no Zorya: <strong>{todasEmpresas || !p.empregador ? "todas" : p.empregador.nome}</strong>
        {" · "}O Zorya começou a ser usado em {dataBR(p.inicioZorya).slice(3)}. Dias de trabalho sem nenhuma batida também entram (pela escala do Zorya); folga, férias, feriado e dias abonados não.</> : "Escolha o colaborador. O relatório mostra os dias em que ele bateu só parte do ponto e os dias de trabalho em que não bateu nenhum."}>
        <Campo rotulo="Colaborador" className="flex-1 min-w-[260px]">
          {p ? (
            <div className="h-9 flex items-center gap-2 rounded-md border px-3 bg-muted/30">
              <span className="text-sm font-medium truncate flex-1">{nome}</span>
              <span className="text-[11px] text-muted-foreground truncate hidden sm:inline">{[p.setor, p.empresa].filter(Boolean).join(" · ")}</span>
              <button type="button" className="text-muted-foreground hover:text-foreground" title="Trocar" disabled={rodando} onClick={() => { setColabId(null); setDias(null); }}><X className="w-4 h-4" /></button>
            </div>
          ) : (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder={colabId ? "Carregando..." : "Digite o nome do colaborador..."} value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
              {sugestoes.length > 0 && (
                <div className="absolute z-30 mt-1 w-full rounded-md border bg-popover shadow-lg max-h-72 overflow-y-auto">
                  {sugestoes.map((c) => (
                    <button key={c.id} type="button" onClick={() => escolher(c.id)} className="w-full text-left px-3 py-2 hover:bg-muted">
                      <p className="text-sm font-medium">{nomeBonito(c.nome)}</p>
                      <p className="text-[11px] text-muted-foreground">{[c.setorNome, c.empresaNome].filter(Boolean).join(" · ")}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </Campo>
        <Campo rotulo="De"><Input type="date" value={de} min={p?.inicioZorya} max={ate} disabled={!p || rodando} onChange={(e) => setInicio(e.target.value)} className="w-40" /></Campo>
        <Campo rotulo="Até"><Input type="date" value={ate} min={de} max={p?.ate} disabled={!p || rodando} onChange={(e) => setFim(e.target.value)} className="w-40" /></Campo>
        {rodando
          ? <Button variant="outline" className="gap-1.5" onClick={() => { parar.current = true; }}><Square className="w-4 h-4" />Parar</Button>
          : <Button className="gap-1.5" disabled={!p || !de || !ate || ate < de} onClick={gerar}><Play className="w-4 h-4" />Gerar</Button>}
        <BotaoRelatorio disabled={rodando || !lista.length} onPdf={relatorioPdf} onExcel={relatorioExcel} />
        {p && (
          <label className="basis-full flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
            <input type="checkbox" className="h-3.5 w-3.5 accent-blue-600" checked={todasEmpresas} disabled={rodando} onChange={(e) => setTodasEmpresas(e.target.checked)} />
            Procurar também nas outras empresas (se ele já trabalhou em outra; fica cerca de 4× mais lento)
          </label>
        )}
      </BarraFiltros>

      {rodando && (
        <div className="rounded-xl border bg-card px-4 py-3 space-y-2">
          <div className="flex items-center gap-2 text-sm"><Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            Buscando no Zorya {progresso.atual && <>— <span className="capitalize">{progresso.atual}</span></>}
            <span className="ml-auto text-muted-foreground tabular-nums">{progresso.feitos} de {progresso.total} meses · {dias?.length ?? 0} dias encontrados</span></div>
          <div className="h-2 rounded-full bg-muted overflow-hidden"><div className="h-full bg-blue-600 transition-all" style={{ width: `${pct}%` }} /></div>
        </div>
      )}
      {!rodando && info.erros.length > 0 && (
        <p className="text-sm rounded-lg border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2 flex items-start gap-2"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>Não consegui buscar {info.erros.length} {info.erros.length === 1 ? "mês" : "meses"}: {info.erros.map((e) => e.split(":")[0]).join(", ")}. Clique em Gerar de novo para tentar outra vez.</span></p>
      )}

      {dias && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
            <Kpi rotulo="Dias para corrigir" valor={dias.length} sub={!rodando && info.diasComPonto ? `de ${info.diasComPonto} dias com ponto` : "no período"} tom="azul" icone={CalendarX2} ativo={filtro === "todos"} onClick={() => setFiltro("todos")} />
            <Kpi rotulo="Sem nenhum ponto" valor={conta.semPonto} sub="dia de trabalho sem batida" tom="vermelho" icone={Ban} ativo={filtro === "semPonto"} onClick={() => setFiltro(filtro === "semPonto" ? "todos" : "semPonto")} />
            <Kpi rotulo="Sem entrada" valor={conta.entrada} sub="não bateu ao chegar" tom="vermelho" icone={LogIn} ativo={filtro === "entrada"} onClick={() => setFiltro(filtro === "entrada" ? "todos" : "entrada")} />
            <Kpi rotulo="Sem almoço" valor={conta.almoco} sub="nem saída nem volta" tom="amarelo" icone={Coffee} ativo={filtro === "almoco"} onClick={() => setFiltro(filtro === "almoco" ? "todos" : "almoco")} />
            <Kpi rotulo="1 batida do almoço" valor={conta.almoco1 + conta.impar} sub="faltou a saída ou a volta" tom="laranja" icone={Coffee} ativo={filtro === "almoco1"} onClick={() => setFiltro(filtro === "almoco1" ? "todos" : "almoco1")} />
            <Kpi rotulo="Sem saída" valor={conta.saida} sub="não bateu ao ir embora" tom="roxo" icone={LogOut} ativo={filtro === "saida"} onClick={() => setFiltro(filtro === "saida" ? "todos" : "saida")} />
            <Kpi rotulo="Batidas repetidas" valor={conta.repetida} sub="o Zorya conta a cópia: desconsiderar" tom="cinza" icone={Copy} ativo={filtro === "repetida"} onClick={() => setFiltro(filtro === "repetida" ? "todos" : "repetida")} />
            <Kpi rotulo="Justificados no Zorya" valor={justificados.length} sub={folhaEm ? "abono, feriado, folga, observação" : "folha do Zorya não importada"} tom="verde" icone={ShieldCheck} ativo={verJust} onClick={() => setVerJust(!verJust)} />
          </div>

          <Quadro titulo={<>{rotFiltro} <span className="text-muted-foreground font-normal">({lista.length})</span></>}
            extra={<span>Horário previsto = horário de costume dele naquele mês (pelos dias em que bateu as 4)</span>}>
            {lista.length === 0 ? (
              <p className="py-12 text-center text-sm text-muted-foreground">{rodando ? "Procurando..." : "Nenhum dia com ponto incompleto ou sem ponto neste período."}</p>
            ) : (
              <div className="max-h-[70vh] overflow-y-auto">
                {porMes.map(([mes, ds]) => (
                  <div key={mes}>
                    <div className="sticky top-0 z-10 bg-muted px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{nomeMes(`${mes}-01`)} · {ds.length} {ds.length === 1 ? "dia" : "dias"}</div>
                    <div className="divide-y">
                      {[...ds].reverse().map((d) => (
                        <div key={d.data} className="px-4 py-2.5 grid grid-cols-1 md:grid-cols-[12rem_13rem_minmax(0,1fr)] gap-x-4 gap-y-1 items-center hover:bg-muted/30">
                          <div><span className="text-sm font-medium tabular-nums">{dataBR(d.data)}</span> <span className="text-xs text-muted-foreground">{diaDaSemana(d.data)}</span></div>
                          <div className="font-mono text-xs tabular-nums flex flex-wrap gap-1">
                            {!d.horas.length && <span className="text-muted-foreground italic">nenhuma batida</span>}
                            {d.horas.map((h) => <span key={h} className={`rounded border px-1.5 py-0.5 ${d.manuais.includes(h) ? "border-amber-300 bg-amber-50 text-amber-800" : "bg-white"}`}>{h}{d.manuais.includes(h) && <PenLine className="inline w-3 h-3 ml-0.5" />}</span>)}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {d.itens.map((it, k) => (
                              <span key={k} className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${COR[it.tipo]}`}>
                                {it.tipo === "repetida" || it.tipo === "semPonto" ? "" : "Falta: "}{it.texto}{it.previsto && <span className="font-normal opacity-80"> · previsto {it.previsto}</span>}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Quadro>

          {verJust && (
            <Quadro titulo={<>Justificados no Zorya <span className="text-muted-foreground font-normal">({justificados.length})</span></>}
              extra={<span>{folhaEm ? `Folha do Zorya importada em ${new Date(folhaEm).toLocaleDateString("pt-BR")}` : "Importe a folha do Zorya para ver abonos e observações"}</span>}>
              {justificados.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">{folhaEm ? "Nenhum dia justificado no período." : "A folha do Zorya (abonos, feriados, observações) ainda não foi importada para este colaborador."}</p>
              ) : (
                <div className="max-h-[50vh] overflow-y-auto divide-y">
                  {justificados.map((d) => (
                    <div key={d.data} className="px-4 py-2.5 grid grid-cols-1 md:grid-cols-[12rem_13rem_minmax(0,1fr)] gap-x-4 gap-y-1 items-center">
                      <div><span className="text-sm font-medium tabular-nums">{dataBR(d.data)}</span> <span className="text-xs text-muted-foreground">{diaDaSemana(d.data)}</span></div>
                      <div className="font-mono text-xs tabular-nums">{d.horas.length ? d.horas.join(" · ") : <span className="text-muted-foreground italic font-sans">nenhuma batida</span>}</div>
                      <div className="text-xs"><span className="inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-800 border-emerald-200"><ShieldCheck className="w-3 h-3" />{d.motivo}</span></div>
                    </div>
                  ))}
                </div>
              )}
            </Quadro>
          )}
        </>
      )}
    </div>
  );
}
