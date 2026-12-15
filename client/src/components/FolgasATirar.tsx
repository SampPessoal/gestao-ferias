// Relação de Folgas › aba "Folgas a tirar": listas (ex.: Novembro Azul) com as pessoas que precisam tirar folga.
// "Sim, já tirou" tira a pessoa da lista e, se marcado, registra a folga na aba "Folgas registradas".
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { contemTexto } from "@/lib/busca";
import { nomeBonito as bonito } from "@/lib/relatorioPonto";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Check, ListChecks, Pencil, Plus, RotateCcw, Trash2, UserPlus, X } from "lucide-react";

type Pessoa = { colaboradorId: number; status: "pendente" | "tirou" | "removido"; nome: string; empresaNome: string | null; setorNome: string | null; data?: string | null; marcadoPor?: string | null; folgaId?: number | null;
  meia?: boolean; periodo?: "manha" | "tarde" | null; horaInicio?: string | null; horaFim?: string | null };
type Lista = { id: string; nome: string; prazo: string | null; obs: string | null; criadoEm: string; criadoPor: string | null; pendentes: number; tiraram: number; total: number; concluida: boolean; pessoas: Pessoa[] };
type Colab = { id: number; nome: string; setorNome?: string | null; empresaNome?: string | null; meia?: boolean };
const HORARIO_PADRAO = { manha: ["08:00", "12:00"], tarde: ["13:00", "18:00"] } as const;

/** Etiqueta "Folga inteira" / "Meia folga"; clicando troca (quando onClick é passado). */
function EtiquetaFolga({ meia, onClick, title }: { meia?: boolean; onClick?: () => void; title?: string }) {
  const cls = meia ? "bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200" : "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200";
  const txt = meia ? "Meia folga" : "Folga inteira";
  return onClick
    ? <button type="button" title={title ?? "Clique para trocar"} onClick={onClick} className={`rounded px-2 py-0.5 text-[11px] font-semibold ${cls} hover:opacity-80`}>{txt}</button>
    : <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{txt}</span>;
}

const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const hojeISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });

