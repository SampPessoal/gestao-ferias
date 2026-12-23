// Conferência Registro de Férias × Zorya: mostra quem tem férias aqui e ainda não aparece de férias no ponto.
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Copy, Loader2, RefreshCw, SearchX } from "lucide-react";
import { toast } from "sonner";

const SIT: Record<string, string> = {
  present: "jornada normal", absent: "falta (sem justificativa)", justifiedAbsent: "ausente com abono",
  notStartJourney: "jornada não iniciada", dayOff: "folga", vacation: "férias", certificate: "atestado",
};
const sit = (s: string | null) => (s == null ? "—" : SIT[s] ?? (/^[1-7]$/.test(s) ? `licença tipo ${s}` : s));
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const isoHoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
const somaDias = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

export function ConferenciaZoryaFerias({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [inicio, setInicio] = useState(isoHoje());
  const [fim, setFim] = useState(somaDias(isoHoje(), 60));
  const [verOk, setVerOk] = useState(false);
  const q = trpc.zorya.conferirFerias.useQuery({ inicio, fim }, { enabled: open && inicio <= fim, staleTime: 60_000, retry: false, refetchOnWindowFocus: false });
  const itens = q.data?.itens ?? [];
  const faltam = useMemo(() => itens.filter((i) => i.status === "falta"), [itens]);
  const naoAchados = useMemo(() => itens.filter((i) => i.status === "naoAchado"), [itens]);
  const outros = useMemo(() => itens.filter((i) => i.status === "outro"), [itens]);
  const ok = useMemo(() => itens.filter((i) => i.status === "ok"), [itens]);

  const copiar = () => {
    const linhas = [...faltam, ...naoAchados].map((i) => `${i.nome} — férias de ${br(i.saida)} a ${br(i.fim)} (${i.dias} dias)`);
    navigator.clipboard.writeText(`Férias para lançar no Zorya:\n${linhas.join("\n")}`).then(() => toast.success("Lista copiada."), () => toast.error("Não consegui copiar."));
  };

  const Linha = ({ i, cor }: { i: typeof itens[number]; cor: string }) => (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2 border-t first:border-t-0">
      <span className={`h-2 w-2 rounded-full ${cor}`} />
      <span className="font-medium text-sm flex-1 min-w-[180px]">{i.nome}<span className="block text-[11px] text-muted-foreground font-normal">{[i.empresa, i.setor].filter(Boolean).join(" · ")}</span></span>
      <span className="text-sm tabular-nums">{br(i.saida)} a {br(i.fim)} <span className="text-muted-foreground text-xs">({i.dias} dias)</span></span>
      <span className="w-full sm:w-auto sm:min-w-[220px] text-[11px] text-muted-foreground sm:text-right">
        {i.status === "naoAchado" ? "Nome não encontrado no Zorya" : <>No Zorya em {br(i.diaConferido)}: <b className="text-foreground">{sit(i.situacaoZorya)}</b></>}
      </span>
    </li>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl w-[95vw] max-h-[90vh] overflow-hidden flex flex-col p-0">
        <DialogHeader className="px-5 pt-5 pb-3 border-b shrink-0">
          <DialogTitle>Conferir férias no Zorya</DialogTitle>
          <p className="text-xs text-muted-foreground">Compara as férias do Registro com o ponto do Zorya e mostra quem ainda falta lançar lá.</p>
          <div className="flex flex-wrap items-end gap-2 pt-2">
            <label className="text-xs text-muted-foreground">De<Input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} className="h-8 w-40 mt-0.5" /></label>
            <label className="text-xs text-muted-foreground">Até<Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} className="h-8 w-40 mt-0.5" /></label>
            <Button variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => q.refetch()} disabled={q.isFetching}>
              <RefreshCw className={`w-3.5 h-3.5 ${q.isFetching ? "animate-spin" : ""}`} /> Conferir de novo
            </Button>
            {(faltam.length + naoAchados.length) > 0 && (
              <Button size="sm" className="h-8 gap-1.5 ml-auto" onClick={copiar}><Copy className="w-3.5 h-3.5" /> Copiar lista</Button>
            )}
          </div>
        </DialogHeader>
        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {q.isLoading || (q.isFetching && !q.data) ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 className="w-4 h-4 animate-spin" /> Consultando o Zorya…</div>
          ) : q.error ? (
            <p className="text-sm text-rose-600 py-6 text-center">{q.error.message}</p>
          ) : itens.length === 0 ? (
            <p className="text-sm text-muted-foreground py-10 text-center">Nenhuma férias registrada nesse período.</p>
          ) : <>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border bg-rose-50 border-rose-200 px-3 py-2"><p className="text-[11px] text-rose-700 font-semibold">Falta lançar no Zorya</p><p className="text-2xl font-bold text-rose-700">{faltam.length}</p></div>
              <div className="rounded-xl border bg-amber-50 border-amber-200 px-3 py-2"><p className="text-[11px] text-amber-700 font-semibold">Não achei no Zorya</p><p className="text-2xl font-bold text-amber-700">{naoAchados.length}</p></div>
              <div className="rounded-xl border bg-emerald-50 border-emerald-200 px-3 py-2"><p className="text-[11px] text-emerald-700 font-semibold">Já está certo</p><p className="text-2xl font-bold text-emerald-700">{ok.length}</p></div>
            </div>
            {faltam.length > 0 && (
              <section>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-rose-700 mb-1.5"><AlertTriangle className="w-4 h-4" /> Falta lançar as férias no Zorya</h3>
                <ul className="rounded-xl border">{faltam.map((i) => <Linha key={i.id} i={i} cor="bg-rose-500" />)}</ul>
              </section>
            )}
            {naoAchados.length > 0 && (
              <section>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-700 mb-1.5"><SearchX className="w-4 h-4" /> Não achei a pessoa no Zorya (nome diferente ou fora do ponto)</h3>
                <ul className="rounded-xl border">{naoAchados.map((i) => <Linha key={i.id} i={i} cor="bg-amber-500" />)}</ul>
              </section>
            )}
            {outros.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold text-slate-600 mb-1.5">Com atestado ou licença no Zorya nesse dia (confira)</h3>
                <ul className="rounded-xl border">{outros.map((i) => <Linha key={i.id} i={i} cor="bg-slate-400" />)}</ul>
              </section>
            )}
            {ok.length > 0 && (
              <section>
                <button type="button" onClick={() => setVerOk((v) => !v)} className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700 mb-1.5">
                  {verOk ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}<CheckCircle2 className="w-4 h-4" /> Já estão de férias no Zorya ({ok.length})
                </button>
                {verOk && <ul className="rounded-xl border">{ok.map((i) => <Linha key={i.id} i={i} cor="bg-emerald-500" />)}</ul>}
              </section>
            )}
            <p className="text-[11px] text-muted-foreground">O Zorya não deixa o sistema cadastrar férias por integração; ele só deixa ler. Por isso a conferência olha um dia de cada período (a saída, ou hoje se já começou).</p>
          </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
