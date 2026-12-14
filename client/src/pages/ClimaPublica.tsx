// Página pública da pesquisa de clima (anônima): eNPS, 6 perguntas e um comentário.
import { useMemo, useState } from "react";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PERGUNTA_ENPS } from "@shared/desempenho";

const LIKERT = ["Discordo totalmente", "Discordo", "Neutro", "Concordo", "Concordo totalmente"];
const chaveLocal = (t: string) => `clima-respondido-${t}`;
const jaRespondeu = (t: string) => { try { return localStorage.getItem(chaveLocal(t)) === "1"; } catch { return false; } };

export default function ClimaPublica({ token }: { token: string }) {
  const q = trpc.climaPublica.ver.useQuery({ token }, { retry: false, refetchOnWindowFocus: false });
  const responder = trpc.climaPublica.responder.useMutation();
  const [nps, setNps] = useState<number | null>(null);
  const [notas, setNotas] = useState<Record<string, number>>({});
  const [coment, setComent] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [setor, setSetor] = useState("");
  const [feito, setFeito] = useState(() => jaRespondeu(token));
  const setores = useMemo(() => (q.data?.setores ?? []).filter((s) => !empresa || s.empresa === empresa).map((s) => s.setor), [q.data, empresa]);

  if (q.isLoading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>;
  if (q.error) return <div className="min-h-screen flex items-center justify-center p-6 text-center"><div><p className="text-lg font-semibold">Não foi possível abrir</p><p className="text-sm text-muted-foreground">{q.error.message}</p></div></div>;
  const d = q.data!;
  if (feito) return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50"><div className="max-w-sm text-center space-y-2">
      <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" /><p className="text-lg font-semibold">Obrigado pela sua resposta!</p>
      <p className="text-sm text-muted-foreground">Ela é anônima e ajuda a empresa a melhorar.</p>
    </div></div>
  );
  if (!d.aberta) return <div className="min-h-screen flex items-center justify-center p-6 text-center"><p className="text-sm text-muted-foreground">Esta pesquisa já foi encerrada.</p></div>;
  const completo = nps != null && d.perguntas.every((p) => notas[p.chave]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-background">
      <div className="bg-slate-900 text-white px-4 py-4"><div className="max-w-xl mx-auto">
        <p className="text-lg font-semibold">{d.nome}</p>
        <p className="text-xs opacity-80 mt-1 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4" /> Anônima: não pedimos seu nome e o RH só vê resultados de grupos com 3 ou mais respostas.</p>
      </div></div>
      <div className="max-w-xl mx-auto px-4 py-4 space-y-3">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm font-medium">{PERGUNTA_ENPS}</p>
          <div className="grid grid-cols-11 gap-1 mt-2">
            {Array.from({ length: 11 }, (_, n) => (
              <button key={n} onClick={() => setNps(n)} className={`rounded-md border py-2 text-xs font-semibold ${nps === n ? "bg-blue-600 text-white border-blue-600" : "bg-background"}`}>{n}</button>
            ))}
          </div>
          <div className="flex justify-between text-[11px] text-muted-foreground mt-1"><span>Nada provável</span><span>Muito provável</span></div>
        </div>
        {d.perguntas.map((p) => (
          <div key={p.chave} className="rounded-xl border bg-card p-4">
            <p className="text-sm font-medium">{p.rotulo}</p>
            <div className="grid grid-cols-5 gap-1.5 mt-2">
              {LIKERT.map((r, i) => (
                <button key={r} onClick={() => setNotas((x) => ({ ...x, [p.chave]: i + 1 }))} className={`rounded-lg border py-2 text-[11px] leading-tight px-1 ${notas[p.chave] === i + 1 ? "bg-blue-600 text-white border-blue-600" : "bg-background"}`}>{r}</button>
              ))}
            </div>
          </div>
        ))}
        <div className="rounded-xl border bg-card p-4 space-y-2">
          <p className="text-sm font-medium">Quer dizer mais alguma coisa? (opcional)</p>
          <Textarea rows={4} maxLength={3000} value={coment} onChange={(e) => setComent(e.target.value)} placeholder="Não escreva seu nome." />
        </div>
        <div className="rounded-xl border bg-card p-4 grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-muted-foreground">Empresa (opcional)
            <select className="mt-0.5 w-full h-10 rounded-md border bg-background px-2 text-sm" value={empresa} onChange={(e) => { setEmpresa(e.target.value); setSetor(""); }}>
              <option value="">Prefiro não dizer</option>{d.empresas.map((e) => <option key={e} value={e}>{e}</option>)}
            </select></label>
          {d.setores.length > 0 && (
            <label className="text-xs text-muted-foreground">Setor (opcional)
              <select className="mt-0.5 w-full h-10 rounded-md border bg-background px-2 text-sm" value={setor} onChange={(e) => setSetor(e.target.value)}>
                <option value="">Prefiro não dizer</option>{Array.from(new Set(setores)).map((s) => <option key={s} value={s}>{s}</option>)}
              </select></label>
          )}
        </div>
        <Button className="w-full h-12 text-base" disabled={!completo || responder.isPending} onClick={async () => {
          try {
            await responder.mutateAsync({ token, enps: nps!, notas, comentario: coment.trim() || null, empresa: empresa || null, setor: setor || null });
            try { localStorage.setItem(chaveLocal(token), "1"); } catch { /* sem armazenamento */ }
            setFeito(true);
          } catch (e) { toast.error((e as Error).message); }
        }}>{responder.isPending ? "Enviando..." : completo ? "Enviar resposta" : "Responda todas as perguntas"}</Button>
      </div>
    </div>
  );
}
