// Página do novo colaborador (sem login): preenche os dados e manda as fotos dos documentos pelo celular.
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, CheckCircle2, ChevronLeft, ChevronRight, Clock, FileText, Loader2, MapPin, Pencil, Plus, ShieldCheck, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DOCS_ADMISSAO, docObrigatorio, ETAPAS_ADMISSAO, type CampoAdmissao, type DependenteAdmissao } from "@shared/admissaoDigital";
import { buscarCep } from "@/lib/cep";
import { prepararArquivo } from "@/lib/arquivoDoc";
import { CameraFoto } from "@/components/CameraFoto";

const br = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
const mascara = (tipo: CampoAdmissao["tipo"], v: string) => {
  const d = v.replace(/\D/g, "");
  if (tipo === "cpf") return d.slice(0, 11).replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  if (tipo === "cep") return d.slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2");
  if (tipo === "telefone") return d.slice(0, 11).replace(/^(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d{4})$/, "$1-$2");
  return v;
};

// Largura de cada campo na grade de 6 colunas (tablet/computador). No celular tudo ocupa a linha inteira.
const LARGURA: Record<string, string> = {
  nome: "sm:col-span-6", cpf: "sm:col-span-3", dataNascimento: "sm:col-span-3",
  sexo: "sm:col-span-2", estadoCivil: "sm:col-span-2", raca: "sm:col-span-2",
  nacionalidade: "sm:col-span-2", naturalidade: "sm:col-span-2", estado: "sm:col-span-2",
  nomeMae: "sm:col-span-6", nomePai: "sm:col-span-6", grauInstrucao: "sm:col-span-6",
  celular: "sm:col-span-3", emailPessoal: "sm:col-span-3",
  enderecoCep: "sm:col-span-2", enderecoLogradouro: "sm:col-span-4",
  enderecoNumero: "sm:col-span-2", enderecoComplemento: "sm:col-span-4",
  enderecoBairro: "sm:col-span-2", enderecoCidade: "sm:col-span-2", enderecoEstado: "sm:col-span-1", enderecoPais: "sm:col-span-1",
  contatoEmergenciaNome: "sm:col-span-3", contatoEmergenciaTelefone: "sm:col-span-3",
  rg: "sm:col-span-2", rgOrgaoExpedidor: "sm:col-span-2", rgExpedicao: "sm:col-span-2", pis: "sm:col-span-6",
  ctpsNumero: "sm:col-span-2", ctpsSerie: "sm:col-span-2", ctpsUf: "sm:col-span-2",
  tituloEleitor: "sm:col-span-2", zonaEleitoral: "sm:col-span-2", secaoEleitoral: "sm:col-span-2",
  bancoNome: "sm:col-span-6", bancoAgencia: "sm:col-span-2", bancoConta: "sm:col-span-2", bancoTipoConta: "sm:col-span-2",
  bancoTipoChavePix: "sm:col-span-2", bancoChavePix: "sm:col-span-4",
};
// No celular estes ficam lado a lado (meia linha); o resto ocupa a linha inteira
const MEIA_NO_CELULAR = new Set(["enderecoNumero", "enderecoComplemento", "enderecoEstado", "enderecoPais", "zonaEleitoral", "secaoEleitoral", "bancoAgencia", "bancoConta", "ctpsSerie", "ctpsUf"]);
// Títulos que separam grupos dentro da etapa
const SECAO: Record<string, string> = {
  nome: "Identificação", nomeMae: "Família e escolaridade",
  celular: "Contato", enderecoCep: "Endereço", contatoEmergenciaNome: "Contato de emergência",
  rg: "RG", pis: "PIS", ctpsNumero: "Carteira de trabalho", tituloEleitor: "Título de eleitor",
  bancoNome: "Conta bancária", bancoTipoChavePix: "PIX",
};
const SUBTITULO = [
  "Seus dados pessoais, como estão nos documentos.",
  "Como falar com você e onde você mora.",
  "Os números que estão nos seus documentos.",
  "A conta onde você vai receber o salário.",
];

type StatusCep = { tipo: "buscando" | "ok" | "cidade" | "erro" | "naoachou"; texto: string } | null;

