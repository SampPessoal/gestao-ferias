// Página pública da avaliação de desempenho (autoavaliação ou avaliação do gestor), aberta pelo link.
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ESCALA } from "@shared/desempenho";

const br = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

export default function AvaliacaoPublica({ token }: { token: string }) {
  const q = trpc.avaliacaoPublica.ver.useQuery({ token }, { retry: false, refetchOnWindowFocus: false });
  const enviar = trpc.avaliacaoPublica.enviar.useMutation();
  const [notas, setNotas] = useState<Record<string, number>>({});
  const [coment, setComent] = useState("");
  const [feito, setFeito] = useState(false);
  useEffect(() => { if (q.data?.resposta) { setNotas(q.data.resposta.notas); setComent(q.data.resposta.comentario ?? ""); } }, [q.data?.resposta]);

  if (q.isLoading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>;
  if (q.error) return <div className="min-h-screen flex items-center justify-center p-6 text-center"><div><p className="text-lg font-semibold">Não foi possível abrir</p><p className="text-sm text-muted-foreground">{q.error.message}</p></div></div>;
  const d = q.data!;
  const auto = d.papel === "auto";
  const primeiro = d.nome.split(" ")[0];
  if (feito) return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50"><div className="max-w-sm text-center space-y-2">
      <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" /><p className="text-lg font-semibold">Obrigado!</p>
      <p className="text-sm text-muted-foreground">Sua avaliação foi registrada. {auto ? "O RH e seu gestor vão conversar com você sobre o resultado." : "O RH vai usar para o feedback."}</p>
    </div></div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-background">
      <div className="bg-slate-900 text-white px-4 py-4"><div className="max-w-xl mx-auto">
        <p className="text-xs opacity-70">{d.ciclo} · até {br(d.prazo)}</p>
        <p className="text-lg font-semibold">{auto ? `Sua autoavaliação, ${primeiro}` : `Avaliação de ${d.nome}`}</p>
        <p className="text-xs opacity-70 mt-0.5">{auto ? "Seja sincero(a): é a base da conversa de feedback. Leva 3 minutos." : `Avalie o desempenho de ${primeiro}${d.setor ? ` (${d.setor})` : ""} nos últimos meses.`}</p>
      </div></div>
      <div className="max-w-xl mx-auto px-4 py-4 space-y-3">
        {!d.aberto && <p className="text-sm rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">Este ciclo já foi encerrado.</p>}
        {d.competencias.map((c) => (
          <div key={c.chave} className="rounded-xl border bg-card p-4">
            <p className="text-sm font-medium">{c.rotulo}</p>
            {c.dica && <p className="text-xs text-muted-foreground">{c.dica}</p>}
            <div className="grid grid-cols-5 gap-1.5 mt-2">
              {ESCALA.map((e) => (
                <button key={e.valor} disabled={!d.aberto} onClick={() => setNotas((n) => ({ ...n, [c.chave]: e.valor }))}
                  className={`rounded-lg border py-2 text-sm font-semibold ${notas[c.chave] === e.valor ? "bg-blue-600 text-white border-blue-600" : "bg-background hover:bg-muted"}`} title={e.rotulo}>{e.valor}</button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1 h-4">{notas[c.chave] ? ESCALA.find((e) => e.valor === notas[c.chave])?.rotulo : ""}</p>
          </div>
        ))}
        <div className="rounded-xl border bg-card p-4 space-y-2">
          <p className="text-sm font-medium">{auto ? "Comentário (o que foi bom, onde quer crescer, o que precisa de ajuda)" : "Comentário (pontos fortes e o que melhorar)"}</p>
          <Textarea rows={4} maxLength={3000} disabled={!d.aberto} value={coment} onChange={(e) => setComent(e.target.value)} />
        </div>
        <p className="text-xs text-muted-foreground">1 = precisa melhorar muito · 3 = dentro do esperado · 5 = excelente</p>
        <Button className="w-full h-12 text-base" disabled={!d.aberto || enviar.isPending} onClick={async () => {
          try { await enviar.mutateAsync({ token, notas, comentario: coment.trim() || null }); setFeito(true); } catch (e) { toast.error((e as Error).message); }
        }}>{enviar.isPending ? "Enviando..." : d.resposta ? "Atualizar avaliação" : "Enviar avaliação"}</Button>
      </div>
    </div>
  );
}
