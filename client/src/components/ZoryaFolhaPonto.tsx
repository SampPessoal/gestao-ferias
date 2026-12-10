// Zorya › Registros de Ponto › aba "Folha de ponto": a mesma tela "Ajustes da folha" do Zorya, para um colaborador
// num período. Totais (saldo, horas extras, faltas, banco de horas) e o dia a dia com jornada, Entrada 1, Saída 1,
// Entrada 2, Saída 2, horas trabalhadas e observações — tudo vindo pronto do Zorya.
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { contemTexto } from "@/lib/busca";
import { dataBR } from "@/lib/zorya";
import { abrirRelatorioPDF, baixarExcel, nomeBonito } from "@/lib/relatorioPonto";
import { BarraFiltros, BotaoRelatorio, Campo, Quadro } from "@/components/PontoUI";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertTriangle, Loader2, PenLine, Play, Search, X } from "lucide-react";

const SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const dow = (iso: string) => SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
const inicioMes = () => `${hoje().slice(0, 8)}01`;
const fmtMin = (m: number | null | undefined) => {
  if (m == null) return "—";
  const s = m < 0 ? "-" : ""; const a = Math.abs(m);
  return `${s}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
};
const ORIGEM: Record<number, string> = { 1: "Registro web", 2: "Aplicativo", 3: "Aplicativo offline", 4: "Registro manual (ajuste)", 5: "Registro rápido", 6: "Registro rápido offline", 7: "Importação AFD", 8: "Importação AFDT", 9: "Biometria facial", 10: "Biometria facial offline", 11: "Desktop", 12: "Desktop offline" };
const NAO_TRABALHA = /FOLGA|DESCANSO|DSR|F[ÉE]RIAS|FERIADO|AFAST|LICEN/i;

type Dia = { data: string; jornada: string; batidas: { hora: string; origem: number | null; pre: boolean; diaAnterior: boolean }[]; trabalhadas: number | null;
  observacao: string | null; abono: "dia" | "horas" | null; horasAbonadas: string | null; atestado: boolean };

function Chip({ rotulo, valor, tom }: { rotulo: string; valor: string; tom: "verde" | "vermelho" | "azul" | "roxo" | "laranja" | "cinza" }) {
  const cls = { verde: "bg-emerald-50 text-emerald-800 border-emerald-200", vermelho: "bg-red-50 text-red-700 border-red-200", azul: "bg-sky-50 text-sky-800 border-sky-200",
    roxo: "bg-violet-50 text-violet-800 border-violet-200", laranja: "bg-amber-50 text-amber-800 border-amber-200", cinza: "bg-slate-50 text-slate-700 border-slate-200" }[tom];
  return <span className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums ${cls}`}>{rotulo}: <strong>{valor}</strong></span>;
}

/** Texto da observação do dia (como o Zorya mostra): observação, abono, atestado. */
function obsDoDia(d: Dia) {
  const partes = [d.atestado ? "Atestado médico" : null, d.abono === "dia" ? "Dia abonado" : d.abono === "horas" ? `Abono de ${d.horasAbonadas ?? "horas"}` : null, d.observacao].filter(Boolean);
  return partes.join(" · ");
}

