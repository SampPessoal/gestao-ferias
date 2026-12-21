// Resumo para o Caju: numa janela só, cada grupo (ex.: Freire Live, Freire Fábrica) com o que cada
// pessoa recebe de VR e VT na 1ª e na 2ª quinzena, e os totais — para lançar no Caju sem abrir aba por aba.
// Auxílio veículo é pago na folha, então o VT dessas pessoas não entra no Caju (mesma regra do Excel).
import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ChevronDown, ChevronRight, Copy, Search, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { contemTexto } from "@/lib/busca";
import { usePrivacy } from "@/contexts/PrivacyContext";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

type Pessoa = {
  id: number; nome: string; setorOrigem?: string; tipoRecebimentoCaju?: string | null;
  totalVrQ1: number; totalVtQ1: number; totalVrQ2: number; totalVtQ2: number;
  base?: { vrQ1: number; vtQ1: number; vrQ2: number; vtQ2: number; faltasQ1?: number; faltasQ2?: number; motivos?: string[] };
};
type Bloco = { setorNome: string; empresaNome: string; colaboradores: Pessoa[] };

type Base = { vr1: number; vt1: number; vr2: number; vt2: number };
type Linha = { id: number; nome: string; origem?: string; veiculo: boolean; vr1: number; vt1: number; vr2: number; vt2: number;
  /** Quanto seria sem desconto (mesma regra do Caju) */
  cheio: Base; faltas1: number; faltas2: number; desc1: number; desc2: number; motivos: string[] };
type Grupo = { nome: string; empresa: string; linhas: Linha[]; vr1: number; vt1: number; vr2: number; vt2: number };

/** Etiqueta curta do(s) motivo(s): "férias", "feriado 02/01", "atestado"… */
function resumoMotivo(m: string[]): string {
  const t = m.map((x) => {
    if (/^Retorno de férias/.test(x)) return "retorno de férias";
    if (/^Férias/.test(x)) return "férias";
    if (/^Feriado/.test(x)) return "feriado " + (x.match(/\d{2}\/\d{2}/)?.[0] ?? "");
    if (/^Atestado/.test(x)) return "atestado";
    if (/^Falta/.test(x)) return "falta";
    if (/^Admitido/.test(x)) return "admissão";
    if (/^Escala/.test(x)) return "escala";
    if (/^Dias editados/.test(x)) return "dias editados";
    return "";
  }).filter(Boolean);
  return Array.from(new Set(t.map((x) => x.trim()))).join(", ");
}
const r2 = (v: number) => Math.round((v || 0) * 100) / 100;
const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Monta os grupos com as linhas já no valor do Caju (sem o VT de quem recebe auxílio veículo). */
export function montarResumoCaju(blocos: Bloco[]): Grupo[] {
  return blocos.map((b) => {
    const linhas: Linha[] = b.colaboradores.map((c) => {
      const veiculo = c.tipoRecebimentoCaju === "auxilio_veiculo";
      const vr1 = r2(c.totalVrQ1), vt1 = veiculo ? 0 : r2(c.totalVtQ1), vr2 = r2(c.totalVrQ2), vt2 = veiculo ? 0 : r2(c.totalVtQ2);
      const b = c.base;
      const cheio = b ? { vr1: r2(b.vrQ1), vt1: veiculo ? 0 : r2(b.vtQ1), vr2: r2(b.vrQ2), vt2: veiculo ? 0 : r2(b.vtQ2) } : { vr1, vt1, vr2, vt2 };
      const falta = (real: number, base: number) => (base - real > 0.009 ? r2(base - real) : 0);
      return { id: c.id, nome: c.nome, origem: c.setorOrigem, veiculo, vr1, vt1, vr2, vt2, cheio,
        faltas1: b?.faltasQ1 ?? 0, faltas2: b?.faltasQ2 ?? 0, motivos: b?.motivos ?? [],
        desc1: r2(falta(vr1, cheio.vr1) + falta(vt1, cheio.vt1)), desc2: r2(falta(vr2, cheio.vr2) + falta(vt2, cheio.vt2)) };
    });
    const soma = (k: "vr1" | "vt1" | "vr2" | "vt2") => r2(linhas.reduce((a, l) => a + l[k], 0));
    return { nome: b.setorNome, empresa: b.empresaNome, linhas, vr1: soma("vr1"), vt1: soma("vt1"), vr2: soma("vr2"), vt2: soma("vt2") };
  });
}

