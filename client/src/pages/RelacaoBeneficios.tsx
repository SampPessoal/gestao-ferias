import React, { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Gift, Search, Edit2, X, Wallet, Bus, Car, Plus, ChevronDown } from "lucide-react";
import { useTableSort } from "@/hooks/useTableSort";
import { SortableHeader } from "@/components/SortableHeader";
import { NomeColaborador } from "@/components/NomeColaborador";
import { toast } from "sonner";

import { InputMoeda } from "@/components/InputMoeda";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
function fmtMoeda(val: string | null | undefined): string {
  if (!val || val === "0.00" || val === "0") return "Não recebe";
  const n = parseFloat(val);
  if (isNaN(n) || n === 0) return "Não recebe";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtAuxilio(val: string | null | undefined): string {
  if (!val || val === "0.00" || val === "0") return "—";
  const n = parseFloat(val);
  if (isNaN(n) || n === 0) return "—";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export default function RelacaoBeneficios() {
  const utils = trpc.useUtils();
  const [busca, setBusca] = useState("");
  const [buscaDebounced, setBuscaDebounced] = useState("");
  const [empresaId, setEmpresaId] = useState<number | undefined>();
  const [setorIds, setSetorIds] = useState<number[]>([]);
  const [filtroCaju, setFiltroCaju] = useState<string>("todos");

  const [debounceTimer, setDebounceTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  function handleBusca(v: string) {
    setBusca(v);
    if (debounceTimer) clearTimeout(debounceTimer);
    setDebounceTimer(setTimeout(() => setBuscaDebounced(v), 300));
  }

  const { data: empresas } = trpc.empresas.list.useQuery();
  const { data: setores } = trpc.setores.list.useQuery(empresaId ? { empresaId } : undefined);
  const { data, isLoading } = trpc.beneficios.list.useQuery({
    busca: buscaDebounced || undefined,
    empresaId,
  });

  // Modal de edição
  const { sort: sortBenef, toggle: toggleSortBenef, sortData: sortBenefData } = useTableSort<"nome" | "empresaNome" | "setorNome" | "valorVR" | "valorVT" | "auxilioVeiculo">("nome", "asc");
  const [editItem, setEditItem] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    valorVR: "",
    valorVT: "",
    auxilioVeiculo: "",
    auxilioVeiculoFolha: "",
    auxilioCelularFolha: "",
    setorBeneficio: "",
    valorFixoQuinzenal: "",
    tipoRecebimentoCaju: "normal" as string,
  });

  const updateMutation = trpc.beneficios.update.useMutation({
    onSuccess: () => {
      toast.success("Benefícios atualizados!");
      utils.beneficios.list.invalidate();
      setEditItem(null);
    },
    onError: () => toast.error("Erro ao atualizar benefícios."),
  });

  function openEdit(item: any) {
    setEditItem(item);
    const toInput = (v: string | null | undefined) => {
      if (!v || v === "0.00") return "";
      const n = parseFloat(v);
      return isNaN(n) ? "" : String(n);
    };
    setEditForm({
      valorVR: toInput(item.valorVR),
      valorVT: toInput(item.valorVT),
      auxilioVeiculo: toInput(item.auxilioVeiculo),
      auxilioVeiculoFolha: toInput(item.auxilioVeiculoFolha),
      auxilioCelularFolha: toInput(item.auxilioCelularFolha),
      setorBeneficio: item.setorBeneficio ?? "",
      valorFixoQuinzenal: toInput(item.valorFixoQuinzenal),
      tipoRecebimentoCaju: (item as any).tipoRecebimentoCaju ?? "normal",
    });
  }

  function saveEdit() {
    if (!editItem) return;
    const toDecimalStr = (v: string) => {
      if (!v.trim()) return null;
      const n = parseFloat(v.replace(",", "."));
      return isNaN(n) ? null : n.toFixed(2);
    };
    updateMutation.mutate({
      id: editItem.id,
      valorVR: toDecimalStr(editForm.valorVR),
      valorVT: toDecimalStr(editForm.valorVT),
      auxilioVeiculo: toDecimalStr(editForm.auxilioVeiculo),
      auxilioVeiculoFolha: toDecimalStr(editForm.auxilioVeiculoFolha),
      auxilioCelularFolha: toDecimalStr(editForm.auxilioCelularFolha),
      setorBeneficio: editForm.setorBeneficio.trim() || null,
      valorFixoQuinzenal: toDecimalStr(editForm.valorFixoQuinzenal),
      tipoRecebimentoCaju: (editForm.tipoRecebimentoCaju === "normal" ? null : editForm.tipoRecebimentoCaju) as any,
    });
  }

  const totalComVR = data?.filter(r => r.valorVR && parseFloat(r.valorVR) > 0).length ?? 0;
  const totalComVT = data?.filter(r => r.valorVT && parseFloat(r.valorVT) > 0).length ?? 0;
  const totalComAuxilio = data?.filter(r => r.auxilioVeiculo && parseFloat(r.auxilioVeiculo) > 0).length ?? 0;

  // Filtragem por tipo Caju/benefício
  const dadosFiltrados = useMemo(() => {
    if (!data) return [];
    const doSetor = setorIds.length ? data.filter((r: any) => setorIds.includes(r.setorId)) : data;
    if (filtroCaju === "todos") return doSetor;
    return doSetor.filter(row => {
      const tipo = row.tipoRecebimentoCaju;
      const auxVeiculoFolha = (row as any).auxilioVeiculoFolha ? parseFloat((row as any).auxilioVeiculoFolha) : 0;
      const auxCelularFolha = (row as any).auxilioCelularFolha ? parseFloat((row as any).auxilioCelularFolha) : 0;
      if (filtroCaju === "vt_saldo_livre") return tipo === "vt_saldo_livre";
      if (filtroCaju === "vr_saldo_livre") return tipo === "vr_saldo_livre";
      if (filtroCaju === "auxilio_veiculo_caju") return tipo === "auxilio_veiculo";
      if (filtroCaju === "auxilio_veiculo_folha") return auxVeiculoFolha > 0;
      if (filtroCaju === "auxilio_celular_folha") return auxCelularFolha > 0;
      if (filtroCaju === "normal") return !tipo || tipo === "normal";
      return true;
    });
  }, [data, filtroCaju, setorIds]);

  // Modal de novo benefício
  const [novoModal, setNovoModal] = useState(false);
  const [novoColabBusca, setNovoColabBusca] = useState("");
  const [novoForm, setNovoForm] = useState({ colaboradorId: "", valorVR: "", valorVT: "", auxilioVeiculo: "", auxilioVeiculoFolha: "", auxilioCelularFolha: "", setorBeneficio: "", valorFixoQuinzenal: "", tipoRecebimentoCaju: "normal" });
  const { data: colaboradoresBuscaData } = trpc.colaboradores.list.useQuery(
    { busca: novoColabBusca || undefined, status: "ativo" },
    { enabled: novoColabBusca.length >= 2 }
  );
  const colaboradoresBusca = colaboradoresBuscaData?.data;

  function saveNovo() {
    if (!novoForm.colaboradorId) return;
    const toDecimalStr = (v: string) => {
      if (!v.trim()) return null;
      const n = parseFloat(v.replace(",", "."));
      return isNaN(n) ? null : n.toFixed(2);
    };
    updateMutation.mutate({
      id: Number(novoForm.colaboradorId),
      valorVR: toDecimalStr(novoForm.valorVR),
      valorVT: toDecimalStr(novoForm.valorVT),
      auxilioVeiculo: toDecimalStr(novoForm.auxilioVeiculo),
      auxilioVeiculoFolha: toDecimalStr(novoForm.auxilioVeiculoFolha),
      auxilioCelularFolha: toDecimalStr(novoForm.auxilioCelularFolha),
      setorBeneficio: novoForm.setorBeneficio.trim() || null,
      valorFixoQuinzenal: toDecimalStr(novoForm.valorFixoQuinzenal),
      tipoRecebimentoCaju: (novoForm.tipoRecebimentoCaju === "normal" ? null : novoForm.tipoRecebimentoCaju) as any,
    }, {
      onSuccess: () => {
        toast.success("Benefício cadastrado!");
        utils.beneficios.list.invalidate();
        setNovoModal(false);
        setNovoForm({ colaboradorId: "", valorVR: "", valorVT: "", auxilioVeiculo: "", auxilioVeiculoFolha: "", auxilioCelularFolha: "", setorBeneficio: "", valorFixoQuinzenal: "", tipoRecebimentoCaju: "normal" });
        setNovoColabBusca("");
      },
    });
  }

  // ── Seleção e edição em lote ──
  const { isAdmin } = useSystemAuth();
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());
  const visiveis = useMemo(() => sortBenefData(dadosFiltrados), [dadosFiltrados, sortBenefData]);
  const todosMarcados = visiveis.length > 0 && visiveis.every((r) => selecionados.has(r.id));
  const algunsMarcados = visiveis.some((r) => selecionados.has(r.id));
  const alternar = (id: number) => setSelecionados((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const alternarTodos = () => setSelecionados((s) => {
    const n = new Set(s);
    if (todosMarcados) visiveis.forEach((r) => n.delete(r.id)); else visiveis.forEach((r) => n.add(r.id));
    return n;
  });
  type CampoLote = "valorVR" | "valorVT" | "auxilioVeiculo" | "auxilioVeiculoFolha" | "auxilioCelularFolha" | "valorFixoQuinzenal" | "tipoRecebimentoCaju";
  const CAMPOS_LOTE: { k: CampoLote; rotulo: string; dica: string }[] = [
    { k: "valorVR", rotulo: "VR (valor do dia)", dica: "ex.: 41,22" },
    { k: "valorVT", rotulo: "VT (valor do dia)", dica: "ex.: 23,60" },
    { k: "auxilioVeiculo", rotulo: "Auxílio veículo (Caju)", dica: "ex.: 1.000,00" },
    { k: "auxilioVeiculoFolha", rotulo: "Auxílio veículo (Folha)", dica: "ex.: 500,00" },
    { k: "auxilioCelularFolha", rotulo: "Auxílio celular (Folha)", dica: "ex.: 100,00" },
    { k: "valorFixoQuinzenal", rotulo: "Valor fixo quinzenal (VR)", dica: "ex.: 632,00" },
  ];
  const [loteAberto, setLoteAberto] = useState(false);
  const [loteMarcar, setLoteMarcar] = useState<Partial<Record<CampoLote, boolean>>>({});
  const [loteValores, setLoteValores] = useState<Partial<Record<CampoLote, string>>>({});
  const loteMutation = trpc.beneficios.atualizarEmLote.useMutation({
    onSuccess: (r) => {
      toast.success(`${r.atualizados} colaborador(es) atualizado(s).`);
      utils.beneficios.list.invalidate();
      setLoteAberto(false); setLoteMarcar({}); setLoteValores({}); setSelecionados(new Set());
    },
    onError: (e) => toast.error(e.message || "Erro ao atualizar em lote."),
  });
  const aplicarLote = () => {
    const campos: Record<string, string | null> = {};
    for (const c of CAMPOS_LOTE) {
      if (!loteMarcar[c.k]) continue;
      const v = (loteValores[c.k] ?? "").trim();
      const n = v ? parseFloat(v.replace(",", ".")) : NaN;
      campos[c.k] = !v || isNaN(n) || n === 0 ? null : n.toFixed(2);
    }
    if (loteMarcar.tipoRecebimentoCaju) campos.tipoRecebimentoCaju = loteValores.tipoRecebimentoCaju || "normal";
    if (!Object.keys(campos).length) { toast.error("Marque ao menos um campo para alterar."); return; }
    loteMutation.mutate({ ids: Array.from(selecionados), campos: campos as any });
  };
  const nomesSelecionados = (data ?? []).filter((r) => selecionados.has(r.id));
  const setoresDosSelecionados = Array.from(new Set(nomesSelecionados.map((r) => r.setorNome || "Sem setor")));

  const TIPOS = [
    { k: "todos", rotulo: "Todos", cor: "#94a3b8" },
    { k: "normal", rotulo: "Normal", cor: "#cbd5e1" },
    { k: "vt_saldo_livre", rotulo: "VT saldo livre (Caju)", cor: "#34d399" },
    { k: "vr_saldo_livre", rotulo: "VR saldo livre (Caju)", cor: "#f87171" },
    { k: "auxilio_veiculo_caju", rotulo: "Aux. veículo (Caju)", cor: "#fbbf24" },
    { k: "auxilio_veiculo_folha", rotulo: "Aux. veículo (Folha)", cor: "#a855f7" },
    { k: "auxilio_celular_folha", rotulo: "Aux. celular (Folha)", cor: "#6366f1" },
  ];
  const valorCelula = (v: number, cor: string) => v > 0
    ? <span className="font-mono text-[13px] font-semibold tabular-nums" style={{ color: cor }}>{v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</span>
    : <span className="text-muted-foreground/50">—</span>;

  return (
    <div className="space-y-4 animate-fade-in-up">
      {/* Cabeçalho */}
      <div className="rounded-2xl overflow-hidden" style={{
        background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)",
        border: "1px solid oklch(0.25 0.09 252)",
      }}>
        <div className="px-6 py-5 flex flex-wrap items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <Wallet className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Relação de Benefícios</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>VR, VT e auxílios dos colaboradores ativos. Marque pessoas ou um setor inteiro para editar os valores de uma vez.</p>
          </div>
          <Button onClick={() => setNovoModal(true)} className="shrink-0 font-semibold gap-2 bg-blue-600 hover:bg-blue-500 text-white">
            <Plus className="w-4 h-4" /> Novo benefício
          </Button>
        </div>
      </div>

      {/* Resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Colaboradores", value: data?.length ?? "—", icon: Gift, color: "#3b82f6" },
          { label: "Com VR", value: totalComVR, icon: Wallet, color: "#10b981" },
          { label: "Com VT", value: totalComVT, icon: Bus, color: "#6366f1" },
          { label: "Com auxílio veículo", value: totalComAuxilio, icon: Car, color: "#f59e0b" },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border bg-card px-4 py-3 shadow-sm flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: `${item.color}1a` }}>
              <item.icon className="w-4 h-4" style={{ color: item.color }} />
            </div>
            <div>
              <p className="text-2xl font-bold leading-none" style={{ color: item.color }}>{item.value}</p>
              <p className="text-xs text-muted-foreground mt-1">{item.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Filtros */}
      <div className="rounded-xl border bg-card px-4 py-3 shadow-sm space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input className="pl-9 h-9" placeholder="Buscar colaborador..." value={busca} onChange={e => handleBusca(e.target.value)} />
          </div>
          <Select value={empresaId ? String(empresaId) : "all"} onValueChange={v => { setEmpresaId(v === "all" ? undefined : Number(v)); setSetorIds([]); }}>
            <SelectTrigger className="w-48 h-9"><SelectValue placeholder="Empresa" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as empresas</SelectItem>
              {empresas?.map(e => <SelectItem key={e.id} value={String(e.id)}>{e.nome}</SelectItem>)}
            </SelectContent>
          </Select>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-64 h-9 justify-between font-normal">
                <span className="truncate">{setorIds.length === 0 ? "Todos os setores" : setorIds.length === 1 ? (setores?.find((x: any) => x.id === setorIds[0])?.nome ?? "1 setor") : `${setorIds.length} setores`}</span>
                <ChevronDown className="w-4 h-4 opacity-50 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 p-0">
              <div className="flex items-center justify-between px-3 py-2 border-b">
                <span className="text-xs font-semibold text-muted-foreground">Marque um ou mais setores</span>
                {setorIds.length > 0 && <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => setSetorIds([])}>Limpar</button>}
              </div>
              <div className="max-h-80 overflow-y-auto py-1">
                {(setores ?? []).map((st: any) => {
                  const qtd = (data ?? []).filter((r: any) => r.setorId === st.id).length;
                  const on = setorIds.includes(st.id);
                  return (
                    <label key={st.id} className={`flex items-center gap-2.5 px-3 py-1.5 text-sm cursor-pointer hover:bg-muted/60 ${on ? "bg-blue-50/70 dark:bg-blue-950/30" : ""}`}>
                      <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={on}
                        onChange={() => setSetorIds((l) => on ? l.filter((x) => x !== st.id) : [...l, st.id])} />
                      <span className="flex-1 truncate">{st.nome}{!empresaId && <span className="text-muted-foreground"> · {empresas?.find((e) => e.id === st.empresaId)?.nome ?? ""}</span>}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{qtd}</span>
                    </label>
                  );
                })}
              </div>
            </PopoverContent>
          </Popover>
          {(busca || empresaId || setorIds.length || filtroCaju !== "todos") && (
            <Button variant="ghost" size="sm" className="h-9" onClick={() => { setBusca(""); setBuscaDebounced(""); setEmpresaId(undefined); setSetorIds([]); setFiltroCaju("todos"); }}>
              <X className="w-4 h-4 mr-1" /> Limpar
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mr-1">Tipo</span>
          {TIPOS.map((t) => {
            const ativo = filtroCaju === t.k;
            return (
              <button key={t.k} type="button" aria-pressed={ativo} onClick={() => setFiltroCaju(ativo && t.k !== "todos" ? "todos" : t.k)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${ativo ? "bg-slate-800 border-slate-800 text-white dark:bg-slate-200 dark:text-slate-900" : "bg-card border-border text-muted-foreground hover:bg-muted/60"}`}>
                <span className="w-2 h-2 rounded-full" style={{ background: t.cor }} />{t.rotulo}
              </button>
            );
          })}
        </div>
      </div>

      {/* Barra de seleção */}
      {isAdmin && selecionados.size > 0 && (
        <div className="sticky top-2 z-20 rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-950/60 dark:border-blue-900 px-4 py-2.5 shadow-md flex flex-wrap items-center gap-3">
          <p className="text-sm font-semibold text-blue-900 dark:text-blue-100 flex-1 min-w-[200px]">
            {selecionados.size} selecionado{selecionados.size > 1 ? "s" : ""}
            <span className="font-normal text-blue-800/80 dark:text-blue-200/80"> · {setoresDosSelecionados.length <= 3 ? setoresDosSelecionados.join(", ") : `${setoresDosSelecionados.length} setores`}</span>
          </p>
          <Button size="sm" className="h-8 gap-1.5 bg-blue-600 hover:bg-blue-500 text-white" onClick={() => setLoteAberto(true)}>
            <Edit2 className="w-3.5 h-3.5" /> Editar valores dos selecionados
          </Button>
          <Button size="sm" variant="ghost" className="h-8" onClick={() => setSelecionados(new Set())}>Limpar seleção</Button>
        </div>
      )}

      {/* Tabela */}
      <div className="rounded-xl border bg-card overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b flex flex-wrap items-center gap-2">
          <Wallet className="w-4 h-4 text-blue-500" />
          <span className="text-sm font-bold">Colaboradores ({visiveis.length}{filtroCaju !== "todos" ? " filtrados" : ""})</span>
          {isAdmin && visiveis.length > 0 && (
            <Button size="sm" variant="outline" className="ml-auto h-8 text-xs" onClick={alternarTodos}>
              {todosMarcados ? "Desmarcar todos" : setorIds.length > 1 ? "Selecionar todos desses setores" : setorIds.length ? "Selecionar o setor inteiro" : "Selecionar todos da lista"}
            </Button>
          )}
        </div>
        {isLoading ? (
          <div className="p-6 space-y-3">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : visiveis.length === 0 ? (
          <div className="text-center py-16">
            <Gift className="w-8 h-8 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-sm font-semibold">Nenhum colaborador encontrado.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 border-b">
                  {isAdmin && (
                    <th className="w-10 pl-4">
                      <input type="checkbox" aria-label="Selecionar todos" className="h-4 w-4 accent-blue-600 cursor-pointer" checked={todosMarcados}
                        ref={(el) => { if (el) el.indeterminate = !todosMarcados && algunsMarcados; }} onChange={alternarTodos} />
                    </th>
                  )}
                  <SortableHeader col="nome" label="Colaborador" sort={sortBenef} onToggle={toggleSortBenef} />
                  <SortableHeader col="setorNome" label="Empresa / setor" sort={sortBenef} onToggle={toggleSortBenef} />
                  <SortableHeader col="valorVR" label="VR (dia)" sort={sortBenef} onToggle={toggleSortBenef} align="right" />
                  <SortableHeader col="valorVT" label="VT (dia)" sort={sortBenef} onToggle={toggleSortBenef} align="right" />
                  <SortableHeader col="auxilioVeiculo" label="Aux. veículo Caju" sort={sortBenef} onToggle={toggleSortBenef} align="right" />
                  <th className="text-right px-3 py-3 text-xs font-semibold text-muted-foreground">Aux. veículo Folha</th>
                  <th className="text-right px-3 py-3 text-xs font-semibold text-muted-foreground">Aux. celular Folha</th>
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody>
                {visiveis.map((row) => {
                  const vrVal = row.valorVR ? parseFloat(row.valorVR) : 0;
                  const vtVal = row.valorVT ? parseFloat(row.valorVT) : 0;
                  const auxVal = row.auxilioVeiculo ? parseFloat(row.auxilioVeiculo) : 0;
                  const auxVeiculoFolha = (row as any).auxilioVeiculoFolha ? parseFloat((row as any).auxilioVeiculoFolha) : 0;
                  const auxCelularFolha = (row as any).auxilioCelularFolha ? parseFloat((row as any).auxilioCelularFolha) : 0;
                  const cajuTipo = row.tipoRecebimentoCaju;
                  const corTipo = cajuTipo === "vt_saldo_livre" ? "#34d399" : cajuTipo === "vr_saldo_livre" ? "#f87171" : cajuTipo === "auxilio_veiculo" ? "#fbbf24" : auxVeiculoFolha > 0 ? "#a855f7" : auxCelularFolha > 0 ? "#6366f1" : "transparent";
                  const marcado = selecionados.has(row.id);
                  return (
                    <tr key={row.id} data-ficha={`/colaboradores/${row.id}`} title="Clique 2 vezes para abrir a ficha" className={`border-b border-border/40 last:border-0 transition-colors ${marcado ? "bg-blue-50/70 dark:bg-blue-950/30" : "hover:bg-muted/30"}`} style={{ boxShadow: `inset 3px 0 0 ${corTipo}` }}>
                      {isAdmin && (
                        <td className="pl-4">
                          <input type="checkbox" aria-label={`Selecionar ${row.nome}`} className="h-4 w-4 accent-blue-600 cursor-pointer" checked={marcado} onChange={() => alternar(row.id)} />
                        </td>
                      )}
                      <td className="px-3 py-2.5">
                        <NomeColaborador nome={row.nome} className="font-semibold" maxChars={30} />
                        {cajuTipo && cajuTipo !== "normal" && (
                          <span className="block text-[10px] font-semibold mt-0.5" style={{ color: cajuTipo === "vt_saldo_livre" ? "#059669" : cajuTipo === "vr_saldo_livre" ? "#dc2626" : "#b45309" }}>
                            {cajuTipo === "vt_saldo_livre" ? "VT saldo livre" : cajuTipo === "vr_saldo_livre" ? "VR saldo livre" : "Auxílio veículo"} · Caju
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="text-xs font-semibold text-foreground/80">{row.empresaNome || "—"}</span>
                        <span className="block text-xs text-muted-foreground">{row.setorBeneficio || row.setorNome || "—"}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right">{valorCelula(vrVal, "#047857")}</td>
                      <td className="px-3 py-2.5 text-right">{valorCelula(vtVal, "#4338ca")}</td>
                      <td className="px-3 py-2.5 text-right">{valorCelula(auxVal, "#b45309")}</td>
                      <td className="px-3 py-2.5 text-right">{valorCelula(auxVeiculoFolha, "#7e22ce")}</td>
                      <td className="px-3 py-2.5 text-right">{valorCelula(auxCelularFolha, "#3730a3")}</td>
                      <td className="px-2 py-2.5 text-center">
                        <Button size="icon" variant="ghost" className="w-8 h-8" title="Editar" aria-label={`Editar benefícios de ${row.nome}`} onClick={() => openEdit(row)}>
                          <Edit2 className="w-4 h-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edição em lote */}
      <Dialog open={loteAberto} onOpenChange={(o) => { if (!o) setLoteAberto(false); }}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-lg sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base"><Edit2 className="w-4 h-4 text-blue-600" /> Editar {selecionados.size} colaborador{selecionados.size > 1 ? "es" : ""}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground -mt-1">
            Marque só o que quer mudar; o resto fica como está. Valor em branco ou zero = <strong>não recebe</strong>.
            {setoresDosSelecionados.length <= 4 && <> Setores: {setoresDosSelecionados.join(", ")}.</>}
          </p>
          <div className="space-y-2">
            {CAMPOS_LOTE.map((c) => (
              <div key={c.k} className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${loteMarcar[c.k] ? "border-blue-300 bg-blue-50/50 dark:bg-blue-950/20" : ""}`}>
                <input id={`lote-${c.k}`} type="checkbox" className="h-4 w-4 accent-blue-600" checked={!!loteMarcar[c.k]} onChange={(e) => setLoteMarcar((m) => ({ ...m, [c.k]: e.target.checked }))} />
                <label htmlFor={`lote-${c.k}`} className="text-sm flex-1 cursor-pointer">{c.rotulo}</label>
                <div className="w-36">
                  <InputMoeda className="h-8 text-sm" value={loteValores[c.k] ?? ""} placeholder={c.dica.replace("ex.: ", "")} disabled={!loteMarcar[c.k]}
                    onValorChange={(v) => setLoteValores((m) => ({ ...m, [c.k]: v }))} />
                </div>
              </div>
            ))}
            <div className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${loteMarcar.tipoRecebimentoCaju ? "border-blue-300 bg-blue-50/50 dark:bg-blue-950/20" : ""}`}>
              <input id="lote-tipo" type="checkbox" className="h-4 w-4 accent-blue-600" checked={!!loteMarcar.tipoRecebimentoCaju} onChange={(e) => setLoteMarcar((m) => ({ ...m, tipoRecebimentoCaju: e.target.checked }))} />
              <label htmlFor="lote-tipo" className="text-sm flex-1 cursor-pointer">Como recebe na Caju</label>
              <div className="w-44">
                <Select value={loteValores.tipoRecebimentoCaju || "normal"} onValueChange={(v) => setLoteValores((m) => ({ ...m, tipoRecebimentoCaju: v }))} disabled={!loteMarcar.tipoRecebimentoCaju}>
                  <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="vt_saldo_livre">VT saldo livre</SelectItem>
                    <SelectItem value="vr_saldo_livre">VR saldo livre</SelectItem>
                    <SelectItem value="auxilio_veiculo">Auxílio veículo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setLoteAberto(false)}>Cancelar</Button>
            <Button className="bg-blue-600 hover:bg-blue-500 text-white" disabled={loteMutation.isPending || !Object.values(loteMarcar).some(Boolean)} onClick={aplicarLote}>
              {loteMutation.isPending ? "Salvando..." : `Aplicar a ${selecionados.size}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de edição */}
      <Dialog open={!!editItem} onOpenChange={open => { if (!open) setEditItem(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader className="pb-1">
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Gift className="w-4 h-4 text-primary" />
              Editar Benefícios
            </DialogTitle>
          </DialogHeader>
          {editItem && (
            <div className="py-1">
              <div className="flex items-center gap-2 mb-3 pb-2 border-b">
                <div>
                  <p className="text-sm font-semibold text-foreground leading-tight">{editItem.nome}</p>
                  <p className="text-xs text-muted-foreground">{editItem.empresaNome || "—"}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                {/* VR */}
                <div className="space-y-0.5">
                  <Label className="flex items-center gap-1 text-[10px] text-muted-foreground uppercase tracking-wide">
                    <Wallet className="w-3 h-3 text-blue-600" /> VR — R$
                  </Label>
                  <InputMoeda onValorChange={v => setEditForm({ ...editForm, valorVR: v })} className="h-7 text-xs" value={editForm.valorVR}  placeholder="39,52" />
                </div>

                {/* VT */}
                <div className="space-y-0.5">
                  <Label className="flex items-center gap-1 text-[10px] text-muted-foreground uppercase tracking-wide">
                    <Bus className="w-3 h-3 text-blue-600" /> VT — R$
                  </Label>
                  <InputMoeda onValorChange={v => setEditForm({ ...editForm, valorVT: v })} className="h-7 text-xs" value={editForm.valorVT}  placeholder="150,00" />
                </div>

                {/* Aux Veículo Caju */}
                <div className="space-y-0.5">
                  <Label className="flex items-center gap-1 text-[10px] text-muted-foreground uppercase tracking-wide">
                    <Car className="w-3 h-3 text-blue-600" /> Aux. Veículo Caju — R$
                  </Label>
                  <InputMoeda onValorChange={v => setEditForm({ ...editForm, auxilioVeiculo: v })} className="h-7 text-xs" value={editForm.auxilioVeiculo}  placeholder="1000,00" />
                </div>

                {/* Valor Fixo Quinzenal */}
                <div className="space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground uppercase tracking-wide">📌 Val. Fixo Quinzenal — R$</Label>
                  <InputMoeda onValorChange={v => setEditForm({ ...editForm, valorFixoQuinzenal: v })} className="h-7 text-xs" value={editForm.valorFixoQuinzenal}  placeholder="632,00" />
                </div>

                {/* Aux Veículo Folha */}
                <div className="space-y-0.5">
                  <Label className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: '#7e22ce' }}>🚗 Aux. Veículo Folha — R$</Label>
                  <InputMoeda onValorChange={v => setEditForm({ ...editForm, auxilioVeiculoFolha: v })} className="h-7 text-xs" value={editForm.auxilioVeiculoFolha}  placeholder="400,00" style={{ borderColor: '#d8b4fe' }} />
                  <p className="text-[9px]" style={{ color: '#9333ea' }}>Direto na folha</p>
                </div>

                {/* Aux Celular Folha */}
                <div className="space-y-0.5">
                  <Label className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: '#3730a3' }}>📱 Aux. Celular Folha — R$</Label>
                  <InputMoeda onValorChange={v => setEditForm({ ...editForm, auxilioCelularFolha: v })} className="h-7 text-xs" value={editForm.auxilioCelularFolha}  placeholder="200,00" style={{ borderColor: '#a5b4fc' }} />
                  <p className="text-[9px]" style={{ color: '#4f46e5' }}>Direto na folha</p>
                </div>

                {/* Setor — full width */}
                <div className="col-span-2 space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground uppercase tracking-wide">Setor (benefícios)</Label>
                  <Input className="h-7 text-xs" value={editForm.setorBeneficio} onChange={e => setEditForm({ ...editForm, setorBeneficio: e.target.value })} placeholder="Setor conforme planilha" />
                </div>
                {/* Tipo Recebimento Caju — full width */}
                <div className="col-span-2 space-y-0.5">
                  <Label className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: '#0ea5e9' }}>🍃 Tipo Recebimento Caju</Label>
                  <Select value={editForm.tipoRecebimentoCaju} onValueChange={v => setEditForm({ ...editForm, tipoRecebimentoCaju: v })}>
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="normal">Normal (sem Caju)</SelectItem>
                      <SelectItem value="vt_saldo_livre">🟢 VT — Saldo Livre (Caju)</SelectItem>
                      <SelectItem value="vr_saldo_livre">🔴 VR — Saldo Livre (Caju)</SelectItem>
                      <SelectItem value="auxilio_veiculo">🟡 Auxílio Veículo (Caju)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}
          <DialogFooter className="pt-2">
            <Button size="sm" variant="outline" onClick={() => setEditItem(null)}>Cancelar</Button>
            <Button size="sm" onClick={saveEdit} disabled={updateMutation.isPending}>
              {updateMutation.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de novo benefício */}
      <Dialog open={novoModal} onOpenChange={open => { if (!open) { setNovoModal(false); setNovoForm({ colaboradorId: "", valorVR: "", valorVT: "", auxilioVeiculo: "", auxilioVeiculoFolha: "", auxilioCelularFolha: "", setorBeneficio: "", valorFixoQuinzenal: "", tipoRecebimentoCaju: "normal" }); setNovoColabBusca(""); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader className="pb-1">
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Gift className="w-4 h-4 text-blue-500" />
              Novo Benefício
            </DialogTitle>
          </DialogHeader>
          <div className="py-1">
            {/* Busca de colaborador */}
            <div className="space-y-0.5 mb-3">
              <Label className="text-[10px] text-muted-foreground uppercase tracking-wide">Buscar Colaborador</Label>
              <Input
                className="h-7 text-xs"
                placeholder="Digite o nome..."
                value={novoColabBusca}
                onChange={e => { setNovoColabBusca(e.target.value); setNovoForm(f => ({ ...f, colaboradorId: "" })); }}
              />
              {novoColabBusca.length >= 2 && colaboradoresBusca && colaboradoresBusca.length > 0 && !novoForm.colaboradorId && (
                <div className="border rounded-md overflow-hidden mt-1 max-h-36 overflow-y-auto">
                  {colaboradoresBusca.map((c: any) => (
                    <button key={c.id} className="w-full text-left px-2 py-1.5 text-xs hover:bg-muted/50 transition-colors border-b last:border-0" onClick={() => { setNovoForm(f => ({ ...f, colaboradorId: String(c.id) })); setNovoColabBusca(c.nome); }}>
                      <span className="font-medium">{c.nome}</span>
                      <span className="text-muted-foreground ml-2">{c.empresaNome || ""}</span>
                    </button>
                  ))}
                </div>
              )}
              {novoForm.colaboradorId && <p className="text-[10px] text-blue-600 font-medium">✓ Colaborador selecionado</p>}
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              {/* VR */}
              <div className="space-y-0.5">
                <Label className="flex items-center gap-1 text-[10px] text-muted-foreground uppercase tracking-wide">
                  <Wallet className="w-3 h-3 text-blue-600" /> VR — R$
                </Label>
                <InputMoeda onValorChange={v => setNovoForm(f => ({ ...f, valorVR: v }))} className="h-7 text-xs" value={novoForm.valorVR}  placeholder="39,52" />
              </div>

              {/* VT */}
              <div className="space-y-0.5">
                <Label className="flex items-center gap-1 text-[10px] text-muted-foreground uppercase tracking-wide">
                  <Bus className="w-3 h-3 text-blue-600" /> VT — R$
                </Label>
                <InputMoeda onValorChange={v => setNovoForm(f => ({ ...f, valorVT: v }))} className="h-7 text-xs" value={novoForm.valorVT}  placeholder="150,00" />
              </div>

              {/* Aux Veículo Caju */}
              <div className="space-y-0.5">
                <Label className="flex items-center gap-1 text-[10px] text-muted-foreground uppercase tracking-wide">
                  <Car className="w-3 h-3 text-blue-600" /> Aux. Veículo Caju — R$
                </Label>
                <InputMoeda onValorChange={v => setNovoForm(f => ({ ...f, auxilioVeiculo: v }))} className="h-7 text-xs" value={novoForm.auxilioVeiculo}  placeholder="1000,00" />
              </div>

              {/* Valor Fixo Quinzenal */}
              <div className="space-y-0.5">
                <Label className="text-[10px] text-muted-foreground uppercase tracking-wide">📌 Val. Fixo Quinzenal — R$</Label>
                <InputMoeda onValorChange={v => setNovoForm(f => ({ ...f, valorFixoQuinzenal: v }))} className="h-7 text-xs" value={novoForm.valorFixoQuinzenal}  placeholder="632,00" />
              </div>

              {/* Aux Veículo Folha */}
              <div className="space-y-0.5">
                <Label className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: '#7e22ce' }}>🚗 Aux. Veículo Folha — R$</Label>
                <InputMoeda onValorChange={v => setNovoForm(f => ({ ...f, auxilioVeiculoFolha: v }))} className="h-7 text-xs" value={novoForm.auxilioVeiculoFolha}  placeholder="400,00" style={{ borderColor: '#d8b4fe' }} />
                <p className="text-[9px]" style={{ color: '#9333ea' }}>Direto na folha</p>
              </div>

              {/* Aux Celular Folha */}
              <div className="space-y-0.5">
                <Label className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: '#3730a3' }}>📱 Aux. Celular Folha — R$</Label>
                <InputMoeda onValorChange={v => setNovoForm(f => ({ ...f, auxilioCelularFolha: v }))} className="h-7 text-xs" value={novoForm.auxilioCelularFolha}  placeholder="200,00" style={{ borderColor: '#a5b4fc' }} />
                <p className="text-[9px]" style={{ color: '#4f46e5' }}>Direto na folha</p>
              </div>

              {/* Setor — full width */}
              <div className="col-span-2 space-y-0.5">
                <Label className="text-[10px] text-muted-foreground uppercase tracking-wide">Setor (benefícios)</Label>
                <Input className="h-7 text-xs" value={novoForm.setorBeneficio} onChange={e => setNovoForm(f => ({ ...f, setorBeneficio: e.target.value }))} placeholder="Setor conforme planilha" />
              </div>
              {/* Tipo Recebimento Caju — full width */}
              <div className="col-span-2 space-y-0.5">
                <Label className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: '#0ea5e9' }}>🍃 Tipo Recebimento Caju</Label>
                <Select value={novoForm.tipoRecebimentoCaju} onValueChange={v => setNovoForm(f => ({ ...f, tipoRecebimentoCaju: v }))}>
                  <SelectTrigger className="h-7 text-xs">
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normal (sem Caju)</SelectItem>
                    <SelectItem value="vt_saldo_livre">🟢 VT — Saldo Livre (Caju)</SelectItem>
                    <SelectItem value="vr_saldo_livre">🔴 VR — Saldo Livre (Caju)</SelectItem>
                    <SelectItem value="auxilio_veiculo">🟡 Auxílio Veículo (Caju)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button size="sm" variant="outline" onClick={() => { setNovoModal(false); setNovoForm({ colaboradorId: "", valorVR: "", valorVT: "", auxilioVeiculo: "", auxilioVeiculoFolha: "", auxilioCelularFolha: "", setorBeneficio: "", valorFixoQuinzenal: "", tipoRecebimentoCaju: "normal" }); setNovoColabBusca(""); }}>Cancelar</Button>
            <Button size="sm" onClick={saveNovo} disabled={!novoForm.colaboradorId || updateMutation.isPending}>
              {updateMutation.isPending ? "Salvando..." : "Cadastrar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
