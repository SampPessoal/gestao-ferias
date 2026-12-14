// Página do novo colaborador (sem login): preenche os dados e manda as fotos dos documentos pelo celular.
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, ChevronLeft, ChevronRight, FileText, Loader2, Plus, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DOCS_ADMISSAO, docObrigatorio, ETAPAS_ADMISSAO, type CampoAdmissao, type DependenteAdmissao } from "@shared/admissaoDigital";

const br = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
const mascara = (tipo: CampoAdmissao["tipo"], v: string) => {
  const d = v.replace(/\D/g, "");
  if (tipo === "cpf") return d.slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  if (tipo === "cep") return d.slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");
  if (tipo === "telefone") return d.slice(0, 11).replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d{4})$/, "$1-$2");
  return v;
};

/** Reduz a foto (lado maior 1600 px, JPEG) para caber no envio. */
async function prepararArquivo(f: File): Promise<string> {
  if (f.type === "application/pdf") {
    if (f.size > 1_000_000) throw new Error("PDF grande demais (até 1 MB). Tire uma foto do documento.");
    return await new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => erro(new Error("Não consegui ler o arquivo.")); r.readAsDataURL(f); });
  }
  if (!f.type.startsWith("image/")) throw new Error("Envie uma foto ou PDF.");
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error("Não consegui abrir a foto.")); i.src = url; });
    for (const [lado, q] of [[1600, 0.8], [1280, 0.7], [1000, 0.6]] as const) {
      const k = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      const dado = c.toDataURL("image/jpeg", q);
      if (dado.length < 1_400_000) return dado;
    }
    throw new Error("Foto grande demais. Tente de novo mais de perto.");
  } finally { URL.revokeObjectURL(url); }
}