function Campo({ c, valor, onChange, status }: { c: CampoAdmissao; valor: string; onChange: (v: string) => void; status?: StatusCep }) {
  const base = "mt-1.5 w-full h-11 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 shadow-sm outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-700";
  return (
    <label className={`block min-w-0 ${MEIA_NO_CELULAR.has(c.chave) ? "col-span-1" : "col-span-2"} ${LARGURA[c.chave] ?? "sm:col-span-3"}`}>
      <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{c.rotulo}{c.obrigatorio && <span className="text-red-500"> *</span>}</span>
      {c.tipo === "opcao" ? (
        <select className={base} value={valor} onChange={(e) => onChange(e.target.value)}>
          <option value="">{c.opcoes!.length === 27 ? "UF" : "Escolha…"}</option>
          {c.opcoes!.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
        </select>
      ) : (
        <div className="relative">
          <input id={`campo-${c.chave}`} className={`${base} ${c.tipo === "cep" ? "pr-10" : ""}`}
            type={c.tipo === "data" ? "date" : c.tipo === "email" ? "email" : "text"}
            inputMode={["cpf", "cep", "telefone"].includes(c.tipo) ? "numeric" : c.tipo === "email" ? "email" : undefined}
            autoComplete={c.tipo === "cep" ? "postal-code" : c.chave === "enderecoLogradouro" ? "address-line1" : c.tipo === "email" ? "email" : c.tipo === "telefone" ? "tel" : undefined}
            placeholder={c.tipo === "cep" ? "00000-000" : c.tipo === "telefone" ? "(71) 99999-9999" : c.tipo === "cpf" ? "000.000.000-00" : undefined}
            maxLength={c.max ?? 150} value={valor} onChange={(e) => onChange(mascara(c.tipo, e.target.value))} />
          {c.tipo === "cep" && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 mt-[3px]">
              {status?.tipo === "buscando" ? <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> : status?.tipo === "ok" ? <Check className="w-4 h-4 text-emerald-600" /> : <MapPin className="w-4 h-4 text-slate-400" />}
            </span>
          )}
        </div>
      )}
      {status && c.tipo === "cep" ? (
        <span className={`block text-xs mt-1 ${status.tipo === "ok" ? "text-emerald-700" : status.tipo === "buscando" ? "text-slate-500" : "text-amber-700"}`}>{status.texto}</span>
      ) : c.dica && <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">{c.dica}</span>}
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
  const [visitou, setVisitou] = useState(0);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [fim, setFim] = useState(false);
  const [statusCep, setStatusCep] = useState<StatusCep>(null);
  const [camera, setCamera] = useState<string | null>(null);
  const ultimoCep = useRef("");
  const iniciou = useRef(false);
  useEffect(() => { if (q.data && !iniciou.current) { iniciou.current = true; setDados(q.data.dados); setDeps(q.data.dependentes); if (q.data.status === "enviado") setFim(true); } }, [q.data]);

  const etapas = useMemo(() => [...ETAPAS_ADMISSAO.map((e) => e.titulo), "Dependentes", "Fotos dos documentos", "Conferir e enviar"], []);
  const guardar = async () => {
    try { await salvar.mutateAsync({ token, dados, dependentes: deps.filter((d) => d.nome.trim().length >= 2) }); await q.refetch(); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
  };
  const ir = async (n: number) => { if (await guardar()) { setEtapa(n); setVisitou((v) => Math.max(v, n)); window.scrollTo({ top: 0, behavior: "smooth" }); } };

  // CEP → rua, bairro, cidade, UF e país
  const procurarCep = async (cep: string) => {
    const d = cep.replace(/\D/g, "");
    if (d.length !== 8 || d === ultimoCep.current) return;
    ultimoCep.current = d;
    setStatusCep({ tipo: "buscando", texto: "Procurando o endereço…" });
    try {
      const e = await buscarCep(d);
      if (ultimoCep.current !== d) return;
      if (!e) { setStatusCep({ tipo: "naoachou", texto: "CEP não encontrado. Confira o número ou preencha o endereço à mão." }); return; }
      setDados((x) => ({
        ...x,
        enderecoLogradouro: e.logradouro || x.enderecoLogradouro || "",
        enderecoBairro: e.bairro || x.enderecoBairro || "",
        enderecoCidade: e.cidade || x.enderecoCidade || "",
        enderecoEstado: e.uf || x.enderecoEstado || "",
        enderecoPais: e.pais,
      }));
      if (e.logradouro) {
        setStatusCep({ tipo: "ok", texto: `Endereço encontrado! Agora é só o número${e.complemento ? ` (este CEP vale para os números ${e.complemento.replace(/^de /, "")})` : ""}.` });
        setTimeout(() => document.getElementById("campo-enderecoNumero")?.focus(), 50);
      } else {
        setStatusCep({ tipo: "cidade", texto: `CEP geral de ${e.cidade}/${e.uf}: escreva a rua e o bairro.` });
        setTimeout(() => document.getElementById("campo-enderecoLogradouro")?.focus(), 50);
      }
    } catch {
      setStatusCep({ tipo: "erro", texto: "Não consegui buscar o CEP agora. Preencha o endereço à mão." });
      ultimoCep.current = "";
    }
  };

  if (q.isLoading) return <div className="min-h-screen flex items-center justify-center bg-slate-50"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>;
  if (q.error) return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="max-w-sm text-center space-y-2 rounded-2xl bg-white border p-8 shadow-sm"><p className="text-lg font-semibold">Não foi possível abrir</p><p className="text-sm text-slate-500">{q.error.message}</p></div>
    </div>
  );
  const d = q.data!;
  if (fim) return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
      <div className="max-w-md text-center space-y-3 rounded-2xl bg-white border p-8 shadow-sm">
        <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center mx-auto"><CheckCircle2 className="w-9 h-9 text-emerald-600" /></div>
        <p className="text-xl font-semibold">Pronto, {d.nome.split(" ")[0]}!</p>
        <p className="text-sm text-slate-600">Seus dados e documentos foram enviados ao RH{d.empresa ? ` da ${d.empresa}` : ""}. Se faltar algo, o RH entra em contato. Seja bem-vindo(a)!</p>
      </div>
    </div>
  );

  const set = (k: string, v: string) => {
    setDados((x) => ({ ...x, [k]: v }));
    if (k === "enderecoCep") {
      if (v.replace(/\D/g, "").length === 8) void procurarCep(v);
      else { setStatusCep(null); ultimoCep.current = ""; }
    }
  };
  const ultima = etapas.length - 1;
  const nEtapasCampos = ETAPAS_ADMISSAO.length;
  const pct = Math.round(((etapa + 1) / etapas.length) * 100);
  const nDocs = DOCS_ADMISSAO.filter((x) => d.docs[x.tipo]).length;
  const valorBonito = (c: CampoAdmissao, v: string) => (c.tipo === "opcao" ? c.opcoes!.find((o) => o.valor === v)?.rotulo ?? v : c.tipo === "data" && v ? br(v) : v);

  const Navegacao = ({ fixa }: { fixa?: boolean }) => (
    <div className={fixa
      ? "lg:hidden fixed bottom-0 inset-x-0 z-20 border-t bg-white/95 backdrop-blur px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:bg-slate-950/95"
      : "hidden lg:flex gap-3 pt-2"}>
      <div className={fixa ? "flex gap-2 max-w-xl mx-auto" : "contents"}>
        <Button variant="outline" className={`h-11 gap-1 ${fixa ? "flex-1" : "min-w-36"}`} disabled={etapa === 0 || salvar.isPending} onClick={() => ir(etapa - 1)}><ChevronLeft className="w-4 h-4" /> Voltar</Button>
        {etapa < ultima && <Button className={`h-11 gap-1 bg-blue-600 hover:bg-blue-700 ${fixa ? "flex-[2]" : "ml-auto min-w-52"}`} disabled={salvar.isPending} onClick={() => ir(etapa + 1)}>{salvar.isPending ? "Salvando..." : "Salvar e continuar"} <ChevronRight className="w-4 h-4" /></Button>}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-background pb-28 lg:pb-10">
      {/* Cabeçalho */}
      <header className="bg-slate-900 text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-9">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-white/10 px-2.5 py-1 font-medium">Admissão digital</span>
            {d.empresa && <span className="rounded-full bg-blue-500/20 text-blue-100 px-2.5 py-1">{d.empresa}</span>}
            {d.cargo && <span className="rounded-full bg-white/10 px-2.5 py-1">{d.cargo}</span>}
          </div>
          <h1 className="mt-3 text-xl sm:text-3xl font-semibold">Olá, {d.nome.split(" ")[0]}! Vamos fazer seu cadastro.</h1>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs sm:text-sm text-slate-300">
            <span className="inline-flex items-center gap-1.5"><Clock className="w-4 h-4" /> Leva uns 10 minutos</span>
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="w-4 h-4" /> Salvo a cada etapa — pode parar e voltar por este link até {br(d.validoAte)}</span>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-8 mt-5 sm:mt-8 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-8">
        {/* Etapas (computador) */}
        <aside className="hidden lg:block">
          <nav className="sticky top-6 rounded-2xl border bg-white p-4 shadow-sm dark:bg-slate-900">
            <p className="px-2 pb-2 text-xs font-medium text-slate-500">Etapa {etapa + 1} de {etapas.length}</p>
            <ol className="space-y-0.5">
              {etapas.map((nome, i) => {
                const atual = i === etapa, feita = i < etapa || i <= visitou && i !== etapa;
                return (
                  <li key={nome}>
                    <button disabled={salvar.isPending || i === etapa} onClick={() => ir(i)}
                      className={`w-full flex items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition ${atual ? "bg-blue-50 text-blue-700 font-medium dark:bg-blue-950/50 dark:text-blue-300" : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
                      <span className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs ${atual ? "bg-blue-600 text-white" : feita ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500 dark:bg-slate-800"}`}>
                        {feita && !atual ? <Check className="w-3.5 h-3.5" /> : i + 1}
                      </span>
                      {nome}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        </aside>

        <main className="space-y-4 min-w-0">
          {/* Progresso (celular e tablet) */}
          <div className="lg:hidden rounded-2xl border bg-white p-4 shadow-sm dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs text-slate-500"><span>Etapa {etapa + 1} de {etapas.length}</span><span>{pct}%</span></div>
            <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${pct}%` }} /></div>
            {etapa < ultima && <p className="mt-2 text-xs text-slate-500">Próxima: {etapas[etapa + 1]}</p>}
          </div>

          <section className="rounded-2xl border bg-white shadow-sm dark:bg-slate-900">
            <div className="border-b px-5 sm:px-8 py-5">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{etapas[etapa]}</h2>
              <p className="text-sm text-slate-500">
                {etapa < nEtapasCampos ? SUBTITULO[etapa] ?? "" : etapa === nEtapasCampos ? "Cônjuge e filhos (para salário-família, plano e imposto de renda). Se não tiver, só avance." : etapa === nEtapasCampos + 1 ? `Tire uma foto de cada documento (bem iluminado, sem cortar as bordas) ou envie o PDF. ${nDocs} de ${DOCS_ADMISSAO.length} enviados.` : "Confira tudo antes de mandar. Depois de enviar, só o RH pode alterar."}
              </p>
            </div>

            <div className="px-5 sm:px-8 py-6">
              {etapa < nEtapasCampos && (
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-x-3 sm:gap-x-4 gap-y-4">
                  {ETAPAS_ADMISSAO[etapa].campos.map((c) => (
                    <FragmentoCampo key={c.chave} secao={SECAO[c.chave]} primeiro={ETAPAS_ADMISSAO[etapa].campos[0].chave === c.chave}>
                      <Campo c={c} valor={dados[c.chave] ?? ""} onChange={(v) => set(c.chave, v)} status={c.tipo === "cep" ? statusCep : undefined} />
                    </FragmentoCampo>
                  ))}
                </div>
              )}

              {etapa === nEtapasCampos && (
                <div className="space-y-3">
                  {deps.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">Nenhum dependente. Se tiver cônjuge ou filhos, adicione abaixo.</p>}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {deps.map((x, i) => (
                      <div key={i} className="rounded-xl border bg-slate-50/60 p-4 space-y-2.5 dark:bg-slate-950/40">
                        <div className="flex items-center justify-between"><span className="text-sm font-medium">Dependente {i + 1}</span>
                          <button className="text-red-600 p-1 rounded hover:bg-red-50" onClick={() => setDeps((l) => l.filter((_, j) => j !== i))} aria-label="Remover"><Trash2 className="w-4 h-4" /></button></div>
                        <Input className="h-11 bg-white" placeholder="Nome completo" value={x.nome} onChange={(e) => setDeps((l) => l.map((y, j) => (j === i ? { ...y, nome: e.target.value } : y)))} />
                        <select className="w-full h-11 rounded-lg border bg-white px-3 dark:bg-slate-900" value={x.parentesco} onChange={(e) => setDeps((l) => l.map((y, j) => (j === i ? { ...y, parentesco: e.target.value as DependenteAdmissao["parentesco"] } : y)))}>
                          <option value="conjuge">Cônjuge</option><option value="filho">Filho</option><option value="filha">Filha</option><option value="enteado">Enteado(a)</option><option value="outro">Outro</option>
                        </select>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-xs text-slate-500">Nascimento<Input className="h-11 mt-0.5 bg-white" type="date" value={x.dataNascimento ?? ""} onChange={(e) => setDeps((l) => l.map((y, j) => (j === i ? { ...y, dataNascimento: e.target.value || null } : y)))} /></label>
                          <label className="text-xs text-slate-500">CPF<Input className="h-11 mt-0.5 bg-white" inputMode="numeric" placeholder="000.000.000-00" value={x.cpf ?? ""} onChange={(e) => setDeps((l) => l.map((y, j) => (j === i ? { ...y, cpf: mascara("cpf", e.target.value) || null } : y)))} /></label>
                        </div>
                      </div>
                    ))}
                  </div>
                  <Button variant="outline" className="w-full sm:w-auto h-11 gap-2" onClick={() => setDeps((l) => [...l, { nome: "", parentesco: "filho", dataNascimento: null, cpf: null }])}><Plus className="w-4 h-4" /> Adicionar dependente</Button>
                </div>
              )}

              {etapa === nEtapasCampos + 1 && (
                <>
                <p className="mb-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:bg-blue-950/30 dark:text-blue-200 dark:border-blue-900">
                  <b>Sobre a foto 3x4:</b> ela vai ficar na sua ficha de colaborador e também vai aparecer no card do seu aniversário, que é divulgado para a equipe.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {DOCS_ADMISSAO.map((doc) => {
                    const tem = d.docs[doc.tipo];
                    const obrig = docObrigatorio(doc, dados);
                    return (
                      <div key={doc.tipo} className={`rounded-xl border px-3.5 py-3 flex items-center gap-3 ${tem ? "border-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/20" : "bg-white dark:bg-slate-900"}`}>
                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${tem ? "bg-emerald-100" : "bg-slate-100 dark:bg-slate-800"}`}>
                          {tem ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <FileText className="w-5 h-5 text-slate-400" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium">{doc.rotulo}{obrig && <span className="text-red-500"> *</span>}</p>
                          {doc.dica && <p className="text-xs text-slate-500">{doc.dica}</p>}
                          {tem && <p className="text-xs text-emerald-700 truncate">{tem.nome}</p>}
                        </div>
                        {enviando === doc.tipo ? <Loader2 className="w-5 h-5 animate-spin text-blue-600" /> : tem ? (
                          <button className="text-xs text-red-600 underline shrink-0" onClick={async () => { try { await removerDoc.mutateAsync({ token, tipo: doc.tipo }); await q.refetch(); } catch (e) { toast.error((e as Error).message); } }}>Trocar</button>
                        ) : (
                          doc.camera ? (
                            <div className="flex flex-col sm:flex-row gap-1.5 shrink-0">
                              <button className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm px-3 py-2" onClick={() => setCamera(doc.tipo)}>
                                <Camera className="w-4 h-4" /> Tirar foto
                              </button>
                              <label className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-600 text-blue-700 hover:bg-blue-50 text-sm px-3 py-2 cursor-pointer">
                                <UploadCloud className="w-4 h-4" /> Anexar
                                <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                                  const f = e.target.files?.[0]; e.target.value = "";
                                  if (!f) return;
                                  setEnviando(doc.tipo);
                                  try { const arquivo = await prepararArquivo(f); await enviarDoc.mutateAsync({ token, tipo: doc.tipo, nome: f.name.slice(0, 120), arquivo }); await q.refetch(); }
                                  catch (err) { toast.error((err as Error).message); }
                                  finally { setEnviando(null); }
                                }} />
                              </label>
                            </div>
                          ) : (
                          <label className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm px-3 py-2 cursor-pointer shrink-0">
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
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
                </>
              )}

              {etapa === ultima && (
                <div className="space-y-5">
                  {d.falta.length ? (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:bg-amber-950/30">
                      <p className="text-sm font-medium text-amber-800 dark:text-amber-300">Ainda falta:</p>
                      <ul className="mt-1 text-sm list-disc pl-5 space-y-0.5 text-amber-900 dark:text-amber-200">{d.falta.map((f) => <li key={f}>{f}</li>)}</ul>
                      <p className="mt-2 text-xs text-amber-700">Volte nas etapas para completar.</p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">Tudo preenchido. Confira abaixo e envie ao RH.</div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {ETAPAS_ADMISSAO.map((e, i) => (
                      <div key={e.id} className="rounded-xl border p-4">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm font-semibold">{e.titulo}</p>
                          <button className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline" onClick={() => ir(i)}><Pencil className="w-3 h-3" /> Editar</button>
                        </div>
                        {!e.campos.some((c) => (dados[c.chave] ?? "").trim()) && <p className="text-xs text-slate-400">Nada preenchido ainda.</p>}
                        <dl className="space-y-1 text-xs">
                          {e.campos.filter((c) => (dados[c.chave] ?? "").trim()).map((c) => (
                            <div key={c.chave} className="flex gap-2"><dt className="text-slate-500 shrink-0 w-32 truncate">{c.rotulo}</dt><dd className="text-slate-800 dark:text-slate-200 break-words min-w-0">{valorBonito(c, dados[c.chave])}</dd></div>
                          ))}
                        </dl>
                      </div>
                    ))}
                    <div className="rounded-xl border p-4">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-sm font-semibold">Dependentes e documentos</p>
                        <button className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline" onClick={() => ir(nEtapasCampos)}><Pencil className="w-3 h-3" /> Editar</button>
                      </div>
                      <p className="text-xs text-slate-600">{(() => { const n = deps.filter((x) => x.nome.trim()).length; return n ? `${n} dependente(s)` : "Nenhum dependente"; })()} · {nDocs} de {DOCS_ADMISSAO.length} documentos enviados</p>
                    </div>
                  </div>
                  {!d.falta.length && (
                    <Button className="w-full h-12 gap-2 text-base bg-emerald-600 hover:bg-emerald-700" disabled={concluir.isPending} onClick={async () => {
                      try { await concluir.mutateAsync({ token }); setFim(true); } catch (e) { toast.error((e as Error).message); }
                    }}><UploadCloud className="w-5 h-5" /> {concluir.isPending ? "Enviando..." : "Enviar ao RH"}</Button>
                  )}
                </div>
              )}

              <Navegacao />
            </div>
          </section>
        </main>
      </div>
      <Navegacao fixa />
      <CameraFoto aberto={!!camera} onFechar={() => setCamera(null)}
        aviso="Esta foto vai ficar na sua ficha de colaborador e também vai aparecer no card do seu aniversário, que é divulgado para a equipe."
        onFoto={async (foto) => {
        const tipo = camera!;
        setEnviando(tipo);
        try { await enviarDoc.mutateAsync({ token, tipo, nome: "foto-3x4.jpg", arquivo: foto }); await q.refetch(); toast.success("Foto enviada"); }
        catch (err) { toast.error((err as Error).message); throw err; }
        finally { setEnviando(null); }
      }} />
    </div>
  );
}

/** Coloca o título do grupo (ex.: "Endereço") antes do campo que abre o grupo. */
function FragmentoCampo({ secao, primeiro, children }: { secao?: string; primeiro: boolean; children: React.ReactNode }) {
  return (
    <>
      {secao && (
        <div className={`col-span-2 sm:col-span-6 ${primeiro ? "" : "pt-2 mt-1 border-t"}`}>
          <p className="text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-400 pt-2">{secao}</p>
        </div>
      )}
      {children}
    </>
  );
}
