import { useMemo, useState } from "react";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { usePessoasAtivas, FiltroSetores, EscolherPessoas, useSelecao, CaixaGrupo, hojeISO } from "@/components/AuxiliosLote";
import { trpc } from "@/lib/trpc";
import { PrivacyValue } from "@/components/PrivacyValue";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { InputMoeda } from "@/components/InputMoeda";
import {
  Laptop, Baby, Award, Search, CheckCircle, Clock, XCircle,
  AlertTriangle, Bell, DollarSign, Users, Gift, Edit2, Pencil, Plus, UserMinus, Trash2,
} from "lucide-react";

const EMPRESAS = ["FREIRE", "JOANES", "SUDOESTE", "SOLAR"] as const;
import { SALARIO_BASE_CRECHE, calcularValorCreche, valoresCreche, faixaCreche, modalidadeCreche, observacaoComModalidade } from "@shared/const";

// ─── Helpers ──────────────────────────────────────────────────────────────────
function toDateNasc(d: Date | string | null | undefined): Date | null {
  if (!d) return null;
  if (d instanceof Date) return new Date(d);
  const s = String(d);
  return new Date(s.includes("T") ? s : s + "T12:00:00");
}
function calcAnosCompletos(d: Date | string | null | undefined): number | null {
  const dt = toDateNasc(d);
  if (!dt || isNaN(dt.getTime())) return null;
  const hoje = new Date();
  let anos = hoje.getFullYear() - dt.getFullYear();
  const m = hoje.getMonth() - dt.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < dt.getDate())) anos--;
  return anos;
}
/** Piso da categoria gravado (o RH pode trocar na tela ou pela Júlia). */
function usePisoCreche(): number {
  const { data } = trpc.auxiliosBonus.pisoCreche.useQuery(undefined, { staleTime: 60_000 });
  return data?.piso ?? SALARIO_BASE_CRECHE;
}
function calcValorCreche(d: Date | string | null | undefined, piso: number = SALARIO_BASE_CRECHE): number | null {
  if (!d) return null;
  const v = calcularValorCreche(typeof d === "string" ? d.slice(0, 10) : d, undefined, piso);
  return v > 0 ? v : null;
}
function labelFaixaCreche(d: Date | string | null | undefined): string {
  if (!d) return "";
  const f = faixaCreche(typeof d === "string" ? d.slice(0, 10) : d);
  return f === "0-24" ? "30% — até 24 meses" : f === "24-60" ? "20% — 24 meses e 1 dia a 5 anos" : "Fora da faixa (mais de 5 anos)";
}
const fmtPiso = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Escolha Creche / Babá (mesma regra de valores). */
function EscolhaModalidade({ valor, onChange }: { valor: "creche" | "baba"; onChange: (v: "creche" | "baba") => void }) {
  return (
    <div>
      <label className="text-xs text-muted-foreground mb-1 block">Tipo de auxílio</label>
      <div role="group" aria-label="Tipo de auxílio" className="inline-flex overflow-hidden rounded-md border border-border">
        {(["creche", "baba"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={valor === m} onClick={() => onChange(m)}
            className={`h-8 px-4 text-xs font-semibold transition-colors ${valor === m ? "bg-purple-600 text-white" : "bg-background text-foreground hover:bg-muted"}`}>
            {m === "creche" ? "Creche" : "Babá"}
          </button>
        ))}
      </div>
      {valor === "baba" && (
        <p className="mt-1.5 rounded-md bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Reembolso só com comprovação fiscal das despesas e com a criança aos cuidados de profissional inscrita como autônoma ou de empregado doméstico registrado.
        </p>
      )}
    </div>
  );
}
function calcIdade(d: Date | string | null | undefined): number | null {
  const dt = toDateNasc(d);
  if (!dt || isNaN(dt.getTime())) return null;
  const hoje = new Date();
  let idade = hoje.getFullYear() - dt.getFullYear();
  const m = hoje.getMonth() - dt.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < dt.getDate())) idade--;
  return idade;
}
function fmtDate(d: Date | string | null | undefined) {
  if (!d) return "—";
  const dt = toDateNasc(d);
  if (!dt || isNaN(dt.getTime())) return "—";
  return dt.toLocaleDateString("pt-BR");
}
function fmtMoeda(v: number | string | null | undefined) {
  return Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function Initials({ nome }: { nome: string }) {
  const parts = (nome ?? "?").trim().split(" ");
  const ini = parts.length >= 2 ? parts[0][0] + parts[parts.length - 1][0] : parts[0][0];
  return (
    <div
      className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
      style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}
    >
      {ini.toUpperCase()}
    </div>
  );
}
function EmpresaBadge({ empresa }: { empresa: string }) {
  return (
    <span
      className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold whitespace-nowrap"
      style={{ background: "oklch(0.97 0.02 245)", color: "oklch(0.4 0.1 245)" }}
    >
      {empresa}
    </span>
  );
}
type AbaId = "notebook" | "creche" | "bonus";