export function ZoryaFolhaPonto() {
  const ativosQ = trpc.colaboradores.listAtivos.useQuery(undefined, { staleTime: 5 * 60_000 });
  const [busca, setBusca] = useState("");
  const [colab, setColab] = useState<{ id: number; nome: string; setor?: string | null; empresa?: string | null } | null>(null);
  const [inicio, setInicio] = useState(inicioMes);
  const [fim, setFim] = useState(hoje);
  const [pedido, setPedido] = useState<{ colaboradorId: number; inicio: string; fim: string } | null>(null);
  const q = trpc.zoryaEspelho.ver.useQuery(pedido ?? { colaboradorId: 1, inicio, fim }, { enabled: !!pedido, retry: false, staleTime: 60_000 });

  const sugestoes = useMemo(() => busca.trim().length < 2 ? [] : (ativosQ.data ?? []).filter((c) => contemTexto(c.nome, busca)).slice(0, 8), [ativosQ.data, busca]);
  const d = q.data;
  const dias = (d?.dias ?? []) as Dia[];
  const maxBatidas = Math.max(4, ...dias.map((x) => x.batidas.length + (x.batidas.length % 2)));
  const pares = Math.ceil(maxBatidas / 2);
  const t = d?.totais;
  const nome = colab ? nomeBonito(colab.nome) : "";
  const valido = !!colab && !!inicio && !!fim && fim >= inicio;
  const gerar = () => { if (valido) setPedido({ colaboradorId: colab!.id, inicio, fim }); };

  const colunasBatidas = Array.from({ length: pares }, (_, i) => [`Entrada ${i + 1}`, `Saída ${i + 1}`]).flat();
  const resumo = t ? [
    { rotulo: "Saldo do período", valor: fmtMin(t.saldoPeriodo) }, { rotulo: "H. trabalhadas", valor: fmtMin(t.cargaCumprida) },
    { rotulo: "HE1", valor: fmtMin(t.he1) }, { rotulo: "HE2", valor: fmtMin(t.he2) }, { rotulo: "HE3", valor: fmtMin(t.he3) },
    { rotulo: "H. noturnas", valor: fmtMin(t.noturnas) }, { rotulo: "Faltas", valor: String(t.faltas ?? "—") },
    { rotulo: "Faltas justificadas", valor: String(t.faltasJustificadas ?? "—") }, { rotulo: "Dias trabalhados", valor: String(t.diasTrabalhados ?? "—") },
    ...(t.usaBanco ? [{ rotulo: "Saldo BH anterior", valor: t.saldoAnterior ?? "—" }, { rotulo: "Saldo BH atual", valor: t.saldoAtual ?? "—" }] : []),
  ] : [];
  const linha = (x: Dia) => {
    const hs = x.batidas.map((b) => `${b.hora}${b.pre ? " (pré)" : ""}${b.origem === 4 ? " ✎" : ""}`);
    return [`${dataBR(x.data).slice(0, 5)} (${dow(x.data)})`, x.jornada || "—", ...colunasBatidas.map((_, i) => hs[i] ?? ""), x.trabalhadas != null ? fmtMin(x.trabalhadas) : "", obsDoDia(x)];
  };
  function pdf() {
    abrirRelatorioPDF({
      titulo: `Folha de ponto — ${nome}`,
      subtitulo: `${[colab?.setor, colab?.empresa].filter(Boolean).join(" · ")} · período ${dataBR(pedido!.inicio)} a ${dataBR(pedido!.fim)} · dados do Zorya`,
      resumo, colunas: [{ titulo: "Data", largura: "9%" }, { titulo: "Jornada", largura: "16%" }, ...colunasBatidas.map((c) => ({ titulo: c, alinhar: "centro" as const })),
        { titulo: "Trabalhadas", alinhar: "centro" as const }, { titulo: "Observações" }],
      linhas: dias.map(linha), paisagem: true,
      observacoes: ["(pré) = batida pré-assinalada pelo Zorya · ✎ = batida lançada por ajuste.", "", "Assinatura do colaborador: ____________________________________   Data: ___/___/______"],
    });
  }
  function excel() {
    baixarExcel(`folha_de_ponto_${nome.split(" ").slice(0, 2).join("_")}.xlsx`, [
      { nome: "Folha de ponto", linhas: dias.map((x) => { const l = linha(x); const o: Record<string, string> = { Colaborador: nome, Data: dataBR(x.data), Dia: dow(x.data), Jornada: l[1] }; colunasBatidas.forEach((c, i) => { o[c] = l[2 + i]; }); o.Trabalhadas = l[2 + colunasBatidas.length]; o["Observações"] = l[3 + colunasBatidas.length]; return o; }) },
      { nome: "Totais", linhas: resumo.map((r) => ({ Total: r.rotulo, Valor: r.valor })) },
    ]);
  }

  return (
    <div className="space-y-4">
      <BarraFiltros rodape={<>Igual à tela <strong>Ajustes da folha</strong> do Zorya: os totais e as batidas vêm prontos do Zorya (com as regras da folha aplicadas). Período de até 3 meses.</>}>
        <Campo rotulo="Colaborador" className="flex-1 min-w-[260px]">
          {colab ? (
            <div className="h-9 flex items-center gap-2 rounded-md border px-3 bg-muted/30">
              <span className="text-sm font-medium truncate flex-1">{nome}</span>
              <span className="text-[11px] text-muted-foreground truncate hidden sm:inline">{[colab.setor, colab.empresa].filter(Boolean).join(" · ")}</span>
              <button type="button" className="text-muted-foreground hover:text-foreground" title="Trocar" onClick={() => { setColab(null); setPedido(null); }}><X className="w-4 h-4" /></button>
            </div>
          ) : (
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Digite o nome do colaborador..." value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
              {sugestoes.length > 0 && (
                <div className="absolute z-30 mt-1 w-full rounded-md border bg-popover shadow-lg max-h-72 overflow-y-auto">
                  {sugestoes.map((c) => (
                    <button key={c.id} type="button" onClick={() => { setColab({ id: c.id, nome: c.nome, setor: c.setorNome, empresa: c.empresaNome }); setBusca(""); setPedido({ colaboradorId: c.id, inicio, fim }); }} className="w-full text-left px-3 py-2 hover:bg-muted">
                      <p className="text-sm font-medium">{nomeBonito(c.nome)}</p>
                      <p className="text-[11px] text-muted-foreground">{[c.setorNome, c.empresaNome].filter(Boolean).join(" · ")}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </Campo>
        <Campo rotulo="De"><Input type="date" value={inicio} max={fim} onChange={(e) => setInicio(e.target.value)} className="w-40" /></Campo>
        <Campo rotulo="Até"><Input type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)} className="w-40" /></Campo>
        <Button className="gap-1.5" disabled={!valido || q.isFetching} onClick={gerar}>{q.isFetching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}Buscar</Button>
        <BotaoRelatorio rotulo="Ver espelho" disabled={!dias.length || q.isFetching} onPdf={pdf} onExcel={excel} />
      </BarraFiltros>

      {q.isFetching && <div className="rounded-xl border bg-card px-4 py-6 text-sm flex items-center gap-2 justify-center text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin text-blue-600" />Buscando a folha no Zorya…</div>}
      {q.error && <p className="text-sm rounded-lg border border-red-200 bg-red-50 text-red-800 px-3 py-2 flex items-center gap-2"><AlertTriangle className="w-4 h-4" />{q.error.message}</p>}
      {!q.isFetching && d && !d.achou && <p className="text-sm rounded-lg border border-amber-200 bg-amber-50 text-amber-900 px-3 py-2">Não achei este colaborador no Zorya pelo nome.</p>}

      {!q.isFetching && d?.achou && (
        <>
          {t && (
            <div className="flex flex-wrap gap-2">
              <Chip rotulo="Saldo" valor={fmtMin(t.saldoPeriodo)} tom={(t.saldoPeriodo ?? 0) < 0 ? "vermelho" : "verde"} />
              <Chip rotulo="H.Trab" valor={fmtMin(t.cargaCumprida)} tom="azul" />
              <Chip rotulo="HE1" valor={fmtMin(t.he1)} tom="azul" />
              <Chip rotulo="HE2" valor={fmtMin(t.he2)} tom="azul" />
              <Chip rotulo="HE3" valor={fmtMin(t.he3)} tom="azul" />
              <Chip rotulo="H.Not" valor={fmtMin(t.noturnas)} tom="azul" />
              <Chip rotulo="Faltas" valor={String(t.faltas ?? "—")} tom="vermelho" />
              <Chip rotulo="Faltas justif." valor={String(t.faltasJustificadas ?? "—")} tom="laranja" />
              <Chip rotulo="Dias trab." valor={String(t.diasTrabalhados ?? "—")} tom="cinza" />
              {t.usaBanco && <Chip rotulo="S.BH Ant." valor={t.saldoAnterior ?? "—"} tom="roxo" />}
              {t.usaBanco && <Chip rotulo="S.BH" valor={t.saldoAtual ?? "—"} tom="roxo" />}
            </div>
          )}
          <Quadro titulo={<>Folha de ponto <span className="text-muted-foreground font-normal">({dias.length} dias)</span></>}
            extra={<span>{d.nomeZorya ? `No Zorya: ${d.nomeZorya}` : ""}{d.cadastros.length > 1 ? ` · ${d.cadastros.length} cadastros` : ""}</span>}>
            <div className="overflow-x-auto max-h-[70vh]">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-slate-900 text-white text-xs">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold">Data</th>
                    <th className="text-left px-3 py-2 font-semibold">Jornada</th>
                    {colunasBatidas.map((c) => <th key={c} className="px-3 py-2 font-semibold text-center whitespace-nowrap">{c}</th>)}
                    <th className="px-3 py-2 font-semibold text-right">Trabalhadas</th>
                    <th className="text-left px-3 py-2 font-semibold">Observações</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {dias.map((x) => {
                    const folga = !x.batidas.length && NAO_TRABALHA.test(x.jornada);
                    const semPonto = !x.batidas.length && !folga && !!x.jornada && !x.abono && !x.atestado;
                    const impar = x.batidas.length % 2 === 1;
                    return (
                      <tr key={x.data} className={folga ? "bg-muted/30 text-muted-foreground" : semPonto ? "bg-red-50/60" : "hover:bg-muted/30"}>
                        <td className="px-3 py-2 whitespace-nowrap tabular-nums">{dataBR(x.data).slice(0, 5)} <span className="text-xs text-muted-foreground">({dow(x.data)})</span></td>
                        <td className="px-3 py-2 text-xs whitespace-nowrap">{x.jornada || "—"}</td>
                        {colunasBatidas.map((_, i) => {
                          const b = x.batidas[i];
                          return (
                            <td key={i} className="px-3 py-2 text-center font-mono text-xs tabular-nums">
                              {b ? (
                                <span title={[b.origem ? ORIGEM[b.origem] ?? `origem ${b.origem}` : null, b.pre ? "pré-assinalada" : null, b.diaAnterior ? "do turno do dia anterior" : null].filter(Boolean).join(" · ")}
                                  className={b.origem === 4 ? "text-amber-700" : b.pre ? "text-muted-foreground italic" : ""}>
                                  {b.hora}{b.origem === 4 && <PenLine className="inline w-3 h-3 ml-0.5" />}
                                </span>
                              ) : <span className="text-muted-foreground/50">·</span>}
                            </td>
                          );
                        })}
                        <td className={`px-3 py-2 text-right font-mono text-xs tabular-nums ${impar ? "text-red-600" : ""}`} title={impar ? "Número ímpar de batidas" : ""}>{x.trabalhadas != null ? fmtMin(x.trabalhadas) : "—"}</td>
                        <td className="px-3 py-2 text-xs">{obsDoDia(x) || (semPonto ? <span className="text-red-700 font-medium">Sem nenhuma batida</span> : impar ? <span className="text-red-700">Batidas ímpares</span> : "—")}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Quadro>
        </>
      )}
    </div>
  );
}
