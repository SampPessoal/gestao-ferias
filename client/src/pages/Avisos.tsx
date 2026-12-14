// Avisos automáticos por e-mail: ligar/desligar cada aviso, gestor de cada setor, prévia de hoje e histórico.
import { useEffect, useState } from "react";
import { BellRing, CheckCircle2, KeyRound, Mail, Send, XCircle } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";

const dataHora = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Bahia", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function Cartao({ titulo, descricao, icone: Icone, children }: { titulo: string; descricao?: string; icone?: typeof Mail; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card shadow-sm px-4 py-3">
      <p className="text-sm font-semibold flex items-center gap-2">{Icone && <Icone className="w-4 h-4 text-blue-600" />}{titulo}</p>
      {descricao && <p className="text-xs text-muted-foreground mt-0.5">{descricao}</p>}
      <div className="mt-3">{children}</div>
    </div>
  );
}

export default function Avisos() {
  const { isAdmin } = useSystemAuth();
  const utils = trpc.useUtils();
  const { data: c, isLoading } = trpc.avisos.config.useQuery(undefined, { enabled: isAdmin });
  const [verPrevia, setVerPrevia] = useState(false);
  const previa = trpc.avisos.previa.useQuery(undefined, { enabled: isAdmin && verPrevia });
  const atualizar = () => { utils.avisos.config.invalidate(); utils.avisos.previa.invalidate(); };
  const salvar = trpc.avisos.salvar.useMutation({ onSuccess: () => { atualizar(); toast.success("Salvo."); }, onError: (e) => toast.error(e.message) });
  const salvarEmail = trpc.avisos.salvarEmail.useMutation({ onSuccess: () => { atualizar(); toast.success("Salvo."); setChave(""); }, onError: (e) => toast.error(e.message) });
  const testar = trpc.avisos.testar.useMutation({ onSuccess: () => toast.success("E-mail de teste enviado."), onError: (e) => toast.error(e.message) });
  const enviar = trpc.avisos.enviarAgora.useMutation({
    onSuccess: (r) => { atualizar(); toast.success(`${r.enviados} enviado(s)${r.falhas ? `, ${r.falhas} falha(s)` : ""}${r.semEmail ? `, ${r.semEmail} sem e-mail no cadastro` : ""}.`); },
    onError: (e) => toast.error(e.message),
  });
  const [chave, setChave] = useState("");
  const [remetente, setRemetente] = useState("");
  const [rh, setRh] = useState("");
  const [teste, setTeste] = useState("");
  const [gestores, setGestores] = useState<Record<string, string>>({});
  useEffect(() => { if (c) { setRemetente(c.email.de); setRh(c.email.rh.join(", ")); setGestores(c.gestores); } }, [c]);

  if (!isAdmin) return <p className="text-sm text-muted-foreground p-6">Só administradores.</p>;

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex flex-wrap items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <BellRing className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Avisos automáticos</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>E-mails que o sistema manda sozinho para colaboradores e gestores</p>
          </div>
        </div>
      </div>

      {isLoading || !c ? <div className="space-y-3">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-32" />)}</div> : (<>
        <Cartao titulo="Serviço de e-mail (Resend)" icone={KeyRound}
          descricao={c.email.pronto ? `Ligado${c.email.origem === "railway" ? " pelo Railway" : " por esta tela"}.` : "Ainda não está ligado: cole a chave da Resend (resend.com › API Keys)."}>
          <div className="space-y-2">
            <p className={`text-xs rounded-lg border px-3 py-2 flex items-center gap-2 ${c.email.pronto ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
              {c.email.pronto ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
              {c.email.pronto ? "Pronto para enviar." : "Sem chave, nada é enviado (a prévia abaixo funciona)."}
            </p>
            {c.email.origem !== "railway" && (
              <div className="flex gap-2 flex-wrap">
                <Input type="password" className="h-9 flex-1 min-w-[220px]" placeholder={c.email.origem === "tela" ? "Chave salva (cole outra para trocar)" : "re_..."} value={chave} onChange={(e) => setChave(e.target.value)} autoComplete="off" />
                <Button size="sm" disabled={!chave.trim() || salvarEmail.isPending} onClick={() => salvarEmail.mutate({ chave })}>Salvar chave</Button>
                {c.email.origem === "tela" && <Button size="sm" variant="outline" onClick={() => salvarEmail.mutate({ chave: null })}>Remover</Button>}
              </div>
            )}
            <div className="grid gap-2 sm:grid-cols-[140px_1fr_auto] sm:items-center">
              <span className="text-sm text-muted-foreground">Remetente</span>
              <Input className="h-9" value={remetente} onChange={(e) => setRemetente(e.target.value)} placeholder="RH <rh@suaempresa.com.br>" />
              <Button size="sm" variant="outline" disabled={salvarEmail.isPending || remetente === c.email.de} onClick={() => salvarEmail.mutate({ remetente })}>Salvar</Button>
              <span className="text-sm text-muted-foreground">E-mails do RH</span>
              <Input className="h-9" value={rh} onChange={(e) => setRh(e.target.value)} placeholder="rh@empresa.com.br, outro@empresa.com.br" />
              <Button size="sm" variant="outline" disabled={salvarEmail.isPending || rh === c.email.rh.join(", ")} onClick={() => salvarEmail.mutate({ rh })}>Salvar</Button>
            </div>
            {c.email.remetenteTeste && (
              <p className="text-xs text-muted-foreground">
                O remetente de teste da Resend (onboarding@resend.dev) só entrega para o e-mail dono da conta. Para mandar aos colaboradores, verifique o domínio da empresa na Resend (Domains) e use um remetente desse domínio.
              </p>
            )}
            {c.email.pronto && (
              <div className="flex gap-2 flex-wrap pt-1">
                <Input className="h-9 flex-1 min-w-[220px]" placeholder="Mandar um e-mail de teste para…" value={teste} onChange={(e) => setTeste(e.target.value)} />
                <Button size="sm" variant="outline" className="gap-1.5" disabled={!teste.trim() || testar.isPending} onClick={() => testar.mutate({ para: teste })}><Send className="w-3.5 h-3.5" /> Testar</Button>
              </div>
            )}
          </div>
        </Cartao>

        <Cartao titulo="Quais avisos mandar" icone={BellRing} descricao={`Todos começam desligados. ${c.semEmail} colaborador(es) ativo(s) sem e-mail no cadastro não recebem os avisos pessoais.`}>
          <ul className="divide-y">
            {c.tipos.map((t) => (
              <li key={t.chave} className="flex items-start gap-3 py-2.5">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{t.rotulo} <span className="text-xs text-muted-foreground font-normal">· {t.para === "gestor" ? "gestor" : "colaborador"} · a partir das {t.hora}h</span></p>
                  <p className="text-xs text-muted-foreground">{t.descricao}</p>
                </div>
                <Switch checked={!!c.ativos[t.chave]} disabled={salvar.isPending} onCheckedChange={(v) => salvar.mutate({ ativos: { [t.chave]: v } })} />
              </li>
            ))}
            <li className="flex items-start gap-3 py-2.5">
              <div className="flex-1"><p className="text-sm font-medium">Mandar cópia dos avisos pessoais para o RH</p></div>
              <Switch checked={c.copiaRH} disabled={salvar.isPending} onCheckedChange={(v) => salvar.mutate({ copiaRH: v })} />
            </li>
          </ul>
        </Cartao>

        <Cartao titulo="Gestor de cada setor" icone={Mail} descricao="Recebe às 10h quem do setor ainda não bateu ponto. Setor sem gestor: vai para os e-mails do RH.">
          <div className="grid gap-2 sm:grid-cols-2">
            {c.setores.map((s) => (
              <label key={s.id} className="grid grid-cols-[1fr_minmax(0,1.4fr)] items-center gap-2 text-sm">
                <span className="truncate">{s.nome} <span className="text-xs text-muted-foreground">({s.ativos})</span></span>
                <Input className="h-8" placeholder="gestor@empresa.com.br" value={gestores[String(s.id)] ?? ""} onChange={(e) => setGestores((g) => ({ ...g, [String(s.id)]: e.target.value }))} />
              </label>
            ))}
          </div>
          <div className="flex justify-end mt-3">
            <Button size="sm" disabled={salvar.isPending || JSON.stringify(gestores) === JSON.stringify(c.gestores)} onClick={() => salvar.mutate({ gestores })}>Salvar gestores</Button>
          </div>
        </Cartao>

        <Cartao titulo="Prévia de hoje" icone={Send} descricao="O que sairia hoje, com todos os avisos (ligados ou não). Os já enviados hoje não aparecem.">
          {!verPrevia ? <Button size="sm" variant="outline" onClick={() => setVerPrevia(true)}>Ver prévia</Button>
            : previa.isLoading || !previa.data ? <Skeleton className="h-24" /> : (
              <div className="space-y-2">
                {!previa.data.avisos.length ? <p className="text-sm text-muted-foreground">Nenhum aviso para hoje.</p> : (
                  <div className="max-h-96 overflow-y-auto rounded-lg border divide-y">
                    {previa.data.avisos.map((a, i) => (
                      <div key={i} className={`px-3 py-2 text-sm ${a.ligado ? "" : "opacity-60"}`}>
                        <p className="font-medium">{a.assunto} <span className="text-xs text-muted-foreground font-normal">· {c.tipos.find((t) => t.chave === a.tipo)?.rotulo}{a.ligado ? "" : " (desligado)"}</span></p>
                        <p className="text-xs text-muted-foreground">{a.nome} · {a.semEmail ? "sem e-mail no cadastro" : a.para}</p>
                        <p className="text-xs mt-0.5">{a.texto}</p>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button size="sm" className="gap-1.5" disabled={!c.email.pronto || enviar.isPending || !previa.data.avisos.some((a) => a.ligado)} onClick={() => enviar.mutate()}>
                    <Send className="w-3.5 h-3.5" /> {enviar.isPending ? "Enviando..." : "Enviar os ligados agora"}
                  </Button>
                </div>
              </div>
            )}
        </Cartao>

        <Cartao titulo="Últimos envios">
          {!c.historico.length ? <p className="text-sm text-muted-foreground">Nada enviado ainda.</p> : (
            <div className="max-h-80 overflow-y-auto">
              <table className="w-full text-sm">
                <tbody>
                  {c.historico.map((h, i) => (
                    <tr key={i} className="border-b border-border/40">
                      <td className="py-1.5 pr-2 text-xs text-muted-foreground whitespace-nowrap">{dataHora(h.em)}</td>
                      <td className="py-1.5 pr-2">{h.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-red-500" />}</td>
                      <td className="py-1.5 pr-2">{h.assunto}<span className="block text-xs text-muted-foreground">{h.nome} · {h.para}{h.erro ? ` · ${h.erro}` : ""}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Cartao>
      </>)}
    </div>
  );
}