function Campo({ c, valor, onChange }: { c: CampoAdmissao; valor: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{c.rotulo}{c.obrigatorio && <span className="text-red-500"> *</span>}</span>
      {c.tipo === "opcao" ? (
        <select className="mt-1 w-full h-11 rounded-lg border bg-background px-3 text-base" value={valor} onChange={(e) => onChange(e.target.value)}>
          <option value="">Escolha…</option>
          {c.opcoes!.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
        </select>
      ) : (
        <Input className="mt-1 h-11 text-base" type={c.tipo === "data" ? "date" : c.tipo === "email" ? "email" : "text"} inputMode={["cpf", "cep", "telefone"].includes(c.tipo) ? "numeric" : undefined}
          maxLength={c.max ?? 150} value={valor} onChange={(e) => onChange(mascara(c.tipo, e.target.value))} />
      )}
      {c.dica && <span className="block text-xs text-muted-foreground mt-0.5">{c.dica}</span>}
    </label>
  );
}

export default function AdmissaoPublica({ token }: { token: string }) {
  const q = trpc.admissaoPublica.ver.useQuery({ token }, { retry: false, refetchOnWindowFocus: false });
  const salvar = trpc.admissaoPublica.salvar.useMutation();
  const enviarDoc = trpc.admissaoPublica.enviarDoc.useMutation();
  const removerDoc = trpc.admissaoPublica.removerDoc.useMutation();
  const concluir = trpc.admissaoPublica.concluir.useMutation();
  const [dados, setDados] = useState<Record<string, string>>({});
  const [deps, setDeps] = useState<DependenteAdmissao[]>([]);
  const [etapa, setEtapa] = useState(0);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [fim, setFim] = useState(false);
  const iniciou = useRef(false);
  useEffect(() => { if (q.data && !iniciou.current) { iniciou.current = true; setDados(q.data.dados); setDeps(q.data.dependentes); if (q.data.status === "enviado") setFim(true); } }, [q.data]);

  const etapas = useMemo(() => [...ETAPAS_ADMISSAO.map((e) => e.titulo), "Dependentes", "Fotos dos documentos", "Conferir e enviar"], []);
  const guardar = async () => {
    try { await salvar.mutateAsync({ token, dados, dependentes: deps.filter((d) => d.nome.trim().length >= 2) }); await q.refetch(); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
  };
  const ir = async (n: number) => { if (await guardar()) { setEtapa(n); window.scrollTo({ top: 0 }); } };

  if (q.isLoading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>;
  if (q.error) return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="max-w-sm text-center space-y-2"><p className="text-lg font-semibold">Não foi possível abrir</p><p className="text-sm text-muted-foreground">{q.error.message}</p></div>
    </div>
  );
  const d = q.data!;
  if (fim) return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="max-w-sm text-center space-y-3">
        <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
        <p className="text-lg font-semibold">Pronto, {d.nome.split(" ")[0]}!</p>
        <p className="text-sm text-muted-foreground">Seus dados e documentos foram enviados ao RH{d.empresa ? ` da ${d.empresa}` : ""}. Se faltar algo, o RH entra em contato. Seja bem-vindo(a)!</p>
      </div>
    </div>
  );

  const set = (k: string, v: string) => setDados((x) => ({ ...x, [k]: v }));
  const ultima = etapas.length - 1;
  const nEtapasCampos = ETAPAS_ADMISSAO.length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-background">
      <div className="bg-slate-900 text-white px-4 py-4">
        <div className="max-w-xl mx-auto">
          <p className="text-xs opacity-70">Admissão{d.empresa ? ` · ${d.empresa}` : ""}{d.cargo ? ` · ${d.cargo}` : ""}</p>
          <p className="text-lg font-semibold">Olá, {d.nome.split(" ")[0]}! Vamos fazer seu cadastro.</p>
          <p className="text-xs opacity-70 mt-0.5">Leva uns 10 minutos. Tudo é salvo a cada etapa — pode parar e voltar por este mesmo link até {br(d.validoAte)}.</p>
        </div>
      </div>
      <div className="max-w-xl mx-auto px-4 py-4 space-y-4">
        <div className="flex gap-1">{etapas.map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= etapa ? "bg-blue-600" : "bg-slate-200 dark:bg-slate-700"}`} />)}</div>
        <p className="text-base font-semibold">{etapa + 1}. {etapas[etapa]}</p>

        {etapa < nEtapasCampos && (
          <div className="rounded-xl border bg-card p-4 space-y-3">
            {ETAPAS_ADMISSAO[etapa].campos.map((c) => <Campo key={c.chave} c={c} valor={dados[c.chave] ?? ""} onChange={(v) => set(c.chave, v)} />)}
          </div>
        )}

        {etapa === nEtapasCampos && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Cônjuge e filhos (para salário-família, plano e imposto de renda). Se não tiver, só avance.</p>
            {deps.map((x, i) => (
              <div key={i} className="rounded-xl border bg-card p-4 space-y-2">
                <div className="flex items-center justify-between"><span className="text-sm font-medium">Dependente {i + 1}</span>
                  <button className="text-red-600" onClick={() => setDeps((l) => l.filter((_, j) => j !== i))} aria-label="Remover"><Trash2 className="w-4 h-4" /></button></div>
                <Input className="h-11" placeholder="Nome completo" value={x.nome} onChange={(e) => setDeps((l) => l.map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)))} />
                <select className="w-full h-11 rounded-lg border bg-background px-3" value={x.parentesco} onChange={(e) => setDeps((l) => l.map((y, j) => (j === i ? { ...y, parentesco: e.target.value as DependenteAdmissao["parentesco"] } : y)))}>
                  <option value="conjuge">Cônjuge</option><option value="filho">Filho</option><option value="filha">Filha</option><option value="enteado">Enteado(a)</option><option value="outro">Outro</option>
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-muted-foreground">Nascimento<Input className="h-11 mt-0.5" type="date" value={x.dataNascimento ?? ""} onChange={(e) => setDeps((l) => l.map((y, j) => (j === i ? { ...y, dataNascimento: e.target.value || null } : y)))} /></label>
                  <label className="text-xs text-muted-foreground">CPF<Input className="h-11 mt-0.5" inputMode="numeric" value={x.cpf ?? ""} onChange={(e) => setDeps((l) => l.map((y, j) => (j === i ? { ...y, cpf: mascara("cpf", e.target.value) || null } : y)))} /></label>
                </div>
              </div>
            ))}
            <Button variant="outline" className="w-full h-11 gap-2" onClick={() => setDeps((l) => [...l, { nome: "", parentesco: "filho", dataNascimento: null, cpf: null }])}><Plus className="w-4 h-4" /> Adicionar dependente</Button>
          </div>
        )}

        {etapa === nEtapasCampos + 1 && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Tire uma foto de cada documento (bem iluminado, sem cortar as bordas) ou envie o PDF.</p>
            {DOCS_ADMISSAO.map((doc) => {
              const tem = d.docs[doc.tipo];
              const obrig = docObrigatorio(doc, dados);
              return (
                <div key={doc.tipo} className={`rounded-xl border bg-card px-3 py-2.5 flex items-center gap-3 ${tem ? "border-emerald-300" : ""}`}>
                  {tem ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> : <FileText className="w-5 h-5 text-slate-400 shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm">{doc.rotulo}{obrig && <span className="text-red-500"> *</span>}</p>
                    {doc.dica && <p className="text-xs text-muted-foreground">{doc.dica}</p>}
                    {tem && <p className="text-xs text-emerald-700 truncate">{tem.nome}</p>}
                  </div>
                  {enviando === doc.tipo ? <Loader2 className="w-5 h-5 animate-spin text-blue-600" /> : tem ? (
                    <button className="text-xs text-red-600 underline" onClick={async () => { try { await removerDoc.mutateAsync({ token, tipo: doc.tipo }); await q.refetch(); } catch (e) { toast.error((e as Error).message); } }}>Trocar</button>
                  ) : (
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 text-white text-sm px-3 py-2 cursor-pointer">
                      <Camera className="w-4 h-4" /> Enviar
                      <input type="file" accept="image/*,application/pdf" className="hidden" onChange={async (e) => {
                        const f = e.target.files?.[0]; e.target.value = "";
                        if (!f) return;
                        setEnviando(doc.tipo);
                        try { const arquivo = await prepararArquivo(f); await enviarDoc.mutateAsync({ token, tipo: doc.tipo, nome: f.name.slice(0, 120), arquivo }); await q.refetch(); }
                        catch (err) { toast.error((err as Error).message); }
                        finally { setEnviando(null); }
                      }} />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {etapa === ultima && (
          <div className="rounded-xl border bg-card p-4 space-y-3">
            {d.falta.length ? (
              <>
                <p className="text-sm font-medium text-amber-700">Ainda falta:</p>
                <ul className="text-sm list-disc pl-5 space-y-0.5">{d.falta.map((f) => <li key={f}>{f}</li>)}</ul>
                <p className="text-xs text-muted-foreground">Volte nas etapas para completar.</p>
              </>
            ) : (
              <>
                <p className="text-sm">Tudo preenchido. Confira se está tudo certo e envie ao RH. Depois de enviar, só o RH pode alterar.</p>
                <Button className="w-full h-12 gap-2 text-base" disabled={concluir.isPending} onClick={async () => {
                  try { await concluir.mutateAsync({ token }); setFim(true); } catch (e) { toast.error((e as Error).message); }
                }}><UploadCloud className="w-5 h-5" /> {concluir.isPending ? "Enviando..." : "Enviar ao RH"}</Button>
              </>
            )}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <Button variant="outline" className="h-11 flex-1 gap-1" disabled={etapa === 0 || salvar.isPending} onClick={() => ir(etapa - 1)}><ChevronLeft className="w-4 h-4" /> Voltar</Button>
          {etapa < ultima && <Button className="h-11 flex-1 gap-1" disabled={salvar.isPending} onClick={() => ir(etapa + 1)}>{salvar.isPending ? "Salvando..." : "Salvar e continuar"} <ChevronRight className="w-4 h-4" /></Button>}
        </div>
      </div>
    </div>
  );
}
