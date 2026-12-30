import { useState } from "react";
import { divisaoSeguro } from "@/lib/seguroVida";
import { trpc } from "@/lib/trpc";
import { Copiavel } from "@/components/Copiavel";
import { PrivacyValue } from "@/components/PrivacyValue";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { ShieldCheck, ShieldOff, Search, Edit2, X, Trash2, Plus } from "lucide-react";
import { useTableSort } from "@/hooks/useTableSort";
import { SortableHeader } from "@/components/SortableHeader";
import { NomeColaborador } from "@/components/NomeColaborador";
import { toast } from "sonner";
import { formatDate, toDateStr } from "@/lib/ferias";

import { InputMoeda } from "@/components/InputMoeda";
import { lerReais, formatarReais } from "@/lib/mascaras";
import { Pencil } from "lucide-react";
export default function RelacaoSeguroVida() {
  const utils = trpc.useUtils();
  const [busca, setBusca] = useState("");
  const [buscaDebounced, setBuscaDebounced] = useState("");
  const [empresaId, setEmpresaId] = useState<number | undefined>();
  const [setorId, setSetorId] = useState<number | undefined>();
  const [seguro, setSeguro] = useState<"com" | "sem" | "todos">("todos");

  // Debounce busca
  const [debounceTimer, setDebounceTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  function handleBusca(v: string) {
    setBusca(v);
    if (debounceTimer) clearTimeout(debounceTimer);
    setDebounceTimer(setTimeout(() => setBuscaDebounced(v), 300));
  }

  const { data: empresas } = trpc.empresas.list.useQuery();
  const { data: setores } = trpc.setores.list.useQuery(empresaId ? { empresaId } : undefined);
  const { data, isLoading } = trpc.seguroVida.list.useQuery({
    busca: buscaDebounced || undefined,
    empresaId,
    setorId,
    seguro,
  });

  // Modal de edição
  const { sort: sortSeg, toggle: toggleSortSeg, sortData: sortSegData } = useTableSort<"nome" | "cpf" | "dataNascimento" | "empresaNome" | "setorNome" | "valorSeguroVida">("nome", "asc");
  const [editItem, setEditItem] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({ temSeguroVida: false, valorSeguroVida: "" });

  // Confirmação de remoção
  const [removeItem, setRemoveItem] = useState<any | null>(null);

  const updateMutation = trpc.seguroVida.update.useMutation({
    onSuccess: () => {
      toast.success("Seguro de vida atualizado!");
      utils.seguroVida.list.invalidate();
      setEditItem(null);
    },
    onError: () => toast.error("Erro ao atualizar."),
  });

  const removeMutation = trpc.seguroVida.remove.useMutation({
    onSuccess: () => {
      toast.success("Seguro de vida removido!");
      utils.seguroVida.list.invalidate();
      setRemoveItem(null);
    },
    onError: () => toast.error("Erro ao remover."),
  });

  function openEdit(item: any) {
    setEditItem(item);
    setEditForm({
      temSeguroVida: item.temSeguroVida ?? false,
      valorSeguroVida: item.valorSeguroVida ?? "",
    });
  }

  function saveEdit() {
    if (!editItem) return;
    updateMutation.mutate({
      id: editItem.id,
      temSeguroVida: editForm.temSeguroVida,
      valorSeguroVida: editForm.temSeguroVida ? (editForm.valorSeguroVida || null) : null,
    });
  }

  function confirmRemove() {
    if (!removeItem) return;
    removeMutation.mutate({ id: removeItem.id });
  }

  const totalComSeguro = data?.filter((r) => r.temSeguroVida).length ?? 0;
  const totalSemSeguro = (data?.length ?? 0) - totalComSeguro;
  const totalMensalSeguro = data?.filter((r) => r.temSeguroVida && r.valorSeguroVida)
    .reduce((acc, r) => acc + (lerReais(r.valorSeguroVida) ?? 0), 0) ?? 0;
  const fmtMoedaSV = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  // Modal de novo seguro
  const [novoModal, setNovoModal] = useState(false);
  const [novoForm, setNovoForm] = useState({ colaboradorId: "", temSeguroVida: true, valorSeguroVida: "" });
  const [novoColabBusca, setNovoColabBusca] = useState("");
  const [novoColabSelecionado, setNovoColabSelecionado] = useState<{ empresaNome?: string | null; valorSeguroVidaEmpresa?: string | null } | null>(null);
  const { data: colaboradoresBuscaData } = trpc.colaboradores.list.useQuery(
    { busca: novoColabBusca || undefined, status: "ativo" },
    { enabled: novoColabBusca.length >= 2 }
  );
  const colaboradoresBusca = colaboradoresBuscaData?.data;

  function saveNovo() {
    if (!novoForm.colaboradorId) return;
    updateMutation.mutate({
      id: Number(novoForm.colaboradorId),
      temSeguroVida: novoForm.temSeguroVida,
      valorSeguroVida: novoForm.temSeguroVida ? (novoForm.valorSeguroVida || null) : null,
    }, {
      onSuccess: () => {
        toast.success("Seguro de vida cadastrado!");
        utils.seguroVida.list.invalidate();
        setNovoModal(false);
        setNovoForm({ colaboradorId: "", temSeguroVida: true, valorSeguroVida: "" });
        setNovoColabBusca("");
        setNovoColabSelecionado(null);
      },
    });
  }

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Header Banner */}
      <div className="relative rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, #0f172a 0%, #0d1f3c 60%, #0f172a 100%)" }}>
        <div className="absolute inset-0 opacity-10" style={{ backgroundImage: "radial-gradient(circle at 20% 50%, #3b82f6 0%, transparent 50%), radial-gradient(circle at 80% 20%, #6366f1 0%, transparent 40%)" }} />
        <div className="relative px-7 py-6 flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0" style={{ background: "rgba(59,130,246,0.15)", border: "1px solid rgba(59,130,246,0.3)" }}>
            <ShieldCheck className="w-7 h-7" style={{ color: "#60a5fa" }} />
          </div>
          <div className="flex-1">
            <h1 className="text-2xl font-black text-white" style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.5px" }}>Relação de Seguro de Vida</h1>
            <p className="text-sm mt-0.5" style={{ color: "rgba(255,255,255,0.55)" }}>Gerencie o seguro de vida dos colaboradores ativos</p>
          </div>
          <Button
            onClick={() => setNovoModal(true)}
            className="shrink-0 font-semibold gap-2"
            style={{ background: "rgba(255,255,255,0.15)", color: "#fff", border: "1px solid rgba(255,255,255,0.25)" }}
          >
            <Plus className="w-4 h-4" /> Novo Seguro de Vida
          </Button>
        </div>
      </div>

      {/* Cards de resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {[
          { icon: ShieldCheck, label: "Total de Colaboradores", value: data?.length ?? "—", color: "#3b82f6", bg: "#eff6ff", border: "#bfdbfe", isMonetary: false },
          { icon: ShieldCheck, label: "Com Seguro de Vida", value: totalComSeguro, color: "#3b82f6", bg: "#eff6ff", border: "#bfdbfe", isMonetary: false },
          { icon: ShieldOff, label: "Sem Seguro de Vida", value: totalSemSeguro, color: "#64748b", bg: "#f8fafc", border: "#e2e8f0", isMonetary: false },
          { icon: ShieldCheck, label: "Total Mensal (Folha)", value: fmtMoedaSV(totalMensalSeguro), color: "#059669", bg: "#ecfdf5", border: "#a7f3d0", isMonetary: true },
        ].map((item, i) => (
          <div key={i} className="rounded-2xl bg-card border border-border/60 p-5" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
            <div className="flex items-start justify-between mb-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: item.bg, border: `1px solid ${item.border}` }}>
                <item.icon className="w-5 h-5" style={{ color: item.color }} />
              </div>
            </div>
            {item.isMonetary
              ? <p className="text-xl font-black text-foreground leading-tight" style={{ fontFamily: "var(--font-display)" }}><PrivacyValue value={String(item.value)} iconSize={14} /></p>
              : <p className="text-3xl font-black text-foreground" style={{ fontFamily: "var(--font-display)" }}>{item.value}</p>
            }
            <p className="text-xs font-medium text-muted-foreground mt-1">{item.label}</p>
          </div>
        ))}
      </div>

      {/* Valores por empresa */}
      <ValoresPorEmpresa />

      {/* Filtros */}
      <Card>
        <CardContent className="pt-5 pb-4">
          <div className="flex flex-wrap gap-3 items-end">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Buscar colaborador..."
                value={busca}
                onChange={e => handleBusca(e.target.value)}
              />
            </div>
            <Select
              value={empresaId ? String(empresaId) : "all"}
              onValueChange={v => { setEmpresaId(v === "all" ? undefined : Number(v)); setSetorId(undefined); }}
            >
              <SelectTrigger className="w-52">
                <SelectValue placeholder="Empresa" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as empresas</SelectItem>
                {empresas?.map(e => <SelectItem key={e.id} value={String(e.id)}>{e.nome}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select
              value={setorId ? String(setorId) : "all"}
              onValueChange={v => setSetorId(v === "all" ? undefined : Number(v))}
              disabled={!empresaId}
            >
              <SelectTrigger className="w-52">
                <SelectValue placeholder="Setor" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os setores</SelectItem>
                {setores?.map(s => <SelectItem key={s.id} value={String(s.id)}>{s.nome}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select
              value={seguro}
              onValueChange={v => setSeguro(v as "com" | "sem" | "todos")}
            >
              <SelectTrigger className="w-52">
                <SelectValue placeholder="Seguro de Vida" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="com">Com Seguro de Vida</SelectItem>
                <SelectItem value="sem">Sem Seguro de Vida</SelectItem>
              </SelectContent>
            </Select>
            {(busca || empresaId || setorId || seguro !== "todos") && (
              <Button variant="ghost" size="sm" onClick={() => { setBusca(""); setBuscaDebounced(""); setEmpresaId(undefined); setSetorId(undefined); setSeguro("todos"); }}>
                <X className="w-4 h-4 mr-1" /> Limpar
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Tabela */}
      <div className="rounded-2xl border border-border/60 bg-card overflow-hidden" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
        <div className="px-5 py-4 border-b border-border/60">
          <span className="text-sm font-bold text-foreground">Colaboradores {data ? `(${data.length})` : ""}</span>
        </div>
        {isLoading ? (
          <div className="p-6 space-y-3">
            {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : !data || data.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-14 h-14 rounded-2xl bg-muted/50 flex items-center justify-center mx-auto mb-4">
              <ShieldOff className="w-7 h-7 text-muted-foreground/30" />
            </div>
            <p className="text-base font-bold text-foreground">Nenhum colaborador encontrado.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: "oklch(0.97 0.005 245)" }}>
                  <SortableHeader col="nome" label="Nome" sort={sortSeg} onToggle={toggleSortSeg} />
                  <SortableHeader col="cpf" label="CPF" sort={sortSeg} onToggle={toggleSortSeg} />
                  <SortableHeader col="dataNascimento" label="Nascimento" sort={sortSeg} onToggle={toggleSortSeg} />
                  <SortableHeader col="empresaNome" label="Empresa" sort={sortSeg} onToggle={toggleSortSeg} />
                  <SortableHeader col="setorNome" label="Setor" sort={sortSeg} onToggle={toggleSortSeg} />
                  <th className="text-center px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Seguro de Vida</th>
                  <SortableHeader col="valorSeguroVida" label="Valor do seguro" sort={sortSeg} onToggle={toggleSortSeg} align="right" />
                  <th className="text-right px-4 py-3 text-xs font-bold uppercase tracking-wide" style={{ color: "oklch(0.40 0.10 250)" }}>Empresa paga</th>
                  <th className="text-right px-4 py-3 text-xs font-bold uppercase tracking-wide" style={{ color: "oklch(0.45 0.10 30)" }}>Colaborador paga</th>
                  <th className="text-center px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Ações</th>
                </tr>
              </thead>
              <tbody>
                {sortSegData(data).map((row, idx) => (
                  <tr key={row.id} data-ficha={`/colaboradores/${row.id}`} title="Clique 2 vezes para abrir a ficha" className={`border-b border-border/40 last:border-0 hover:bg-muted/20 transition-colors ${idx % 2 !== 0 ? "bg-muted/10" : ""}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0" style={{ background: "linear-gradient(135deg, #3b82f6, #0f172a)" }}>
                          {row.nome[0].toUpperCase()}
                        </div>
                        <Copiavel texto={row.nome} rotulo="Nome"><NomeColaborador nome={row.nome} className="font-semibold" maxChars={26} /></Copiavel>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground font-mono text-xs"><Copiavel texto={row.cpf} rotulo="CPF">{row.cpf || "—"}</Copiavel></td>
                    <td className="px-4 py-3 text-muted-foreground"><Copiavel texto={formatDate(toDateStr(row.dataNascimento as any))} rotulo="Data de nascimento">{formatDate(toDateStr(row.dataNascimento as any)) || "—"}</Copiavel></td>
                    <td className="px-4 py-3 text-muted-foreground">{row.empresaNome || "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.setorNome || "—"}</td>
                    <td className="px-4 py-3 text-center">
                      {row.temSeguroVida ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-100">
                          <ShieldCheck className="w-3.5 h-3.5" /> Sim
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-50 text-slate-500 border border-slate-100">
                          <ShieldOff className="w-3.5 h-3.5" /> Não
                        </span>
                      )}
                    </td>
                    {(() => {
                      const dv = row.temSeguroVida ? divisaoSeguro(lerReais(row.valorSeguroVida)) : null;
                      return (<>
                        <td className="px-4 py-3 text-right font-mono font-semibold">
                          {dv ? <span className="text-foreground">{`R$ ${formatarReais(dv.valor)}`}</span> : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold" style={{ color: "oklch(0.35 0.10 250)" }}>
                          {dv ? `R$ ${formatarReais(dv.empresa)}` : <span className="text-muted-foreground">—</span>}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold" style={{ color: "oklch(0.40 0.14 30)" }}>
                          {dv ? `R$ ${formatarReais(dv.colaborador)}` : <span className="text-muted-foreground">—</span>}
                        </td>
                      </>);
                    })()}
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1">
                        <Button size="icon" variant="ghost" className="w-8 h-8 hover:bg-blue-50 hover:text-blue-600" title="Editar" onClick={() => openEdit(row)}>
                          <Edit2 className="w-4 h-4" />
                        </Button>
                        {row.temSeguroVida && (
                          <Button size="icon" variant="ghost" className="w-8 h-8 hover:bg-red-50 hover:text-red-600" title="Remover seguro de vida" onClick={() => setRemoveItem(row)}>
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de edição */}
      <Dialog open={!!editItem} onOpenChange={open => { if (!open) setEditItem(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-primary" />
              Seguro de Vida
            </DialogTitle>
          </DialogHeader>
          {editItem && (
            <div className="space-y-5 py-2">
              <div>
                <p className="font-semibold text-foreground">{editItem.nome}</p>
                <p className="text-sm text-muted-foreground">{editItem.cpf || "CPF não informado"}</p>
              </div>

              <div className="flex items-center justify-between gap-4 p-3 rounded-lg border bg-muted/30">
                <div>
                  <Label className="text-sm font-medium">Possui seguro de vida?</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">Ativar ou desativar o seguro</p>
                </div>
                <Switch
                  checked={editForm.temSeguroVida}
                  onCheckedChange={v => setEditForm({ ...editForm, temSeguroVida: v, valorSeguroVida: v ? editForm.valorSeguroVida : "" })}
                />
              </div>

              {editForm.temSeguroVida && (
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground uppercase tracking-wide">Valor descontado na folha (R$)</Label>
                  <InputMoeda formato="virgula" onValorChange={v => setEditForm({ ...editForm, valorSeguroVida: v })}
                    value={editForm.valorSeguroVida}
                    placeholder="Ex: 11,90"
                  />
                  <p className="text-xs text-muted-foreground">Digite o valor exato que é descontado mensalmente.</p>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditItem(null)}>Cancelar</Button>
            <Button onClick={saveEdit} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de novo seguro */}
      <Dialog open={novoModal} onOpenChange={open => { if (!open) { setNovoModal(false); setNovoForm({ colaboradorId: "", temSeguroVida: true, valorSeguroVida: "" }); setNovoColabBusca(""); setNovoColabSelecionado(null); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-blue-600" />
              Novo Seguro de Vida
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground uppercase tracking-wide">Buscar Colaborador</Label>
              <Input
                placeholder="Digite o nome do colaborador..."
                value={novoColabBusca}
                onChange={e => { setNovoColabBusca(e.target.value); setNovoForm(f => ({ ...f, colaboradorId: "" })); setNovoColabSelecionado(null); }}
              />
              {novoColabBusca.length >= 2 && colaboradoresBusca && colaboradoresBusca.length > 0 && !novoForm.colaboradorId && (
                <div className="border rounded-lg overflow-hidden mt-1 max-h-48 overflow-y-auto">
                  {colaboradoresBusca.map((c: any) => (
                    <button
                      key={c.id}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-muted/50 transition-colors border-b last:border-0"
                      onClick={() => {
                        const valorEmpresa = c.valorSeguroVidaEmpresa ?? "";
                        setNovoForm(f => ({ ...f, colaboradorId: String(c.id), valorSeguroVida: valorEmpresa }));
                        setNovoColabBusca(c.nome);
                        setNovoColabSelecionado({ empresaNome: c.empresaNome, valorSeguroVidaEmpresa: c.valorSeguroVidaEmpresa });
                      }}
                    >
                      <span className="font-medium">{c.nome}</span>
                      <span className="text-muted-foreground ml-2 text-xs">{c.empresaNome || ""}</span>
                    </button>
                  ))}
                </div>
              )}
              {novoForm.colaboradorId && novoColabSelecionado && (
                <div className="mt-2 p-3 rounded-lg border border-blue-100 bg-blue-50/60 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground font-medium">Empresa</span>
                    <span className="text-xs font-bold text-foreground">{novoColabSelecionado.empresaNome || "—"}</span>
                  </div>
                  {novoColabSelecionado.valorSeguroVidaEmpresa && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground font-medium">Valor cobrado pela empresa</span>
                      <span className="text-xs font-bold text-blue-700">R$ {novoColabSelecionado.valorSeguroVidaEmpresa}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 p-3 rounded-lg border bg-muted/30">
              <div>
                <Label className="text-sm font-medium">Possui seguro de vida?</Label>
                <p className="text-xs text-muted-foreground mt-0.5">Ativar ou desativar o seguro</p>
              </div>
              <Switch
                checked={novoForm.temSeguroVida}
                onCheckedChange={v => setNovoForm(f => ({ ...f, temSeguroVida: v, valorSeguroVida: v ? f.valorSeguroVida : "" }))}
              />
            </div>

            {novoForm.temSeguroVida && (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground uppercase tracking-wide">Valor descontado na folha (R$)</Label>
                <InputMoeda formato="virgula" onValorChange={v => setNovoForm(f => ({ ...f, valorSeguroVida: v }))}
                  value={novoForm.valorSeguroVida}
                  placeholder="Ex: 11,90"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setNovoModal(false); setNovoForm({ colaboradorId: "", temSeguroVida: true, valorSeguroVida: "" }); setNovoColabBusca(""); }}>Cancelar</Button>
            <Button onClick={saveNovo} disabled={!novoForm.colaboradorId || updateMutation.isPending}>
              {updateMutation.isPending ? "Salvando..." : "Cadastrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmação de remoção */}
      <AlertDialog open={!!removeItem} onOpenChange={open => { if (!open) setRemoveItem(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover seguro de vida?</AlertDialogTitle>
            <AlertDialogDescription>
              Isso vai remover o seguro de vida de <strong>{removeItem?.nome}</strong>, zerando o valor e marcando como "Sem seguro". Esta ação pode ser desfeita editando o colaborador novamente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmRemove}
              disabled={removeMutation.isPending}
            >
              {removeMutation.isPending ? "Removendo..." : "Remover"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─── Valores do seguro por empresa ───────────────────────────────────────────

const COR_EMPRESA: Record<string, { cor: string; clara: string }> = {
  SOLAR: { cor: "#7c3aed", clara: "#efe9fd" },
  FREIRE: { cor: "#1f2937", clara: "#eceef2" },
  JOANES: { cor: "#0f766e", clara: "#e2f3f0" },
  SUDOESTE: { cor: "#1d5bd8", clara: "#e6eefc" },
};
const corEmpresa = (nome: string) => COR_EMPRESA[nome?.toUpperCase()] ?? { cor: "#64748b", clara: "#eef1f5" };
const reais = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `R$ ${formatarReais(n)}`);

type ResumoEmpresa = { empresaId: number; empresaNome: string; valor: number | null; comSeguro: number; totalMensal: number };

function ValoresPorEmpresa() {
  const { data, isLoading } = trpc.seguroVida.resumoEmpresas.useQuery();
  const [editando, setEditando] = useState<ResumoEmpresa | null>(null);
  const lista = [...(data ?? [])].sort((x, y) => x.empresaNome.localeCompare(y.empresaNome, "pt-BR"));
  const total = lista.reduce((t, e) => t + e.totalMensal, 0);
  const comSeguro = lista.reduce((t, e) => t + e.comSeguro, 0);
  // Empresa paga 50% de cada seguro; colaborador o restante
  const totalEmpresa = lista.reduce((t, e) => t + (divisaoSeguro(e.valor)?.empresa ?? 0) * e.comSeguro, 0);
  const totalColaborador = Math.round((total - totalEmpresa) * 100) / 100;
  const th = "px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground border-b border-border/60";
  return (
    <section aria-labelledby="valores-empresa" className="overflow-hidden rounded-xl border border-border/60 bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3.5">
        <h2 id="valores-empresa" className="flex items-center gap-2 text-sm font-bold text-foreground">
          <ShieldCheck className="h-4 w-4 text-muted-foreground" /> Valores por Empresa
        </h2>
        <span className="text-[13px] text-muted-foreground">
          Total mensal: <strong className="tabular-nums text-foreground"><PrivacyValue value={reais(total)} /></strong>
          {" "}(empresa <strong className="tabular-nums" style={{ color: "oklch(0.35 0.10 250)" }}><PrivacyValue value={reais(totalEmpresa)} /></strong>
          {" "}· colaboradores <strong className="tabular-nums" style={{ color: "oklch(0.40 0.14 30)" }}><PrivacyValue value={reais(totalColaborador)} /></strong>) · {comSeguro} com seguro
        </span>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse">
          <thead>
            <tr>
              <th scope="col" className={`${th} text-left`}>Empresa</th>
              <th scope="col" className={`${th} text-right`}>Valor mensal</th>
              <th scope="col" className={`${th} text-right`}>Empresa paga (50%)</th>
              <th scope="col" className={`${th} text-right`}>Colaborador paga</th>
              <th scope="col" className={`${th} text-right`}>Com seguro</th>
              <th scope="col" className={`${th} text-right`}>Total / mês</th>
              <th scope="col" className={`${th} w-12`}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {isLoading && Array.from({ length: 4 }).map((_, i) => (
              <tr key={i}><td colSpan={7} className="px-4 py-3"><Skeleton className="h-5 w-full" /></td></tr>
            ))}
            {lista.map(e => (
              <tr key={e.empresaId} className="border-b border-border/40 last:border-0">
                <td className="px-4 py-3 text-sm font-semibold">
                  <span className="inline-flex items-center gap-2.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: corEmpresa(e.empresaNome).cor }} />
                    {e.empresaNome}
                  </span>
                </td>
                <td className="px-4 py-3 text-right text-sm tabular-nums"><PrivacyValue value={reais(e.valor)} /></td>
                <td className="px-4 py-3 text-right text-sm tabular-nums" style={{ color: "oklch(0.35 0.10 250)" }}><PrivacyValue value={reais(divisaoSeguro(e.valor)?.empresa)} /></td>
                <td className="px-4 py-3 text-right text-sm tabular-nums" style={{ color: "oklch(0.40 0.14 30)" }}><PrivacyValue value={reais(divisaoSeguro(e.valor)?.colaborador)} /></td>
                <td className="px-4 py-3 text-right text-sm tabular-nums text-foreground/75">{e.comSeguro}</td>
                <td className="px-4 py-3 text-right text-sm tabular-nums"><PrivacyValue value={reais(e.totalMensal)} /></td>
                <td className="px-3 py-1.5 text-right">
                  <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground" title="Alterar valor"
                    aria-label={`Alterar valor da ${e.empresaNome}`} onClick={() => setEditando(e)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editando && <AlterarValorDialog empresa={editando} onFechar={() => setEditando(null)} />}
    </section>
  );
}

function AlterarValorDialog({ empresa, onFechar }: { empresa: ResumoEmpresa; onFechar: () => void }) {
  const utils = trpc.useUtils();
  const [valor, setValor] = useState(empresa.valor !== null ? empresa.valor.toFixed(2) : "");
  const [aplicar, setAplicar] = useState(true);
  const novo = lerReais(valor);
  const novoTotal = novo !== null ? Math.round(novo * empresa.comSeguro * 100) / 100 : null;
  const alterar = trpc.seguroVida.alterarValorEmpresa.useMutation({
    onSuccess: (r) => {
      toast.success(aplicar
        ? `Valor da ${r.empresaNome} alterado e aplicado a ${r.colaboradoresAlterados} colaborador${r.colaboradoresAlterados === 1 ? "" : "es"}.`
        : `Valor da ${r.empresaNome} alterado. Vale para os próximos seguros lançados.`);
      utils.seguroVida.resumoEmpresas.invalidate();
      utils.seguroVida.list.invalidate();
      utils.empresas.list.invalidate();
      onFechar();
    },
    onError: (e) => toast.error(e.message || "Não foi possível alterar o valor."),
  });
  const podeSalvar = novo !== null && novo > 0 && !alterar.isPending;
  return (
    <Dialog open onOpenChange={o => { if (!o) onFechar(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-blue-700" /> Valor do seguro — {empresa.empresaNome}</DialogTitle>
          <p className="text-sm text-muted-foreground">Valor atual: {reais(empresa.valor)} por mês</p>
        </DialogHeader>
        <form className="space-y-4" onSubmit={ev => { ev.preventDefault(); if (podeSalvar) alterar.mutate({ empresaId: empresa.empresaId, valor: novo!, aplicarAosColaboradores: aplicar }); }}>
          <div className="space-y-1.5">
            <Label htmlFor="novo-valor-seguro">Novo valor mensal</Label>
            <InputMoeda id="novo-valor-seguro" autoFocus value={valor} onValorChange={setValor} className="h-10 text-base font-semibold" />
          </div>
          {empresa.comSeguro > 0 && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/60 bg-muted/30 p-3">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[oklch(0.25_0.09_252)]" checked={aplicar} onChange={e => setAplicar(e.target.checked)} />
              <span className="text-sm">
                <strong>Aplicar também aos {empresa.comSeguro} colaborador{empresa.comSeguro === 1 ? "" : "es"} da {empresa.empresaNome} que já têm seguro</strong>
                {novo !== null && (
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    O valor na folha passa a ser {reais(novo)} para todos. Total mensal da {empresa.empresaNome}: {reais(empresa.totalMensal)} → {reais(novoTotal)}.
                  </span>
                )}
              </span>
            </label>
          )}
          <p className="text-xs text-muted-foreground">
            {aplicar && empresa.comSeguro > 0 ? "Os próximos seguros lançados também usarão este valor." : "Sem aplicar, o novo valor vale só para os próximos seguros lançados."}
          </p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onFechar}>Cancelar</Button>
            <Button type="submit" disabled={!podeSalvar}>{alterar.isPending ? "Salvando…" : "Salvar valor"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