export function ResumoCajuVRVT({ open, onClose, blocos, mesNome, ano, tipo }: {
  open: boolean; onClose: () => void; blocos: Bloco[]; mesNome: string; ano: number; tipo: "pedido" | "contabilidade";
}) {
  const { hidden } = usePrivacy();
  const [busca, setBusca] = useState("");
  const [fechados, setFechados] = useState<Set<string>>(new Set());
  const [empresa, setEmpresa] = useState<string>("");
  const [soDesconto, setSoDesconto] = useState(false);
  const todos = useMemo(() => montarResumoCaju(blocos), [blocos]);
  const empresas = useMemo(() => Array.from(new Set(todos.map((g) => g.empresa))).sort((a, b) => a.localeCompare(b, "pt-BR")), [todos]);
  const grupos = useMemo(() => (empresa ? todos.filter((g) => g.empresa === empresa) : todos), [todos, empresa]);
  const nomeEmpresa = (e: string) => e.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase());
  const comDesconto = (l: Linha) => l.desc1 > 0 || l.desc2 > 0;
  const qtdDesconto = useMemo(() => grupos.reduce((a, g) => a + g.linhas.filter(comDesconto).length, 0), [grupos]);
  const filtrando = !!busca.trim() || soDesconto;
  const visiveis = useMemo(() => {
    if (!filtrando) return grupos;
    return grupos.map((g) => ({ ...g, linhas: g.linhas.filter((l) => (!busca.trim() || contemTexto(l.nome, busca)) && (!soDesconto || comDesconto(l))) })).filter((g) => g.linhas.length);
  }, [grupos, busca, soDesconto, filtrando]);

  const geral = useMemo(() => grupos.reduce((a, g) => ({ vr1: a.vr1 + g.vr1, vt1: a.vt1 + g.vt1, vr2: a.vr2 + g.vr2, vt2: a.vt2 + g.vt2, pessoas: a.pessoas + g.linhas.length }),
    { vr1: 0, vt1: 0, vr2: 0, vt2: 0, pessoas: 0 }), [grupos]);

  /** Valor da pessoa: vermelho quando ficou abaixo do valor cheio */
  const vc = (n: number, cheio: number, forte = false) => {
    const menos = cheio - n > 0.009;
    if (!menos) return v(n, forte);
    return (
      <span className="inline-flex flex-col items-end leading-tight" title={`Sem desconto seria R$ ${brl(cheio)} · descontar R$ ${brl(cheio - n)}`}>
        <span className="font-semibold text-red-400">{n ? (hidden ? "•••" : brl(n)) : "0,00"}</span>
        <span className="text-[9px] text-red-400/70">de {hidden ? "•••" : brl(cheio)}</span>
      </span>
    );
  };
  const v = (n: number, forte = false) => (n ? <span className={forte ? "font-semibold text-white" : "text-slate-200"}>{hidden ? "•••" : brl(n)}</span> : <span className="text-slate-600">—</span>);

  function copiar(g: Grupo) {
    const cab = ["Colaborador", "VR 1ª quinzena", "VT 1ª quinzena", "Total 1ª quinzena", "VR 2ª quinzena", "VT 2ª quinzena", "Total 2ª quinzena"].join("\t");
    const linhas = g.linhas.map((l) => [l.nome, brl(l.vr1), brl(l.vt1), brl(l.vr1 + l.vt1), brl(l.vr2), brl(l.vt2), brl(l.vr2 + l.vt2)].join("\t"));
    const tot = ["TOTAL", brl(g.vr1), brl(g.vt1), brl(g.vr1 + g.vt1), brl(g.vr2), brl(g.vt2), brl(g.vr2 + g.vt2)].join("\t");
    navigator.clipboard.writeText([g.nome, cab, ...linhas, tot].join("\n")).then(() => toast.success(`${g.nome} copiado. Pode colar no Excel.`), () => toast.error("Não consegui copiar."));
  }

  const Card = ({ titulo, vr, vt, destaque }: { titulo: string; vr: number; vt: number; destaque: string }) => (
    <div className={`rounded-lg border px-2 sm:px-3 py-2 text-left ${destaque}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide opacity-80">{titulo}</p>
      <p className="text-sm sm:text-lg font-bold text-white">R$ {hidden ? "•••" : brl(vr + vt)}</p>
      <p className="text-[10px] sm:text-[11px] text-slate-300">VR {hidden ? "•••" : brl(vr)} · VT {hidden ? "•••" : brl(vt)}</p>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[min(1100px,96vw)] w-full max-h-[92vh] overflow-y-auto sm:overflow-hidden flex flex-col bg-[#0f1623] border-slate-700 text-slate-200 p-0" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader className="shrink-0 px-4 sm:px-5 pt-5 pb-3 border-b border-slate-700/60 text-left">
          <DialogTitle className="flex items-center gap-2 pr-8 text-white text-base sm:text-lg">
            <Wallet className="w-5 h-5 text-emerald-400" /> Resumo para o Caju — {mesNome} {ano}
          </DialogTitle>
          <p className="text-xs text-slate-400">
            {tipo === "pedido" ? "Por grupo da Relação de Pedido (empresa + Live/Fábrica)" : "Por setor da Relação da Contabilidade"} · {geral.pessoas} pessoas.
            Valores já com as faltas descontadas; <span className="text-red-400 font-semibold">em vermelho</span> quem recebe menos que o valor cheio (tem desconto). Quem recebe auxílio veículo fica sem VT aqui (é pago na folha).
          </p>
          {empresas.length > 1 && (
            <div role="tablist" aria-label="Empresa" className="flex flex-wrap gap-1.5 pt-2">
              {["", ...empresas].map((e) => (
                <button key={e || "todas"} type="button" role="tab" aria-selected={empresa === e} onClick={() => setEmpresa(e)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${empresa === e ? "bg-emerald-600 border-emerald-500 text-white" : "border-slate-600 text-slate-300 hover:bg-slate-700/60"}`}>
                  {e ? nomeEmpresa(e) : "Todas as empresas"}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 pt-2">
            <Card titulo="1ª quinzena" vr={geral.vr1} vt={geral.vt1} destaque="border-blue-800/60 bg-blue-950/40 text-blue-300" />
            <Card titulo="2ª quinzena" vr={geral.vr2} vt={geral.vt2} destaque="border-violet-800/60 bg-violet-950/40 text-violet-300" />
            <Card titulo={empresa ? `Total Caju ${nomeEmpresa(empresa)}` : "Total Caju do mês"} vr={geral.vr1 + geral.vr2} vt={geral.vt1 + geral.vt2} destaque="border-emerald-800/60 bg-emerald-950/40 text-emerald-300" />
          </div>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
          {qtdDesconto > 0 && (
            <button type="button" onClick={() => setSoDesconto((x) => !x)} aria-pressed={soDesconto}
              className={`shrink-0 inline-flex items-center justify-center gap-1.5 rounded-md border px-3 h-8 text-xs font-semibold transition-colors ${soDesconto ? "bg-red-600 border-red-500 text-white" : "border-red-800/70 bg-red-950/40 text-red-300 hover:bg-red-950/70"}`}>
              <span className="h-2 w-2 rounded-full bg-red-400" /> {soDesconto ? "Mostrando só quem descontar" : `Ver só quem descontar (${qtdDesconto})`}
            </button>
          )}
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-500" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar pessoa…" className="h-8 pl-8 text-xs bg-slate-900/80 border-slate-700 text-slate-200 placeholder:text-slate-500 dark:bg-slate-900/80 focus-visible:ring-1 focus-visible:ring-emerald-600/60" />
            {busca && <button type="button" onClick={() => setBusca("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300" aria-label="Limpar busca"><X className="w-3.5 h-3.5" /></button>}
          </div>
          </div>
        </DialogHeader>

        <TooltipProvider>
        <div className="sm:overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {visiveis.length === 0 && <p className="text-center text-sm text-slate-500 py-8">Ninguém encontrado.</p>}
          {visiveis.map((g) => {
            const fechado = fechados.has(g.nome) && !filtrando;
            const nDesc = g.linhas.filter(comDesconto).length;
            return (
              <section key={g.nome} className="rounded-lg border border-slate-700/70 overflow-hidden">
                <header className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 bg-slate-800/70">
                  <button type="button" className="flex items-center gap-1.5 font-semibold text-white text-sm" onClick={() => setFechados((s) => { const n = new Set(s); n.has(g.nome) ? n.delete(g.nome) : n.add(g.nome); return n; })}>
                    {fechado ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />} {g.nome}
                    <span className="text-[11px] font-normal text-slate-400">· {g.linhas.length} {g.linhas.length === 1 ? "pessoa" : "pessoas"}</span>
                  </button>
                  {nDesc > 0 && <span className="rounded-full bg-red-600/20 border border-red-700/60 px-2 py-px text-[10px] font-semibold text-red-300">{nDesc} para descontar</span>}
                  <span className="text-xs text-blue-300">1ª: <strong>R$ {hidden ? "•••" : brl(g.vr1 + g.vt1)}</strong></span>
                  <span className="text-xs text-violet-300">2ª: <strong>R$ {hidden ? "•••" : brl(g.vr2 + g.vt2)}</strong></span>
                  <span className="text-xs text-emerald-300">Total: <strong>R$ {hidden ? "•••" : brl(g.vr1 + g.vt1 + g.vr2 + g.vt2)}</strong></span>
                  <button type="button" onClick={() => copiar(g)} className="ml-auto inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700" title="Copiar este grupo para colar no Excel">
                    <Copy className="w-3.5 h-3.5" /> Copiar
                  </button>
                </header>
                {!fechado && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse table-fixed" style={{ minWidth: 720 }}>
                      <colgroup><col style={{ width: "34%" }} />{[0, 1, 2, 3, 4, 5].map((i) => <col key={i} style={{ width: "11%" }} />)}</colgroup>
                      <thead>
                        <tr className="text-[10px] uppercase">
                          <th rowSpan={2} className="text-left px-3 py-1.5 bg-slate-900 text-slate-300 font-semibold">Colaborador</th>
                          <th colSpan={3} className="px-2 py-1 bg-blue-950/60 text-blue-300 font-bold border-l border-slate-700">1ª quinzena</th>
                          <th colSpan={3} className="px-2 py-1 bg-violet-950/60 text-violet-300 font-bold border-l border-slate-700">2ª quinzena</th>
                        </tr>
                        <tr className="text-[10px]">
                          {["VR", "VT", "Total", "VR", "VT", "Total"].map((h, i) => (
                            <th key={i} className={`px-2 py-1 text-right font-semibold ${i < 3 ? "bg-blue-950/30 text-blue-300" : "bg-violet-950/30 text-violet-300"} ${i % 3 === 0 ? "border-l border-slate-700" : ""}`}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {g.linhas.map((l) => {
                          const desc = comDesconto(l);
                          const quando = [l.desc1 > 0 ? `1ª −${hidden ? "•••" : brl(l.desc1)}` : "", l.desc2 > 0 ? `2ª −${hidden ? "•••" : brl(l.desc2)}` : ""].filter(Boolean).join(" · ");
                          const faltas = l.faltas1 + l.faltas2;
                          return (
                          <tr key={l.id} className={`border-t border-slate-800 ${desc ? "bg-red-950/30 hover:bg-red-950/45" : "hover:bg-slate-800/40"}`}>
                            <td className={`px-3 py-1.5 ${desc ? "border-l-[3px] border-l-red-500" : ""}`}>
                              {desc ? (
                                <Tooltip delayDuration={100}>
                                  <TooltipTrigger asChild>
                                    <span className="cursor-help">
                                      <span className="font-semibold text-red-300 underline decoration-dotted decoration-red-400/60 underline-offset-2">{l.nome}</span>
                                      <span className="ml-1.5 inline-block rounded bg-red-600/90 px-1.5 py-px text-[9px] font-bold uppercase tracking-wide text-white align-middle">Descontar ⓘ</span>
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent side="right" align="start" className="max-w-sm bg-slate-900 border border-red-800/70 text-slate-100 p-3">
                                    <p className="text-xs font-bold text-red-300 mb-1">Por que descontar</p>
                                    <ul className="space-y-1 text-[11px] leading-snug list-disc pl-4">
                                      {(l.motivos.length ? l.motivos : ["Valor abaixo do padrão do mês — confira o cadastro de VR/VT da pessoa."]).map((m, i) => <li key={i}>{m}</li>)}
                                    </ul>
                                    <p className="mt-2 text-[11px] text-slate-300 border-t border-slate-700 pt-1.5">
                                      {l.desc1 > 0 && <>1ª quinzena: <strong className="text-red-300">−R$ {hidden ? "•••" : brl(l.desc1)}</strong> (de {hidden ? "•••" : brl(l.cheio.vr1 + l.cheio.vt1)}). </>}
                                      {l.desc2 > 0 && <>2ª quinzena: <strong className="text-red-300">−R$ {hidden ? "•••" : brl(l.desc2)}</strong> (de {hidden ? "•••" : brl(l.cheio.vr2 + l.cheio.vt2)}).</>}
                                    </p>
                                  </TooltipContent>
                                </Tooltip>
                              ) : <span className="text-slate-100">{l.nome}</span>}
                              {(desc || l.origem || l.veiculo) && (
                                <span className="block text-[10px] text-slate-500">
                                  {desc && <span className="text-red-400">{quando}{l.motivos.length ? ` — ${resumoMotivo(l.motivos)}` : faltas > 0 ? ` (${faltas} ${faltas === 1 ? "falta" : "faltas"})` : ""}{l.origem || l.veiculo ? " · " : ""}</span>}
                                  {[l.origem, l.veiculo ? "aux. veículo na folha (sem VT no Caju)" : ""].filter(Boolean).join(" · ")}
                                </span>
                              )}
                            </td>
                            <td className="px-2 py-1.5 text-right border-l border-slate-800">{vc(l.vr1, l.cheio.vr1)}</td>
                            <td className="px-2 py-1.5 text-right">{vc(l.vt1, l.cheio.vt1)}</td>
                            <td className="px-2 py-1.5 text-right bg-blue-950/20">{vc(l.vr1 + l.vt1, l.cheio.vr1 + l.cheio.vt1, true)}</td>
                            <td className="px-2 py-1.5 text-right border-l border-slate-800">{vc(l.vr2, l.cheio.vr2)}</td>
                            <td className="px-2 py-1.5 text-right">{vc(l.vt2, l.cheio.vt2)}</td>
                            <td className="px-2 py-1.5 text-right bg-violet-950/20">{vc(l.vr2 + l.vt2, l.cheio.vr2 + l.cheio.vt2, true)}</td>
                          </tr>
                          );
                        })}
                        {!filtrando && (
                          <tr className="border-t-2 border-slate-600 bg-slate-800/60 font-semibold">
                            <td className="px-3 py-1.5 text-white">Total {g.nome}</td>
                            <td className="px-2 py-1.5 text-right border-l border-slate-700">{v(g.vr1, true)}</td>
                            <td className="px-2 py-1.5 text-right">{v(g.vt1, true)}</td>
                            <td className="px-2 py-1.5 text-right bg-blue-950/40">{v(g.vr1 + g.vt1, true)}</td>
                            <td className="px-2 py-1.5 text-right border-l border-slate-700">{v(g.vr2, true)}</td>
                            <td className="px-2 py-1.5 text-right">{v(g.vt2, true)}</td>
                            <td className="px-2 py-1.5 text-right bg-violet-950/40">{v(g.vr2 + g.vt2, true)}</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
        </TooltipProvider>
      </DialogContent>
    </Dialog>
  );
}
