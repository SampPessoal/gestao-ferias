// Checklist de desligamento na ficha do colaborador inativo: motivo, tarefas e entrevista de saída.
import { useEffect, useState } from "react";
import { ClipboardCheck, LogOut } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MOTIVOS_DESLIGAMENTO, TAREFAS_DESLIGAMENTO, tarefasAbertas, type ChaveTarefa, type MotivoDesligamento } from "@shared/desligamento";

const dataBr = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR", { timeZone: "America/Bahia" }); };

export function ChecklistDesligamento({ id }: { id: number }) {
  const utils = trpc.useUtils();
  const { isAdmin } = useSystemAuth();
  const { data: x } = trpc.desligamento.ver.useQuery({ id });
  const [texto, setTexto] = useState("");
  const [nota, setNota] = useState<number | null>(null);
  const [obs, setObs] = useState("");
  useEffect(() => { setTexto(x?.entrevista?.texto ?? ""); setNota(x?.entrevista?.nota ?? null); setObs(x?.obs ?? ""); }, [x?.entrevista?.texto, x?.entrevista?.nota, x?.obs]);
  // A resposta do servidor já traz o checklist atualizado: grava direto, sem buscar de novo
  const pronto = (novo: NonNullable<typeof x>) => { utils.desligamento.ver.setData({ id }, novo); void utils.pendencias.listar.invalidate(); };
  const salvar = trpc.desligamento.salvar.useMutation({ onSuccess: (novo) => { pronto(novo); toast.success("Salvo."); }, onError: (e) => toast.error(e.message) });
  // Marca na hora (sem esperar o servidor); se der erro, desfaz
  const marcar = trpc.desligamento.marcar.useMutation({
    onMutate: (v) => {
      const antes = utils.desligamento.ver.getData({ id });
      if (antes) utils.desligamento.ver.setData({ id }, { ...antes, tarefas: { ...antes.tarefas, [v.chave]: { feito: v.feito, naoSeAplica: v.naoSeAplica || undefined, por: null, em: new Date().toISOString() } } });
      return { antes };
    },
    onSuccess: (novo) => pronto(novo),
    onError: (e, _v, c) => { if (c?.antes) utils.desligamento.ver.setData({ id }, c.antes); toast.error(e.message); },
  });
  if (!x) return null;
  const abertas = tarefasAbertas(x).length;
  const mudou = (texto.trim() || null) !== (x.entrevista?.texto ?? null) || nota !== (x.entrevista?.nota ?? null);

  return (
    <div className="rounded-xl border bg-card shadow-sm px-4 py-3 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <ClipboardCheck className="w-4 h-4 text-orange-600" />
        <p className="text-sm font-semibold flex-1">Checklist do desligamento</p>
        <span className={`text-xs font-medium rounded-full px-2 py-0.5 ${abertas ? "bg-orange-100 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"}`}>
          {abertas ? `${abertas} pendente(s)` : "Tudo feito ✓"}
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-[auto_1fr] sm:items-center">
        <span className="text-sm text-muted-foreground flex items-center gap-1.5"><LogOut className="w-3.5 h-3.5" /> Motivo</span>
        <select className="h-9 rounded-md border bg-background px-2 text-sm max-w-xs" disabled={!isAdmin || salvar.isPending} value={x.motivo ?? ""}
          onChange={(e) => salvar.mutate({ id, motivo: (e.target.value || null) as MotivoDesligamento | null })}>
          <option value="">Não informado</option>
          {MOTIVOS_DESLIGAMENTO.map((m) => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
        </select>
        <span className="text-sm text-muted-foreground">Observação</span>
        <input className="h-9 rounded-md border bg-background px-2 text-sm" disabled={!isAdmin} maxLength={1000} value={obs} placeholder="—"
          onChange={(e) => setObs(e.target.value)} onBlur={() => { if ((obs.trim() || null) !== (x.obs ?? null)) salvar.mutate({ id, obs: obs.trim() || null }); }} />
      </div>

      <ul className="grid gap-1.5 sm:grid-cols-2">
        {TAREFAS_DESLIGAMENTO.map((t) => {
          const v = x.tarefas[t.chave as ChaveTarefa];
          const feito = !!v?.feito, na = !!v?.naoSeAplica;
          return (
            <li key={t.chave} className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 ${feito ? "bg-emerald-50/60 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900" : na ? "opacity-60" : ""}`}>
              <input type="checkbox" className="h-4 w-4 mt-0.5 accent-emerald-600" checked={feito} disabled={!isAdmin || "automatica" in t}
                onChange={(e) => marcar.mutate({ id, chave: t.chave as ChaveTarefa, feito: e.target.checked })} />
              <span className="flex-1 min-w-0 text-sm">
                <span className={na ? "line-through" : ""}>{t.rotulo}</span>
                {v && (feito || na) && v.em && <span className="block text-[11px] text-muted-foreground">{na ? "Não se aplica" : "Feito"} · {dataBr(v.em)}{v.por ? ` · ${v.por}` : ""}</span>}
              </span>
              {isAdmin && !feito && !("automatica" in t) && (
                <button className="text-[11px] text-muted-foreground hover:underline shrink-0" onClick={() => marcar.mutate({ id, chave: t.chave as ChaveTarefa, feito: false, naoSeAplica: !na })}>
                  {na ? "Aplica" : "Não se aplica"}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      <div className="space-y-2">
        <p className="text-sm font-medium">Entrevista de saída</p>
        <Textarea rows={3} disabled={!isAdmin} maxLength={4000} placeholder="Por que está saindo? O que a empresa poderia melhorar? Voltaria a trabalhar aqui?" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs text-muted-foreground">De 0 a 10, indicaria a empresa para um amigo?</span>
          <div className="flex gap-1">
            {Array.from({ length: 11 }, (_, n) => (
              <button key={n} disabled={!isAdmin} onClick={() => setNota(nota === n ? null : n)}
                className={`h-7 w-7 rounded-md border text-xs ${nota === n ? "bg-blue-600 text-white border-blue-600" : "hover:bg-muted"}`}>{n}</button>
            ))}
          </div>
          {isAdmin && <Button size="sm" className="ml-auto h-8" disabled={!mudou || salvar.isPending} onClick={() => salvar.mutate({ id, entrevista: { texto: texto.trim() || null, nota } })}>Salvar entrevista</Button>}
        </div>
      </div>
    </div>
  );
}
