// Descontos em lote na Planilha VR/VT: escolher várias pessoas (todos, por setor ou por nome)
// e lançar (ou retirar) dias de ausência de uma vez — ex.: 31/12 pago e não trabalhado, descontado em janeiro.
import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CalendarMinus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { mascaraInteiro } from "@/lib/mascaras";
import { contemTexto } from "@/lib/busca";

type Pessoa = { id: number; nome: string; ausenciaDetalhe?: { manual: number }; diasAdicionais?: number };
type Setor = { setorNome: string; empresaNome: string; colaboradores: Pessoa[] };
type Modo = "todos" | "setor" | "nome";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

export function DescontosLoteVRVT({ open, onClose, ano, mes, setores }: {
  open: boolean; onClose: () => void; ano: number; mes: number; setores: Setor[];
}) {
  const utils = trpc.useUtils();
  const [acao, setAcao] = useState<"lancar" | "retirar" | "adicionar">("lancar");
  const [quinzena, setQuinzena] = useState<"Q1" | "Q2">("Q2");
  const [desfazer, setDesfazer] = useState(false);
  const [dias, setDias] = useState("1");
  const [motivo, setMotivo] = useState("");
  const [modo, setModo] = useState<Modo>("todos");
  const [setoresSel, setSetoresSel] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<Set<number>>(new Set());

  // Todas as pessoas da planilha, com o setor ("EMPRESA - Setor")
  const pessoas = useMemo(() => {
    const lista: { id: number; nome: string; setor: string; chave: string; manual: number; extra: number }[] = [];
    const vistos = new Set<number>();
    for (const s of setores) {
      const nomeSetor = s.setorNome.replace(new RegExp(`\\b${s.empresaNome}\\b`, "i"), "").replace(/\s+/g, " ").trim() || s.setorNome;
      for (const c of s.colaboradores) {
        if (vistos.has(c.id)) continue;
        vistos.add(c.id);
        lista.push({ id: c.id, nome: c.nome, setor: `${s.empresaNome.toUpperCase()} - ${nomeSetor}`, chave: `${s.empresaNome}|${s.setorNome}`, manual: c.ausenciaDetalhe?.manual ?? 0, extra: c.diasAdicionais ?? 0 });
      }
    }
    return lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [setores]);

  const listaSetores = useMemo(() => {
    const m = new Map<string, { chave: string; rotulo: string; n: number }>();
    for (const p of pessoas) {
      const g = m.get(p.chave) ?? { chave: p.chave, rotulo: p.setor, n: 0 };
      g.n++; m.set(p.chave, g);
    }
    return Array.from(m.values()).sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  }, [pessoas]);

  // Quem aparece na lista, conforme o modo
  const visiveis = useMemo(() => {
    let l = pessoas;
    if (modo === "setor") l = l.filter((p) => setoresSel.has(p.chave));
    if (busca.trim()) l = l.filter((p) => contemTexto(p.nome, busca) || contemTexto(p.setor, busca));
    return l;
  }, [pessoas, modo, setoresSel, busca]);

  // Ao trocar de modo: "todos" marca todo mundo; "por setor" marca os setores escolhidos; "por nome" começa vazio
  useEffect(() => {
    if (!open) return;
    if (modo === "todos") setMarcados(new Set(pessoas.map((p) => p.id)));
    if (modo === "setor") setMarcados(new Set(pessoas.filter((p) => setoresSel.has(p.chave)).map((p) => p.id)));
    if (modo === "nome") setMarcados(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, open]);

  useEffect(() => {
    if (!open) { setAcao("lancar"); setQuinzena("Q2"); setDesfazer(false); setDias("1"); setMotivo(""); setModo("todos"); setSetoresSel(new Set()); setBusca(""); }
  }, [open]);

  const alternarSetor = (chave: string) => {
    const novo = new Set(setoresSel);
    const ids = pessoas.filter((p) => p.chave === chave).map((p) => p.id);
    const m = new Set(marcados);
    if (novo.has(chave)) { novo.delete(chave); ids.forEach((i) => m.delete(i)); } else { novo.add(chave); ids.forEach((i) => m.add(i)); }
    setSetoresSel(novo); setMarcados(m);
  };
  const alternar = (id: number) => { const m = new Set(marcados); m.has(id) ? m.delete(id) : m.add(id); setMarcados(m); };
  const todosVisiveisMarcados = visiveis.length > 0 && visiveis.every((p) => marcados.has(p.id));
  const alternarVisiveis = () => {
    const m = new Set(marcados);
    if (todosVisiveisMarcados) visiveis.forEach((p) => m.delete(p.id)); else visiveis.forEach((p) => m.add(p.id));
    setMarcados(m);
  };

  const nDias = Math.max(0, Math.min(31, parseInt(dias) || 0));
  const adicionando = acao === "adicionar";
  const valorAtual = (p: { manual: number; extra: number }) => (adicionando ? p.extra : p.manual);
  const depoisDe = (v: number) => adicionando
    ? (desfazer ? Math.max(0, v - nDias) : Math.min(40, v + nDias))
    : acao === "lancar" ? Math.min(31, v + nDias) : Math.max(0, v - nDias);
  const selecionados = pessoas.filter((p) => marcados.has(p.id));
  // Ao desfazer, a quinzena escolhida pode não ter dias; o servidor ignora quem não tem
  const vaoMudar = selecionados.filter((p) => depoisDe(valorAtual(p)) !== valorAtual(p)).length;
  const aoTerminar = (alterados: number, texto: string) => {
    utils.planilhaVRVT.getDados.invalidate();
    toast.success(`${texto} para ${alterados} pessoa(s)`);
    onClose();
  };

  const lancar = trpc.ausenciasVRVT.lancarLote.useMutation({
    onSuccess: (r) => aoTerminar(r.alterados, acao === "lancar" ? "Desconto lançado" : "Desconto retirado"),
    onError: (e) => toast.error("Não consegui lançar: " + e.message),
  });
  const adicionar = trpc.ausenciasVRVT.adicionarDiasLote.useMutation({
    onSuccess: (r) => aoTerminar(r.alterados, desfazer ? "Dias adicionados retirados" : "Dias adicionados"),
    onError: (e) => toast.error("Não consegui adicionar: " + e.message),
  });
  const salvando = lancar.isPending || adicionar.isPending;

  const confirmar = () => {
    if (nDias < 1) { toast.error("Informe quantos dias"); return; }
    if (!selecionados.length) { toast.error("Marque pelo menos uma pessoa"); return; }
    const ids = selecionados.map((p) => p.id);
    if (adicionando) adicionar.mutate({ colaboradorIds: ids, ano, mes, dias: Math.min(20, nDias), quinzena, modo: desfazer ? "remover" : "adicionar", motivo: motivo.trim() || undefined });
    else lancar.mutate({ colaboradorIds: ids, ano, mes, dias: nDias, modo: acao, motivo: motivo.trim() || undefined });
  };

  const chip = (ativo: boolean, cor: "red" | "blue" | "green" = "blue") =>
    `px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${ativo
      ? cor === "red" ? "bg-rose-600 border-rose-600 text-white" : cor === "green" ? "bg-emerald-600 border-emerald-600 text-white" : "bg-blue-600 border-blue-600 text-white"
      : "bg-white border-slate-200 text-slate-400 hover:bg-slate-50"}`;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-2xl w-[95vw] p-0 flex flex-col" style={{ maxHeight: "88vh" }}>
        <DialogHeader className="px-5 pt-4 pb-3 border-b border-slate-100">
          <DialogTitle className="flex items-center gap-2 text-base">
            <CalendarMinus className="w-5 h-5 text-rose-500" />
            Descontos e dias em lote
            <span className="ml-auto mr-6 text-xs font-normal text-slate-500">Planilha de {MESES[mes - 1]} {ano}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="px-5 py-3 space-y-3 border-b border-slate-100 text-sm">
          <div className="grid grid-cols-[100px_1fr] gap-x-3 gap-y-2.5 items-center">
            <span className="text-slate-500 text-xs">O que fazer</span>
            <div className="flex gap-2">
              <button className={chip(acao === "lancar", "red")} onClick={() => setAcao("lancar")}>Lançar desconto</button>
              <button className={chip(acao === "retirar")} onClick={() => setAcao("retirar")}>Retirar desconto</button>
              <button className={chip(adicionando, "green")} onClick={() => { setAcao("adicionar"); setModo("nome"); }}>Adicionar dias</button>
            </div>
            {adicionando && <>
              <span className="text-slate-500 text-xs">Quinzena</span>
              <div className="flex flex-wrap items-center gap-2">
                <button className={chip(quinzena === "Q1")} onClick={() => setQuinzena("Q1")}>1ª quinzena</button>
                <button className={chip(quinzena === "Q2")} onClick={() => setQuinzena("Q2")}>2ª quinzena</button>
                <label className="ml-2 flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
                  <input type="checkbox" className="h-3.5 w-3.5 accent-rose-600" checked={desfazer} onChange={(e) => setDesfazer(e.target.checked)} />
                  Desfazer (tirar dias que foram adicionados)
                </label>
              </div>
            </>}
            <span className="text-slate-500 text-xs">Dias</span>
            <div className="flex items-center gap-2">
              <Input value={dias} onChange={(e) => setDias(mascaraInteiro(e.target.value, 2))} inputMode="numeric"
                className="w-16 h-8 text-center bg-white border-slate-200" />
              <span className="text-xs text-slate-500">{adicionando
                ? (desfazer ? `dia(s) a tirar dos que foram adicionados na ${quinzena === "Q1" ? "1ª" : "2ª"} quinzena` : `dia(s) a MAIS de VR e VT na ${quinzena === "Q1" ? "1ª" : "2ª"} quinzena`)
                : `dia(s) a ${acao === "lancar" ? "menos" : "mais"} de VR e VT nesta planilha`}</span>
            </div>
            <span className="text-slate-500 text-xs">Motivo</span>
            <Input value={motivo} onChange={(e) => setMotivo(e.target.value.slice(0, 200))} placeholder={adicionando ? "Trabalhou no sábado 09/01" : "31/12 pago e não trabalhado"}
              className="h-8 bg-white border-slate-200" />
          </div>
        </div>

        <div className="px-5 pt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <button className={chip(modo === "todos")} onClick={() => setModo("todos")}>Todos</button>
            <button className={chip(modo === "setor")} onClick={() => setModo("setor")}>Por setor</button>
            <button className={chip(modo === "nome")} onClick={() => setModo("nome")}>Por nome</button>
            <div className="relative ml-auto w-full sm:w-56">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar nome ou setor"
                className="h-8 pl-8 pr-7 text-xs bg-white border-slate-200" />
              {busca && <button aria-label="Limpar busca" onClick={() => setBusca("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"><X className="w-3.5 h-3.5" /></button>}
            </div>
          </div>
          {modo === "setor" && (
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
              {listaSetores.map((s) => (
                <button key={s.chave} onClick={() => alternarSetor(s.chave)}
                  className={`px-2 py-1 rounded text-[11px] border ${setoresSel.has(s.chave) ? "bg-blue-50 border-blue-400 text-blue-800" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  {s.rotulo} <span className="text-slate-500">({s.n})</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 py-2 flex-1 min-h-0 flex flex-col">
          <div className="border border-slate-100 rounded-md flex-1 min-h-0 flex flex-col overflow-hidden">
            <label className="flex items-center gap-2 px-3 py-2 border-b border-slate-100 bg-white/60 text-xs cursor-pointer">
              <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={todosVisiveisMarcados} onChange={alternarVisiveis} />
              <span className="font-medium text-slate-800">{selecionados.length} de {pessoas.length} marcados</span>
              <span className="ml-auto text-slate-500">
                {adicionando && modo === "nome" ? "Marque só quem vai ganhar os dias" : modo === "todos" ? (adicionando ? "Desmarque quem não entra" : "Desmarque quem trabalhou") : modo === "setor" ? (setoresSel.size ? "Ajuste quem não entra" : "Escolha um ou mais setores") : "Busque e marque os nomes"}
              </span>
            </label>
            <div className="overflow-y-auto" style={{ maxHeight: "38vh" }}>
              {visiveis.length === 0 && (
                <p className="px-3 py-6 text-center text-xs text-slate-500">
                  {modo === "setor" && !setoresSel.size ? "Escolha os setores acima" : "Ninguém encontrado"}
                </p>
              )}
              {visiveis.map((p) => {
                const ok = marcados.has(p.id);
                const antes = valorAtual(p);
                const depois = depoisDe(antes);
                return (
                  <label key={p.id} className={`flex items-center gap-2 px-3 py-1.5 border-b border-slate-100/70 text-xs cursor-pointer hover:bg-slate-50 ${ok ? "" : "text-slate-500"}`}>
                    <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={ok} onChange={() => alternar(p.id)} />
                    <span className="truncate">{p.nome}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-slate-500">
                      {p.setor}
                                            {ok && nDias > 0 && <> · {depois === antes ? "não muda" : adicionando
                        ? <>dias a mais {antes} → <b className={desfazer ? "text-rose-600" : "text-emerald-600"}>{depois}</b></>
                        : <>ausência {antes} → <b className={acao === "lancar" ? "text-rose-600" : "text-emerald-600"}>{depois}</b></>}</>}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-slate-100 flex items-center gap-2">
          <span className="text-xs text-slate-500">
            {nDias > 0 && vaoMudar > 0
              ? adicionando ? `${vaoMudar} pessoa(s): ${desfazer ? "tirar" : "somar"} ${nDias} dia(s) ${desfazer ? "dos adicionados" : "a mais"} na ${quinzena === "Q1" ? "1ª" : "2ª"} quinzena`
                : `${vaoMudar} pessoa(s) com ${nDias} dia(s) a ${acao === "lancar" ? "menos" : "mais"}`
              : "Nada para mudar ainda"}
          </span>
          <Button variant="outline" size="sm" onClick={onClose} className="ml-auto h-8">Cancelar</Button>
          <Button size="sm" onClick={confirmar} disabled={salvando || vaoMudar === 0}
            className={`h-8 ${acao === "lancar" || (adicionando && desfazer) ? "bg-rose-600 hover:bg-rose-500" : "bg-emerald-600 hover:bg-emerald-500"} text-white`}>
            {salvando ? "Salvando…" : adicionando ? `${desfazer ? "Tirar" : "Adicionar"} para ${vaoMudar}` : `${acao === "lancar" ? "Lançar" : "Retirar"} para ${vaoMudar}`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