// ─── Ações em lote e inclusão ─────────────────────────────────────────────────
const empresaDoEnum = (nome: string | null | undefined) => {
  const n = (nome ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  return EMPRESAS.find((e) => n.includes(e)) ?? "";
};
type CtxLote = { setorIds: number[]; pessoas: ReturnType<typeof usePessoasAtivas>; isAdmin: boolean };
const noSetor = (ctx: CtxLote, colabId: number | null | undefined) =>
  !ctx.setorIds.length || (!!colabId && ctx.setorIds.includes(ctx.pessoas.porId.get(colabId)?.setorId ?? -1));
const setorDe = (ctx: CtxLote, colabId: number | null | undefined) => (colabId ? ctx.pessoas.porId.get(colabId)?.setorNome : null) ?? null;

function LinhaLote({ id, rotulo, marcado, onMarcar, children }: { id: string; rotulo: string; marcado: boolean; onMarcar: (b: boolean) => void; children: React.ReactNode }) {
  return (
    <div className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${marcado ? "border-blue-300 bg-blue-50/50 dark:bg-blue-950/20" : ""}`}>
      <input id={`lote-${id}`} type="checkbox" className="h-4 w-4 accent-blue-600" checked={marcado} onChange={(e) => onMarcar(e.target.checked)} />
      <label htmlFor={`lote-${id}`} className="text-sm flex-1 cursor-pointer">{rotulo}</label>
      <div className="w-40">{children}</div>
    </div>
  );
}

function ApagarRegistros({ aba, alvos, onClose, onApagado }: {
  aba: AbaId; alvos: { id: number; nome: string }[]; onClose: () => void; onApagado?: () => void;
}) {
  const utils = trpc.useUtils();
  const m = trpc.auxiliosBonus.lote.apagar.useMutation({
    onSuccess: (r) => {
      toast.success(aba === "bonus" ? `${r.apagados} registro(s) apagado(s).` : `Apagado: ${r.apagados} ${r.apagados === 1 ? "pessoa" : "pessoas"}.`);
      utils.auxiliosBonus.notebookAtivos.invalidate(); utils.auxiliosBonus.crecheAtivos.invalidate(); utils.auxiliosBonus.bonusPanel.invalidate();
      onApagado?.(); onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  const n = alvos.length;
  return (
    <Dialog open={n > 0} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><Trash2 className="w-4 h-4 text-red-600" /> Apagar {n === 1 ? "este registro" : `${n} registros`} do painel?</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">
          Sai só da lista deste painel. <strong>Na Movimentação do Mês continua tudo registrado.</strong>
          {aba !== "bonus" && <> Se a pessoa for incluída de novo depois, volta a aparecer aqui.</>}
        </p>
        <div className="rounded-lg border bg-muted/30 px-3 py-2 max-h-36 overflow-y-auto text-xs space-y-0.5">
          {alvos.map((a) => <p key={a.id}>{a.nome}</p>)}
        </div>
        <div className="flex gap-2 justify-end mt-2">
          <Button variant="outline" size="sm" onClick={onClose}>Cancelar</Button>
          <Button size="sm" variant="destructive" disabled={m.isPending} onClick={() => m.mutate({ aba, ids: alvos.map((a) => a.id) })}>
            {m.isPending && <Spinner className="w-3 h-3 mr-1" />}Apagar {n === 1 ? "" : n}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function BarraLote({ aba, linhas, sel, nomeDe }: {
  aba: AbaId; linhas: any[]; sel: ReturnType<typeof useSelecao>; nomeDe: (r: any) => string;
}) {
  const utils = trpc.useUtils();
  const escolhidos = linhas.filter((r) => sel.tem(r.id));
  const [editar, setEditar] = useState(false);
  const [remover, setRemover] = useState(false);
  const [apagar, setApagar] = useState(false);
  const [marcar, setMarcar] = useState({ valor: false, data: false, status: false });
  const [form, setForm] = useState({ valor: "", dataInicio: hojeISO(), status: "pago" as "pendente" | "pago" | "cancelado", dataPago: hojeISO(), dataRemover: hojeISO() });
  const recarregar = () => { utils.auxiliosBonus.notebookAtivos.invalidate(); utils.auxiliosBonus.crecheAtivos.invalidate(); utils.auxiliosBonus.bonusPanel.invalidate(); };
  const mEditar = trpc.auxiliosBonus.lote.editar.useMutation({
    onSuccess: (r) => { toast.success(`${r.atualizados} registro(s) atualizado(s).`); recarregar(); setEditar(false); sel.limpar(); setMarcar({ valor: false, data: false, status: false }); },
    onError: (e) => toast.error(e.message),
  });
  const mRemover = trpc.auxiliosBonus.lote.remover.useMutation({
    onSuccess: (r) => { toast.success(`${r.removidos} pessoa(s) tirada(s) do auxílio.`); recarregar(); setRemover(false); sel.limpar(); },
    onError: (e) => toast.error(e.message),
  });
  if (!escolhidos.length) return null;
  const ids = escolhidos.map((r) => r.id);
  const nomes = escolhidos.map(nomeDe);
  const aplicar = () => {
    const v = parseFloat(String(form.valor).replace(",", "."));
    if (marcar.valor && (isNaN(v) || v <= 0)) { toast.error("Informe o novo valor."); return; }
    mEditar.mutate({
      aba, ids,
      valor: marcar.valor ? v : undefined,
      dataInicio: aba === "notebook" && marcar.data ? form.dataInicio : undefined,
      status: aba === "bonus" && marcar.status ? form.status : undefined,
      dataPagamentoEfetivo: aba === "bonus" && marcar.status && form.status === "pago" ? form.dataPago : undefined,
    });
  };
  const algumMarcado = marcar.valor || (aba === "notebook" && marcar.data) || (aba === "bonus" && marcar.status);
  return (
    <>
      <div className="sticky top-2 z-20 rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-950/60 dark:border-blue-900 px-4 py-2.5 shadow-md flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-blue-900 dark:text-blue-100 flex-1 min-w-[180px]">
          {escolhidos.length} selecionado{escolhidos.length > 1 ? "s" : ""}
          {escolhidos.length <= 3 && <span className="font-normal text-blue-800/80 dark:text-blue-200/80"> · {nomes.join(", ")}</span>}
        </p>
        <Button size="sm" className="h-8 gap-1.5 bg-blue-600 hover:bg-blue-500 text-white" onClick={() => setEditar(true)}>
          <Edit2 className="w-3.5 h-3.5" /> Editar selecionados
        </Button>
        {aba !== "bonus" && (
          <Button size="sm" variant="outline" className="h-8 gap-1.5 border-red-200 text-red-700 hover:bg-red-50" onClick={() => setRemover(true)}>
            <UserMinus className="w-3.5 h-3.5" /> Tirar do auxílio
          </Button>
        )}
        <Button size="sm" variant="outline" className="h-8 gap-1.5 border-red-200 text-red-700 hover:bg-red-50" onClick={() => setApagar(true)}>
          <Trash2 className="w-3.5 h-3.5" /> Apagar
        </Button>
        <Button size="sm" variant="ghost" className="h-8" onClick={sel.limpar}>Limpar seleção</Button>
      </div>
      {apagar && <ApagarRegistros aba={aba} alvos={escolhidos.map((r) => ({ id: r.id, nome: nomeDe(r) }))} onClose={() => setApagar(false)} onApagado={sel.limpar} />}

      <Dialog open={editar} onOpenChange={(o) => { if (!o) setEditar(false); }}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><Edit2 className="w-4 h-4 text-blue-600" /> Editar {escolhidos.length} registro{escolhidos.length > 1 ? "s" : ""}</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground -mt-1">Marque só o que quer mudar; o resto fica como está.</p>
          <div className="space-y-2">
            <LinhaLote marcado={marcar.valor} onMarcar={(b) => setMarcar((m) => ({ ...m, valor: b }))} id="valor" rotulo={aba === "bonus" ? "Valor do bônus" : "Valor mensal"}>
              <InputMoeda className="h-8 text-sm" value={form.valor} disabled={!marcar.valor} placeholder={aba === "notebook" ? "150,00" : aba === "bonus" ? "1.000,00" : "0,00"} onValorChange={(v) => setForm((f) => ({ ...f, valor: v }))} />
            </LinhaLote>
            {aba === "creche" && marcar.valor && <p className="text-[11px] text-amber-700 px-1">Na creche o total da tela continua calculado pela idade da criança; este valor fica gravado no registro.</p>}
            {aba === "notebook" && (
              <LinhaLote marcado={marcar.data} onMarcar={(b) => setMarcar((m) => ({ ...m, data: b }))} id="data" rotulo="Data de início">
                <Input type="date" className="h-8 text-sm" value={form.dataInicio} disabled={!marcar.data} onChange={(e) => setForm((f) => ({ ...f, dataInicio: e.target.value }))} />
              </LinhaLote>
            )}
            {aba === "bonus" && (
              <>
                <LinhaLote marcado={marcar.status} onMarcar={(b) => setMarcar((m) => ({ ...m, status: b }))} id="status" rotulo="Situação">
                  <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v as any }))} disabled={!marcar.status}>
                    <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pago">Pago</SelectItem>
                      <SelectItem value="pendente">Pendente</SelectItem>
                      <SelectItem value="cancelado">Cancelado</SelectItem>
                    </SelectContent>
                  </Select>
                </LinhaLote>
                {marcar.status && form.status === "pago" && (
                  <div className="flex items-center gap-3 px-3">
                    <span className="text-xs text-muted-foreground flex-1">Data do pagamento</span>
                    <Input type="date" className="h-8 text-sm w-40" value={form.dataPago} onChange={(e) => setForm((f) => ({ ...f, dataPago: e.target.value }))} />
                  </div>
                )}
              </>
            )}
          </div>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" size="sm" onClick={() => setEditar(false)}>Cancelar</Button>
            <Button size="sm" className="bg-blue-600 hover:bg-blue-500 text-white" disabled={!algumMarcado || mEditar.isPending} onClick={aplicar}>
              {mEditar.isPending && <Spinner className="w-3 h-3 mr-1" />}Aplicar a {escolhidos.length}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={remover} onOpenChange={(o) => { if (!o) setRemover(false); }}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
          <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><UserMinus className="w-4 h-4 text-red-600" /> Tirar {escolhidos.length} do auxílio {aba === "notebook" ? "notebook" : "creche"}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            Lança uma <strong>exclusão</strong> para cada um na Movimentação do Mês (o histórico fica guardado; dá para incluir de novo depois).
          </p>
          <div className="rounded-lg border bg-muted/30 px-3 py-2 max-h-36 overflow-y-auto text-xs space-y-0.5">
            {nomes.map((n, i) => <p key={i}>{n}</p>)}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm flex-1">Data da exclusão</span>
            <Input type="date" className="h-8 text-sm w-40" value={form.dataRemover} onChange={(e) => setForm((f) => ({ ...f, dataRemover: e.target.value }))} />
          </div>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" size="sm" onClick={() => setRemover(false)}>Cancelar</Button>
            <Button size="sm" variant="destructive" disabled={mRemover.isPending || !form.dataRemover} onClick={() => mRemover.mutate({ aba: aba as "notebook" | "creche", ids, data: form.dataRemover })}>
              {mRemover.isPending && <Spinner className="w-3 h-3 mr-1" />}Tirar {escolhidos.length}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function NovoNotebook({ aberto, onClose, ctx, jaRecebem }: { aberto: boolean; onClose: () => void; ctx: CtxLote; jaRecebem: Set<number> }) {
  const utils = trpc.useUtils();
  const [ids, setIds] = useState<number[]>([]);
  const [valor, setValor] = useState("150.00");
  const [data, setData] = useState(hojeISO());
  const fechar = () => { setIds([]); setValor("150.00"); setData(hojeISO()); onClose(); };
  const m = trpc.auxiliosBonus.lote.incluirNotebook.useMutation({
    onSuccess: (r) => { toast.success(`${r.incluidos} pessoa(s) incluída(s) no auxílio notebook.`); utils.auxiliosBonus.notebookAtivos.invalidate(); fechar(); },
    onError: (e) => toast.error(e.message),
  });
  const desabilitados = useMemo(() => new Map(Array.from(jaRecebem).map((id) => [id, "já recebe"])), [jaRecebem]);
  const salvar = () => {
    const v = parseFloat(valor);
    if (!ids.length) return toast.error("Escolha pelo menos uma pessoa.");
    if (!data) return toast.error("Informe a data de início.");
    m.mutate({ dataInicio: data, valor: isNaN(v) ? 150 : v, pessoas: ids.map((id) => { const p = ctx.pessoas.porId.get(id)!; return { id, nome: p.nome, empresa: p.empresaNome ?? "" }; }) });
  };
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) fechar(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><Laptop className="w-4 h-4 text-blue-600" /> Incluir no auxílio notebook</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground -mt-1">Pode marcar várias pessoas. Quem já recebe aparece apagado.</p>
        <EscolherPessoas pessoas={ctx.pessoas.lista} escolhidos={ids} onChange={setIds} desabilitados={desabilitados} />
        <div className="grid grid-cols-2 gap-3">
          <div><label className="text-xs text-muted-foreground mb-1 block">Valor mensal</label><InputMoeda value={valor} onValorChange={setValor} /></div>
          <div><label className="text-xs text-muted-foreground mb-1 block">Data de início</label><Input type="date" value={data} onChange={(e) => setData(e.target.value)} /></div>
        </div>
        <div className="flex gap-2 justify-end mt-2">
          <Button variant="outline" size="sm" onClick={fechar}>Cancelar</Button>
          <Button size="sm" disabled={m.isPending || !ids.length} onClick={salvar}>{m.isPending && <Spinner className="w-3 h-3 mr-1" />}Incluir {ids.length || ""}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function NovoCreche({ aberto, onClose, ctx }: { aberto: boolean; onClose: () => void; ctx: CtxLote }) {
  const utils = trpc.useUtils();
  const piso = usePisoCreche();
  const [ids, setIds] = useState<number[]>([]);
  const [filho, setFilho] = useState("");
  const [nasc, setNasc] = useState("");
  const [valor, setValor] = useState("");
  const [modalidade, setModalidade] = useState<"creche" | "baba">("creche");
  const fechar = () => { setIds([]); setFilho(""); setNasc(""); setValor(""); setModalidade("creche"); onClose(); };
  const m = trpc.movimentacao.auxCreche.create.useMutation({
    onSuccess: () => { toast.success(modalidade === "baba" ? "Incluído no auxílio babá." : "Incluído no auxílio creche."); utils.auxiliosBonus.crecheAtivos.invalidate(); fechar(); },
    onError: (e) => toast.error(e.message),
  });
  const salvar = () => {
    const p = ids[0] ? ctx.pessoas.porId.get(ids[0]) : null;
    if (!p) return toast.error("Escolha o colaborador.");
    if (!filho.trim()) return toast.error("Informe o nome do filho(a).");
    const emp = empresaDoEnum(p.empresaNome);
    if (!emp) return toast.error("Empresa do colaborador não reconhecida.");
    const hoje = new Date();
    const v = parseFloat(valor);
    m.mutate({ colaboradorId: p.id, nomeColaborador: p.nome, empresa: emp, tipo: "incluir", nomeFilho: filho.trim(), dataNascimentoFilho: nasc || undefined,
      valor: !isNaN(v) && v > 0 ? v : (nasc ? calcValorCreche(nasc, piso) ?? undefined : undefined), competenciaMes: hoje.getMonth() + 1, competenciaAno: hoje.getFullYear(),
      observacao: observacaoComModalidade("", modalidade) || undefined });
  };
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) fechar(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><Baby className="w-4 h-4 text-purple-600" /> Incluir no auxílio creche / babá</DialogTitle></DialogHeader>
        <EscolherPessoas pessoas={ctx.pessoas.lista} escolhidos={ids} onChange={setIds} multiplo={false} />
        <EscolhaModalidade valor={modalidade} onChange={setModalidade} />
        <div><label className="text-xs text-muted-foreground mb-1 block">Nome do filho(a) *</label><Input value={filho} onChange={(e) => setFilho(e.target.value)} placeholder="Nome completo" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Nascimento</label>
            <Input type="date" value={nasc} onChange={(e) => { setNasc(e.target.value); const a = e.target.value ? calcValorCreche(e.target.value, piso) : null; if (a != null) setValor(String(a)); }} />
            {nasc && <p className="text-[11px] text-muted-foreground mt-1">{calcIdade(nasc)} anos — {labelFaixaCreche(nasc)}</p>}
          </div>
          <div><label className="text-xs text-muted-foreground mb-1 block">Valor <span className="text-[10px] text-blue-600">auto</span></label><InputMoeda value={valor} onValorChange={setValor} placeholder="0,00" /></div>
        </div>
        <div className="flex gap-2 justify-end mt-2">
          <Button variant="outline" size="sm" onClick={fechar}>Cancelar</Button>
          <Button size="sm" disabled={m.isPending} onClick={salvar}>{m.isPending && <Spinner className="w-3 h-3 mr-1" />}Incluir</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function NovoBonus({ aberto, onClose, ctx }: { aberto: boolean; onClose: () => void; ctx: CtxLote }) {
  const utils = trpc.useUtils();
  const [ids, setIds] = useState<number[]>([]);
  const [f, setF] = useState({ nomeIndicado: "", empresa: "", admissao: "", valor: "1000.00", obs: "" });
  const fechar = () => { setIds([]); setF({ nomeIndicado: "", empresa: "", admissao: "", valor: "1000.00", obs: "" }); onClose(); };
  const m = trpc.movimentacao.bonusIndicacao.create.useMutation({
    onSuccess: () => { toast.success("Bônus por indicação cadastrado."); utils.auxiliosBonus.bonusPanel.invalidate(); fechar(); },
    onError: (e) => toast.error(e.message),
  });
  const indicador = ids[0] ? ctx.pessoas.porId.get(ids[0]) : null;
  const empresa = f.empresa || empresaDoEnum(indicador?.empresaNome);
  const salvar = () => {
    if (!indicador) return toast.error("Escolha quem indicou.");
    if (!f.nomeIndicado.trim()) return toast.error("Informe o nome do indicado.");
    if (!f.admissao) return toast.error("Informe a data de admissão do indicado.");
    if (!empresa) return toast.error("Escolha a empresa.");
    const hoje = new Date();
    m.mutate({ indicadorId: indicador.id, nomeIndicador: indicador.nome, nomeIndicado: f.nomeIndicado.trim(), empresa, dataAdmissaoIndicado: f.admissao,
      valorBonus: parseFloat(f.valor) || 1000, observacao: f.obs || undefined, competenciaMes: hoje.getMonth() + 1, competenciaAno: hoje.getFullYear() });
  };
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) fechar(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><Award className="w-4 h-4 text-blue-600" /> Novo bônus por indicação</DialogTitle></DialogHeader>
        <label className="text-xs text-muted-foreground -mb-1 block">Quem indicou *</label>
        <EscolherPessoas pessoas={ctx.pessoas.lista} escolhidos={ids} onChange={setIds} multiplo={false} />
        <div className="grid grid-cols-2 gap-3">
          <div><label className="text-xs text-muted-foreground mb-1 block">Indicado(a) *</label><Input value={f.nomeIndicado} onChange={(e) => setF((x) => ({ ...x, nomeIndicado: e.target.value }))} placeholder="Nome de quem foi contratado" /></div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Empresa</label>
            <Select value={empresa || undefined} onValueChange={(v) => setF((x) => ({ ...x, empresa: v }))}>
              <SelectTrigger><SelectValue placeholder="Empresa" /></SelectTrigger>
              <SelectContent>{EMPRESAS.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div><label className="text-xs text-muted-foreground mb-1 block">Admissão do indicado *</label><Input type="date" value={f.admissao} onChange={(e) => setF((x) => ({ ...x, admissao: e.target.value }))} /></div>
          <div><label className="text-xs text-muted-foreground mb-1 block">Valor do bônus</label><InputMoeda value={f.valor} onValorChange={(v) => setF((x) => ({ ...x, valor: v }))} /></div>
        </div>
        {f.admissao && (
          <p className="text-xs text-blue-700 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5">
            Pagamento previsto: {(() => { const [y, mo, d] = f.admissao.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + 3, d)).toLocaleDateString("pt-BR", { timeZone: "UTC" }); })()} (3 meses após a admissão)
          </p>
        )}
        <div><label className="text-xs text-muted-foreground mb-1 block">Observação</label><Input value={f.obs} onChange={(e) => setF((x) => ({ ...x, obs: e.target.value }))} placeholder="Opcional..." /></div>
        <div className="flex gap-2 justify-end mt-2">
          <Button variant="outline" size="sm" onClick={fechar}>Cancelar</Button>
          <Button size="sm" disabled={m.isPending} onClick={salvar}>{m.isPending && <Spinner className="w-3 h-3 mr-1" />}Cadastrar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Aba Auxílio Notebook ─────────────────────────────────────────────────────
function AbaNotebook({ empresa, busca, ctx }: { empresa: string; busca: string; ctx: CtxLote }) {
  const sel = useSelecao();
  const [novo, setNovo] = useState(false);
  const [apagarUm, setApagarUm] = useState<{ id: number; nome: string }[]>([]);
  const [editItem, setEditItem] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    nomeColaborador: "", empresa: "", tipo: "incluir" as "incluir" | "excluir",
    dataInicio: "", valor: "150.00",
  });
  const utils = trpc.useUtils();
  const editar = trpc.auxiliosBonus.updateNotebook.useMutation({
    onSuccess: () => { utils.auxiliosBonus.notebookAtivos.invalidate(); toast.success("Registro atualizado!"); setEditItem(null); },
    onError: (e: any) => toast.error(e.message),
  });
  const openEdit = (r: any) => {
    setEditItem(r);
    const di = r.dataInicio
      ? (typeof r.dataInicio === "string" ? r.dataInicio.slice(0, 10) : new Date(r.dataInicio).toISOString().slice(0, 10))
      : "";
    setEditForm({ nomeColaborador: r.nomeColaborador ?? "", empresa: r.empresa, tipo: r.tipo ?? "incluir", dataInicio: di, valor: String(r.valor ?? "150.00") });
  };
  const { data: dataBruta, isLoading } = trpc.auxiliosBonus.notebookAtivos.useQuery({
    empresa: empresa || undefined,
    busca: busca || undefined,
  });
  const data = useMemo(() => dataBruta?.filter((r) => noSetor(ctx, r.colaboradorId)), [dataBruta, ctx]);
  const jaRecebem = useMemo(() => new Set((dataBruta ?? []).map((r) => r.colaboradorId)), [dataBruta]);
  const total = data?.length ?? 0;
  const totalValor = data?.reduce((a, r) => a + Number(r.valor ?? 150), 0) ?? 0;
  // Agrupar por empresa
  const porEmpresa = data ? (() => {
    const map = new Map<string, typeof data>();
    for (const r of data) {
      const key = r.empresa;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  })() : [];
  return (
    <div className="space-y-5">
      {/* Cards resumo */}
      <div className="grid grid-cols-2 gap-4 max-w-sm">
        <div className="rounded-2xl bg-card border border-border/60 p-5" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: "#eff6ff", border: "1px solid #bfdbfe" }}>
            <Users className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-3xl font-black text-foreground">{total}</p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Beneficiários</p>
        </div>
        <div className="rounded-2xl bg-card border border-border/60 p-5" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: "#ecfdf5", border: "1px solid #a7f3d0" }}>
            <DollarSign className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-xl font-black text-foreground leading-tight"><PrivacyValue value={fmtMoeda(totalValor)} iconSize={14} /></p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Total Mensal</p>
        </div>
      </div>
      {ctx.isAdmin && <BarraLote aba="notebook" linhas={data ?? []} sel={sel} nomeDe={(r) => r.nomeColaborador ?? "—"} />}
      {/* Tabela */}
      <div className="rounded-2xl border border-border/60 bg-card overflow-hidden" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
        <div className="px-5 py-4 border-b border-border/60 flex items-center gap-2">
          <Laptop className="w-4 h-4 text-blue-500" />
          <span className="text-sm font-bold text-foreground">
            Colaboradores com Auxílio Notebook {data ? `(${data.length})` : ""}
          </span>
          {ctx.isAdmin && (
            <div className="ml-auto flex items-center gap-2">
              {!!data?.length && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => sel.alternarGrupo(data.map((r) => r.id))}>{sel.estado(data.map((r) => r.id)).todos ? "Desmarcar todos" : "Selecionar todos"}</Button>}
              <Button size="sm" className="h-8 gap-1.5" onClick={() => setNovo(true)}><Plus className="w-3.5 h-3.5" /> Incluir pessoas</Button>
            </div>
          )}
        </div>
        {isLoading ? (
          <div className="p-6 space-y-3">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : !data || data.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-14 h-14 rounded-2xl bg-muted/50 flex items-center justify-center mx-auto mb-4">
              <Laptop className="w-7 h-7 text-muted-foreground/30" />
            </div>
            <p className="text-base font-bold text-foreground">Nenhum colaborador encontrado.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: "oklch(0.97 0.005 245)" }}>
                  {ctx.isAdmin && <th className="w-10 pl-5"><CaixaGrupo ids={data.map((r) => r.id)} sel={sel} rotulo="Selecionar todos" /></th>}
                  <th className="text-left px-5 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Colaborador</th>
                  <th className="text-left px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Empresa</th>
                  <th className="text-right px-5 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Valor Mensal</th>
                  <th className="text-center px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Ações</th>
                </tr>
              </thead>
              <tbody>
                {porEmpresa.map(([emp, rows]) => {
                  const subtotal = rows.reduce((a, r) => a + Number(r.valor ?? 150), 0);
                  return (
                    <>
                      {/* Linha de cabeçalho da empresa */}
                      <tr key={`emp-${emp}`} style={{ background: "oklch(0.94 0.01 245)" }}>
                        {ctx.isAdmin && <td className="pl-5"><CaixaGrupo ids={rows.map((r) => r.id)} sel={sel} rotulo={`Selecionar ${emp}`} /></td>}
                        <td colSpan={4} className="px-5 py-2.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="w-2 h-2 rounded-full bg-blue-400 inline-block" />
                              <span className="text-xs font-bold uppercase tracking-wider text-foreground">{emp}</span>
                              <span className="text-xs text-muted-foreground">({rows.length} {rows.length === 1 ? "colaborador" : "colaboradores"})</span>
                            </div>
                            <PrivacyValue value={fmtMoeda(subtotal)} className="text-xs font-bold text-blue-700 font-mono whitespace-nowrap" iconSize={11} />
                          </div>
                        </td>
                      </tr>
                      {/* Linhas dos colaboradores */}
                      {rows.map((r, i) => (
                        <tr key={r.id} data-ficha={(r as any).colaboradorId ? `/colaboradores/${(r as any).colaboradorId}` : undefined} title="Clique 2 vezes para abrir a ficha" className={`border-b border-border/40 last:border-0 transition-colors ${sel.tem(r.id) ? "bg-blue-50/70 dark:bg-blue-950/30" : `hover:bg-muted/20 ${i % 2 !== 0 ? "bg-muted/10" : ""}`}`}>
                          {ctx.isAdmin && <td className="pl-5"><input type="checkbox" aria-label={`Selecionar ${r.nomeColaborador}`} className="h-4 w-4 accent-blue-600 cursor-pointer" checked={sel.tem(r.id)} onChange={() => sel.alternar(r.id)} /></td>}
                          <td className="px-5 py-3.5 pl-8">
                            <div className="flex items-center gap-3">
                              <Initials nome={r.nomeColaborador ?? "?"} />
                              <span className="min-w-0">
                                <span className="block font-semibold text-foreground">{r.nomeColaborador ?? "—"}</span>
                                {setorDe(ctx, r.colaboradorId) && <span className="block text-[11px] text-muted-foreground">{setorDe(ctx, r.colaboradorId)}</span>}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3.5"><EmpresaBadge empresa={r.empresa} /></td>
                          <td className="px-5 py-3.5 text-right">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-emerald-100 font-mono whitespace-nowrap">
                              {fmtMoeda(r.valor ?? 150)}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            <div className="flex items-center justify-center gap-0.5">
                              <Button size="icon" variant="ghost" className="w-8 h-8 hover:bg-blue-50 hover:text-blue-600" title="Editar" onClick={() => openEdit(r)}>
                                <Edit2 className="w-4 h-4" />
                              </Button>
                              {ctx.isAdmin && (
                                <Button size="icon" variant="ghost" className="w-8 h-8 text-muted-foreground hover:bg-red-50 hover:text-red-600" title="Apagar registro" aria-label={`Apagar registro de ${r.nomeColaborador}`} onClick={() => setApagarUm([{ id: r.id, nome: r.nomeColaborador ?? "—" }])}>
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ApagarRegistros aba="notebook" alvos={apagarUm} onClose={() => setApagarUm([])} />
      <NovoNotebook aberto={novo} onClose={() => setNovo(false)} ctx={ctx} jaRecebem={jaRecebem} />
      {/* Modal Editar */}
      <Dialog open={editItem !== null} onOpenChange={() => setEditItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="w-4 h-4 text-primary" /> Editar — Auxílio Notebook
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Nome do Colaborador</label>
              <Input value={editForm.nomeColaborador} onChange={e => setEditForm(f => ({ ...f, nomeColaborador: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Empresa</label>
                <Select value={editForm.empresa} onValueChange={v => setEditForm(f => ({ ...f, empresa: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{EMPRESAS.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Valor (R$)</label>
                <InputMoeda onValorChange={v => setEditForm(f => ({ ...f, valor: v }))} value={editForm.valor}  />
              </div>
            </div>
          </div>
          <div className="flex gap-2 justify-end mt-4">
            <Button variant="outline" size="sm" onClick={() => setEditItem(null)}>Cancelar</Button>
            <Button size="sm"
              onClick={() => editItem && editar.mutate({
                id: editItem.id,
                nomeColaborador: editForm.nomeColaborador,
                empresa: editForm.empresa as any,
                tipo: editForm.tipo,
                dataInicio: editForm.dataInicio,
                valor: parseFloat(editForm.valor) || 150,
              })}
              disabled={editar.isPending}
            >
              {editar.isPending && <Spinner className="w-3 h-3 mr-1" />}Salvar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Regra do auxílio creche/babá com o piso editável (admin). */
function RegraCreche({ piso, isAdmin }: { piso: number; isAdmin: boolean }) {
  const utils = trpc.useUtils();
  const { data } = trpc.auxiliosBonus.pisoCreche.useQuery(undefined, { staleTime: 60_000 });
  const [editando, setEditando] = useState(false);
  const [novo, setNovo] = useState("");
  const salvar = trpc.auxiliosBonus.salvarPisoCreche.useMutation({
    onSuccess: () => { toast.success("Piso atualizado. Os valores já foram recalculados."); utils.auxiliosBonus.pisoCreche.invalidate(); utils.auxiliosBonus.crecheAtivos.invalidate(); setEditando(false); },
    onError: (e) => toast.error(e.message),
  });
  const v = valoresCreche(piso);
  const n = parseFloat(novo);
  const prev = !isNaN(n) && n > 0 ? valoresCreche(n) : null;
  return (
    <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 space-y-2 dark:border-blue-900 dark:bg-blue-950/40">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-xs text-blue-800 dark:text-blue-200">
          <strong>Salário base (piso da categoria):</strong> <span className="font-mono font-bold">R$ {fmtPiso(piso)}</span>
        </span>
        {isAdmin && !editando && (
          <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => { setNovo(String(piso)); setEditando(true); }}>
            <Pencil className="w-3 h-3" /> Alterar piso
          </Button>
        )}
        {data?.atualizadoEm && <span className="text-[10px] text-blue-700/70 dark:text-blue-300/70">alterado em {new Date(data.atualizadoEm).toLocaleDateString("pt-BR")}{data.atualizadoPor ? ` por ${data.atualizadoPor}` : ""}</span>}
      </div>
      {editando && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border border-blue-200 bg-white p-2.5 dark:border-blue-800 dark:bg-background">
          <div className="w-40">
            <label className="text-[11px] text-muted-foreground mb-1 block">Novo piso (R$)</label>
            <InputMoeda value={novo} onValorChange={setNovo} placeholder="0,00" />
          </div>
          {prev && <p className="text-[11px] text-muted-foreground pb-2">Fica: até 24 meses {fmtMoeda(prev.ate24)} · 24 meses e 1 dia a 5 anos {fmtMoeda(prev.ate60)}</p>}
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" className="h-8" onClick={() => setEditando(false)}>Cancelar</Button>
            <Button size="sm" className="h-8" disabled={salvar.isPending || !prev} onClick={() => salvar.mutate({ piso: n })}>{salvar.isPending && <Spinner className="w-3 h-3 mr-1" />}Salvar</Button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        <span className="text-xs text-blue-700 dark:text-blue-300">
          <strong>Até 24 meses:</strong> 30% × R$ {fmtPiso(piso)} = <span className="font-mono font-bold">{fmtMoeda(v.ate24)}</span>
        </span>
        <span className="text-xs text-blue-700 dark:text-blue-300">
          <strong>24 meses e 1 dia a 5 anos:</strong> 20% × R$ {fmtPiso(piso)} = <span className="font-mono font-bold">{fmtMoeda(v.ate60)}</span>
        </span>
      </div>
      <p className="text-[11px] text-blue-700/80 dark:text-blue-300/80">
        Por filho. <strong>Creche e babá têm a mesma regra.</strong> Babá: reembolso só com comprovação fiscal e a criança aos cuidados de profissional inscrita como autônoma ou de empregado doméstico registrado (ou em creche/instituição de livre escolha).
      </p>
    </div>
  );
}

// ─── Aba Auxílio Creche ───────────────────────────────────────────────────────
function AbaCreche({ empresa, busca, ctx }: { empresa: string; busca: string; ctx: CtxLote }) {
  const piso = usePisoCreche();
  const sel = useSelecao();
  const [novo, setNovo] = useState(false);
  const [apagarUm, setApagarUm] = useState<{ id: number; nome: string }[]>([]);
  const [editItem, setEditItem] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    nomeColaborador: "", empresa: "", tipo: "incluir" as "incluir" | "excluir",
    nomeFilho: "", dataNascimentoFilho: "", valor: "", modalidade: "creche" as "creche" | "baba", observacao: "",
  });
  const utils = trpc.useUtils();
  const editar = trpc.auxiliosBonus.updateCreche.useMutation({
    onSuccess: () => { utils.auxiliosBonus.crecheAtivos.invalidate(); toast.success("Registro atualizado!"); setEditItem(null); },
    onError: (e: any) => toast.error(e.message),
  });
  const openEditCreche = (r: any) => {
    setEditItem(r);
    const dn = r.dataNascimentoFilho
      ? (typeof r.dataNascimentoFilho === "string" ? r.dataNascimentoFilho.slice(0, 10) : new Date(r.dataNascimentoFilho).toISOString().slice(0, 10))
      : "";
    setEditForm({
      nomeColaborador: r.nomeColaborador ?? "", empresa: r.empresa,
      tipo: r.tipo ?? "incluir", nomeFilho: r.nomeFilho ?? "", dataNascimentoFilho: dn, valor: String(r.valor ?? ""),
      modalidade: modalidadeCreche(r.observacao), observacao: r.observacao ?? "",
    });
  };
  const { data: dataBruta, isLoading } = trpc.auxiliosBonus.crecheAtivos.useQuery({
    empresa: empresa || undefined,
    busca: busca || undefined,
  });
  const data = useMemo(() => dataBruta?.filter((r) => noSetor(ctx, r.colaboradorId)), [dataBruta, ctx]);
  const total = data?.length ?? 0;
  const totalValor = data?.reduce((a, r) => {
    const v = calcValorCreche(r.dataNascimentoFilho as any, piso);
    return a + (v ?? 0);
  }, 0) ?? 0;
  // Agrupar por empresa
  const porEmpresaCreche = data ? (() => {
    const map = new Map<string, typeof data>();
    for (const r of data) {
      const key = r.empresa;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  })() : [];
  return (
    <div className="space-y-5">
      <RegraCreche piso={piso} isAdmin={ctx.isAdmin} />
      {/* Cards resumo */}
      <div className="grid grid-cols-2 gap-4 max-w-sm">
        <div className="rounded-2xl bg-card border border-border/60 p-5" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: "#fdf4ff", border: "1px solid #e9d5ff" }}>
            <Baby className="w-5 h-5 text-purple-600" />
          </div>
          <p className="text-3xl font-black text-foreground">{total}</p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Beneficiários</p>
        </div>
        <div className="rounded-2xl bg-card border border-border/60 p-5" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: "#ecfdf5", border: "1px solid #a7f3d0" }}>
            <DollarSign className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-xl font-black text-foreground leading-tight"><PrivacyValue value={fmtMoeda(totalValor)} iconSize={14} /></p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Total Mensal</p>
        </div>
      </div>
      {ctx.isAdmin && <BarraLote aba="creche" linhas={data ?? []} sel={sel} nomeDe={(r) => `${r.nomeColaborador ?? "—"} (${r.nomeFilho})`} />}
      {/* Tabela */}
      <div className="rounded-2xl border border-border/60 bg-card overflow-hidden" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
        <div className="px-5 py-4 border-b border-border/60 flex items-center gap-2">
          <Baby className="w-4 h-4 text-purple-500" />
          <span className="text-sm font-bold text-foreground">
            Colaboradores com Auxílio Creche / Babá {data ? `(${data.length})` : ""}
          </span>
          {ctx.isAdmin && (
            <div className="ml-auto flex items-center gap-2">
              {!!data?.length && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => sel.alternarGrupo(data.map((r) => r.id))}>{sel.estado(data.map((r) => r.id)).todos ? "Desmarcar todos" : "Selecionar todos"}</Button>}
              <Button size="sm" className="h-8 gap-1.5" onClick={() => setNovo(true)}><Plus className="w-3.5 h-3.5" /> Incluir</Button>
            </div>
          )}
        </div>
        {isLoading ? (
          <div className="p-6 space-y-3">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : !data || data.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-14 h-14 rounded-2xl bg-muted/50 flex items-center justify-center mx-auto mb-4">
              <Baby className="w-7 h-7 text-muted-foreground/30" />
            </div>
            <p className="text-base font-bold text-foreground">Nenhum colaborador encontrado.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: "oklch(0.97 0.005 245)" }}>
                  {ctx.isAdmin && <th className="w-10 pl-5"><CaixaGrupo ids={data.map((r) => r.id)} sel={sel} rotulo="Selecionar todos" /></th>}
                  <th className="text-left px-5 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Colaborador</th>
                  <th className="text-left px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Empresa</th>
                  <th className="text-left px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Filho(a)</th>
                  <th className="text-left px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Tipo</th>
                  <th className="text-center px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Idade</th>
                  <th className="text-left px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Nasc.</th>
                  <th className="text-right px-5 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Valor Mensal</th>
                  <th className="text-center px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Ações</th>
                </tr>
              </thead>
              <tbody>
                {porEmpresaCreche.map(([emp, rows]) => {
                  const subtotal = rows.reduce((a, r) => a + (calcValorCreche(r.dataNascimentoFilho as any, piso) ?? 0), 0);
                  return (
                    <>
                      {/* Linha de cabeçalho da empresa */}
                      <tr key={`emp-creche-${emp}`} style={{ background: "oklch(0.94 0.01 245)" }}>
                        {ctx.isAdmin && <td className="pl-5"><CaixaGrupo ids={rows.map((r) => r.id)} sel={sel} rotulo={`Selecionar ${emp}`} /></td>}
                        <td colSpan={8} className="px-5 py-2.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="w-2 h-2 rounded-full bg-purple-400 inline-block" />
                              <span className="text-xs font-bold uppercase tracking-wider text-foreground">{emp}</span>
                              <span className="text-xs text-muted-foreground">({rows.length} {rows.length === 1 ? "colaborador" : "colaboradores"})</span>
                            </div>
                            <PrivacyValue value={fmtMoeda(subtotal)} className="text-xs font-bold text-blue-700 font-mono whitespace-nowrap" iconSize={11} />
                          </div>
                        </td>
                      </tr>
                      {rows.map((r, i) => {
                        const idade = calcIdade(r.dataNascimentoFilho);
                        const valorCalc = calcValorCreche(r.dataNascimentoFilho as any, piso);
                        const faixa = labelFaixaCreche(r.dataNascimentoFilho as any);
                        return (
                          <tr key={r.id} data-ficha={(r as any).colaboradorId ? `/colaboradores/${(r as any).colaboradorId}` : undefined} title="Clique 2 vezes para abrir a ficha" className={`border-b border-border/40 last:border-0 transition-colors ${sel.tem(r.id) ? "bg-blue-50/70 dark:bg-blue-950/30" : `hover:bg-muted/20 ${i % 2 !== 0 ? "bg-muted/10" : ""}`}`}>
                            {ctx.isAdmin && <td className="pl-5"><input type="checkbox" aria-label={`Selecionar ${r.nomeColaborador}`} className="h-4 w-4 accent-blue-600 cursor-pointer" checked={sel.tem(r.id)} onChange={() => sel.alternar(r.id)} /></td>}
                            <td className="px-5 py-3.5 pl-8">
                              <div className="flex items-center gap-3">
                                <Initials nome={r.nomeColaborador ?? "?"} />
                                <span className="min-w-0">
                                  <span className="block font-semibold text-foreground">{r.nomeColaborador ?? "—"}</span>
                                  {setorDe(ctx, r.colaboradorId) && <span className="block text-[11px] text-muted-foreground">{setorDe(ctx, r.colaboradorId)}</span>}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5"><EmpresaBadge empresa={r.empresa} /></td>
                            <td className="px-4 py-3.5 font-medium text-foreground">{r.nomeFilho}</td>
                            <td className="px-4 py-3.5">
                              {modalidadeCreche((r as any).observacao) === "baba"
                                ? <Badge className="text-xs bg-amber-100 text-amber-800 border-amber-200">Babá</Badge>
                                : <Badge className="text-xs bg-purple-100 text-purple-700 border-purple-200">Creche</Badge>}
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              {idade !== null ? (
                                <Badge className={`text-xs ${idade >= 5 ? "bg-blue-100 text-blue-700 border-blue-200" : "bg-muted text-muted-foreground border-border"}`}>
                                  {idade} {idade === 1 ? "ano" : "anos"}
                                </Badge>
                              ) : "—"}
                            </td>
                            <td className="px-4 py-3.5 text-muted-foreground text-xs">{fmtDate(r.dataNascimentoFilho)}</td>
                            <td className="px-5 py-3.5 text-right">
                              {valorCalc !== null ? (
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="font-bold text-foreground font-mono whitespace-nowrap">{fmtMoeda(valorCalc)}</span>
                                  <span className="text-[10px] text-muted-foreground whitespace-nowrap">{faixa}</span>
                                </div>
                              ) : r.dataNascimentoFilho ? (
                                <span className="text-[10px] text-blue-600 font-medium">Fora da faixa (mais de 5 anos)</span>
                              ) : (
                                <span className="text-muted-foreground text-xs italic">Sem data nasc.</span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-center">
                              <div className="flex items-center justify-center gap-0.5">
                                <Button size="icon" variant="ghost" className="w-8 h-8 hover:bg-purple-50 hover:text-purple-600" title="Editar" onClick={() => openEditCreche(r)}>
                                  <Edit2 className="w-4 h-4" />
                                </Button>
                                {ctx.isAdmin && (
                                  <Button size="icon" variant="ghost" className="w-8 h-8 text-muted-foreground hover:bg-red-50 hover:text-red-600" title="Apagar registro" aria-label={`Apagar registro de ${r.nomeColaborador}`} onClick={() => setApagarUm([{ id: r.id, nome: `${r.nomeColaborador ?? "—"} (${r.nomeFilho})` }])}>
                                    <Trash2 className="w-4 h-4" />
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ApagarRegistros aba="creche" alvos={apagarUm} onClose={() => setApagarUm([])} />
      <NovoCreche aberto={novo} onClose={() => setNovo(false)} ctx={ctx} />
      {/* Modal Editar Creche */}
      <Dialog open={editItem !== null} onOpenChange={() => setEditItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="w-4 h-4 text-primary" /> Editar — Auxílio Creche / Babá
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Nome do Colaborador</label>
              <Input value={editForm.nomeColaborador} onChange={e => setEditForm(f => ({ ...f, nomeColaborador: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Empresa</label>
              <Select value={editForm.empresa} onValueChange={v => setEditForm(f => ({ ...f, empresa: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{EMPRESAS.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <EscolhaModalidade valor={editForm.modalidade} onChange={(v) => setEditForm(f => ({ ...f, modalidade: v }))} />
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Nome do Filho</label>
              <Input value={editForm.nomeFilho} onChange={e => setEditForm(f => ({ ...f, nomeFilho: e.target.value }))} placeholder="Nome completo do filho" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Data de Nascimento</label>
                <Input type="date" value={editForm.dataNascimentoFilho} onChange={e => {
                  const dn = e.target.value;
                  const valorAuto = dn ? calcValorCreche(dn, piso) : null;
                  setEditForm(f => ({ ...f, dataNascimentoFilho: dn, valor: valorAuto != null ? String(valorAuto) : f.valor }));
                }} />
                {editForm.dataNascimentoFilho && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {calcIdade(editForm.dataNascimentoFilho)} anos — {labelFaixaCreche(editForm.dataNascimentoFilho)}
                  </p>
                )}
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">
                  Valor <span className="text-[10px] text-blue-600">auto</span>
                </label>
                <InputMoeda onValorChange={v => setEditForm(f => ({ ...f, valor: v }))} value={editForm.valor}  placeholder="0,00" />
              </div>
            </div>
          </div>
          <div className="flex gap-2 justify-end mt-4">
            <Button variant="outline" size="sm" onClick={() => setEditItem(null)}>Cancelar</Button>
            <Button size="sm"
              onClick={() => {
                if (!editItem) return;
                const valorCalc = editForm.dataNascimentoFilho ? calcValorCreche(editForm.dataNascimentoFilho, piso) : null;
                const valorFinal = editForm.valor ? parseFloat(editForm.valor) : valorCalc;
                editar.mutate({
                  id: editItem.id,
                  nomeColaborador: editForm.nomeColaborador,
                  empresa: editForm.empresa as any,
                  tipo: editForm.tipo,
                  nomeFilho: editForm.nomeFilho,
                  dataNascimentoFilho: editForm.dataNascimentoFilho || undefined,
                  valor: valorFinal ?? undefined,
                  observacao: observacaoComModalidade(editForm.observacao, editForm.modalidade),
                });
              }}
              disabled={editar.isPending}
            >
              {editar.isPending && <Spinner className="w-3 h-3 mr-1" />}Salvar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Aba Bônus por Indicação ──────────────────────────────────────────────────
const STATUS_TABS = [
  { key: "todos", label: "Todos" },
  { key: "pendente", label: "Pendentes" },
  { key: "pago", label: "Pagos" },
  { key: "cancelado", label: "Cancelados" },
];
function AbaBonus({ empresa, busca, ctx }: { empresa: string; busca: string; ctx: CtxLote }) {
  const sel = useSelecao();
  const [novo, setNovo] = useState(false);
  const [apagarUm, setApagarUm] = useState<{ id: number; nome: string }[]>([]);
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [editItem, setEditItem] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    nomeIndicador: "", nomeIndicado: "", empresa: "",
    dataAdmissaoIndicado: "", valorBonus: "1000.00", observacao: "",
  });
  const [modalPagar, setModalPagar] = useState<any | null>(null);
  const [formPagar, setFormPagar] = useState({ dataPagamentoEfetivo: "", observacao: "" });
  const utils = trpc.useUtils();
  const editarBonus = trpc.auxiliosBonus.updateBonus.useMutation({
    onSuccess: () => { utils.auxiliosBonus.bonusPanel.invalidate(); toast.success("Bônus atualizado!"); setEditItem(null); },
    onError: (e: any) => toast.error(e.message),
  });
  const pagar = trpc.auxiliosBonus.updateBonusStatus.useMutation({
    onSuccess: () => { utils.auxiliosBonus.bonusPanel.invalidate(); toast.success("Pagamento confirmado!"); setModalPagar(null); },
    onError: (e: any) => toast.error(e.message),
  });
  const { data: dataBruta, isLoading } = trpc.auxiliosBonus.bonusPanel.useQuery({
    empresa: empresa || undefined,
    status: filtroStatus === "todos" ? undefined : filtroStatus,
    busca: busca || undefined,
  });
  const data = useMemo(() => dataBruta?.filter((r: any) => noSetor(ctx, r.indicadorId)), [dataBruta, ctx]);
  const prontos = data?.filter((r: any) => r.prontoParaPagar && r.status === "pendente").length ?? 0;
  const totalPendente = data?.filter((r: any) => r.status === "pendente").reduce((a: number, r: any) => a + Number(r.valorBonus ?? 0), 0) ?? 0;
  const openEditBonus = (r: any) => {
    setEditItem(r);
    const da = r.dataAdmissaoIndicado
      ? (typeof r.dataAdmissaoIndicado === "string" ? r.dataAdmissaoIndicado.slice(0, 10) : new Date(r.dataAdmissaoIndicado).toISOString().slice(0, 10))
      : "";
    setEditForm({ nomeIndicador: r.nomeIndicador ?? "", nomeIndicado: r.nomeIndicado ?? "", empresa: r.empresa, dataAdmissaoIndicado: da, valorBonus: String(r.valorBonus ?? "1000.00"), observacao: r.observacao ?? "" });
  };
  return (
    <div className="space-y-5">
      {/* Alerta prontos */}
      {prontos > 0 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 flex items-center gap-3">
          <Bell className="w-4 h-4 text-blue-600 shrink-0" />
          <p className="text-sm text-blue-700">
            <strong>{prontos}</strong> {prontos === 1 ? "bônus está pronto" : "bônus estão prontos"} para pagamento (3 meses de empresa cumpridos).
          </p>
        </div>
      )}
      {/* Cards resumo */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-2xl bg-card border border-border/60 p-5" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: "#ecfdf5", border: "1px solid #a7f3d0" }}>
            <CheckCircle className="w-5 h-5 text-blue-600" />
          </div>
          <p className={`text-3xl font-black ${prontos > 0 ? "text-blue-600" : "text-foreground"}`}>{prontos}</p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Prontos para Pagar</p>
        </div>
        <div className="rounded-2xl bg-card border border-border/60 p-5" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: "#fffbeb", border: "1px solid #fde68a" }}>
            <DollarSign className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-xl font-black text-foreground leading-tight"><PrivacyValue value={fmtMoeda(totalPendente)} iconSize={14} /></p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Total Pendente</p>
        </div>
        <div className="rounded-2xl bg-card border border-border/60 p-5" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
          <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3" style={{ background: "#eff6ff", border: "1px solid #bfdbfe" }}>
            <Gift className="w-5 h-5 text-blue-600" />
          </div>
          <p className="text-3xl font-black text-foreground">{data?.length ?? 0}</p>
          <p className="text-xs font-medium text-muted-foreground mt-1">Total Registros</p>
        </div>
      </div>
      {/* Filtro status */}
      <div className="flex items-center gap-1 bg-muted/40 rounded-xl p-1 w-fit">
        {STATUS_TABS.map(s => (
          <button
            key={s.key}
            onClick={() => setFiltroStatus(s.key)}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${filtroStatus === s.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
          >
            {s.label}
          </button>
        ))}
      </div>
      {ctx.isAdmin && <BarraLote aba="bonus" linhas={data ?? []} sel={sel} nomeDe={(r) => `${r.nomeIndicador ?? "—"} → ${r.nomeIndicado ?? "—"}`} />}
      {/* Tabela */}
      <div className="rounded-2xl border border-border/60 bg-card overflow-hidden" style={{ boxShadow: "0 1px 8px oklch(0.145 0.03 245 / 0.06)" }}>
        <div className="px-5 py-4 border-b border-border/60 flex items-center gap-2">
          <Award className="w-4 h-4 text-blue-500" />
          <span className="text-sm font-bold text-foreground">
            Bônus por Indicação {data ? `(${data.length})` : ""}
          </span>
          {ctx.isAdmin && (
            <div className="ml-auto flex items-center gap-2">
              {!!data?.length && <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => sel.alternarGrupo(data.map((r: any) => r.id))}>{sel.estado(data.map((r: any) => r.id)).todos ? "Desmarcar todos" : "Selecionar todos"}</Button>}
              <Button size="sm" className="h-8 gap-1.5" onClick={() => setNovo(true)}><Plus className="w-3.5 h-3.5" /> Novo bônus</Button>
            </div>
          )}
        </div>
        {isLoading ? (
          <div className="p-6 space-y-3">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : !data || data.length === 0 ? (
          <div className="text-center py-16">
            <div className="w-14 h-14 rounded-2xl bg-muted/50 flex items-center justify-center mx-auto mb-4">
              <Gift className="w-7 h-7 text-muted-foreground/30" />
            </div>
            <p className="text-base font-bold text-foreground">Nenhum bônus encontrado.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr style={{ background: "oklch(0.97 0.005 245)" }}>
                  {ctx.isAdmin && <th className="w-10 pl-5"><CaixaGrupo ids={data.map((r: any) => r.id)} sel={sel} rotulo="Selecionar todos" /></th>}
                  <th className="text-left px-5 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Indicador</th>
                  <th className="text-left px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Indicado</th>
                  <th className="text-left px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Empresa</th>
                  <th className="text-left px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Admissão</th>
                  <th className="text-left px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Pgto. Previsto</th>
                  <th className="text-center px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Situação</th>
                  <th className="text-right px-5 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Valor</th>
                  <th className="text-center px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Status</th>
                  <th className="text-center px-4 py-3 text-xs font-bold uppercase tracking-wide text-muted-foreground">Ações</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r: any, i: number) => {
                  const isPronto = r.prontoParaPagar;
                  const isPago = r.status === "pago";
                  const isCancelado = r.status === "cancelado";
                  return (
                    <tr key={r.id} data-ficha={(r as any).colaboradorId ? `/colaboradores/${(r as any).colaboradorId}` : undefined} title="Clique 2 vezes para abrir a ficha" className={`border-b border-border/40 last:border-0 transition-colors ${isPago && !sel.tem(r.id) ? "opacity-60" : ""} ${sel.tem(r.id) ? "bg-blue-50/70 dark:bg-blue-950/30" : isPronto && !isPago ? "bg-blue-50/40" : i % 2 !== 0 ? "bg-muted/10" : ""} hover:bg-muted/20`}>
                      {ctx.isAdmin && <td className="pl-5"><input type="checkbox" aria-label={`Selecionar ${r.nomeIndicado}`} className="h-4 w-4 accent-blue-600 cursor-pointer" checked={sel.tem(r.id)} onChange={() => sel.alternar(r.id)} /></td>}
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <Initials nome={r.nomeIndicador ?? "?"} />
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="font-semibold text-foreground max-w-[140px] truncate block cursor-default">{r.nomeIndicador ?? "—"}</span>
                              </TooltipTrigger>
                              <TooltipContent>{r.nomeIndicador}</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-foreground max-w-[140px] truncate block cursor-default">{r.nomeIndicado ?? "—"}</span>
                            </TooltipTrigger>
                            <TooltipContent>{r.nomeIndicado}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </td>
                      <td className="px-4 py-3.5"><EmpresaBadge empresa={r.empresa} /></td>
                      <td className="px-4 py-3.5 text-muted-foreground">{fmtDate(r.dataAdmissaoIndicado)}</td>
                      <td className="px-4 py-3.5 text-muted-foreground">{fmtDate(r.dataPagamentoPrevisto)}</td>
                      <td className="px-4 py-3.5 text-center">
                        {isPago ? (
                          <Badge className="bg-blue-100 text-blue-700 border-blue-200 text-xs">Pago</Badge>
                        ) : isCancelado ? (
                          <Badge className="bg-red-100 text-red-700 border-red-200 text-xs">Cancelado</Badge>
                        ) : isPronto ? (
                          <Badge className="bg-blue-100 text-blue-700 border-blue-200 text-xs flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Pronto
                          </Badge>
                        ) : (
                          <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-xs flex items-center gap-1">
                            <Clock className="w-3 h-3" /> Aguardando
                          </Badge>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <span className="font-bold text-foreground font-mono whitespace-nowrap">{fmtMoeda(r.valorBonus)}</span>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {isPago ? (
                          <span className="text-xs text-muted-foreground">{fmtDate(r.dataPagamentoEfetivo)}</span>
                        ) : isCancelado ? (
                          <XCircle className="w-4 h-4 text-red-400 mx-auto" />
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200"
                            onClick={() => { setModalPagar(r); setFormPagar({ dataPagamentoEfetivo: new Date().toISOString().slice(0, 10), observacao: "" }); }}
                          >
                            <CheckCircle className="w-3 h-3 mr-1" /> Pagar
                          </Button>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <div className="flex items-center justify-center gap-0.5">
                          <Button size="icon" variant="ghost" className="w-8 h-8 hover:bg-blue-50 hover:text-blue-600" title="Editar" onClick={() => openEditBonus(r)}>
                            <Edit2 className="w-4 h-4" />
                          </Button>
                          {ctx.isAdmin && (
                            <Button size="icon" variant="ghost" className="w-8 h-8 text-muted-foreground hover:bg-red-50 hover:text-red-600" title="Apagar registro" aria-label={`Apagar bônus de ${r.nomeIndicado}`} onClick={() => setApagarUm([{ id: r.id, nome: `${r.nomeIndicador ?? "—"} → ${r.nomeIndicado ?? "—"}` }])}>
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ApagarRegistros aba="bonus" alvos={apagarUm} onClose={() => setApagarUm([])} />
      <NovoBonus aberto={novo} onClose={() => setNovo(false)} ctx={ctx} />
      {/* Modal Editar Bônus */}
      <Dialog open={editItem !== null} onOpenChange={() => setEditItem(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="w-4 h-4 text-primary" /> Editar — Bônus por Indicação
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Indicador</label>
                <Input value={editForm.nomeIndicador} onChange={e => setEditForm(f => ({ ...f, nomeIndicador: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Indicado</label>
                <Input value={editForm.nomeIndicado} onChange={e => setEditForm(f => ({ ...f, nomeIndicado: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Empresa</label>
                <Select value={editForm.empresa} onValueChange={v => setEditForm(f => ({ ...f, empresa: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{EMPRESAS.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Data de Admissão</label>
                <Input type="date" value={editForm.dataAdmissaoIndicado} onChange={e => setEditForm(f => ({ ...f, dataAdmissaoIndicado: e.target.value }))} />
              </div>
            </div>
            {editForm.dataAdmissaoIndicado && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700">
                Pagamento previsto: {(() => {
                  const [y, m, d] = editForm.dataAdmissaoIndicado.split("-").map(Number);
                  const dt = new Date(Date.UTC(y, m - 1 + 3, d));
                  return dt.toLocaleDateString("pt-BR", { timeZone: "UTC" });
                })()} (3 meses após admissão)
              </div>
            )}
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Valor do Bônus (R$)</label>
              <InputMoeda onValorChange={v => setEditForm(f => ({ ...f, valorBonus: v }))} value={editForm.valorBonus}  />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Observação</label>
              <Input value={editForm.observacao} onChange={e => setEditForm(f => ({ ...f, observacao: e.target.value }))} placeholder="Opcional..." />
            </div>
          </div>
          <div className="flex gap-2 justify-end mt-4">
            <Button variant="outline" size="sm" onClick={() => setEditItem(null)}>Cancelar</Button>
            <Button size="sm"
              onClick={() => editItem && editarBonus.mutate({
                id: editItem.id,
                nomeIndicador: editForm.nomeIndicador,
                nomeIndicado: editForm.nomeIndicado,
                empresa: editForm.empresa as any,
                dataAdmissaoIndicado: editForm.dataAdmissaoIndicado,
                valorBonus: parseFloat(editForm.valorBonus) || 1000,
                observacao: editForm.observacao || undefined,
              })}
              disabled={editarBonus.isPending}
            >
              {editarBonus.isPending && <Spinner className="w-3 h-3 mr-1" />}Salvar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Modal pagar */}
      <Dialog open={modalPagar !== null} onOpenChange={() => setModalPagar(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-blue-600" /> Confirmar Pagamento
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Confirmar pagamento do bônus de <strong className="text-foreground">{modalPagar?.nomeIndicado}</strong>?
          </p>
          <div className="space-y-3 mt-2">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Data do Pagamento</label>
              <Input type="date" value={formPagar.dataPagamentoEfetivo} onChange={e => setFormPagar(f => ({ ...f, dataPagamentoEfetivo: e.target.value }))} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Observação</label>
              <Input value={formPagar.observacao} onChange={e => setFormPagar(f => ({ ...f, observacao: e.target.value }))} placeholder="Opcional..." />
            </div>
          </div>
          <div className="flex gap-2 justify-end mt-4">
            <Button variant="outline" size="sm" onClick={() => setModalPagar(null)}>Cancelar</Button>
            <Button size="sm"
              onClick={() => modalPagar && pagar.mutate({ id: modalPagar.id, status: "pago", ...formPagar })}
              disabled={pagar.isPending}
            >
              {pagar.isPending ? <Spinner className="w-3 h-3 mr-1" /> : <CheckCircle className="w-3.5 h-3.5 mr-1" />}
              Confirmar Pagamento
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────
export default function AuxiliosBonusPanel() {
  const [abaAtiva, setAbaAtiva] = useState<AbaId>("notebook");
  const [empresa, setEmpresa] = useState("");
  const [busca, setBusca] = useState("");
  const [setorIds, setSetorIds] = useState<number[]>([]);
  const { isAdmin } = useSystemAuth();
  const pessoas = usePessoasAtivas();
  const ctx = useMemo<CtxLote>(() => ({ setorIds, pessoas, isAdmin }), [setorIds, pessoas, isAdmin]);
  const ABAS: { id: AbaId; label: string; icon: React.ReactNode; color: string }[] = [
    { id: "notebook", label: "Auxílio Notebook", icon: <Laptop className="w-4 h-4" />, color: "text-blue-600" },
    { id: "creche", label: "Auxílio Creche / Babá", icon: <Baby className="w-4 h-4" />, color: "text-purple-600" },
    { id: "bonus", label: "Bônus por Indicação", icon: <Award className="w-4 h-4" />, color: "text-blue-600" },
  ];
  return (
    <div className="min-h-screen bg-background">
      {/* Hero header */}
      <div className="px-6 pt-6 pb-0">
        <div className="rounded-2xl overflow-hidden" style={{
          background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)",
          border: "1px solid oklch(0.25 0.09 252)",
          boxShadow: "0 4px 24px oklch(0.12 0.015 240 / 0.18)",
        }}>
          <div className="px-7 py-6 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
              style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))", boxShadow: "0 4px 12px oklch(0.45 0.18 250 / 0.30)" }}>
              <Award className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1">
              <h1 className="text-xl font-bold text-white leading-none tracking-tight">Auxílios & Bônus</h1>
              <p className="text-sm mt-1" style={{ color: "oklch(0.65 0.008 240)" }}>
                Visão consolidada de beneficiários e bônus por indicação
              </p>
            </div>
          </div>
        </div>
      </div>
      {/* Filtros globais */}
      <div className="px-6 pt-5">
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar colaborador..." className="pl-9" />
          </div>
          <Select value={empresa || "todas"} onValueChange={v => setEmpresa(v === "todas" ? "" : v)}>
            <SelectTrigger className="w-52">
              <SelectValue placeholder="Empresa" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todas as empresas</SelectItem>
              {EMPRESAS.map(e => <SelectItem key={e} value={e}>{e}</SelectItem>)}
            </SelectContent>
          </Select>
          <FiltroSetores valor={setorIds} onChange={setSetorIds} pessoas={empresa ? pessoas.lista.filter((p) => empresaDoEnum(p.empresaNome) === empresa) : pessoas.lista} />
          {setorIds.length > 0 && <Button variant="ghost" size="sm" onClick={() => setSetorIds([])}>Limpar setores</Button>}
        </div>
      </div>
      {/* Tabs */}
      <div className="px-6 pt-5">
        <div className="flex gap-1 border-b border-border">
          {ABAS.map(aba => (
            <button
              key={aba.id}
              onClick={() => setAbaAtiva(aba.id)}
              className={`flex items-center gap-2 px-5 py-3 text-sm font-semibold border-b-2 transition-all -mb-px ${
                abaAtiva === aba.id
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
              }`}
            >
              <span className={abaAtiva === aba.id ? aba.color : ""}>{aba.icon}</span>
              {aba.label}
            </button>
          ))}
        </div>
      </div>
      {/* Conteúdo */}
      <div className="px-6 py-6">
        {abaAtiva === "notebook" && <AbaNotebook empresa={empresa} busca={busca} ctx={ctx} />}
        {abaAtiva === "creche" && <AbaCreche empresa={empresa} busca={busca} ctx={ctx} />}
        {abaAtiva === "bonus" && <AbaBonus empresa={empresa} busca={busca} ctx={ctx} />}
      </div>
    </div>
  );
}
