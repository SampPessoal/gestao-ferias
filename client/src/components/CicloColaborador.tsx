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
  const [tirar, setTirar] = useState({ seguro: true, notebook: true, creche: true, vt: true });
  const [bonusCancelar, setBonusCancelar] = useState<number[]>([]);
  useEffect(() => { if (aberto) { setData(hojeISO()); setTirar({ seguro: true, notebook: true, creche: true, vt: true }); setBonusCancelar([]); } }, [aberto]);
  const m = trpc.ciclo.desligar.useMutation({
    onSuccess: (r) => {
      toast.success(`Colaborador desligado. Feito: ${r.feito.join(", ")}.`);
      utils.colaboradores.byId.invalidate({ id }); utils.colaboradores.list.invalidate();
      utils.dashboard.stats.invalidate(); utils.dashboard.statusPorEmpresa.invalidate(); utils.dashboard.statusPorSetor.invalidate();
      utils.pendencias.listar.invalidate();
      onFeito?.(); onClose();
    },
    onError: (e) => toast.error(e.message || "Não foi possível desligar."),
  });
  const temPlano = !!b && (b.planoSaude.length > 0 || b.odonto.length > 0);
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><UserX className="w-4 h-4 text-orange-600" /> Inativar {b?.nome ?? "colaborador"}</DialogTitle></DialogHeader>
        {isLoading || !b ? <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div> : (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-sm flex-1">Data de demissão</span>
              <Input type="date" className="w-44 h-9" value={data} onChange={(e) => setData(e.target.value)} />
            </div>
            <p className="text-xs text-muted-foreground">O que essa pessoa tem hoje. Marque o que deve sair junto; as saídas já vão para a Movimentação do Mês.</p>
            <div className="space-y-2">
              {temPlano && (
                <Item marcado travado titulo="Plano de saúde e odontológico (sai sempre)"
                  detalhe={[b.planoSaude.length ? `Saúde: ${b.planoSaude.join(", ")}` : "", b.odonto.length ? `Odonto: ${b.odonto.join(", ")}` : ""].filter(Boolean).join(" · ")} />
              )}
              {b.seguro && <Item marcado={tirar.seguro} onMarcar={(v) => setTirar((t) => ({ ...t, seguro: v }))} titulo="Tirar do seguro de vida" detalhe="Lança a exclusão na Movimentação (avisar a seguradora)" />}
              {b.notebook && <Item marcado={tirar.notebook} onMarcar={(v) => setTirar((t) => ({ ...t, notebook: v }))} titulo="Tirar do auxílio notebook" detalhe={`${brl(b.notebook.valor)} por mês`} />}
              {b.creche.length > 0 && <Item marcado={tirar.creche} onMarcar={(v) => setTirar((t) => ({ ...t, creche: v }))} titulo="Tirar do auxílio creche" detalhe={b.creche.map((c) => `${c.filho} (${brl(c.valor)})`).join(", ")} />}
              {b.vt > 0 && <Item marcado={tirar.vt} onMarcar={(v) => setTirar((t) => ({ ...t, vt: v }))} titulo="Lançar exclusão do VT na Movimentação" detalhe={`VT de ${brl(b.vt)} por dia`} />}
              {b.bonus.map((x) => (
                <Item key={x.id} marcado={bonusCancelar.includes(x.id)} onMarcar={(v) => setBonusCancelar((l) => v ? [...l, x.id] : l.filter((i) => i !== x.id))}
                  titulo={`Cancelar bônus por indicação de ${x.indicado}`} detalhe={`Pendente · pagamento previsto ${br(x.previsto)}`} />
              ))}
              <div className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground space-y-0.5">
                {b.vr > 0 && <p>• VR e VT saem da Planilha VR/VT automaticamente (só entram ativos).</p>}
                {(b.folha.auxilioVeiculo > 0 || b.folha.auxilioCelular > 0) && <p>• Auxílios na folha ({[b.folha.auxilioVeiculo > 0 ? `veículo ${brl(b.folha.auxilioVeiculo)}` : "", b.folha.auxilioCelular > 0 ? `celular ${brl(b.folha.auxilioCelular)}` : ""].filter(Boolean).join(", ")}): avisar a folha.</p>}
                {!temPlano && !b.seguro && !b.notebook && !b.creche.length && !b.bonus.length && <p>• Nenhum plano, seguro ou auxílio ativo.</p>}
                <p>• Fica no Histórico de alterações e dá para desfazer.</p>
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-1">
              <Button variant="outline" size="sm" onClick={onClose}>Cancelar</Button>
              <Button size="sm" className="bg-orange-600 hover:bg-orange-500 text-white" disabled={m.isPending || !data}
                onClick={() => m.mutate({ id, dataDemissao: data, tirar: { ...tirar, bonusCancelar } })}>
                {m.isPending ? "Inativando..." : "Inativar e tirar o marcado"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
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
