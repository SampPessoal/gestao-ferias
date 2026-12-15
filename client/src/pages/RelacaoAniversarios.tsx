import { useEffect, useMemo, useRef, useState } from "react";
import { naoComemora, AVISO_NAO_COMEMORA } from "@shared/naoComemora";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import * as XLSX from "xlsx";
import { Cake, Camera, ChevronLeft, ChevronRight, Download, Eye, ImageDown, Search } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { pessoaDaFoto } from "@shared/fotoAniversario";
import { baixarBlob, gerarCardAniversario, nomeArquivoCard, nomeDoCard as nomeBonitoCard, prepararFoto } from "@/lib/cardAniversario";
import { guardarFotoLocal, listarFotosLocais, obterFotoAniversario } from "@/lib/fotosLocais";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const nomeEmpresa = (e: string) => (e ? e.charAt(0) + e.slice(1).toLowerCase() : "—");
const doisDigitos = (n: number) => String(n).padStart(2, "0");

type Aniversariante = { id: number; nome: string; dataNascimento: string; dia: number; anoNascimento: number; empresa: string; setor: string };

export default function RelacaoAniversarios() {
  const hoje = new Date();
  const [mes, setMes] = useState(hoje.getMonth() + 1);
  const [ano, setAno] = useState(hoje.getFullYear());
  const [empresa, setEmpresa] = useState("todas");
  const [busca, setBusca] = useState("");

  const { data = [], isLoading } = trpc.aniversariantes.useQuery({ mes });
  const lista = data as Aniversariante[];
  const { isAdmin } = useSystemAuth();
  const utils = trpc.useUtils();

  // ── Cards de aniversário (modelo RH Conecta+: muda data, nome e foto) ──
  const { data: comFoto = {}, error: erroFotos } = trpc.aniversarioFotos.listar.useQuery(undefined, { retry: false });
  // Sem a tabela das fotos no sistema, as fotos ficam guardadas neste navegador
  const modoLocal = !!erroFotos;
  const [locais, setLocais] = useState<Record<string, string>>({});
  const recarregarLocais = async () => setLocais(await listarFotosLocais());
  useEffect(() => { void recarregarLocais(); }, []);
  const temFoto = (id: number) => Boolean((comFoto as Record<string, string>)[String(id)] || locais[String(id)]);
  const salvarNoSistema = trpc.aniversarioFotos.salvar.useMutation();
  const salvarFoto = {
    mutateAsync: async ({ colaboradorId, foto }: { colaboradorId: number; foto: string }) => {
      if (modoLocal) { await guardarFotoLocal(colaboradorId, foto); await recarregarLocais(); }
      else await salvarNoSistema.mutateAsync({ colaboradorId, foto, origem: "envio-manual" });
    },
  };
  // Cópias locais não são enviadas nem apagadas ao abrir a tela.
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [previa, setPrevia] = useState<{ a: Aniversariante; url: string } | null>(null);
  const [semDono, setSemDono] = useState<{ arquivo: string; foto: string; para: string }[]>([]);
  const [alvo, setAlvo] = useState<Aniversariante | null>(null);
  const inputVarias = useRef<HTMLInputElement>(null);
  const inputUma = useRef<HTMLInputElement>(null);
  const msgErro = (e: unknown) => (e instanceof Error ? e.message : "erro");

  const enviarVarias = async (arquivos: File[]) => {
    let ok = 0; const sobras: typeof semDono = [];
    setOcupado(`Guardando ${arquivos.length} foto(s)...`);
    for (const f of arquivos) {
      try {
        const foto = await prepararFoto(f);
        const p = pessoaDaFoto(f.name, lista);
        if (p) { await salvarFoto.mutateAsync({ colaboradorId: p.id, foto }); ok++; }
        else sobras.push({ arquivo: f.name, foto, para: "" });
      } catch (e) { toast.error(`${f.name}: ${msgErro(e)}`); }
    }
    await utils.aniversarioFotos.listar.invalidate();
    setOcupado(null);
    if (ok) toast.success(`${ok} foto(s) guardada(s).`);
    if (sobras.length) setSemDono(sobras);
  };
  const enviarUma = async (a: Aniversariante, f: File) => {
    setOcupado(`Guardando a foto de ${a.nome.split(" ")[0]}...`);
    try {
      await salvarFoto.mutateAsync({ colaboradorId: a.id, foto: await prepararFoto(f) });
      await utils.aniversarioFotos.listar.invalidate();
      toast.success("Foto guardada.");
    } catch (e) { toast.error(msgErro(e)); } finally { setOcupado(null); }
  };
  const guardarSemDono = async (i: number) => {
    const s = semDono[i]; const p = lista.find((a) => String(a.id) === s.para);
    if (!p) return;
    try {
      await salvarFoto.mutateAsync({ colaboradorId: p.id, foto: s.foto });
      await utils.aniversarioFotos.listar.invalidate();
      setSemDono((l) => l.filter((_, j) => j !== i));
      toast.success(`Foto de ${p.nome.split(" ")[0]} guardada.`);
    } catch (e) { toast.error(msgErro(e)); }
  };
  const cardDe = async (a: Aniversariante) => {
    const foto = await obterFotoAniversario((id) => utils.aniversarioFotos.obter.fetch({ colaboradorId: id }, { retry: false }), a.id);
    if (!foto) throw new Error(`${a.nome.split(" ")[0]} ainda não tem foto`);
    return gerarCardAniversario({ nome: a.nome, dia: a.dia, mes, foto });
  };
  const baixarCard = async (a: Aniversariante) => {
    try { baixarBlob(await cardDe(a), nomeArquivoCard(a.nome, a.dia, mes)); } catch (e) { toast.error(msgErro(e)); }
  };
  const verCard = async (a: Aniversariante) => {
    try { setPrevia({ a, url: URL.createObjectURL(await cardDe(a)) }); } catch (e) { toast.error(msgErro(e)); }
  };
  const baixarTodos = async () => {
    const prontos = filtrada.filter((a) => temFoto(a.id) && !naoComemora(a.id));
    setOcupado(`Gerando ${prontos.length} card(s)...`);
    for (const a of prontos) { await baixarCard(a); await new Promise((r) => setTimeout(r, 600)); }
    setOcupado(null);
  };
  const qtdComFoto = lista.filter((a) => temFoto(a.id) && !naoComemora(a.id)).length;
  const qtdComemora = lista.filter((a) => !naoComemora(a.id)).length;

  const empresas = useMemo(() => Array.from(new Set(lista.map((a) => a.empresa).filter(Boolean))).sort(), [lista]);
  const filtrada = useMemo(() => {
    const b = busca.trim().toUpperCase();
    return lista.filter((a) => (empresa === "todas" || a.empresa === empresa) && (!b || a.nome.toUpperCase().includes(b)));
  }, [lista, empresa, busca]);

  // Situação de cada aniversário em relação a hoje (só faz sentido no mês/ano corrente)
  const hojeZero = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const diasAte = (dia: number) => Math.round((new Date(ano, mes - 1, dia).getTime() - hojeZero.getTime()) / 86400000);
  const situacao = (dia: number): "hoje" | "proximo" | "passou" | "futuro" => {
    const d = diasAte(dia);
    if (d === 0) return "hoje";
    if (d < 0) return "passou";
    if (d <= 7) return "proximo";
    return "futuro";
  };
  const qtdHoje = filtrada.filter((a) => situacao(a.dia) === "hoje").length;
  const qtdProx = filtrada.filter((a) => situacao(a.dia) === "proximo").length;
  const ehMesAtual = mes === hoje.getMonth() + 1 && ano === hoje.getFullYear();

  const mudarMes = (delta: number) => {
    let m = mes + delta, a = ano;
    if (m < 1) { m = 12; a--; }
    if (m > 12) { m = 1; a++; }
    setMes(m); setAno(a);
  };

  const exportar = () => {
    const linhas = filtrada.map((a) => ({
      Dia: `${doisDigitos(a.dia)}/${doisDigitos(mes)}`,
      Nome: a.nome,
      Completa: `${ano - a.anoNascimento} anos`,
      Empresa: nomeEmpresa(a.empresa),
      Setor: a.setor,
    }));
    const ws = XLSX.utils.json_to_sheet(linhas); const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Aniversários");
    XLSX.writeFile(wb, `aniversarios_${MESES[mes - 1].toLowerCase()}_${ano}.xlsx`);
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{
        background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)",
        border: "1px solid oklch(0.25 0.09 252)", boxShadow: "0 4px 24px oklch(0.22 0.08 250 / 0.18)",
      }}>
        <div className="px-7 py-6 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0" style={{
            background: "linear-gradient(135deg, oklch(0.60 0.17 15), oklch(0.52 0.18 5))", boxShadow: "0 4px 12px oklch(0.50 0.17 10 / 0.30)",
          }}>
            <Cake className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Relação de Aniversários</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.65 0.008 240)" }}>Aniversariantes do mês, em ordem de dia</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Mês anterior" onClick={() => mudarMes(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="min-w-[150px] text-center font-semibold">{MESES[mes - 1]} {ano}</span>
        <Button variant="outline" size="icon" aria-label="Próximo mês" onClick={() => mudarMes(1)}><ChevronRight className="h-4 w-4" /></Button>
        {!ehMesAtual && (
          <Button variant="ghost" size="sm" onClick={() => { setMes(hoje.getMonth() + 1); setAno(hoje.getFullYear()); }}>Mês atual</Button>
        )}
        <Select value={empresa} onValueChange={setEmpresa}>
          <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as empresas</SelectItem>
            {empresas.map((e) => <SelectItem key={e} value={e}>{nomeEmpresa(e)}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="relative w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Buscar nome..." value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <Button variant="outline" size="sm" className="ml-auto" onClick={exportar} disabled={!filtrada.length}>
          <Download className="w-4 h-4 mr-1" />Exportar Excel
        </Button>
      </div>

      {/* Resumo do mês */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { rotulo: "Aniversariantes no mês", valor: String(filtrada.length), cor: "#e11d48" },
          { rotulo: `Hoje (${doisDigitos(hoje.getDate())}/${doisDigitos(hoje.getMonth() + 1)})`, valor: ehMesAtual ? String(qtdHoje) : "—", cor: "#f59e0b" },
          { rotulo: "Próximos 7 dias", valor: String(qtdProx), cor: "#3b82f6" },
          { rotulo: "Cards prontos (com foto)", valor: `${qtdComFoto}/${qtdComemora}`, cor: "#10b981", barra: qtdComemora ? qtdComFoto / qtdComemora : 0 },
        ].map((x) => (
          <div key={x.rotulo} className="rounded-xl border bg-card px-4 py-3 shadow-sm">
            <p className="text-xs text-muted-foreground">{x.rotulo}</p>
            <p className="text-2xl font-bold leading-tight mt-0.5" style={{ color: x.cor }}>{x.valor}</p>
            {x.barra !== undefined && (
              <div className="mt-1.5 h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.round(x.barra * 100)}%`, background: x.cor }} /></div>
            )}
          </div>
        ))}
      </div>

      {/* Cards de aniversário */}
      <div className="rounded-xl border bg-card px-4 py-3 shadow-sm flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/40"><ImageDown className="h-4 w-4" /></div>
          <div className="min-w-0">
            <p className="font-semibold leading-tight">Cards de aniversário de {MESES[mes - 1].toLowerCase()}</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Modelo do RH: muda só a data, o nome e a foto.
              {isAdmin && " Para enviar várias fotos de uma vez, salve cada uma com o nome da pessoa (ex.: “Silvia Uchoa.jpg”)."}
              {modoLocal && " Por enquanto as fotos ficam guardadas neste computador."}
            </p>
            {ocupado && <p className="text-xs mt-1 text-blue-700 dark:text-blue-300">{ocupado}</p>}
          </div>
        </div>
        <input ref={inputVarias} type="file" accept="image/*" multiple className="hidden"
          onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) void enviarVarias(f); }} />
        <input ref={inputUma} type="file" accept="image/*" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f && alvo) void enviarUma(alvo, f); }} />
        <div className="flex flex-wrap gap-2 sm:justify-end shrink-0">
          {isAdmin && <Button size="sm" variant="outline" disabled={!!ocupado || !lista.length} onClick={() => inputVarias.current?.click()}>
            <Camera className="w-4 h-4 mr-1" />Enviar fotos do mês
          </Button>}
          <Button size="sm" disabled={!!ocupado || !filtrada.some((a) => temFoto(a.id))} onClick={() => void baixarTodos()}>
            <ImageDown className="w-4 h-4 mr-1" />Baixar todos os cards
          </Button>
        </div>
      </div>

      <Card className="overflow-hidden py-0 gap-0">
        {isLoading ? <div className="p-4"><Skeleton className="h-40 w-full" /></div> : filtrada.length === 0 ? (
          <CardContent className="py-10 text-center text-muted-foreground">Nenhum aniversariante em {MESES[mes - 1].toLowerCase()}{busca || empresa !== "todas" ? " com esse filtro" : ""}.</CardContent>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="w-16 pl-4 text-xs font-bold uppercase tracking-wide">Dia</TableHead>
                  <TableHead className="text-xs font-bold uppercase tracking-wide">Nome</TableHead>
                  <TableHead className="text-xs font-bold uppercase tracking-wide">Completa</TableHead>
                  <TableHead className="text-xs font-bold uppercase tracking-wide">Empresa</TableHead>
                  <TableHead className="text-xs font-bold uppercase tracking-wide">Setor</TableHead>
                  <TableHead className="w-[250px] pr-4 text-right text-xs font-bold uppercase tracking-wide">Card</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtrada.map((a) => {
                  const s = situacao(a.dia);
                  const d = diasAte(a.dia);
                  const passou = s === "passou";
                  const semFesta = naoComemora(a.id);
                  return (
                    <TableRow key={a.id} data-ficha={`/colaboradores/${a.id}`} title="Clique 2 vezes para abrir a ficha" className={semFesta ? "bg-amber-50/50 dark:bg-amber-950/10" : s === "hoje" ? "bg-rose-50 dark:bg-rose-950/30" : passou ? "text-muted-foreground" : ""}>
                      <TableCell className="pl-4">
                        <span className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-sm font-semibold ${
                          s === "hoje" ? "bg-rose-500 text-white" : s === "proximo" ? "bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200" : "bg-muted"}`}>
                          {doisDigitos(a.dia)}
                        </span>
                      </TableCell>
                      <TableCell className={passou ? "" : "font-medium"}>
                        {a.nome}
                        {s === "hoje" && !semFesta && <Badge className="ml-2 bg-rose-500 hover:bg-rose-500">Hoje 🎂</Badge>}
                        {semFesta && <Badge variant="outline" className="ml-2 border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200" title={AVISO_NAO_COMEMORA}>⚠ Não comemora aniversário</Badge>}
                        {s === "proximo" && <Badge variant="secondary" className="ml-2 bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200">em {d} dia{d > 1 ? "s" : ""}</Badge>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{ano - a.anoNascimento} anos</TableCell>
                      <TableCell>{nomeEmpresa(a.empresa)}</TableCell>
                      <TableCell>{a.setor || "—"}</TableCell>
                      <TableCell className="pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {semFesta ? (
                            <span className="text-xs font-medium text-amber-700 dark:text-amber-300" title={AVISO_NAO_COMEMORA}>Não fazer card (religião)</span>
                          ) : temFoto(a.id) ? (<>
                            <Button variant="outline" size="sm" className="h-8 px-2.5" onClick={() => void verCard(a)}><Eye className="w-3.5 h-3.5 mr-1" />Ver</Button>
                            <Button variant="outline" size="sm" className="h-8 px-2.5" onClick={() => void baixarCard(a)}><ImageDown className="w-3.5 h-3.5 mr-1" />Baixar</Button>
                            {isAdmin && <Button variant="ghost" size="icon" className="h-8 w-8" title="Trocar a foto" aria-label={`Trocar a foto de ${a.nome}`} disabled={!!ocupado} onClick={() => { setAlvo(a); inputUma.current?.click(); }}><Camera className="w-4 h-4" /></Button>}
                          </>) : isAdmin ? (
                            <Button variant="outline" size="sm" className="h-8 px-2.5 border-dashed text-muted-foreground" disabled={!!ocupado} onClick={() => { setAlvo(a); inputUma.current?.click(); }}><Camera className="w-3.5 h-3.5 mr-1" />Enviar foto</Button>
                          ) : <span className="text-xs text-muted-foreground">sem foto</span>}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Dialog open={!!previa} onOpenChange={(o) => { if (!o && previa) { URL.revokeObjectURL(previa.url); setPrevia(null); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Card de {previa?.a.nome}</DialogTitle></DialogHeader>
          {previa && <img src={previa.url} alt={`Card de aniversário de ${previa.a.nome}`} className="w-full rounded-lg border" />}
          {previa && <Button onClick={() => void baixarCard(previa.a)}><ImageDown className="w-4 h-4 mr-1" />Baixar</Button>}
        </DialogContent>
      </Dialog>

      <Dialog open={semDono.length > 0} onOpenChange={(o) => { if (!o) setSemDono([]); }}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl sm:max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader><DialogTitle>De quem são estas fotos?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Não reconheci o nome pelo arquivo. Escolha a pessoa de cada foto e clique em Guardar.</p>
          <div className="space-y-3 overflow-y-auto pr-1 -mr-1">
            {semDono.map((s, i) => {
              const escolhido = lista.find((a) => String(a.id) === s.para);
              return (
                <div key={i} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border p-3">
                  <img src={s.foto} alt={`Foto ${i + 1}`} className="w-24 h-24 rounded-md object-cover border shrink-0 self-center sm:self-auto" />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <p className="text-xs text-muted-foreground break-all">{s.arquivo}</p>
                    <select
                      aria-label="Escolher aniversariante"
                      className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm"
                      value={s.para}
                      onChange={(e) => { const v = e.target.value; setSemDono((l) => l.map((x, j) => (j === i ? { ...x, para: v } : x))); }}
                    >
                      <option value="">Escolher aniversariante…</option>
                      {[false, true].map((jaTem) => {
                        const grupo = lista.filter((a) => temFoto(a.id) === jaTem);
                        return grupo.length ? (
                          <optgroup key={String(jaTem)} label={jaTem ? "Já têm foto (a nova substitui)" : "Ainda sem foto"}>
                            {grupo.map((a) => <option key={a.id} value={String(a.id)}>{doisDigitos(a.dia)}/{doisDigitos(mes)} · {nomeBonitoCard(a.nome)}</option>)}
                          </optgroup>
                        ) : null;
                      })}
                    </select>
                    {escolhido && temFoto(escolhido.id) && <p className="text-xs text-amber-700 dark:text-amber-400">{nomeBonitoCard(escolhido.nome).split(" ")[0]} já tem foto; esta vai substituir.</p>}
                  </div>
                  <Button className="sm:self-center" size="sm" disabled={!s.para} onClick={() => void guardarSemDono(i)}>Guardar</Button>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
