// Janelas de desligamento (com lista do que a pessoa ainda tem) e de admissão (primeiros passos).
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { CheckCircle2, ClipboardList, Heart, Laptop, Smile, UserPlus, UserX } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputMoeda } from "@/components/InputMoeda";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MOTIVOS_DESLIGAMENTO, type MotivoDesligamento } from "@shared/desligamento";
import { Skeleton } from "@/components/ui/skeleton";

const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const br = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");

function Item({ marcado, onMarcar, travado, titulo, detalhe }: { marcado: boolean; onMarcar?: (b: boolean) => void; travado?: boolean; titulo: string; detalhe?: string }) {
  return (
    <label className={`flex items-start gap-3 rounded-lg border px-3 py-2 ${marcado ? "border-blue-300 bg-blue-50/50 dark:bg-blue-950/20" : ""} ${travado ? "cursor-default" : "cursor-pointer"}`}>
      <input type="checkbox" className="h-4 w-4 mt-0.5 accent-blue-600" checked={marcado} disabled={travado} onChange={(e) => onMarcar?.(e.target.checked)} />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium">{titulo}</span>
        {detalhe && <span className="block text-xs text-muted-foreground">{detalhe}</span>}
      </span>
    </label>
  );
}

export function DialogDesligar({ id, aberto, onClose, onFeito }: { id: number; aberto: boolean; onClose: () => void; onFeito?: () => void }) {
  const utils = trpc.useUtils();
  const { data: b, isLoading } = trpc.ciclo.beneficios.useQuery({ id }, { enabled: aberto });
  const [data, setData] = useState(hojeISO());
  const [motivo, setMotivo] = useState<MotivoDesligamento | "">("");
  const [obs, setObs] = useState("");
  useEffect(() => { if (aberto) { setData(hojeISO()); setMotivo(""); setObs(""); } }, [aberto]);
  const m = trpc.ciclo.desligar.useMutation({
    onSuccess: () => {
      toast.success("Colaborador inativado e retirado de todos os benefícios.");
      utils.colaboradores.byId.invalidate({ id }); utils.colaboradores.list.invalidate();
      utils.dashboard.stats.invalidate(); utils.dashboard.statusPorEmpresa.invalidate(); utils.dashboard.statusPorSetor.invalidate();
      utils.pendencias.listar.invalidate(); utils.ciclo.oQueTinha.invalidate({ id }); utils.desligamento.ver.invalidate({ id });
      onFeito?.(); onClose();
    },
    onError: (e) => toast.error(e.message || "Não foi possível inativar."),
  });
  const itens = !b ? [] : [
    b.planoSaude.length ? `Plano de saúde: ${b.planoSaude.join(", ")}` : "",
    b.odonto.length ? `Plano odontológico: ${b.odonto.join(", ")}` : "",
    b.seguro ? "Seguro de vida" : "",
    b.notebook ? `Auxílio notebook (${brl(b.notebook.valor)})` : "",
    ...b.creche.map((c) => `Auxílio creche de ${c.filho} (${brl(c.valor)})`),
    b.vr > 0 || b.vt > 0 ? `VR/VT da Planilha VR/VT${b.vr > 0 ? ` (VR ${brl(b.vr)}/dia` : ""}${b.vt > 0 ? `${b.vr > 0 ? ", " : " ("}VT ${brl(b.vt)}/dia` : ""})` : "",
    b.folha.auxilioVeiculo > 0 ? `Auxílio veículo na folha (${brl(b.folha.auxilioVeiculo)})` : "",
    b.folha.auxilioCelular > 0 ? `Auxílio celular na folha (${brl(b.folha.auxilioCelular)})` : "",
  ].filter(Boolean);
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><UserX className="w-4 h-4 text-orange-600" /> Inativar {b?.nome ?? "colaborador"}</DialogTitle></DialogHeader>
        {isLoading || !b ? <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div> : (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-sm flex-1">Data de demissão</span>
              <Input type="date" className="w-44 h-9" value={data} onChange={(e) => setData(e.target.value)} />
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm flex-1">Motivo</span>
              <select className="w-56 h-9 rounded-md border bg-background px-2 text-sm" value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoDesligamento | "")}>
                <option value="">Escolha…</option>
                {MOTIVOS_DESLIGAMENTO.map((m) => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
              </select>
            </div>
            <Input className="h-9" placeholder="Observação do desligamento (opcional)" maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)} />
            <div className="rounded-lg border px-3 py-2.5">
              <p className="text-sm font-semibold mb-1.5">{itens.length ? "Vai sair de tudo:" : "Não tem nenhum benefício ativo."}</p>
              {itens.length > 0 && <ul className="space-y-1">{itens.map((t) => <li key={t} className="flex items-start gap-2 text-sm"><CheckCircle2 className="w-4 h-4 text-orange-500 mt-0.5 shrink-0" /> {t}</li>)}</ul>}
            </div>
            <p className="text-xs text-muted-foreground">
              Nada é lançado na Movimentação do Mês. Na ficha dele fica um lembrete do que ele tinha e o checklist do desligamento (equipamentos, acessos, exame, entrevista de saída, rescisão). Se precisar, dá para desfazer no Histórico de alterações.
            </p>
            {b.bonus.length > 0 && (
              <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">
                Ele tem {b.bonus.length} bônus por indicação pendente ({b.bonus.map((x) => x.indicado).join(", ")}). O bônus não muda: decida em Auxílios & Bônus.
              </p>
            )}
            <div className="flex gap-2 justify-end pt-1">
              <Button variant="outline" size="sm" onClick={onClose}>Cancelar</Button>
              <Button size="sm" className="bg-orange-600 hover:bg-orange-500 text-white" disabled={m.isPending || !data || !motivo} onClick={() => m.mutate({ id, dataDemissao: data, motivo: motivo || null, obs: obs.trim() || null })}>
                {m.isPending ? "Inativando..." : "Inativar e tirar de tudo"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Lembrete do que o colaborador inativo tinha quando saiu. */
export function LembreteDesligamento({ id }: { id: number }) {
  const { data } = trpc.ciclo.oQueTinha.useQuery({ id });
  if (!data || !data.itens.length) return null;
  const quando = new Date(data.quando);
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 dark:bg-slate-900/40 dark:border-slate-700 px-4 py-3">
      <p className="text-sm font-semibold text-foreground">O que ele tinha quando foi inativado</p>
      <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
        {data.itens.map((t) => <li key={t} className="text-sm text-muted-foreground">• {t}</li>)}
      </ul>
      <p className="text-[11px] text-muted-foreground mt-2">
        Só para consulta: ele já não está em nenhum desses benefícios. Registrado em {isNaN(quando.getTime()) ? data.quando : quando.toLocaleDateString("pt-BR", { timeZone: "America/Bahia" })}{data.usuario ? ` por ${data.usuario}` : ""}.
      </p>
    </div>
  );
}

export function DialogAdmissao({ id, aberto, onClose }: { id: number | null; aberto: boolean; onClose: () => void }) {
  const { data: s, isLoading } = trpc.ciclo.sugestaoAdmissao.useQuery({ id: id ?? 0 }, { enabled: aberto && !!id });
  const [f, setF] = useState({ vr: "", vt: "", vtMov: true, seguro: true, notebook: false, valorNotebook: "150.00", data: hojeISO() });
  useEffect(() => {
    if (s) setF((x) => ({ ...x, vr: s.vr ? String(s.vr) : "", vt: s.vt ? String(s.vt) : "", seguro: s.seguro, data: s.admissao ?? hojeISO() }));
  }, [s]);
  const m = trpc.ciclo.admitir.useMutation({
    onSuccess: (r) => { toast.success(r.feito.length ? `Pronto: ${r.feito.join(", ")}.` : "Nada para lançar."); onClose(); },
    onError: (e) => toast.error(e.message || "Não foi possível salvar."),
  });
  const n = (v: string) => { const x = parseFloat(v.replace(",", ".")); return isNaN(x) ? null : x; };
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><UserPlus className="w-4 h-4 text-blue-600" /> Benefícios de {s?.nome ?? "quem entrou"}</DialogTitle></DialogHeader>
        {isLoading || !s ? <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground -mt-1">
              {s.pessoasNoSetor ? <>Valores sugeridos pelo que é mais comum em <strong>{s.setor}</strong> ({s.pessoasNoSetor} pessoas). </> : null}Confira e ajuste.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs text-muted-foreground mb-1 block">VR por dia</label><InputMoeda value={f.vr} onValorChange={(v) => setF((x) => ({ ...x, vr: v }))} placeholder="0,00" /></div>
              <div><label className="text-xs text-muted-foreground mb-1 block">VT por dia</label><InputMoeda value={f.vt} onValorChange={(v) => setF((x) => ({ ...x, vt: v }))} placeholder="0,00" /></div>
            </div>
            {(n(f.vt) ?? 0) > 0 && <Item marcado={f.vtMov} onMarcar={(v) => setF((x) => ({ ...x, vtMov: v }))} titulo="Lançar inclusão do VT na Movimentação do Mês" />}
            <Item marcado={f.seguro} onMarcar={(v) => setF((x) => ({ ...x, seguro: v }))} titulo="Incluir no seguro de vida" detalhe="Lança a inclusão na Movimentação (avisar a seguradora)" />
            <Item marcado={f.notebook} onMarcar={(v) => setF((x) => ({ ...x, notebook: v }))} titulo="Incluir no auxílio notebook" />
            {f.notebook && <div className="pl-7 w-48"><InputMoeda value={f.valorNotebook} onValorChange={(v) => setF((x) => ({ ...x, valorNotebook: v }))} /></div>}
            <div className="flex items-center gap-3">
              <span className="text-sm flex-1">Data das inclusões</span>
              <Input type="date" className="w-44 h-9" value={f.data} onChange={(e) => setF((x) => ({ ...x, data: e.target.value }))} />
            </div>
            <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs space-y-1">
              <p className="font-semibold text-foreground">Não esqueça:</p>
              <Link href="/exames-periodicos" className="flex items-center gap-1.5 text-blue-600 hover:underline"><ClipboardList className="w-3.5 h-3.5" /> Exame admissional</Link>
              <Link href="/plano-saude" className="flex items-center gap-1.5 text-blue-600 hover:underline"><Heart className="w-3.5 h-3.5" /> Plano de saúde (se for entrar)</Link>
              <Link href="/plano-odontologico" className="flex items-center gap-1.5 text-blue-600 hover:underline"><Smile className="w-3.5 h-3.5" /> Plano odontológico (se for entrar)</Link>
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <Button variant="outline" size="sm" onClick={onClose}>Fazer depois</Button>
              <Button size="sm" disabled={m.isPending || !id} onClick={() => m.mutate({ id: id!, data: f.data, vr: n(f.vr), vt: n(f.vt), vtMovimentacao: f.vtMov, seguro: f.seguro, notebook: f.notebook ? n(f.valorNotebook) : null })}>
                {m.isPending ? "Salvando..." : <><CheckCircle2 className="w-4 h-4 mr-1" /> Salvar</>}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground flex items-center gap-1"><Laptop className="w-3 h-3" /> Fica no Histórico de alterações e dá para desfazer.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
