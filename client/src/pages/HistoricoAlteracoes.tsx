// Histórico de alterações: quem mudou o quê (telas e Júlia), com "desfazer" para a mais recente.
import { useMemo, useState } from "react";
import { History, MessageCircleQuestion, Search, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const quando = (s: string) => {
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toLocaleString("pt-BR", { timeZone: "America/Bahia", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};
const ORIGEM: Record<string, string> = { loteBeneficios: "Benefícios", loteAuxilios: "Auxílios & Bônus", desligamento: "Colaboradores", admissao: "Colaboradores" };

export default function HistoricoAlteracoes() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.historico.listar.useQuery({ limite: 150 });
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<"alteracoes" | "julia">("alteracoes");
  const julia = trpc.historico.juliaNaoEntendidas.useQuery(undefined, { enabled: aba === "julia" });
  const [confirmar, setConfirmar] = useState<{ id: number; descricao: string } | null>(null);
  const desfazer = trpc.historico.desfazer.useMutation({
    onSuccess: (r) => { toast.success(`Desfeito: ${r.restauradas} registro(s) voltaram como eram${r.removidas ? `, ${r.removidas} criado(s) foram removidos` : ""}.`); utils.historico.listar.invalidate(); utils.invalidate(); setConfirmar(null); },
    onError: (e) => { toast.error(e.message); setConfirmar(null); },
  });
  const itens = useMemo(() => {
    const q = busca.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    return (data?.itens ?? []).filter((r) => !q || `${r.descricao} ${r.usuario ?? ""}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(q));
  }, [data, busca]);

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <History className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Histórico de alterações</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>Quem mudou o quê: edições em lote, desligamentos, admissões e alterações da Júlia.</p>
          </div>
        </div>
      </div>

      <div className="flex gap-1 p-1 rounded-xl bg-muted/50 border border-border/50 w-fit">
        {([["alteracoes", "Alterações", History], ["julia", "Perguntas que a Júlia não entendeu", MessageCircleQuestion]] as const).map(([k, rot, Ic]) => (
          <button key={k} type="button" aria-pressed={aba === k} onClick={() => setAba(k)}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium ${aba === k ? "bg-background shadow-sm border border-border/60 text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
            <Ic className="w-4 h-4" />{rot}
          </button>
        ))}
      </div>

      {aba === "julia" && (
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          <p className="px-4 py-3 border-b text-xs text-muted-foreground">
            Perguntas em que a Júlia respondeu "não entendi". Me mande esta lista de vez em quando para eu ensinar a Júlia.
            {julia.data && !julia.data.salvasNoBanco && " (Por enquanto ficam guardadas só até o servidor reiniciar; falta o Juaci criar a tabela.)"}
          </p>
          {julia.isLoading ? <div className="p-4 space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
            : !julia.data?.itens.length ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhuma pergunta sem resposta. 👏</p>
            : (
              <ul className="divide-y divide-border/50">
                {julia.data.itens.map((q, i) => (
                  <li key={i} className="flex items-start gap-3 px-4 py-2.5">
                    <div className="w-36 shrink-0 text-xs text-muted-foreground tabular-nums pt-0.5">{quando(q.quando)}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground">"{q.pergunta}"</p>
                      <p className="text-xs text-muted-foreground">{q.usuario ?? "—"} · resposta: {q.resposta}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </div>
      )}

      {aba === "alteracoes" && <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input className="pl-9 h-9" placeholder="Buscar por nome ou usuário..." value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <p className="text-xs text-muted-foreground ml-auto">Só a alteração mais recente pode ser desfeita (para não atropelar as outras).</p>
        </div>
        {isLoading ? <div className="p-4 space-y-2">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
          : data?.ausente ? <p className="p-8 text-center text-sm text-muted-foreground">O histórico ainda não foi ativado no banco.</p>
          : !itens.length ? <p className="p-8 text-center text-sm text-muted-foreground">Nenhuma alteração registrada.</p>
          : (
            <ul className="divide-y divide-border/50">
              {itens.map((r) => (
                <li key={r.id} className={`flex items-start gap-3 px-4 py-3 ${r.desfeito ? "opacity-50" : ""}`}>
                  <div className="w-36 shrink-0 text-xs text-muted-foreground tabular-nums pt-0.5">{quando(r.criadoEm)}</div>
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm text-foreground ${r.desfeito ? "line-through" : ""}`}>{r.descricao}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.usuario ?? "—"} · {ORIGEM[r.tipo] ?? "Júlia"}{r.desfeito ? " · desfeita" : ""}
                    </p>
                  </div>
                  {r.podeDesfazer && (
                    <Button size="sm" variant="outline" className="h-8 gap-1.5 shrink-0" onClick={() => setConfirmar({ id: r.id, descricao: r.descricao })}>
                      <Undo2 className="w-3.5 h-3.5" /> Desfazer
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
      </div>}

      <AlertDialog open={!!confirmar} onOpenChange={(o) => { if (!o) setConfirmar(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desfazer esta alteração?</AlertDialogTitle>
            <AlertDialogDescription>{confirmar?.descricao}. Os dados voltam a ser como eram antes dela.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={desfazer.isPending} onClick={(e) => { e.preventDefault(); if (confirmar) desfazer.mutate({ id: confirmar.id }); }}>
              {desfazer.isPending ? "Desfazendo..." : "Desfazer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
