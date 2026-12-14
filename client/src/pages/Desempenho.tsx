// Desempenho e clima (RH): ciclos de avaliação (auto + gestor + feedback) e pesquisa de clima anônima (eNPS).
import { useState } from "react";
import { CheckCircle2, Circle, Copy, MessageCircle, Plus, Smile, Target } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { conceito, diferencas, MIN_ANONIMATO, zonaEnps } from "@shared/desempenho";

const br = (s: string | null | undefined) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const num = (n: number | null | undefined) => (n == null ? "—" : n.toFixed(1).replace(".", ","));
const copiar = (t: string) => { void navigator.clipboard.writeText(t); toast.success("Link copiado."); };
const wa = (texto: string) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
const Feito = ({ ok }: { ok: boolean }) => (ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Circle className="w-4 h-4 text-slate-300" />);

function Barra({ valor, max = 5 }: { valor: number | null; max?: number }) {
  return <span className="h-2.5 rounded-r bg-muted overflow-hidden flex-1"><span className="block h-full rounded-r bg-blue-600" style={{ width: `${((valor ?? 0) / max) * 100}%` }} /></span>;
}

function NovoCiclo({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data: empresas } = trpc.empresas.list.useQuery();
  const [f, setF] = useState({ nome: "", prazo: "", empresaId: "", setorId: "" });
  const { data: setores } = trpc.setores.list.useQuery(f.empresaId ? { empresaId: Number(f.empresaId) } : undefined);
  const criar = trpc.desempenho.criarCiclo.useMutation({ onSuccess: (r) => { utils.desempenho.ciclos.invalidate(); toast.success(`Ciclo criado com ${r.participantes} pessoa(s).`); onClose(); }, onError: (e) => toast.error(e.message) });
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
        <DialogHeader><DialogTitle className="text-base">Novo ciclo de avaliação</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Input placeholder="Nome (ex.: Avaliação 2º semestre 2026)" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
          <label className="text-xs text-muted-foreground block">Prazo para responder<Input type="date" className="mt-0.5" value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-2">
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={f.empresaId} onChange={(e) => setF({ ...f, empresaId: e.target.value, setorId: "" })}>
              <option value="">Todas as empresas</option>{(empresas ?? []).map((e: { id: number; nome: string }) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={f.setorId} onChange={(e) => setF({ ...f, setorId: e.target.value })}>
              <option value="">Todos os setores</option>{(setores ?? []).map((s: { id: number; nome: string }) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </div>
          <p className="text-xs text-muted-foreground">Competências: qualidade, produtividade, comprometimento, equipe, comunicação, iniciativa e aprendizado (notas de 1 a 5).</p>
          <div className="flex justify-end gap-2"><Button variant="outline" size="sm" onClick={onClose}>Cancelar</Button>
            <Button size="sm" disabled={f.nome.trim().length < 3 || !f.prazo || criar.isPending} onClick={() => criar.mutate({ nome: f.nome, prazo: f.prazo, empresaId: f.empresaId ? Number(f.empresaId) : null, setorId: f.setorId ? Number(f.setorId) : null })}>{criar.isPending ? "Criando..." : "Criar ciclo"}</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Pessoa({ cicloId, l, comps, onClose }: { cicloId: string; l: any; comps: { chave: string; rotulo: string }[]; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [texto, setTexto] = useState(l.feedback?.texto ?? "");
  const [plano, setPlano] = useState(l.feedback?.plano ?? "");
  const salvar = trpc.desempenho.feedback.useMutation({ onSuccess: () => { utils.desempenho.verCiclo.invalidate({ id: cicloId }); utils.desempenho.ciclos.invalidate(); toast.success("Feedback salvo."); onClose(); }, onError: (e) => toast.error(e.message) });
  const difs = diferencas(l.auto?.notas, l.gestor?.notas, comps);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="text-base">{l.nome} <span className="text-sm text-muted-foreground font-normal">· {l.setor ?? "—"}</span></DialogTitle></DialogHeader>
        <div className="space-y-3">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-muted-foreground border-b"><th className="text-left py-1.5">Competência</th><th className="text-right">Auto</th><th className="text-right">Gestor</th></tr></thead>
            <tbody>
              {comps.map((c) => <tr key={c.chave} className="border-b border-border/40"><td className="py-1.5">{c.rotulo}</td><td className="text-right tabular-nums">{l.auto?.notas[c.chave] ?? "—"}</td><td className="text-right tabular-nums font-medium">{l.gestor?.notas[c.chave] ?? "—"}</td></tr>)}
              <tr className="font-semibold"><td className="py-1.5">Média</td><td className="text-right">{num(l.mediaAuto)}</td><td className="text-right">{num(l.mediaGestor)} <span className="text-xs font-normal text-muted-foreground">({conceito(l.mediaGestor)})</span></td></tr>
            </tbody>
          </table>
          {difs.length > 0 && <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">Para conversar no feedback (visões bem diferentes): {difs.map((x) => `${x.rotulo} (auto ${x.auto} × gestor ${x.gestor})`).join("; ")}.</p>}
          {l.auto?.comentario && <div><p className="text-xs font-semibold text-muted-foreground">Comentário da pessoa</p><p className="text-sm whitespace-pre-wrap">{l.auto.comentario}</p></div>}
          {l.gestor?.comentario && <div><p className="text-xs font-semibold text-muted-foreground">Comentário do gestor</p><p className="text-sm whitespace-pre-wrap">{l.gestor.comentario}</p></div>}
          <div className="rounded-lg border px-3 py-2 space-y-2">
            <p className="text-sm font-semibold">Feedback (conversa com a pessoa)</p>
            <Textarea rows={3} placeholder="O que foi conversado" value={texto} onChange={(e) => setTexto(e.target.value)} />
            <Textarea rows={2} placeholder="Plano de desenvolvimento / combinados (opcional)" value={plano} onChange={(e) => setPlano(e.target.value)} />
            {l.feedback && <p className="text-[11px] text-muted-foreground">Registrado em {br(l.feedback.em.slice(0, 10))}{l.feedback.por ? ` por ${l.feedback.por}` : ""}.</p>}
            <div className="flex justify-end"><Button size="sm" disabled={texto.trim().length < 3 || salvar.isPending} onClick={() => salvar.mutate({ cicloId, colaboradorId: l.colaboradorId, texto, plano: plano.trim() || null })}>Salvar feedback</Button></div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Ciclo({ id, onClose }: { id: string; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.desempenho.verCiclo.useQuery({ id });
  const encerrar = trpc.desempenho.encerrarCiclo.useMutation({ onSuccess: () => { utils.desempenho.verCiclo.invalidate({ id }); utils.desempenho.ciclos.invalidate(); } });
  const [pessoa, setPessoa] = useState<number | null>(null);
  const origem = window.location.origin;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-4xl max-h-[92vh] overflow-y-auto">
        {isLoading || !data ? <Skeleton className="h-96" /> : (<>
          <DialogHeader><DialogTitle className="text-base">{data.ciclo.nome} <span className="text-sm font-normal text-muted-foreground">· prazo {br(data.ciclo.prazo)} · {data.ciclo.status === "aberto" ? "aberto" : "encerrado"}</span></DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
              {[["Participantes", data.totais.participantes], ["Autoavaliações", data.totais.auto], ["Avaliações do gestor", data.totais.gestor], ["Feedbacks", data.totais.feedback]].map(([r, v]) => (
                <div key={r as string} className="rounded-lg border px-3 py-2"><p className="text-xs text-muted-foreground">{r}</p><p className="text-lg font-bold tabular-nums">{v}</p></div>
              ))}
            </div>
            <div className="rounded-lg border px-3 py-2">
              <p className="text-sm font-semibold mb-2">Média por competência (gestor)</p>
              <ul className="space-y-1.5">{data.porComp.map((c) => <li key={c.chave} className="flex items-center gap-2 text-sm"><span className="w-56 shrink-0 text-muted-foreground truncate">{c.rotulo}</span><Barra valor={c.media} /><span className="w-8 text-right tabular-nums">{num(c.media)}</span></li>)}</ul>
            </div>
            <p className="text-xs text-muted-foreground">Mande para cada pessoa o link da autoavaliação e para o gestor dela o link da avaliação do gestor.</p>
            <div className="rounded-lg border divide-y">
              {data.linhas.map((l) => {
                const linkAuto = `${origem}/avaliacao/${l.tokenAuto}`, linkGestor = `${origem}/avaliacao/${l.tokenGestor}`;
                return (
                  <div key={l.colaboradorId} className="px-3 py-2 flex flex-wrap items-center gap-2">
                    <button className="flex-1 min-w-[180px] text-left" onClick={() => setPessoa(l.colaboradorId)}>
                      <p className="text-sm font-medium hover:underline">{l.nome}</p>
                      <p className="text-xs text-muted-foreground">{l.setor ?? "—"} · média {num(l.mediaGestor)}</p>
                    </button>
                    <span className="flex items-center gap-1 text-xs"><Feito ok={!!l.auto} /> auto</span>
                    <span className="flex items-center gap-1 text-xs"><Feito ok={!!l.gestor} /> gestor</span>
                    <span className="flex items-center gap-1 text-xs"><Feito ok={!!l.feedback} /> feedback</span>
                    <div className="flex gap-1">
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1" onClick={() => copiar(linkAuto)}><Copy className="w-3 h-3" /> Auto</Button>
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs" asChild><a href={wa(`Olá, ${l.nome.split(" ")[0]}! Faça sua autoavaliação (${data.ciclo.nome}) até ${br(data.ciclo.prazo)}: ${linkAuto}`)} target="_blank" rel="noreferrer"><MessageCircle className="w-3 h-3" /></a></Button>
                      <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1" onClick={() => copiar(linkGestor)}><Copy className="w-3 h-3" /> Gestor</Button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => encerrar.mutate({ id, aberto: data.ciclo.status !== "aberto" })}>{data.ciclo.status === "aberto" ? "Encerrar ciclo" : "Reabrir ciclo"}</Button>
            </div>
          </div>
          {pessoa != null && <Pessoa cicloId={id} l={data.linhas.find((x) => x.colaboradorId === pessoa)} comps={data.ciclo.competencias} onClose={() => setPessoa(null)} />}
        </>)}
      </DialogContent>
    </Dialog>
  );
}

function Clima({ id, onClose }: { id: string; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [grupo, setGrupo] = useState<"empresa" | "setor">("empresa");
  const { data, isLoading } = trpc.desempenho.verClima.useQuery({ id, grupo });
  const encerrar = trpc.desempenho.encerrarClima.useMutation({ onSuccess: () => { utils.desempenho.verClima.invalidate(); utils.desempenho.climas.invalidate(); } });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-3xl max-h-[92vh] overflow-y-auto">
        {isLoading || !data ? <Skeleton className="h-96" /> : (<>
          <DialogHeader><DialogTitle className="text-base">{data.clima.nome} <span className="text-sm font-normal text-muted-foreground">· até {br(data.clima.prazo)} · {data.clima.status}</span></DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg border px-3 py-2"><p className="text-xs text-muted-foreground">eNPS</p><p className="text-2xl font-bold tabular-nums">{data.geral.valor ?? "—"}</p><p className="text-[11px] text-muted-foreground">{zonaEnps(data.geral.valor)}</p></div>
              <div className="rounded-lg border px-3 py-2"><p className="text-xs text-muted-foreground">Respostas</p><p className="text-2xl font-bold tabular-nums">{data.geral.total}</p></div>
              <div className="rounded-lg border px-3 py-2"><p className="text-xs text-muted-foreground">Promotores (9–10)</p><p className="text-2xl font-bold tabular-nums">{data.geral.promotores}</p></div>
              <div className="rounded-lg border px-3 py-2"><p className="text-xs text-muted-foreground">Detratores (0–6)</p><p className="text-2xl font-bold tabular-nums">{data.geral.detratores}</p></div>
            </div>
            <div className="rounded-lg border px-3 py-2">
              <p className="text-sm font-semibold mb-2">Por pergunta (1 = discordo totalmente, 5 = concordo totalmente)</p>
              <ul className="space-y-1.5">{data.porPergunta.map((p) => <li key={p.chave} className="flex items-center gap-2 text-sm"><span className="w-64 shrink-0 text-muted-foreground truncate" title={p.rotulo}>{p.rotulo}</span><Barra valor={p.media} /><span className="w-8 text-right tabular-nums">{num(p.media)}</span></li>)}</ul>
            </div>
            <div className="rounded-lg border px-3 py-2">
              <div className="flex items-center gap-2 mb-2"><p className="text-sm font-semibold flex-1">eNPS por {grupo}</p>
                <select className="h-8 rounded-md border bg-background px-2 text-xs" value={grupo} onChange={(e) => setGrupo(e.target.value as "empresa" | "setor")}><option value="empresa">Empresa</option><option value="setor">Setor</option></select></div>
              {data.porGrupo.length ? <ul className="text-sm space-y-1">{data.porGrupo.map((g) => <li key={g.nome} className="flex justify-between"><span>{g.nome} <span className="text-xs text-muted-foreground">({g.respostas})</span></span><span className="tabular-nums font-medium">{g.enps}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">Ainda sem grupos com {MIN_ANONIMATO} ou mais respostas.</p>}
              {data.escondidos > 0 && <p className="text-[11px] text-muted-foreground mt-1">{data.escondidos} resposta(s) de grupos pequenos não aparecem separadas (anonimato), mas contam no total.</p>}
            </div>
            <div className="rounded-lg border px-3 py-2">
              <p className="text-sm font-semibold mb-1">Comentários ({data.comentarios.length})</p>
              {data.comentarios.length ? <ul className="text-sm space-y-2 max-h-72 overflow-y-auto">{data.comentarios.map((c, i) => <li key={i} className="border-l-2 border-blue-200 pl-2 whitespace-pre-wrap">{c}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum.</p>}
            </div>
            <div className="flex justify-end"><Button size="sm" variant="outline" onClick={() => encerrar.mutate({ id, aberta: data.clima.status !== "aberta" })}>{data.clima.status === "aberta" ? "Encerrar pesquisa" : "Reabrir pesquisa"}</Button></div>
          </div>
        </>)}
      </DialogContent>
    </Dialog>
  );
}

function NovoClima({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [f, setF] = useState({ nome: "", prazo: "", perguntarSetor: true });
  const criar = trpc.desempenho.criarClima.useMutation({ onSuccess: () => { utils.desempenho.climas.invalidate(); toast.success("Pesquisa criada. Copie o link e mande para todos."); onClose(); }, onError: (e) => toast.error(e.message) });
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
        <DialogHeader><DialogTitle className="text-base">Nova pesquisa de clima</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Input placeholder="Nome (ex.: Pesquisa de clima 2026)" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
          <label className="text-xs text-muted-foreground block">Aberta até<Input type="date" className="mt-0.5" value={f.prazo} onChange={(e) => setF({ ...f, prazo: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.perguntarSetor} onChange={(e) => setF({ ...f, perguntarSetor: e.target.checked })} /> Perguntar o setor (opcional para quem responde)</label>
          <p className="text-xs text-muted-foreground">Um link só para todos. Não pede nome. Resultados por empresa/setor só aparecem com {MIN_ANONIMATO}+ respostas no grupo.</p>
          <div className="flex justify-end gap-2"><Button variant="outline" size="sm" onClick={onClose}>Cancelar</Button>
            <Button size="sm" disabled={f.nome.trim().length < 3 || !f.prazo || criar.isPending} onClick={() => criar.mutate(f)}>Criar</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Desempenho() {
  const { isAdmin } = useSystemAuth();
  const [aba, setAba] = useState<"avaliacao" | "clima">("avaliacao");
  const ciclos = trpc.desempenho.ciclos.useQuery(undefined, { enabled: isAdmin && aba === "avaliacao" });
  const climas = trpc.desempenho.climas.useQuery(undefined, { enabled: isAdmin && aba === "clima" });
  const [novoCiclo, setNovoCiclo] = useState(false);
  const [novoClima, setNovoClima] = useState(false);
  const [ciclo, setCiclo] = useState<string | null>(null);
  const [clima, setClima] = useState<string | null>(null);
  if (!isAdmin) return <p className="text-sm text-muted-foreground p-6">Só administradores.</p>;
  const origem = window.location.origin;

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex flex-wrap items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}><Target className="w-5 h-5 text-white" /></div>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Desempenho e clima</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>Avaliação com autoavaliação, gestor e feedback · pesquisa de clima anônima (eNPS)</p>
          </div>
          <Button size="sm" className="gap-1.5" onClick={() => (aba === "avaliacao" ? setNovoCiclo(true) : setNovoClima(true))}><Plus className="w-4 h-4" /> {aba === "avaliacao" ? "Novo ciclo" : "Nova pesquisa"}</Button>
        </div>
      </div>

      <nav className="flex gap-6 border-b px-1">
        {([["avaliacao", "Avaliação de desempenho", Target], ["clima", "Pesquisa de clima", Smile]] as const).map(([v, r, I]) => (
          <button key={v} onClick={() => setAba(v)} className={`flex items-center gap-2 pb-2.5 text-sm font-medium border-b-2 -mb-px ${aba === v ? "border-blue-600 text-foreground" : "border-transparent text-muted-foreground"}`}><I className="w-4 h-4" /> {r}</button>
        ))}
      </nav>

      {aba === "avaliacao" ? (
        ciclos.isLoading ? <Skeleton className="h-40" /> : !ciclos.data?.length ? (
          <div className="rounded-xl border bg-card px-4 py-10 text-center text-sm text-muted-foreground">Nenhum ciclo ainda. Clique em "Novo ciclo" para começar.</div>
        ) : (
          <div className="rounded-xl border bg-card shadow-sm divide-y">
            {ciclos.data.map((c) => (
              <button key={c.id} className="w-full text-left px-4 py-3 hover:bg-muted/40" onClick={() => setCiclo(c.id)}>
                <p className="text-sm font-medium">{c.nome} <span className={`ml-1 text-xs rounded-full px-2 py-0.5 ${c.status === "aberto" ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"}`}>{c.status}</span></p>
                <p className="text-xs text-muted-foreground">Prazo {br(c.prazo)} · {c.participantes} pessoa(s) · {c.auto} autoavaliações · {c.gestor} do gestor · {c.feedback} feedbacks</p>
              </button>
            ))}
          </div>
        )
      ) : (
        climas.isLoading ? <Skeleton className="h-40" /> : !climas.data?.length ? (
          <div className="rounded-xl border bg-card px-4 py-10 text-center text-sm text-muted-foreground">Nenhuma pesquisa ainda. Clique em "Nova pesquisa".</div>
        ) : (
          <div className="rounded-xl border bg-card shadow-sm divide-y">
            {climas.data.map((c) => {
              const link = `${origem}/clima/${c.token}`;
              return (
                <div key={c.id} className="px-4 py-3 flex flex-wrap items-center gap-2">
                  <button className="flex-1 min-w-[200px] text-left" onClick={() => setClima(c.id)}>
                    <p className="text-sm font-medium hover:underline">{c.nome} <span className={`ml-1 text-xs rounded-full px-2 py-0.5 ${c.status === "aberta" ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"}`}>{c.status}</span></p>
                    <p className="text-xs text-muted-foreground">Até {br(c.prazo)} · {c.respostas} resposta(s) · eNPS {c.enps ?? "—"}</p>
                  </button>
                  <Button size="sm" variant="outline" className="gap-1" onClick={() => copiar(link)}><Copy className="w-3.5 h-3.5" /> Link</Button>
                  <Button size="sm" variant="outline" asChild><a href={wa(`Pesquisa de clima (anônima, 3 minutos): ${link}`)} target="_blank" rel="noreferrer"><MessageCircle className="w-3.5 h-3.5" /></a></Button>
                </div>
              );
            })}
          </div>
        )
      )}

      <NovoCiclo aberto={novoCiclo} onClose={() => setNovoCiclo(false)} />
      <NovoClima aberto={novoClima} onClose={() => setNovoClima(false)} />
      {ciclo && <Ciclo id={ciclo} onClose={() => setCiclo(null)} />}
      {clima && <Clima id={clima} onClose={() => setClima(null)} />}
    </div>
  );
}