/** Campo "digite e vá escolhendo": várias pessoas, cada uma vira uma etiqueta. */
function EscolherPessoas({ ativos, escolhidos, setEscolhidos, jaNaLista }: { ativos: Colab[]; escolhidos: Colab[]; setEscolhidos: (c: Colab[]) => void; jaNaLista?: Set<number> }) {
  const [busca, setBusca] = useState("");
  const [padraoMeia, setPadraoMeia] = useState(false);
  const ids = new Set(escolhidos.map((c) => c.id));
  const sugestoes = busca.trim().length < 1 ? [] : ativos.filter((c) => !ids.has(c.id) && !jaNaLista?.has(c.id) && contemTexto(c.nome, busca)).slice(0, 8);
  const escolher = (c: Colab) => { setEscolhidos([...escolhidos, { ...c, meia: padraoMeia }]); setBusca(""); };
  const inteiras = escolhidos.filter((c) => !c.meia).length;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-xs">
        <span className="text-muted-foreground">Quem eu escolher agora precisa tirar:</span>
        <div className="inline-flex rounded-md border p-0.5">
          <button type="button" onClick={() => setPadraoMeia(false)} className={`rounded px-2 py-1 font-medium ${!padraoMeia ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>Folga inteira</button>
          <button type="button" onClick={() => setPadraoMeia(true)} className={`rounded px-2 py-1 font-medium ${padraoMeia ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>Meia folga</button>
        </div>
      </div>
      <div className="relative">
        <Input placeholder="Digite o nome e escolha (pode escolher vários)…" value={busca} onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && sugestoes[0]) { e.preventDefault(); escolher(sugestoes[0]); } }} autoFocus />
        {sugestoes.length > 0 && (
          <div className="absolute z-50 mt-1 w-full max-h-60 overflow-y-auto rounded-md border bg-popover shadow-md">
            {sugestoes.map((c) => (
              <button key={c.id} type="button" className="block w-full px-3 py-2 text-left hover:bg-muted" onClick={() => escolher(c)}>
                <span className="text-sm font-medium">{bonito(c.nome)}</span>
                <span className="block text-[11px] text-muted-foreground">{[c.setorNome, c.empresaNome].filter(Boolean).join(" · ")}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {escolhidos.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {escolhidos.map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 text-blue-800 dark:bg-blue-900/30 dark:text-blue-200 dark:border-blue-800 pl-2.5 pr-1 py-0.5 text-xs">
              {bonito(c.nome)}
              <button type="button" title="Clique para trocar entre folga inteira e meia folga" onClick={() => setEscolhidos(escolhidos.map((x) => (x.id === c.id ? { ...x, meia: !x.meia } : x)))}
                className={`ml-1 rounded px-1.5 text-[10px] font-semibold ${c.meia ? "bg-violet-200 text-violet-900" : "bg-sky-200 text-sky-900"}`}>{c.meia ? "meia" : "inteira"}</button>
              <button type="button" title="Tirar" className="rounded-full p-0.5 hover:bg-blue-100 dark:hover:bg-blue-800" onClick={() => setEscolhidos(escolhidos.filter((x) => x.id !== c.id))}><X className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{escolhidos.length} pessoa{escolhidos.length !== 1 ? "s" : ""} escolhida{escolhidos.length !== 1 ? "s" : ""}{escolhidos.length ? ` · ${inteiras} folga${inteiras !== 1 ? "s" : ""} inteira${inteiras !== 1 ? "s" : ""} · ${escolhidos.length - inteiras} meia${escolhidos.length - inteiras !== 1 ? "s" : ""} folga${escolhidos.length - inteiras !== 1 ? "s" : ""}` : ""}. Clique em "inteira"/"meia" na etiqueta para trocar.</p>
    </div>
  );
}

type FormLista = { id?: string; nome: string; prazo: string; obs: string; pessoas: Colab[] };

export function FolgasATirar({ novaLista, setNovaLista }: { novaLista: boolean; setNovaLista: (v: boolean) => void }) {
  const utils = trpc.useUtils();
  const listasQ = trpc.folgasListas.list.useQuery(undefined, { retry: false });
  const { data: ativosRaw = [] } = trpc.colaboradores.listAtivos.useQuery(undefined);
  const ativos = ativosRaw as Colab[];
  const listas = (listasQ.data ?? []) as Lista[];
  const abertas = listas.filter((l) => !l.concluida);
  const concluidas = listas.filter((l) => l.concluida && l.total > 0);

  const [form, setForm] = useState<FormLista | null>(null);
  const [adicionar, setAdicionar] = useState<{ lista: Lista; pessoas: Colab[] } | null>(null);
  const [tirou, setTirou] = useState<{ lista: Lista; p: Pessoa; data: string; registrar: boolean; meia: boolean; periodo: "manha" | "tarde"; horaInicio: string; horaFim: string } | null>(null);
  const [verTiraram, setVerTiraram] = useState<Lista | null>(null);
  const [excluir, setExcluir] = useState<Lista | null>(null);
  const [mostrarConcluidas, setMostrarConcluidas] = useState(false);

  const aberto = novaLista || form !== null;
  const f: FormLista = form ?? { nome: "", prazo: "", obs: "", pessoas: [] };
  const fechar = () => { setForm(null); setNovaLista(false); };
  const ok = (msg: string) => () => { toast.success(msg); utils.folgasListas.list.invalidate(); utils.folgas.list.invalidate(); };
  const erro = (e: { message: string }) => toast.error(e.message);
  const criarM = trpc.folgasListas.criar.useMutation({ onSuccess: () => { ok("Lista lançada")(); fechar(); }, onError: erro });
  const editarM = trpc.folgasListas.editar.useMutation({ onSuccess: () => { ok("Lista atualizada")(); fechar(); }, onError: erro });
  const adicionarM = trpc.folgasListas.adicionar.useMutation({ onSuccess: () => { ok("Pessoas adicionadas")(); setAdicionar(null); }, onError: erro });
  const tirouM = trpc.folgasListas.tirou.useMutation({ onSuccess: () => { ok("Pronto! Saiu da lista")(); setTirou(null); }, onError: erro });
  const desfazerM = trpc.folgasListas.desfazer.useMutation({ onSuccess: ok("Voltou para a lista"), onError: erro });
  const removerM = trpc.folgasListas.remover.useMutation({ onSuccess: ok("Tirado da lista"), onError: erro });
  const trocarM = trpc.folgasListas.trocarTipo.useMutation({ onSuccess: ok("Tipo de folga trocado"), onError: erro });
  const excluirM = trpc.folgasListas.excluir.useMutation({ onSuccess: () => { ok("Lista excluída")(); setExcluir(null); }, onError: erro });

  const salvar = () => {
    if (!f.nome.trim()) return toast.error("Dê um nome à lista");
    if (f.id) return editarM.mutate({ id: f.id, nome: f.nome, prazo: f.prazo || null, obs: f.obs || null });
    if (!f.pessoas.length) return toast.error("Escolha pelo menos um colaborador");
    criarM.mutate({ nome: f.nome, prazo: f.prazo || null, obs: f.obs || null, colaboradorIds: f.pessoas.map((c) => c.id), meias: f.pessoas.filter((c) => c.meia).map((c) => c.id) });
  };
  const totPend = abertas.reduce((a, l) => a + l.pendentes, 0);
  const totTiraram = listas.reduce((a, l) => a + l.tiraram, 0);
  const totMeias = abertas.reduce((a, l) => a + l.pessoas.filter((p) => p.status === "pendente" && p.meia).length, 0);
  const vencida = (l: Lista) => !!l.prazo && l.prazo < hojeISO();

  const Cartao = ({ l }: { l: Lista }) => {
    const pend = l.pessoas.filter((p) => p.status === "pendente");
    const pct = l.total ? Math.round((l.tiraram / l.total) * 100) : 0;
    return (
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b flex flex-wrap items-center gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold">{l.nome}</h3>
              {l.concluida && <span className="rounded px-2 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800">CONCLUÍDA</span>}
              {!l.concluida && vencida(l) && <span className="rounded px-2 py-0.5 text-[10px] font-bold bg-red-100 text-red-700">PRAZO VENCIDO</span>}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Criada em {br(l.criadoEm.slice(0, 10))}{l.criadoPor ? ` por ${l.criadoPor}` : ""}{l.prazo ? ` · tirar até ${br(l.prazo)}` : ""}{l.obs ? ` · ${l.obs}` : ""}
            </p>
          </div>
          <div className="ml-auto min-w-[190px] text-right">
            <p className="text-sm text-muted-foreground">{l.tiraram} de {l.total} já tiraram</p>
            {pend.length > 0 && <p className="text-[11px] text-muted-foreground">faltam {pend.filter((p) => !p.meia).length} inteira(s) · {pend.filter((p) => p.meia).length} meia(s)</p>}
            <div className="h-2 rounded bg-muted mt-1.5 overflow-hidden"><div className="h-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} /></div>
          </div>
        </div>
        {pend.length > 0 ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead className="pl-5 text-xs font-bold uppercase tracking-wide">Colaborador</TableHead>
                <TableHead className="text-xs font-bold uppercase tracking-wide">Empresa</TableHead>
                <TableHead className="text-xs font-bold uppercase tracking-wide">Setor</TableHead>
                <TableHead className="text-xs font-bold uppercase tracking-wide">Folga</TableHead>
                <TableHead className="text-right pr-5 text-xs font-bold uppercase tracking-wide">Já tirou?</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {pend.map((p) => (
                  <TableRow key={p.colaboradorId} data-ficha={`/colaboradores/${p.colaboradorId}`} title="Clique 2 vezes para abrir a ficha">
                    <TableCell className="pl-5 font-medium">{p.nome}</TableCell>
                    <TableCell className="text-muted-foreground">{p.empresaNome ?? "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{p.setorNome ?? "—"}</TableCell>
                    <TableCell><EtiquetaFolga meia={p.meia} title="Clique para trocar entre folga inteira e meia folga" onClick={() => trocarM.mutate({ id: l.id, colaboradorId: p.colaboradorId, meia: !p.meia })} /></TableCell>
                    <TableCell className="text-right pr-5 whitespace-nowrap">
                      <Button size="sm" className="h-7 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => setTirou({ lista: l, p, data: hojeISO(), registrar: true, meia: !!p.meia, periodo: "tarde", horaInicio: HORARIO_PADRAO.tarde[0], horaFim: HORARIO_PADRAO.tarde[1] })}><Check className="w-3.5 h-3.5" />Sim, já tirou</Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7 ml-1 text-muted-foreground" title="Tirar da lista (entrou por engano)"
                        disabled={removerM.isPending} onClick={() => removerM.mutate({ id: l.id, colaboradorId: p.colaboradorId })}><X className="w-4 h-4" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : <CardContent className="py-5 text-sm text-muted-foreground text-center">Todos já tiraram a folga. 🎉</CardContent>}
        <div className="px-5 py-2.5 border-t flex flex-wrap gap-1 text-sm">
          <Button variant="ghost" size="sm" className="gap-1.5 text-blue-600" onClick={() => setAdicionar({ lista: l, pessoas: [] })}><UserPlus className="w-4 h-4" />Adicionar pessoas</Button>
          <Button variant="ghost" size="sm" className="gap-1.5 text-blue-600" disabled={!l.tiraram} onClick={() => setVerTiraram(l)}><ListChecks className="w-4 h-4" />Ver quem já tirou ({l.tiraram})</Button>
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setForm({ id: l.id, nome: l.nome, prazo: l.prazo ?? "", obs: l.obs ?? "", pessoas: [] })}><Pencil className="w-4 h-4" />Editar lista</Button>
          <Button variant="ghost" size="sm" className="gap-1.5 text-red-600 ml-auto" onClick={() => setExcluir(l)}><Trash2 className="w-4 h-4" />Excluir lista</Button>
        </div>
      </Card>
    );
  };
  const listaVer = verTiraram ? listas.find((l) => l.id === verTiraram.id) ?? verTiraram : null;
  const jaNaLista = useMemo(() => new Set(adicionar?.lista.pessoas.filter((p) => p.status !== "removido").map((p) => p.colaboradorId) ?? []), [adicionar]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Listas abertas</p><p className="text-2xl font-bold mt-1">{abertas.length}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Pessoas que ainda precisam tirar</p><p className="text-2xl font-bold mt-1 text-red-600">{totPend}</p>{totPend > 0 && <p className="text-[11px] text-muted-foreground mt-0.5">{totMeias ? `${totPend - totMeias} folga(s) inteira(s) · ${totMeias} meia(s) folga(s)` : "todas folgas inteiras"}</p>}</CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Já tiraram</p><p className="text-2xl font-bold mt-1 text-emerald-600">{totTiraram}</p></CardContent></Card>
      </div>

      {listasQ.isLoading ? <Skeleton className="h-48 w-full" /> : listasQ.error ? (
        <Card><CardContent className="py-8 text-center text-sm text-red-700">{listasQ.error.message}</CardContent></Card>
      ) : abertas.length === 0 ? (
        <Card><CardContent className="py-10 text-center space-y-3">
          <p className="text-muted-foreground">Nenhuma lista aberta. Crie uma lista (ex.: Novembro Azul) e escolha quem precisa tirar folga.</p>
          <Button className="gap-2" onClick={() => setNovaLista(true)}><Plus className="w-4 h-4" />Nova lista de folgas</Button>
        </CardContent></Card>
      ) : abertas.map((l) => <Cartao key={l.id} l={l} />)}

      {concluidas.length > 0 && (
        <div className="space-y-3">
          <Button variant="outline" size="sm" onClick={() => setMostrarConcluidas(!mostrarConcluidas)}>{mostrarConcluidas ? "Esconder" : "Ver"} listas concluídas ({concluidas.length})</Button>
          {mostrarConcluidas && concluidas.map((l) => <Cartao key={l.id} l={l} />)}
        </div>
      )}

      {/* Nova lista / editar */}
      <Dialog open={aberto} onOpenChange={(o) => { if (!o) fechar(); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{f.id ? "Editar lista" : "Nova lista de folgas"}</DialogTitle>
            <DialogDescription>Quem precisa tirar folga por um motivo (campanha, compensação, prêmio…)</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1"><Label>Nome da lista</Label><Input placeholder="Ex.: Novembro Azul" maxLength={100} value={f.nome} onChange={(e) => setForm({ ...f, nome: e.target.value })} autoFocus={!!f.id} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><Label>Tirar até (opcional)</Label><Input type="date" value={f.prazo} onChange={(e) => setForm({ ...f, prazo: e.target.value })} /></div>
              <div className="space-y-1"><Label>Observação (opcional)</Label><Input placeholder="Ex.: 1 dia por pessoa" maxLength={500} value={f.obs} onChange={(e) => setForm({ ...f, obs: e.target.value })} /></div>
            </div>
            {!f.id && (
              <div className="space-y-1"><Label>Colaboradores</Label>
                <EscolherPessoas ativos={ativos} escolhidos={f.pessoas} setEscolhidos={(p) => setForm({ ...f, pessoas: p })} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={fechar}>Cancelar</Button>
            <Button onClick={salvar} disabled={criarM.isPending || editarM.isPending}>{f.id ? "Salvar" : "Lançar lista"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Adicionar pessoas */}
      <Dialog open={adicionar !== null} onOpenChange={(o) => { if (!o) setAdicionar(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Adicionar pessoas</DialogTitle><DialogDescription>Lista: {adicionar?.lista.nome}</DialogDescription></DialogHeader>
          {adicionar && <EscolherPessoas ativos={ativos} escolhidos={adicionar.pessoas} setEscolhidos={(p) => setAdicionar({ ...adicionar, pessoas: p })} jaNaLista={jaNaLista} />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdicionar(null)}>Cancelar</Button>
            <Button disabled={!adicionar?.pessoas.length || adicionarM.isPending} onClick={() => adicionar && adicionarM.mutate({ id: adicionar.lista.id, colaboradorIds: adicionar.pessoas.map((c) => c.id), meias: adicionar.pessoas.filter((c) => c.meia).map((c) => c.id) })}>Adicionar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Sim, já tirou */}
      <Dialog open={tirou !== null} onOpenChange={(o) => { if (!o) setTirou(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{tirou ? `${bonito(tirou.p.nome)} já tirou a folga?` : ""}</DialogTitle><DialogDescription>Lista: {tirou?.lista.nome}</DialogDescription></DialogHeader>
          {tirou && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Folga</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant={!tirou.meia ? "default" : "outline"} onClick={() => setTirou({ ...tirou, meia: false })}>Folga inteira</Button>
                  <Button type="button" variant={tirou.meia ? "default" : "outline"} onClick={() => setTirou({ ...tirou, meia: true })}>Meia folga</Button>
                </div>
              </div>
              <div className="space-y-1"><Label>Dia da folga</Label><Input type="date" value={tirou.data} onChange={(e) => setTirou({ ...tirou, data: e.target.value })} /></div>
              {tirou.meia && (<>
                <div className="space-y-1">
                  <Label>Folgou em qual período?</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["manha", "tarde"] as const).map((p) => (
                      <Button key={p} type="button" variant={tirou.periodo === p ? "default" : "outline"}
                        onClick={() => setTirou({ ...tirou, periodo: p, horaInicio: HORARIO_PADRAO[p][0], horaFim: HORARIO_PADRAO[p][1] })}>{p === "manha" ? "Manhã" : "Tarde"}</Button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1"><Label>Folga das</Label><Input type="time" value={tirou.horaInicio} onChange={(e) => setTirou({ ...tirou, horaInicio: e.target.value })} /></div>
                  <div className="space-y-1"><Label>até</Label><Input type="time" value={tirou.horaFim} onChange={(e) => setTirou({ ...tirou, horaFim: e.target.value })} /></div>
                </div>
              </>)}
              <label className="flex items-start gap-2 text-sm cursor-pointer">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-blue-600" checked={tirou.registrar} onChange={(e) => setTirou({ ...tirou, registrar: e.target.checked })} />
                <span>Registrar também na aba <strong>Folgas registradas</strong> (tipo "{tirou.lista.nome}")</span>
              </label>
              <p className="text-xs text-muted-foreground">Ao confirmar, a pessoa sai da lista de quem precisa tirar.</p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setTirou(null)}>Não</Button>
            <Button className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white" disabled={!tirou?.data || tirouM.isPending}
              onClick={() => {
                if (!tirou) return;
                if (tirou.meia && tirou.horaInicio && tirou.horaFim && tirou.horaFim <= tirou.horaInicio) { toast.error("O horário final deve ser depois do inicial"); return; }
                tirouM.mutate({ id: tirou.lista.id, colaboradorId: tirou.p.colaboradorId, data: tirou.data, registrar: tirou.registrar,
                  meia: tirou.meia ? { periodo: tirou.periodo, inicio: tirou.horaInicio || null, fim: tirou.horaFim || null } : null });
              }}><Check className="w-4 h-4" />Sim, já tirou</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quem já tirou */}
      <Dialog open={listaVer !== null} onOpenChange={(o) => { if (!o) setVerTiraram(null); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>Quem já tirou — {listaVer?.nome}</DialogTitle></DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto divide-y">
            {listaVer?.pessoas.filter((p) => p.status === "tirou").map((p) => (
              <div key={p.colaboradorId} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{p.nome}</p>
                  <p className="text-xs text-muted-foreground">{p.periodo ? `Meia folga (${p.periodo === "manha" ? "manhã" : "tarde"}${p.horaInicio && p.horaFim ? ` ${p.horaInicio}–${p.horaFim}` : ""})` : "Folga inteira"} em {p.data ? br(p.data) : "—"}{p.marcadoPor ? ` · marcado por ${p.marcadoPor}` : ""}{p.folgaId ? " · registrada em Folgas registradas" : ""}</p>
                </div>
                <Button variant="ghost" size="sm" className="gap-1 text-muted-foreground" title={p.folgaId ? "Volta para a lista e apaga a folga registrada junto" : "Volta para a lista"}
                  disabled={desfazerM.isPending} onClick={() => desfazerM.mutate({ id: listaVer.id, colaboradorId: p.colaboradorId })}><RotateCcw className="w-3.5 h-3.5" />Desfazer</Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={excluir !== null} onOpenChange={(o) => { if (!o) setExcluir(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir a lista "{excluir?.nome}"?</AlertDialogTitle>
            <AlertDialogDescription>A lista some da tela. As folgas que já foram registradas continuam na aba Folgas registradas. Essa ação não pode ser desfeita.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700" disabled={excluirM.isPending} onClick={() => excluir && excluirM.mutate({ id: excluir.id })}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Quantas pessoas ainda precisam tirar folga (número vermelho na aba). */
export function useFolgasPendentes() {
  const q = trpc.folgasListas.list.useQuery(undefined, { retry: false, staleTime: 30_000 });
  return ((q.data ?? []) as Lista[]).filter((l) => !l.concluida).reduce((a, l) => a + l.pendentes, 0);
}
