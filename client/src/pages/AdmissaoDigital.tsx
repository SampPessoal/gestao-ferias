// Admissão digital (RH): gera o link para o novo colaborador, acompanha o preenchimento, confere dados e documentos
// e cria o cadastro com um clique.
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { CheckCircle2, Copy, ExternalLink, FileText, Link2, Loader2, MessageCircle, Plus, RotateCcw, UserPlus, XCircle } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DialogAdmissao } from "@/components/CicloColaborador";
import { CAMPOS_ADMISSAO, DOCS_ADMISSAO, ETAPAS_ADMISSAO, STATUS_ADMISSAO, type StatusAdmissao } from "@shared/admissaoDigital";

const br = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const linkDe = (token: string) => `${window.location.origin}/admissao/${token}`;
const COR: Record<StatusAdmissao, string> = {
  aguardando: "bg-slate-100 text-slate-700", preenchendo: "bg-blue-100 text-blue-700", enviado: "bg-amber-100 text-amber-800",
  concluido: "bg-emerald-100 text-emerald-700", cancelado: "bg-red-100 text-red-700",
};
const soDig = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

function NovoConvite({ aberto, onClose, onCriado }: { aberto: boolean; onClose: () => void; onCriado: (token: string) => void }) {
  const utils = trpc.useUtils();
  const { data: empresas } = trpc.empresas.list.useQuery();
  const [f, setF] = useState({ nome: "", celular: "", email: "", empresaId: "", setorId: "", cargo: "", admissaoPrevista: "" });
  const { data: setores } = trpc.setores.list.useQuery(f.empresaId ? { empresaId: Number(f.empresaId) } : undefined);
  const criar = trpc.admissaoDigital.criar.useMutation({ onSuccess: (r) => { utils.admissaoDigital.listar.invalidate(); onCriado(r.token); setF({ nome: "", celular: "", email: "", empresaId: "", setorId: "", cargo: "", admissaoPrevista: "" }); }, onError: (e) => toast.error(e.message) });
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><UserPlus className="w-4 h-4 text-blue-600" /> Novo convite de admissão</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Input placeholder="Nome do novo colaborador *" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="Celular (WhatsApp)" value={f.celular} onChange={(e) => setF({ ...f, celular: e.target.value })} />
            <Input placeholder="E-mail" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={f.empresaId} onChange={(e) => setF({ ...f, empresaId: e.target.value, setorId: "" })}>
              <option value="">Empresa</option>{(empresas ?? []).map((e: { id: number; nome: string }) => <option key={e.id} value={e.id}>{e.nome}</option>)}
            </select>
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={f.setorId} onChange={(e) => setF({ ...f, setorId: e.target.value })}>
              <option value="">Setor</option>{(setores ?? []).map((s: { id: number; nome: string }) => <option key={s.id} value={s.id}>{s.nome}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="Cargo" value={f.cargo} onChange={(e) => setF({ ...f, cargo: e.target.value })} />
            <label className="text-xs text-muted-foreground">Admissão prevista<Input type="date" className="mt-0.5" value={f.admissaoPrevista} onChange={(e) => setF({ ...f, admissaoPrevista: e.target.value })} /></label>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={onClose}>Cancelar</Button>
            <Button size="sm" disabled={f.nome.trim().length < 3 || criar.isPending} onClick={() => criar.mutate({
              nome: f.nome, celular: f.celular.trim() || null, email: f.email.trim() || null, empresaId: f.empresaId ? Number(f.empresaId) : null,
              setorId: f.setorId ? Number(f.setorId) : null, cargo: f.cargo.trim() || null, admissaoPrevista: f.admissaoPrevista || null,
            })}>{criar.isPending ? "Gerando..." : "Gerar link"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Compartilhar({ token, nome, celular }: { token: string; nome: string; celular: string | null }) {
  const link = linkDe(token);
  const texto = `Olá, ${nome.split(" ")[0]}! Seja bem-vindo(a). Para fazer seu cadastro de admissão, preencha seus dados e envie as fotos dos documentos por este link: ${link}`;
  const fone = soDig(celular);
  return (
    <div className="flex gap-2 flex-wrap">
      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { void navigator.clipboard.writeText(link); toast.success("Link copiado."); }}><Copy className="w-3.5 h-3.5" /> Copiar link</Button>
      <Button size="sm" variant="outline" className="gap-1.5" asChild>
        <a href={`https://wa.me/${fone.length >= 10 ? (fone.length <= 11 ? `55${fone}` : fone) : ""}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer"><MessageCircle className="w-3.5 h-3.5" /> Mandar no WhatsApp</a>
      </Button>
      <Button size="sm" variant="ghost" className="gap-1.5" asChild><a href={link} target="_blank" rel="noreferrer"><ExternalLink className="w-3.5 h-3.5" /> Abrir</a></Button>
    </div>
  );
}

function VerDoc({ token, tipo, rotulo }: { token: string; tipo: string; rotulo: string }) {
  const [aberto, setAberto] = useState(false);
  const { data, isLoading } = trpc.admissaoDigital.doc.useQuery({ token, tipo }, { enabled: aberto });
  return (
    <>
      <button className="text-xs text-blue-600 underline" onClick={() => setAberto(true)}>ver</button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="text-base">{rotulo}</DialogTitle></DialogHeader>
          {isLoading || !data ? <Skeleton className="h-64" /> : !data.arquivo ? <p className="text-sm text-muted-foreground">Arquivo não encontrado.</p>
            : data.arquivo.startsWith("data:application/pdf") ? <iframe title={rotulo} src={data.arquivo} className="w-full h-[70vh] rounded border" />
            : <img src={data.arquivo} alt={rotulo} className="w-full rounded border" />}
          {data?.arquivo && <a href={data.arquivo} download={`${tipo}.${data.arquivo.startsWith("data:application/pdf") ? "pdf" : "jpg"}`} className="text-sm text-blue-600 underline">Baixar</a>}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Detalhe({ token, onClose }: { token: string; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data: a, isLoading } = trpc.admissaoDigital.ver.useQuery({ token });
  const { data: empresas } = trpc.empresas.list.useQuery();
  const [cad, setCad] = useState<{ admissao: string; empresaId: string; setorId: string; cargo: string } | null>(null);
  const { data: setores } = trpc.setores.list.useQuery(cad?.empresaId ? { empresaId: Number(cad.empresaId) } : undefined, { enabled: !!cad });
  const [beneficios, setBeneficios] = useState<number | null>(null);
  const pronto = () => { utils.admissaoDigital.listar.invalidate(); utils.admissaoDigital.ver.invalidate({ token }); };
  const efetivar = trpc.admissaoDigital.efetivar.useMutation({
    onSuccess: (r) => { pronto(); utils.colaboradores.list.invalidate(); toast.success("Cadastro criado."); setBeneficios(r.colaboradorId); },
    onError: (e) => toast.error(e.message),
  });
  const reabrir = trpc.admissaoDigital.reabrir.useMutation({ onSuccess: () => { pronto(); toast.success("Reaberto: o link volta a aceitar alterações."); }, onError: (e) => toast.error(e.message) });
  const cancelar = trpc.admissaoDigital.cancelar.useMutation({ onSuccess: () => { pronto(); onClose(); }, onError: (e) => toast.error(e.message) });
  const rotuloOpcao = useMemo(() => new Map(CAMPOS_ADMISSAO.flatMap((c) => (c.opcoes ?? []).map((o) => [`${c.chave}:${o.valor}`, o.rotulo] as const))), []);

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-3xl max-h-[92vh] overflow-y-auto">
        {isLoading || !a ? <Skeleton className="h-96" /> : (<>
          <DialogHeader><DialogTitle className="text-base flex items-center gap-2 flex-wrap">{a.dados.nome || a.convite.nome}
            <span className={`text-xs rounded-full px-2 py-0.5 ${COR[a.status]}`}>{STATUS_ADMISSAO[a.status]}</span></DialogTitle></DialogHeader>
          <div className="space-y-3">
            {a.status !== "concluido" && a.status !== "cancelado" && <Compartilhar token={a.token} nome={a.convite.nome} celular={a.convite.celular} />}
            {a.falta.length > 0 && a.status !== "concluido" && (
              <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">Falta: {a.falta.join(", ")}</p>
            )}
            {!a.cpfOk && a.dados.cpf && <p className="text-xs text-red-600">CPF inválido.</p>}
            {ETAPAS_ADMISSAO.map((e) => (
              <div key={e.id} className="rounded-lg border px-3 py-2">
                <p className="text-sm font-semibold mb-1">{e.titulo}</p>
                <dl className="grid sm:grid-cols-2 gap-x-4 gap-y-0.5 text-sm">
                  {e.campos.map((c) => { const v = a.dados[c.chave]; return (
                    <div key={c.chave} className="flex gap-2 min-w-0"><dt className="text-muted-foreground shrink-0">{c.rotulo}:</dt><dd className="truncate">{v ? (rotuloOpcao.get(`${c.chave}:${v}`) ?? (c.tipo === "data" ? br(v) : v)) : "—"}</dd></div>
                  ); })}
                </dl>
              </div>
            ))}
            <div className="rounded-lg border px-3 py-2">
              <p className="text-sm font-semibold mb-1">Dependentes ({a.dependentes.length})</p>
              {a.dependentes.length ? <ul className="text-sm space-y-0.5">{a.dependentes.map((d, i) => <li key={i}>{d.nome} · {d.parentesco} · {br(d.dataNascimento)}{d.cpf ? ` · CPF ${d.cpf}` : ""}</li>)}</ul> : <p className="text-sm text-muted-foreground">Nenhum.</p>}
            </div>
            <div className="rounded-lg border px-3 py-2">
              <p className="text-sm font-semibold mb-1">Documentos ({Object.keys(a.docs).length})</p>
              <ul className="grid sm:grid-cols-2 gap-1 text-sm">
                {DOCS_ADMISSAO.map((d) => (
                  <li key={d.tipo} className="flex items-center gap-2">
                    {a.docs[d.tipo] ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <XCircle className="w-4 h-4 text-slate-300 shrink-0" />}
                    <span className="truncate flex-1">{d.rotulo.replace(/\s*\(.*\)$/, "")}</span>
                    {a.docs[d.tipo] && <VerDoc token={a.token} tipo={d.tipo} rotulo={d.rotulo} />}
                  </li>
                ))}
              </ul>
            </div>

            {a.status === "concluido" && a.colaboradorId ? (
              <div className="flex gap-2 flex-wrap">
                <Button size="sm" asChild><Link href={`/colaboradores/${a.colaboradorId}`}>Abrir o cadastro (ficha de registro em PDF lá)</Link></Button>
                <Button size="sm" variant="outline" onClick={() => setBeneficios(a.colaboradorId)}>Primeiros passos (VR/VT, seguro…)</Button>
              </div>
            ) : a.status !== "cancelado" && (
              !cad ? (
                <div className="flex gap-2 flex-wrap justify-end">
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => { if (confirm("Cancelar este convite? O link deixa de funcionar.")) cancelar.mutate({ token }); }}>Cancelar convite</Button>
                  {a.status === "enviado" && <Button size="sm" variant="outline" className="gap-1.5" onClick={() => reabrir.mutate({ token, obs: null })}><RotateCcw className="w-3.5 h-3.5" /> Reabrir para corrigir</Button>}
                  <Button size="sm" className="gap-1.5" disabled={a.falta.length > 0} onClick={() => setCad({ admissao: a.convite.admissaoPrevista ?? "", empresaId: a.convite.empresaId ? String(a.convite.empresaId) : "", setorId: a.convite.setorId ? String(a.convite.setorId) : "", cargo: a.convite.cargo ?? "" })}>
                    <UserPlus className="w-3.5 h-3.5" /> Criar o cadastro
                  </Button>
                </div>
              ) : (
                <div className="rounded-lg border border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 px-3 py-3 space-y-2">
                  <p className="text-sm font-semibold">Criar o cadastro</p>
                  <div className="grid sm:grid-cols-2 gap-2">
                    <label className="text-xs text-muted-foreground">Data de admissão *<Input type="date" className="mt-0.5" value={cad.admissao} onChange={(e) => setCad({ ...cad, admissao: e.target.value })} /></label>
                    <label className="text-xs text-muted-foreground">Cargo<Input className="mt-0.5" value={cad.cargo} onChange={(e) => setCad({ ...cad, cargo: e.target.value })} /></label>
                    <label className="text-xs text-muted-foreground">Empresa *
                      <select className="mt-0.5 w-full h-9 rounded-md border bg-background px-2 text-sm" value={cad.empresaId} onChange={(e) => setCad({ ...cad, empresaId: e.target.value, setorId: "" })}>
                        <option value="">Escolha…</option>{(empresas ?? []).map((e: { id: number; nome: string }) => <option key={e.id} value={e.id}>{e.nome}</option>)}
                      </select></label>
                    <label className="text-xs text-muted-foreground">Setor
                      <select className="mt-0.5 w-full h-9 rounded-md border bg-background px-2 text-sm" value={cad.setorId} onChange={(e) => setCad({ ...cad, setorId: e.target.value })}>
                        <option value="">—</option>{(setores ?? []).map((s: { id: number; nome: string }) => <option key={s.id} value={s.id}>{s.nome}</option>)}
                      </select></label>
                  </div>
                  <p className="text-xs text-muted-foreground">Entram no cadastro: dados pessoais, endereço, documentos, banco/PIX, registro de empregado e dependentes. A foto 3x4 vira a foto do card de aniversário.</p>
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" onClick={() => setCad(null)}>Voltar</Button>
                    <Button size="sm" disabled={!cad.admissao || !cad.empresaId || efetivar.isPending} onClick={() => efetivar.mutate({ token, admissao: cad.admissao, empresaId: Number(cad.empresaId), setorId: cad.setorId ? Number(cad.setorId) : null, cargo: cad.cargo.trim() || null })}>
                      {efetivar.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Criar cadastro"}
                    </Button>
                  </div>
                </div>
              )
            )}
          </div>
          <DialogAdmissao id={beneficios} aberto={beneficios != null} onClose={() => setBeneficios(null)} />
        </>)}
      </DialogContent>
    </Dialog>
  );
}

export default function AdmissaoDigital() {
  const { isAdmin } = useSystemAuth();
  const { data, isLoading } = trpc.admissaoDigital.listar.useQuery(undefined, { enabled: isAdmin, refetchInterval: 60_000 });
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [mostrarTodos, setMostrarTodos] = useState(false);
  if (!isAdmin) return <p className="text-sm text-muted-foreground p-6">Só administradores.</p>;
  const lista = (data ?? []).filter((a) => mostrarTodos || (a.status !== "cancelado" && a.status !== "concluido"));

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex flex-wrap items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <Link2 className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Admissão digital</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>O novo colaborador preenche os dados e manda os documentos pelo celular</p>
          </div>
          <Button size="sm" className="gap-1.5" onClick={() => setNovo(true)}><Plus className="w-4 h-4" /> Novo convite</Button>
        </div>
      </div>

      <div className="flex items-center justify-end">
        <label className="text-xs text-muted-foreground flex items-center gap-1.5"><input type="checkbox" checked={mostrarTodos} onChange={(e) => setMostrarTodos(e.target.checked)} /> Mostrar concluídos e cancelados</label>
      </div>

      {isLoading ? <Skeleton className="h-40" /> : !lista.length ? (
        <div className="rounded-xl border bg-card px-4 py-10 text-center text-sm text-muted-foreground">Nenhuma admissão em andamento. Clique em "Novo convite" para gerar o link.</div>
      ) : (
        <div className="rounded-xl border bg-card shadow-sm divide-y">
          {lista.map((a) => (
            <button key={a.token} className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-muted/40" onClick={() => setAberto(a.token)}>
              <FileText className="w-4 h-4 text-blue-600 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{a.nome}{a.cargo ? <span className="text-muted-foreground font-normal"> · {a.cargo}</span> : null}</p>
                <p className="text-xs text-muted-foreground">Convite {br(a.criadoEm.slice(0, 10))}{a.admissaoPrevista ? ` · admissão ${br(a.admissaoPrevista)}` : ""} · {a.docs} doc(s){a.status !== "concluido" && a.falta ? ` · faltam ${a.falta} item(ns)` : ""}{a.vencido && a.status !== "concluido" ? " · link vencido" : ""}</p>
              </div>
              <span className={`text-xs rounded-full px-2 py-0.5 shrink-0 ${COR[a.status as StatusAdmissao]}`}>{STATUS_ADMISSAO[a.status as StatusAdmissao]}</span>
            </button>
          ))}
        </div>
      )}

      <NovoConvite aberto={novo} onClose={() => setNovo(false)} onCriado={(t) => { setNovo(false); setAberto(t); toast.success("Link gerado. Mande para o novo colaborador."); }} />
      {aberto && <Detalhe token={aberto} onClose={() => setAberto(null)} />}
    </div>
  );
}
