// Aba "Documentos" da ficha: foto da ficha (3x4) e os arquivos do colaborador (RG, CPF, título, comprovantes…).
// Os documentos da admissão digital aparecem aqui sozinhos.
import { useRef, useState } from "react";
import { Camera, Download, Eye, FileText, FolderOpen, ImageIcon, Loader2, Plus, Trash2, Upload, UserRound } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CameraFoto } from "@/components/CameraFoto";
import { abrirDataUrl, prepararArquivo } from "@/lib/arquivoDoc";
import { GRUPOS_DOC_COLAB, TIPOS_DOC_COLAB } from "@shared/documentosColaborador";

const br = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? "" : d.toLocaleDateString("pt-BR"); };
const tam = (b: number) => (b > 1_000_000 ? `${(b / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1000))} KB`);
const PRINCIPAIS = ["foto3x4", "rgFrente", "rgVerso", "comprovanteResidencia", "tituloEleitor", "ctps"];

/** Foto da ficha (a mesma usada no card de aniversário). */
export function useFotoFicha(colaboradorId: number) {
  return trpc.aniversarioFotos.obter.useQuery({ colaboradorId }, { staleTime: 60_000 });
}

export function DocumentosColaborador({ colaboradorId, nome }: { colaboradorId: number; nome: string }) {
  const utils = trpc.useUtils();
  const lista = trpc.documentosColaborador.listar.useQuery({ colaboradorId });
  const foto = useFotoFicha(colaboradorId);
  const enviar = trpc.documentosColaborador.enviar.useMutation();
  const remover = trpc.documentosColaborador.remover.useMutation();
  const salvarFoto = trpc.aniversarioFotos.salvar.useMutation();
  const [tipo, setTipo] = useState("rgFrente");
  const [rotulo, setRotulo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const fotoRef = useRef<HTMLInputElement>(null);

  const docs = lista.data ?? [];
  const tem = new Set(docs.map((d) => d.tipo));
  const faltam = PRINCIPAIS.filter((t) => !tem.has(t));

  const gravarFoto = async (dataUrl: string) => {
    try {
      await salvarFoto.mutateAsync({ colaboradorId, foto: dataUrl, origem: "envio-manual" });
      await utils.aniversarioFotos.obter.invalidate({ colaboradorId });
      utils.aniversarioFotos.listar.invalidate();
      toast.success("Foto da ficha atualizada");
    } catch (e) { toast.error((e as Error).message); throw e; }
  };

  const mandar = async (f: File | undefined) => {
    if (!f) return;
    setEnviando(true);
    try {
      const arquivo = await prepararArquivo(f);
      await enviar.mutateAsync({ colaboradorId, tipo, nome: f.name.slice(0, 120), arquivo, rotulo: tipo === "outro" ? rotulo || null : null });
      await utils.documentosColaborador.listar.invalidate({ colaboradorId });
      setRotulo("");
      toast.success("Documento guardado");
    } catch (e) { toast.error((e as Error).message); } finally { setEnviando(false); }
  };

  const abrir = async (id: string, baixar: boolean) => {
    setAbrindo(id + (baixar ? "b" : "v"));
    try {
      const d = await utils.documentosColaborador.baixar.fetch({ colaboradorId, id });
      abrirDataUrl(d.arquivo, d.nome, baixar);
    } catch (e) { toast.error((e as Error).message); } finally { setAbrindo(null); }
  };

  const usarFoto3x4 = async (id: string) => {
    try {
      const d = await utils.documentosColaborador.baixar.fetch({ colaboradorId, id });
      if (!d.arquivo.startsWith("data:image/")) { toast.error("Esse arquivo não é uma foto."); return; }
      await gravarFoto(d.arquivo);
    } catch { /* aviso já mostrado */ }
  };

  const doc3x4 = docs.find((d) => d.tipo === "foto3x4");

  return (
    <div className="space-y-5">
      {/* Foto da ficha */}
      <div className="rounded-xl border bg-card shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row gap-5 items-start">
        <div className="w-28 aspect-[3/4] rounded-xl overflow-hidden border bg-muted flex items-center justify-center shrink-0">
          {foto.isLoading ? <Skeleton className="w-full h-full" /> : foto.data?.foto ? <img src={foto.data.foto} alt={`Foto de ${nome}`} className="w-full h-full object-cover" /> : <UserRound className="w-10 h-10 text-muted-foreground" />}
        </div>
        <div className="flex-1 min-w-0 space-y-2">
          <p className="font-semibold flex items-center gap-2"><ImageIcon className="w-4 h-4 text-primary" /> Foto da ficha (3x4)</p>
          <p className="text-sm text-muted-foreground">Aparece no topo da ficha e no card de aniversário. A foto que o candidato tira na admissão digital já vem para cá.</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" className="gap-1.5" onClick={() => setCamera(true)}><Camera className="w-4 h-4" /> Tirar foto</Button>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => fotoRef.current?.click()}><Upload className="w-4 h-4" /> Enviar foto</Button>
            {doc3x4 && <Button size="sm" variant="outline" className="gap-1.5" onClick={() => usarFoto3x4(doc3x4.id)}><UserRound className="w-4 h-4" /> Usar a 3x4 dos documentos</Button>}
            <input ref={fotoRef} type="file" accept="image/*" className="hidden" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = "";
              if (!f) return;
              try { await gravarFoto(await prepararArquivo(f)); } catch (err) { toast.error((err as Error).message); }
            }} />
          </div>
        </div>
      </div>

      {/* Enviar documento */}
      <div className="rounded-xl border bg-card shadow-sm p-4 sm:p-5 space-y-3">
        <p className="font-semibold flex items-center gap-2"><Plus className="w-4 h-4 text-primary" /> Guardar documento</p>
        <div className="flex flex-col sm:flex-row gap-2">
          <Select value={tipo} onValueChange={setTipo}>
            <SelectTrigger className="sm:w-72"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-80">
              {GRUPOS_DOC_COLAB.map((g) => (
                <div key={g.id}>
                  <p className="px-2 pt-2 pb-1 text-[11px] font-semibold uppercase text-muted-foreground">{g.titulo}</p>
                  {TIPOS_DOC_COLAB.filter((t) => t.grupo === g.id).map((t) => <SelectItem key={t.tipo} value={t.tipo}>{t.rotulo}</SelectItem>)}
                </div>
              ))}
            </SelectContent>
          </Select>
          {tipo === "outro" && <Input className="sm:w-64" placeholder="Nome do documento" maxLength={80} value={rotulo} onChange={(e) => setRotulo(e.target.value)} />}
          <Button className="gap-1.5" disabled={enviando} onClick={() => arquivoRef.current?.click()}>
            {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} {enviando ? "Enviando…" : "Escolher arquivo"}
          </Button>
          <input ref={arquivoRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void mandar(f); }} />
        </div>
        <p className="text-xs text-muted-foreground">Foto (JPG/PNG) ou PDF de até 1 MB. Fotos grandes são reduzidas sozinhas.</p>
        {!lista.isLoading && faltam.length > 0 && (
          <p className="text-xs text-amber-700 dark:text-amber-400">Faltando: {faltam.map((t) => TIPOS_DOC_COLAB.find((x) => x.tipo === t)?.rotulo).join(", ")}</p>
        )}
      </div>

      {/* Lista */}
      {lista.isLoading ? <Skeleton className="h-40" /> : !docs.length ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          <FolderOpen className="w-8 h-8 mx-auto mb-2 opacity-60" />Nenhum documento guardado ainda.
        </div>
      ) : GRUPOS_DOC_COLAB.map((g) => {
        const doGrupo = docs.filter((d) => (TIPOS_DOC_COLAB.find((t) => t.tipo === d.tipo)?.grupo ?? "rh") === g.id);
        if (!doGrupo.length) return null;
        return (
          <div key={g.id} className="rounded-xl border bg-card shadow-sm">
            <p className="px-4 sm:px-5 py-3 border-b text-sm font-semibold">{g.titulo} <span className="text-muted-foreground font-normal">({doGrupo.length})</span></p>
            <ul className="divide-y">
              {doGrupo.map((d) => (
                <li key={d.id} className="px-4 sm:px-5 py-3 flex flex-wrap items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    {d.mime.startsWith("image/") ? <ImageIcon className="w-4 h-4 text-primary" /> : <FileText className="w-4 h-4 text-primary" />}
                  </div>
                  <div className="flex-1 min-w-[180px]">
                    <p className="text-sm font-medium">{d.rotulo}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {d.nome} · {tam(d.tamanho)} · {br(d.em)}{d.origem === "admissao" ? " · veio da admissão digital" : d.por ? ` · ${d.por}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" className="h-8 gap-1" disabled={!!abrindo} onClick={() => abrir(d.id, false)}>
                      {abrindo === d.id + "v" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />} Ver
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 gap-1" disabled={!!abrindo} onClick={() => abrir(d.id, true)}>
                      {abrindo === d.id + "b" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} Baixar
                    </Button>
                    <Button size="sm" variant="ghost" className="h-8 text-red-600 hover:text-red-700" aria-label="Apagar documento" onClick={async () => {
                      if (!window.confirm(`Apagar "${d.rotulo}" (${d.nome})? Não dá para desfazer.`)) return;
                      try { await remover.mutateAsync({ colaboradorId, id: d.id }); await utils.documentosColaborador.listar.invalidate({ colaboradorId }); toast.success("Documento apagado"); }
                      catch (e) { toast.error((e as Error).message); }
                    }}><Trash2 className="w-4 h-4" /></Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <CameraFoto aberto={camera} onFechar={() => setCamera(false)} onFoto={gravarFoto} titulo={`Foto 3x4 — ${nome}`} />
    </div>
  );
}
