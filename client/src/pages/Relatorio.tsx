import { useState, useEffect, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Download, FileText, BarChart3, AlertTriangle, CheckCircle, Clock,
  FileSpreadsheet, FileDown, Search, X, User, Building2, Layers, Users,
  CalendarDays, Heart, ShieldCheck, Stethoscope, CalendarCheck, ChevronDown, Printer
} from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { formatDate } from "@/lib/ferias";

// ── Helpers ──────────────────────────────────────────────────────────────────

function fmtDate(val: Date | string | null | undefined): string {
  if (!val) return "";
  return formatDate(val as any);
}

function fmtMoney(val: string | null | undefined): string {
  return val ?? "";
}

// Busca de colaborador: cada pessoa escolhida vira uma etiqueta (dá para escolher várias)
function ColaboradoresSearch({
  value,
  onChange,
}: {
  value: { id: number; nome: string }[];
  onChange: (c: { id: number; nome: string }[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data } = trpc.colaboradores.list.useQuery(
    { busca: query.length >= 2 ? query : undefined, pageSize: 10, status: "todos" },
    { enabled: query.length >= 2 }
  );

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const opcoes = (data?.data ?? []).filter(c => !value.some(v => v.id === c.id));
  return (
    <div ref={ref} className="relative">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <Input
          className="pl-9 pr-8 h-9"
          placeholder={value.length ? "Adicionar outra pessoa..." : "Buscar por nome (pode escolher várias)"}
          value={query}
          onChange={e => { setQuery(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
        />
        {query && (
          <button type="button" aria-label="Limpar busca" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            onClick={() => { setQuery(""); setOpen(false); }}>
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      {open && opcoes.length > 0 && query.length >= 2 && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-border bg-popover shadow-lg overflow-hidden">
          {opcoes.map(c => (
            <button key={c.id} type="button" className="w-full text-left px-4 py-2 text-sm hover:bg-accent flex items-center gap-3"
              onMouseDown={e => e.preventDefault()}
              onClick={() => { onChange([...value, { id: c.id, nome: c.nome }]); setQuery(""); setOpen(false); }}>
              <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <span className="text-xs font-bold text-primary">{c.nome.charAt(0).toUpperCase()}</span>
              </div>
              <div className="min-w-0">
                <p className="font-medium text-foreground truncate">{c.nome}</p>
                <p className="text-xs text-muted-foreground truncate">{c.empresaNome ?? ""}{c.setorNome ? ` · ${c.setorNome}` : ""}</p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Setores com caixinhas (pode marcar vários)
function SetoresMulti({ value, onChange, setores, empresas }: {
  value: number[]; onChange: (v: number[]) => void;
  setores: { id: number; nome: string; empresaId: number | null }[];
  empresas: { id: number; nome: string }[];
}) {
  const nomeEmp = (id: number | null) => empresas.find(e => e.id === id)?.nome ?? "";
  const rotulo = value.length === 0 ? "Todos os setores"
    : value.length === 1 ? (setores.find(s => s.id === value[0])?.nome ?? "1 setor") : `${value.length} setores`;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="w-56 h-9 justify-between font-normal">
          <span className="truncate">{rotulo}</span>
          <ChevronDown className="w-4 h-4 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <div className="flex items-center justify-between px-3 py-2 border-b">
          <span className="text-xs font-semibold text-muted-foreground">Marque um ou mais setores</span>
          {value.length > 0 && <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => onChange([])}>Limpar</button>}
        </div>
        <div className="max-h-80 overflow-y-auto py-1">
          {setores.map(st => {
            const on = value.includes(st.id);
            return (
              <label key={st.id} className={`flex items-center gap-2.5 px-3 py-1.5 text-sm cursor-pointer hover:bg-muted/60 ${on ? "bg-blue-50/70 dark:bg-blue-950/30" : ""}`}>
                <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={on}
                  onChange={() => onChange(on ? value.filter(x => x !== st.id) : [...value, st.id])} />
                <span className="flex-1 truncate">{st.nome}<span className="text-muted-foreground"> · {nomeEmp(st.empresaId)}</span></span>
              </label>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ── Filtros comuns ────────────────────────────────────────────────────────────

type FiltroComum = {
  empresaId?: number;
  setorIds: number[];
  grupo?: string; // "fabrica" | "live" | "todos"
  colaboradores: { id: number; nome: string }[];
  ano?: number;
};
const FILTRO_VAZIO: FiltroComum = { setorIds: [], colaboradores: [] };

// Grupos de setores: identifica pelo nome do setor se contém "Fábrica" ou "Live"
const GRUPOS = [
  { value: "todos", label: "Todos os grupos" },
  { value: "fabrica", label: "Fábrica (todos)" },
  { value: "live", label: "Live (todos)" },
];

function grupoMatchSetor(nomeSetor: string, grupo: string): boolean {
  const n = nomeSetor.toLowerCase();
  if (grupo === "fabrica") return n.includes("fábrica") || n.includes("fabrica");
  if (grupo === "live") return n.includes("live");
  return true;
}

/** Aplica no navegador os filtros de grupo, setores (vários) e pessoas (várias). */
function aplicarFiltro<T>(lista: T[], f: FiltroComum, campos: { setorId: (r: T) => number | null | undefined; setorNome: (r: T) => string | null | undefined; colaboradorId?: (r: T) => number | null | undefined }): T[] {
  return lista.filter(r => {
    if (f.grupo && f.grupo !== "todos" && !grupoMatchSetor(campos.setorNome(r) ?? "", f.grupo)) return false;
    if (f.setorIds.length && !f.setorIds.includes(campos.setorId(r) ?? -1)) return false;
    if (f.colaboradores.length && campos.colaboradorId && !f.colaboradores.some(c => c.id === campos.colaboradorId!(r))) return false;
    return true;
  });
}

/** Parâmetros enviados ao servidor (empresa e ano); setores e pessoas são filtrados aqui. */
function paramsServidor(f: FiltroComum, comAno = false) {
  const p: { empresaId?: number; ano?: number } = {};
  if (f.empresaId) p.empresaId = f.empresaId;
  if (comAno && f.ano) p.ano = f.ano;
  return Object.keys(p).length ? p : undefined;
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">{rotulo}</p>
      {children}
    </div>
  );
}

function FiltrosComuns({
  value,
  onChange,
  semColaborador,
  semAno,
  semGrupo,
  extraSlot,
}: {
  value: FiltroComum;
  onChange: (v: FiltroComum) => void;
  semColaborador?: boolean;
  semAno?: boolean;
  semGrupo?: boolean;
  extraSlot?: React.ReactNode;
}) {
  const { data: empresas } = trpc.empresas.list.useQuery();
  const { data: todosSetores } = trpc.setores.list.useQuery(undefined);
  const setoresFiltrados = (todosSetores ?? [])
    .filter(s => !value.empresaId || s.empresaId === value.empresaId)
    .filter(s => !value.grupo || value.grupo === "todos" ? true : grupoMatchSetor(s.nome, value.grupo))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const anoAtual = new Date().getFullYear();
  const anos = Array.from({ length: 5 }, (_, i) => anoAtual - i);
  const temFiltro = !!(value.empresaId || value.setorIds.length || value.colaboradores.length || (value.grupo && value.grupo !== "todos") || value.ano);

  return (
    <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-3">
      <div className="flex flex-wrap gap-3 items-end">
        {!semGrupo && (
          <Campo rotulo="Grupo">
            <Select value={value.grupo ?? "todos"}
              onValueChange={v => onChange({ ...value, grupo: v !== "todos" ? v : undefined, empresaId: undefined, setorIds: [] })}>
              <SelectTrigger className="w-40 h-9"><SelectValue placeholder="Todos os grupos" /></SelectTrigger>
              <SelectContent>
                {GRUPOS.map(g => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Campo>
        )}
        {(!value.grupo || value.grupo === "todos") && (
          <Campo rotulo="Empresa">
            <Select value={value.empresaId ? String(value.empresaId) : "todos"}
              onValueChange={v => onChange({ ...value, empresaId: v !== "todos" ? Number(v) : undefined, setorIds: [] })}>
              <SelectTrigger className="w-44 h-9"><SelectValue placeholder="Todas" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas as empresas</SelectItem>
                {empresas?.map(e => <SelectItem key={e.id} value={String(e.id)}>{e.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </Campo>
        )}
        <Campo rotulo="Setores">
          <SetoresMulti value={value.setorIds} onChange={v => onChange({ ...value, setorIds: v })} setores={setoresFiltrados} empresas={empresas ?? []} />
        </Campo>
        {!semAno && (
          <Campo rotulo="Ano">
            <Select value={value.ano ? String(value.ano) : "todos"}
              onValueChange={v => onChange({ ...value, ano: v !== "todos" ? Number(v) : undefined })}>
              <SelectTrigger className="w-32 h-9"><SelectValue placeholder="Todos" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os anos</SelectItem>
                {anos.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </Campo>
        )}
        {extraSlot}
        {!semColaborador && (
          <div className="flex-1 min-w-64">
            <Campo rotulo="Colaboradores">
              <ColaboradoresSearch value={value.colaboradores} onChange={c => onChange({ ...value, colaboradores: c })} />
            </Campo>
          </div>
        )}
        {temFiltro && (
          <Button variant="ghost" size="sm" className="h-9" onClick={() => onChange({ ...FILTRO_VAZIO })}>
            <X className="w-4 h-4 mr-1" /> Limpar filtros
          </Button>
        )}
      </div>
      {value.colaboradores.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.colaboradores.map(c => (
            <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200 pl-2.5 pr-1 py-0.5 text-xs font-medium">
              {c.nome}
              <button type="button" aria-label={`Tirar ${c.nome}`} className="rounded-full p-0.5 hover:bg-blue-200 dark:hover:bg-blue-900"
                onClick={() => onChange({ ...value, colaboradores: value.colaboradores.filter(x => x.id !== c.id) })}>
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Resultado: prévia com seleção + exportação ───────────────────────────────

function ResultadoExport({
  rows,
  chaves,
  nomeArquivo,
  colsPdf,
  titulo,
  disabled,
  extraAcoes,
}: {
  rows: Record<string, any>[];
  /** identificador de cada linha (mesma ordem de rows) */
  chaves: (string | number)[];
  nomeArquivo: string;
  colsPdf: string[];
  titulo: string;
  disabled?: boolean;
  /** botões extras que recebem as linhas que serão usadas (marcadas ou todas) */
  extraAcoes?: (indices: number[]) => React.ReactNode;
}) {
  const [marcadas, setMarcadas] = useState<Set<string | number>>(new Set());
  // Esquece marcações de linhas que saíram do filtro
  const visiveis = new Set(chaves);
  const marcadasVisiveis = Array.from(marcadas).filter(k => visiveis.has(k));
  const indices = marcadasVisiveis.length
    ? chaves.map((k, i) => (marcadas.has(k) ? i : -1)).filter(i => i >= 0)
    : chaves.map((_, i) => i);
  const usar = indices.map(i => rows[i]);
  const todas = chaves.length > 0 && chaves.every(k => marcadas.has(k));
  const alternar = (k: string | number) => setMarcadas(m => { const n = new Set(m); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const alternarTodas = () => setMarcadas(todas ? new Set() : new Set(chaves));
  const LIMITE = 300;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-foreground mr-auto">
          {marcadasVisiveis.length
            ? <>{marcadasVisiveis.length} marcado{marcadasVisiveis.length > 1 ? "s" : ""} <span className="font-normal text-muted-foreground">de {rows.length}</span>
                <button type="button" className="ml-2 text-xs font-normal text-blue-600 hover:underline" onClick={() => setMarcadas(new Set())}>desmarcar</button></>
            : <>{rows.length} registro{rows.length !== 1 ? "s" : ""} <span className="font-normal text-muted-foreground text-xs">· marque na lista para exportar só alguns</span></>}
        </p>
        <BotoesExport rows={usar} nomeArquivo={nomeArquivo} colsPdf={colsPdf} titulo={titulo} disabled={disabled} />
        {extraAcoes?.(indices)}
      </div>
      <div className="rounded-xl border border-border/60 overflow-hidden">
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="bg-muted/80 backdrop-blur border-b border-border/60">
                <th className="w-10 pl-4 py-2.5">
                  <input type="checkbox" aria-label="Marcar todos" className="h-4 w-4 accent-blue-600 cursor-pointer" checked={todas}
                    ref={el => { if (el) el.indeterminate = !todas && marcadasVisiveis.length > 0; }} onChange={alternarTodas} disabled={!rows.length} />
                </th>
                {colsPdf.map(c => <th key={c} className="text-left px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground whitespace-nowrap">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, LIMITE).map((r, i) => {
                const k = chaves[i];
                const on = marcadas.has(k);
                return (
                  <tr key={String(k)} className={`border-b border-border/40 last:border-0 cursor-pointer ${on ? "bg-blue-50/70 dark:bg-blue-950/30" : "hover:bg-muted/30"}`} onClick={() => alternar(k)}>
                    <td className="pl-4 py-2" onClick={e => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Marcar ${r[colsPdf[0]]}`} className="h-4 w-4 accent-blue-600 cursor-pointer" checked={on} onChange={() => alternar(k)} />
                    </td>
                    {colsPdf.map((c, j) => (
                      <td key={c} className={`px-3 py-2 whitespace-nowrap ${j === 0 ? "font-semibold text-foreground" : "text-muted-foreground"}`}>{r[c] === "" || r[c] == null ? "—" : String(r[c])}</td>
                    ))}
                  </tr>
                );
              })}
              {!rows.length && (
                <tr><td colSpan={colsPdf.length + 1} className="text-center py-10 text-sm text-muted-foreground">Nenhum registro com esses filtros.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {rows.length > LIMITE && <p className="px-4 py-2 text-xs text-muted-foreground border-t">Mostrando os primeiros {LIMITE} na tela; a exportação leva todos os {rows.length}.</p>}
      </div>
    </div>
  );
}

// ── Botões de exportação ──────────────────────────────────────────────────────

function BotoesExport({
  rows,
  nomeArquivo,
  colsPdf,
  titulo,
  disabled,
}: {
  rows: Record<string, any>[];
  nomeArquivo: string;
  colsPdf: string[];
  titulo: string;
  disabled?: boolean;
}) {
  const canExport = rows.length > 0 && !disabled;

  function downloadCsv() {
    if (!canExport) return;
    const headers = Object.keys(rows[0]);
    const csvLines = [
      headers.join(";"),
      ...rows.map(r => headers.map(h => `"${String(r[h] ?? "").replace(/"/g, '""')}"`).join(";")),
    ];
    const blob = new Blob(["\uFEFF" + csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${nomeArquivo}.csv`; a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exportado com sucesso!");
  }

  function downloadExcel() {
    if (!canExport) return;
    const ws = XLSX.utils.json_to_sheet(rows);
    const headers = Object.keys(rows[0]);
    ws["!cols"] = headers.map(h => ({ wch: Math.max(h.length + 4, 14) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Relatório");
    XLSX.writeFile(wb, `${nomeArquivo}.xlsx`);
    toast.success("Excel exportado com sucesso!");
  }

  function downloadPdf() {
    if (!canExport) return;
    const now = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Bahia" });
    const tableRows = rows.map(r =>
      `<tr>${colsPdf.map(c => `<td>${r[c] ?? ""}</td>`).join("")}</tr>`
    ).join("");
    const html = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"><title>${titulo}</title>
<style>
  @page { size: A4 landscape; margin: 15mm 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', Arial, sans-serif; font-size: 10px; color: #1e293b; }
  .header { background: linear-gradient(135deg, #0f172a 0%, #1e3a5f 60%, #0f172a 100%); color: white; padding: 16px 20px; border-radius: 8px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
  .header h1 { font-size: 16px; font-weight: 800; }
  .header .meta { font-size: 9px; opacity: 0.7; margin-top: 4px; }
  .badge { background: rgba(245,158,11,0.2); border: 1px solid rgba(245,158,11,0.4); color: #fbbf24; padding: 4px 10px; border-radius: 20px; font-size: 9px; font-weight: 700; }
  .total { font-size: 9px; color: #64748b; margin-bottom: 10px; }
  table { width: 100%; border-collapse: collapse; }
  thead tr { background: #1e293b; color: white; }
  thead th { padding: 7px 8px; text-align: left; font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; white-space: nowrap; }
  tbody tr:nth-child(even) { background: #f8fafc; }
  tbody td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-size: 9.5px; }
  tbody td:first-child { font-weight: 600; }
  .footer { margin-top: 14px; font-size: 8px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 8px; }
</style></head><body>
<div class="header">
  <div><h1>${titulo}</h1><div class="meta">Gestão de RH · Gerado em ${now}</div></div>
  <div class="badge">${rows.length} registro${rows.length !== 1 ? "s" : ""}</div>
</div>
<p class="total">${rows.length} registro${rows.length !== 1 ? "s" : ""} encontrado${rows.length !== 1 ? "s" : ""}</p>
<table>
  <thead><tr>${colsPdf.map(c => `<th>${c}</th>`).join("")}</tr></thead>
  <tbody>${tableRows}</tbody>
</table>
<div class="footer">Gestão de RH — Sistema de Recursos Humanos · Salvador/BA · Documento gerado automaticamente</div>
</body></html>`;
    const win = window.open("", "_blank");
    if (!win) { toast.error("Bloqueio de pop-up detectado. Permita pop-ups para este site."); return; }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 400);
    toast.success("PDF pronto para impressão!");
  }

  return (
    <div className="flex flex-wrap gap-3 items-center">
      <Button onClick={downloadCsv} disabled={!canExport} variant="outline"
        className="gap-2 h-9 border-border/60 hover:border-primary/40 hover:bg-primary/5 text-sm">
        <FileText className="w-4 h-4 text-primary" /> CSV
      </Button>
      <Button onClick={downloadExcel} disabled={!canExport} variant="outline"
        className="gap-2 h-9 border-emerald-200 hover:border-emerald-400 hover:bg-emerald-50 text-emerald-700 text-sm">
        <FileSpreadsheet className="w-4 h-4" /> Excel
      </Button>
      <Button onClick={downloadPdf} disabled={!canExport} variant="outline"
        className="gap-2 h-9 border-red-200 hover:border-red-400 hover:bg-red-50 text-red-700 text-sm">
        <FileDown className="w-4 h-4" /> PDF
      </Button>
    </div>
  );
}


// ── Seção de módulo ───────────────────────────────────────────────────────────

function ModuloSection({ titulo, descricao, children }: { titulo: string; descricao: string; children: React.ReactNode }) {
  return (
    <Card className="border border-border/60 rounded-xl overflow-hidden" style={{ boxShadow: "0 2px 8px oklch(0.145 0.03 245 / 0.06)" }}>
      <CardHeader className="pb-3 px-5 pt-4 border-b border-border/60 bg-muted/20">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <CardTitle className="text-sm font-bold text-foreground">{titulo}</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">{descricao}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-5 space-y-4">{children}</CardContent>
    </Card>
  );
}

// ── Abas de módulos ───────────────────────────────────────────────────────────

const MODULOS = [
  { id: "colaboradores", label: "Colaboradores", icon: Users, color: "oklch(0.45 0.14 248)", bg: "bg-blue-50", border: "border-blue-200", text: "text-blue-700" },
  { id: "ferias", label: "Férias", icon: CalendarDays, color: "#059669", bg: "bg-blue-50", border: "border-blue-200", text: "text-blue-700" },
  { id: "historico", label: "Histórico de Férias", icon: CalendarCheck, color: "#7c3aed", bg: "bg-violet-50", border: "border-violet-200", text: "text-violet-700" },
  { id: "atestados", label: "Atestados", icon: Stethoscope, color: "#dc2626", bg: "bg-red-50", border: "border-red-200", text: "text-red-700" },
  { id: "abonos", label: "Abonos", icon: CalendarCheck, color: "#d97706", bg: "bg-blue-50", border: "border-blue-200", text: "text-blue-700" },
  { id: "beneficios", label: "Benefícios VR/VT", icon: Heart, color: "#db2777", bg: "bg-pink-50", border: "border-pink-200", text: "text-pink-700" },
  { id: "seguro", label: "Seguro de Vida", icon: ShieldCheck, color: "#0891b2", bg: "bg-cyan-50", border: "border-cyan-200", text: "text-cyan-700" },
] as const;

type ModuloId = typeof MODULOS[number]["id"];

// ── Módulo: Colaboradores ─────────────────────────────────────────────────────

/** Baixa as fichas de registro dos escolhidos num PDF só (para imprimir de uma vez). */
function BotaoFichas({ ids }: { ids: number[] }) {
  const [baixando, setBaixando] = useState(false);
  const MAX = 60;
  async function baixar() {
    if (!ids.length) return;
    if (ids.length > MAX) { toast.error(`São ${ids.length} pessoas. Escolha setores ou marque na lista (até ${MAX} fichas por vez).`); return; }
    setBaixando(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const token = localStorage.getItem("gf_sys_token");
      if (token) headers.Authorization = `Bearer ${token}`;
      const resp = await fetch("/api/colaboradores/fichas", { method: "POST", credentials: "include", headers, cache: "no-store", body: JSON.stringify({ ids }) });
      if (!resp.ok) {
        const msg = resp.status === 401 ? "Sua sessão expirou. Entre novamente." : ((await resp.json().catch(() => null))?.error ?? "Não foi possível gerar as fichas.");
        throw new Error(msg);
      }
      const blob = await resp.blob();
      const nome = /filename="([^"]+)"/.exec(resp.headers.get("Content-Disposition") ?? "")?.[1] ?? "Fichas_de_Registro.pdf";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = nome;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      const geradas = Number(resp.headers.get("X-Fichas-Geradas") ?? ids.length);
      const sem = Number(resp.headers.get("X-Fichas-Sem-Modelo") ?? 0);
      toast.success(`${geradas} ficha${geradas > 1 ? "s" : ""} num PDF só, pronta${geradas > 1 ? "s" : ""} para imprimir.${sem ? ` ${sem} sem modelo de ficha ficaram de fora.` : ""}`);
    } catch (e) {
      toast.error((e as Error).message || "Não foi possível gerar as fichas.");
    } finally {
      setBaixando(false);
    }
  }
  return (
    <Button onClick={baixar} disabled={!ids.length || baixando} className="gap-2 h-9 text-sm bg-blue-600 hover:bg-blue-500 text-white">
      <Printer className="w-4 h-4" />{baixando ? "Gerando fichas..." : `Ficha${ids.length !== 1 ? "s" : ""} de registro (${ids.length})`}
    </Button>
  );
}

function ModuloColaboradores() {
  const [filtro, setFiltro] = useState<FiltroComum>({ ...FILTRO_VAZIO });
  const [statusFiltro, setStatusFiltro] = useState<"todos" | "ativo" | "inativo">("ativo");
  const { data } = trpc.colaboradores.exportCsv.useQuery(paramsServidor(filtro));

  const filtrados = aplicarFiltro(data ?? [], filtro, { setorId: c => c.setorId, setorNome: c => c.setorNome, colaboradorId: c => c.id });
  const dadosFiltrados = filtrados.filter(c => statusFiltro === "todos" ? true : statusFiltro === "ativo" ? c.status === "ativo" : c.status !== "ativo");
  const totalAtivos = filtrados.filter(c => c.status === "ativo").length;
  const totalInativos = filtrados.length - totalAtivos;

  const rows = dadosFiltrados.map(c => ({
    "Código": c.codigo ?? "",
    "Nome": c.nome,
    "Empresa": c.empresaNome ?? "",
    "Setor": c.setorNome ?? "",
    "Status": c.status === "ativo" ? "Ativo" : "Inativo",
    "Admissão": fmtDate(c.admissao),
    "Data de Nascimento": fmtDate(c.dataNascimento),
    "CPF": c.cpf ?? "",
    "RG": c.rg ?? "",
    "Expedição RG": fmtDate(c.rgExpedicao),
    "Órgão Expedidor": c.rgOrgaoExpedidor ?? "",
    "Nome do Pai": c.nomePai ?? "",
    "Nome da Mãe": c.nomeMae ?? "",
    "Telefone": c.telefone ?? "",
    "E-mail Corporativo": c.emailCorporativo ?? "",
    "Cargo": c.cargo ?? "",
    "CTPS": c.ctpsDigital ? `Digital (CPF: ${c.ctpsNumero ?? ""})` : `Física — Nº ${c.ctpsNumero ?? ""} Série ${c.ctpsSerie ?? ""}`,
    "Título de Eleitor": c.tituloEleitor ?? "",
    "Endereço": [
      c.enderecoLogradouro, c.enderecoNumero, c.enderecoComplemento,
      c.enderecoBairro, c.enderecoCidade, c.enderecoEstado, c.enderecoCep
    ].filter(Boolean).join(", "),
    "Contato Emergência": c.contatoEmergenciaNome ?? "",
    "Tel. Emergência": c.contatoEmergenciaTelefone ?? "",
  }));
  const ids = dadosFiltrados.map(c => c.id);
  return (
    <ModuloSection titulo="Colaboradores" descricao="Dados cadastrais e fichas de registro — escolha setores e pessoas">
      <div className="flex items-center gap-1 p-1 rounded-xl bg-muted/50 border border-border/50 w-fit">
        {([
          { value: "ativo", label: "Ativos", count: totalAtivos },
          { value: "inativo", label: "Inativos", count: totalInativos },
          { value: "todos", label: "Todos", count: filtrados.length },
        ] as const).map(tab => (
          <button key={tab.value} type="button" onClick={() => setStatusFiltro(tab.value)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              statusFiltro === tab.value ? "bg-background text-foreground shadow-sm border border-border/60" : "text-muted-foreground hover:text-foreground"}`}>
            {tab.label}
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">{tab.count}</span>
          </button>
        ))}
      </div>
      <FiltrosComuns value={filtro} onChange={setFiltro} semAno />
      <ResultadoExport rows={rows} chaves={ids} nomeArquivo={`relatorio-colaboradores-${statusFiltro}`}
        titulo={`Relatório de Colaboradores — ${statusFiltro === "ativo" ? "Ativos" : statusFiltro === "inativo" ? "Inativos" : "Todos"}`}
        colsPdf={["Nome", "Empresa", "Setor", "Status", "Admissão", "Data de Nascimento", "CPF", "RG", "Cargo", "Telefone"]}
        extraAcoes={indices => <BotaoFichas ids={indices.map(i => ids[i])} />} />
    </ModuloSection>
  );
}

// ── Módulo: Férias (situação atual) ──────────────────────────────────────────

function ModuloFerias() {
  const [filtro, setFiltro] = useState<FiltroComum>({ ...FILTRO_VAZIO });
  const { data } = trpc.colaboradores.exportCsv.useQuery(paramsServidor(filtro));
  const lista = aplicarFiltro((data ?? []).filter(c => c.status === "ativo"), filtro, { setorId: c => c.setorId, setorNome: c => c.setorNome, colaboradorId: c => c.id });
  const rows = lista.map(c => ({
    "Nome": c.nome,
    "Empresa": c.empresaNome ?? "",
    "Setor": c.setorNome ?? "",
    "Admissão": fmtDate(c.admissao),
    "Período Aquisitivo": fmtDate(c.periodoAquisitivo),
    "Vencimento": fmtDate(c.vencimento),
    "Data Limite": fmtDate(c.dataLimite),
    "Dias de Direito": c.diasDireito ?? "",
    "Saldo (dias)": c.saldo ?? "",
    "Venda 10 dias": c.venda10 === "SIM" ? "Sim" : "Não",
    "Fracionada": c.fracionada ?? "",
    "Planejamento 1": c.planejamento1 ?? "",
    "Planejamento 2": c.planejamento2 ?? "",
    "Planejamento 3": c.planejamento3 ?? "",
    "Observações": c.observacoes ?? "",
  }));
  return (
    <ModuloSection titulo="Férias — Situação Atual" descricao="Saldo, vencimentos e planejamentos de férias dos colaboradores ativos">
      <FiltrosComuns value={filtro} onChange={setFiltro} semAno />
      <ResultadoExport rows={rows} chaves={lista.map(c => c.id)} nomeArquivo="relatorio-ferias" titulo="Relatório de Férias — Situação Atual"
        colsPdf={["Nome", "Empresa", "Setor", "Admissão", "Período Aquisitivo", "Vencimento", "Data Limite", "Saldo (dias)"]} />
    </ModuloSection>
  );
}

// ── Módulo: Histórico de Férias ───────────────────────────────────────────────

function ModuloHistoricoFerias() {
  const [filtro, setFiltro] = useState<FiltroComum>({ ...FILTRO_VAZIO });
  const { data } = trpc.historicoFerias.exportar.useQuery(paramsServidor(filtro, true));
  const lista = aplicarFiltro(data ?? [], filtro, { setorId: h => h.setorId, setorNome: h => h.setorNome, colaboradorId: h => h.colaboradorId });
  const rows = lista.map(h => ({
    "Colaborador": h.colaboradorNome ?? "",
    "Empresa": h.empresaNome ?? "",
    "Setor": h.setorNome ?? "",
    "Saída": fmtDate(h.dataSaida),
    "Retorno": fmtDate(h.dataRetorno),
    "Dias Gozados": h.diasGozados,
    "Venda 10 dias": h.venda10 === "SIM" ? "Sim" : "Não",
    "Dias Vendidos": h.diasVendidos ?? 0,
    "Período Ref.": h.periodoRef ?? "",
    "Observação": h.observacao ?? "",
    "Registrado por": h.createdByNome ?? "",
  }));
  return (
    <ModuloSection titulo="Histórico de Férias" descricao="Períodos de férias já gozados pelos colaboradores">
      <FiltrosComuns value={filtro} onChange={setFiltro} />
      <ResultadoExport rows={rows} chaves={lista.map(h => h.id)} nomeArquivo="relatorio-historico-ferias" titulo="Relatório de Histórico de Férias"
        colsPdf={["Colaborador", "Empresa", "Setor", "Saída", "Retorno", "Dias Gozados", "Venda 10 dias", "Período Ref."]} />
    </ModuloSection>
  );
}

// ── Módulo: Atestados ─────────────────────────────────────────────────────────

function ModuloAtestados() {
  const [filtro, setFiltro] = useState<FiltroComum>({ ...FILTRO_VAZIO });
  const TIPO_LABEL: Record<string, string> = { medico: "Médico", odontologico: "Odontológico", acompanhante: "Acompanhante", outros: "Outros" };
  const { data } = trpc.atestados.exportar.useQuery(paramsServidor(filtro, true));
  const lista = aplicarFiltro(data ?? [], filtro, { setorId: a => a.setorId, setorNome: a => a.setorNome, colaboradorId: a => a.colaboradorId });
  const rows = lista.map(a => ({
    "Colaborador": a.colaboradorNome ?? "",
    "Empresa": a.empresaNome ?? "",
    "Setor": a.setorNome ?? "",
    "Início": fmtDate(a.dataInicio),
    "Fim": fmtDate(a.dataFim),
    "Dias Afastamento": a.diasAfastamento,
    "Tipo": TIPO_LABEL[a.tipo] ?? a.tipo,
    "CID": a.cid ?? "",
    "Médico": a.medico ?? "",
    "Observação": a.observacao ?? "",
    "Registrado por": a.createdByNome ?? "",
  }));
  return (
    <ModuloSection titulo="Atestados Médicos" descricao="Afastamentos por atestado médico, odontológico e outros">
      <FiltrosComuns value={filtro} onChange={setFiltro} />
      <ResultadoExport rows={rows} chaves={lista.map(a => a.id)} nomeArquivo="relatorio-atestados" titulo="Relatório de Atestados"
        colsPdf={["Colaborador", "Empresa", "Setor", "Início", "Fim", "Dias Afastamento", "Tipo", "CID", "Médico"]} />
    </ModuloSection>
  );
}

// ── Módulo: Abonos ────────────────────────────────────────────────────────────

function ModuloAbonos() {
  const [filtro, setFiltro] = useState<FiltroComum>({ ...FILTRO_VAZIO });
  const { data } = trpc.abonos.exportar.useQuery(paramsServidor(filtro, true));
  const lista = aplicarFiltro(data ?? [], filtro, { setorId: a => a.setorId, setorNome: a => a.setorNome, colaboradorId: a => a.colaboradorId });
  const rows = lista.map(a => ({
    "Colaborador": a.colaboradorNome ?? "",
    "Empresa": a.empresaNome ?? "",
    "Setor": a.setorNome ?? "",
    "Ano Referência": a.anoReferencia,
    "Data Abono 1": fmtDate(a.dataAbono),
    "Data Abono 2": fmtDate(a.dataAbono2),
    "Dias Abonados": a.diasAbonados,
    "Observação": a.observacao ?? "",
    "Registrado por": a.createdByNome ?? "",
  }));
  return (
    <ModuloSection titulo="Abonos Sociais" descricao="Dias de folga abonados por colaborador (2 dias/ano)">
      <FiltrosComuns value={filtro} onChange={setFiltro} />
      <ResultadoExport rows={rows} chaves={lista.map(a => a.id)} nomeArquivo="relatorio-abonos" titulo="Relatório de Abonos Sociais"
        colsPdf={["Colaborador", "Empresa", "Setor", "Ano Referência", "Data Abono 1", "Data Abono 2", "Dias Abonados"]} />
    </ModuloSection>
  );
}

// ── Módulo: Benefícios ────────────────────────────────────────────────────────

function ModuloBeneficios() {
  const [filtro, setFiltro] = useState<FiltroComum>({ ...FILTRO_VAZIO });
  const { data } = trpc.beneficios.exportar.useQuery(paramsServidor(filtro));
  const lista = aplicarFiltro(data ?? [], filtro, { setorId: b => (b as any).setorId, setorNome: b => b.setorNome, colaboradorId: b => b.id });
  const rows = lista.map(b => ({
    "Colaborador": b.nome,
    "Empresa": b.empresaNome ?? "",
    "Setor": b.setorNome ?? "",
    "Setor Benefício": b.setorBeneficio ?? "",
    "VR (R$)": fmtMoney(b.valorVR),
    "VT (R$)": fmtMoney(b.valorVT),
    "Auxílio Veículo (R$)": fmtMoney(b.auxilioVeiculo),
  }));
  return (
    <ModuloSection titulo="Benefícios VR/VT" descricao="Vale-refeição, vale-transporte e auxílio veículo dos colaboradores">
      <FiltrosComuns value={filtro} onChange={setFiltro} semAno />
      <ResultadoExport rows={rows} chaves={lista.map(b => b.id)} nomeArquivo="relatorio-beneficios" titulo="Relatório de Benefícios VR/VT"
        colsPdf={["Colaborador", "Empresa", "Setor", "Setor Benefício", "VR (R$)", "VT (R$)", "Auxílio Veículo (R$)"]} />
    </ModuloSection>
  );
}

// ── Módulo: Seguro de Vida ────────────────────────────────────────────────────

function ModuloSeguroVida() {
  const [filtro, setFiltro] = useState<FiltroComum>({ ...FILTRO_VAZIO });
  const [seguro, setSeguro] = useState<"com" | "sem" | "todos">("todos");
  const { data } = trpc.seguroVida.exportar.useQuery({ ...(paramsServidor(filtro) ?? {}), seguro });
  const lista = aplicarFiltro(data ?? [], filtro, { setorId: s => (s as any).setorId, setorNome: s => s.setorNome, colaboradorId: s => s.id });
  const rows = lista.map(s => ({
    "Colaborador": s.nome,
    "Empresa": s.empresaNome ?? "",
    "Setor": s.setorNome ?? "",
    "Tem Seguro": s.temSeguroVida ? "Sim" : "Não",
    "Valor Seguro (R$)": fmtMoney(s.valorSeguroVida),
  }));
  const extraSlot = (
    <Campo rotulo="Seguro">
      <Select value={seguro} onValueChange={v => setSeguro(v as any)}>
        <SelectTrigger className="w-36 h-9"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="todos">Todos</SelectItem>
          <SelectItem value="com">Com seguro</SelectItem>
          <SelectItem value="sem">Sem seguro</SelectItem>
        </SelectContent>
      </Select>
    </Campo>
  );
  return (
    <ModuloSection titulo="Seguro de Vida" descricao="Apólices e valores de seguro de vida dos colaboradores">
      <FiltrosComuns value={filtro} onChange={setFiltro} semAno extraSlot={extraSlot} />
      <ResultadoExport rows={rows} chaves={lista.map(s => s.id)} nomeArquivo="relatorio-seguro-vida" titulo="Relatório de Seguro de Vida"
        colsPdf={["Colaborador", "Empresa", "Setor", "Tem Seguro", "Valor Seguro (R$)"]} />
    </ModuloSection>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function Relatorio() {
  const [abaAtiva, setAbaAtiva] = useState<ModuloId>("colaboradores");
  const { data: stats } = trpc.dashboard.stats.useQuery();
  const { data: statusPorSetor } = trpc.dashboard.statusPorSetor.useQuery();

  const modulo = MODULOS.find(m => m.id === abaAtiva)!;

  return (
    <div className="space-y-4 animate-fade-in-up">

      {/* Header */}
      <div className="rounded-2xl overflow-hidden" style={{
        background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)",
        border: "1px solid oklch(0.25 0.09 252)",
        boxShadow: "0 4px 24px oklch(0.22 0.08 250 / 0.18)"
      }}>
        <div className="px-6 py-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))", boxShadow: "0 4px 12px oklch(0.45 0.18 250 / 0.30)" }}>
            <BarChart3 className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Relatórios</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.65 0.008 240)" }}>Escolha o módulo, filtre por setores e pessoas, confira a lista e exporte em CSV, Excel ou PDF</p>
          </div>
        </div>
      </div>

      {/* Cards de resumo */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Colaboradores Ativos", value: stats?.ativos ?? "—", color: "border-l-primary", bg: "bg-primary/5", text: "text-primary" },
          { label: "Férias Vencidas", value: stats?.vencidas ?? "—", color: "border-l-red-500", bg: "bg-red-50", text: "text-red-600" },
          { label: "Vencem em 30 dias", value: stats?.vence30 ?? "—", color: "border-l-orange-500", bg: "bg-orange-50", text: "text-orange-600" },
          { label: "Vencem em 90 dias", value: stats?.vence90 ?? "—", color: "border-l-blue-500", bg: "bg-blue-50", text: "text-blue-600" },
        ].map(item => (
          <div key={item.label} className={`rounded-xl border border-l-4 ${item.color} border-border/60 ${item.bg} px-4 py-3`}
            style={{ boxShadow: "0 1px 3px oklch(0.145 0.03 245 / 0.06)" }}>
            <p className={`text-2xl font-bold ${item.text}`} style={{ fontFamily: "var(--font-display)" }}>{item.value}</p>
            <p className="text-xs font-medium text-muted-foreground mt-1">{item.label}</p>
          </div>
        ))}
      </div>

      {/* Abas de módulos */}
      <div>
        <div className="flex gap-1 mb-4 p-1 rounded-xl bg-muted/50 border border-border/50 overflow-x-auto">
          {MODULOS.map(m => {
            const Icon = m.icon;
            const active = abaAtiva === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setAbaAtiva(m.id)}
                type="button"
                aria-pressed={active}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
                  active ? "bg-background text-foreground shadow-sm border border-border/60" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="w-4 h-4" style={{ color: active ? m.color : undefined }} />
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Conteúdo da aba ativa */}
        <div key={abaAtiva}>
          {abaAtiva === "colaboradores" && <ModuloColaboradores />}
          {abaAtiva === "ferias" && <ModuloFerias />}
          {abaAtiva === "historico" && <ModuloHistoricoFerias />}
          {abaAtiva === "atestados" && <ModuloAtestados />}
          {abaAtiva === "abonos" && <ModuloAbonos />}
          {abaAtiva === "beneficios" && <ModuloBeneficios />}
          {abaAtiva === "seguro" && <ModuloSeguroVida />}
        </div>
      </div>

      {/* Tabela de situação por setor — sempre visível */}
      <Card className="border border-border/60 rounded-xl overflow-hidden" style={{ boxShadow: "0 2px 8px oklch(0.145 0.03 245 / 0.06)" }}>
        <CardHeader className="pb-3 px-5 pt-4 border-b border-border/60 bg-muted/20">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-primary" />
            Situação Geral por Setor
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Empresa</th>
                  <th className="text-left px-4 py-3 font-medium text-muted-foreground">Setor</th>
                  <th className="text-center px-4 py-3 font-medium text-muted-foreground">Total</th>
                  <th className="text-center px-4 py-3 font-medium text-muted-foreground">Vencidas</th>
                  <th className="text-center px-4 py-3 font-medium text-muted-foreground">Vencem 30d</th>
                  <th className="text-center px-4 py-3 font-medium text-muted-foreground">Saldo Médio</th>
                  <th className="text-center px-4 py-3 font-medium text-muted-foreground">Situação</th>
                </tr>
              </thead>
              <tbody>
                {(statusPorSetor ?? []).map((s, idx) => (
                  <tr key={s.setorId} className={`border-b border-border row-hover ${idx % 2 === 1 ? "bg-muted/10" : ""}`}>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-xs font-medium bg-primary/8 text-primary border border-primary/15">
                        {s.empresaNome}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-foreground">{s.setorNome}</td>
                    <td className="px-4 py-3 text-center">{s.total}</td>
                    <td className="px-4 py-3 text-center">
                      {s.vencidas > 0
                        ? <Badge className="text-xs border bg-red-100 text-red-700 border-red-200">{s.vencidas}</Badge>
                        : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {s.vence30 > 0
                        ? <Badge className="text-xs border bg-orange-100 text-orange-700 border-orange-200">{s.vence30}</Badge>
                        : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-center">{s.saldoMedio} dias</td>
                    <td className="px-4 py-3 text-center">
                      {s.vencidas > 0 ? (
                        <div className="flex items-center justify-center gap-1 text-red-600">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span className="text-xs font-medium">Crítico</span>
                        </div>
                      ) : s.vence30 > 0 ? (
                        <div className="flex items-center justify-center gap-1 text-orange-600">
                          <Clock className="w-3.5 h-3.5" />
                          <span className="text-xs font-medium">Atenção</span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-1 text-blue-600">
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span className="text-xs font-medium">Em dia</span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
