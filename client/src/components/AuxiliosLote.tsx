// Peças do painel Auxílios & Bônus para escolher setores, escolher pessoas e agir em lote.
import { useMemo, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type PessoaAtiva = { id: number; nome: string; empresaNome: string | null; setorId: number | null; setorNome: string | null };

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Colaboradores ativos e um mapa id → setor (para filtrar os auxílios por setor). */
export function usePessoasAtivas() {
  const { data } = trpc.colaboradores.listAtivos.useQuery(undefined, { staleTime: 60_000 });
  return useMemo(() => {
    const lista: PessoaAtiva[] = (data ?? []).map((c: any) => ({ id: c.id, nome: c.nome, empresaNome: c.empresaNome ?? null, setorId: c.setorId ?? null, setorNome: c.setorNome ?? null }));
    return { lista, porId: new Map(lista.map((p) => [p.id, p])) };
  }, [data]);
}

/** Filtro de setores com caixinhas (pode marcar vários). */
export function FiltroSetores({ valor, onChange, pessoas, contar }: {
  valor: number[]; onChange: (v: number[]) => void; pessoas: PessoaAtiva[]; contar?: (setorId: number) => number;
}) {
  const setores = useMemo(() => {
    const m = new Map<number, { id: number; nome: string; empresa: string }>();
    for (const p of pessoas) if (p.setorId && !m.has(p.setorId)) m.set(p.setorId, { id: p.setorId, nome: p.setorNome ?? "—", empresa: p.empresaNome ?? "" });
    return Array.from(m.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [pessoas]);
  const nomeDe = (id: number) => setores.find((s) => s.id === id)?.nome ?? "1 setor";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className="w-60 justify-between font-normal">
          <span className="truncate">{valor.length === 0 ? "Todos os setores" : valor.length === 1 ? nomeDe(valor[0]) : `${valor.length} setores`}</span>
          <ChevronDown className="w-4 h-4 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <div className="flex items-center justify-between px-3 py-2 border-b">
          <span className="text-xs font-semibold text-muted-foreground">Marque um ou mais setores</span>
          {valor.length > 0 && <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => onChange([])}>Limpar</button>}
        </div>
        <div className="max-h-80 overflow-y-auto py-1">
          {setores.map((st) => {
            const on = valor.includes(st.id);
            const qtd = contar?.(st.id);
            return (
              <label key={st.id} className={`flex items-center gap-2.5 px-3 py-1.5 text-sm cursor-pointer hover:bg-muted/60 ${on ? "bg-blue-50/70 dark:bg-blue-950/30" : ""}`}>
                <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={on} onChange={() => onChange(on ? valor.filter((x) => x !== st.id) : [...valor, st.id])} />
                <span className="flex-1 truncate">{st.nome}<span className="text-muted-foreground"> · {st.empresa}</span></span>
                {qtd !== undefined && <span className="text-xs text-muted-foreground tabular-nums">{qtd}</span>}
              </label>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Lista com busca para escolher uma ou várias pessoas ativas. */
export function EscolherPessoas({ pessoas, escolhidos, onChange, multiplo = true, desabilitados }: {
  pessoas: PessoaAtiva[]; escolhidos: number[]; onChange: (ids: number[]) => void; multiplo?: boolean;
  /** id → motivo (ex.: "já recebe") — aparece apagado e não dá para marcar */
  desabilitados?: Map<number, string>;
}) {
  const [busca, setBusca] = useState("");
  const visiveis = useMemo(() => {
    const q = semAcento(busca.trim());
    return pessoas.filter((p) => !q || semAcento(p.nome).includes(q) || semAcento(p.setorNome ?? "").includes(q)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [pessoas, busca]);
  const marcaveis = visiveis.filter((p) => !desabilitados?.has(p.id));
  const alternar = (id: number) => {
    if (!multiplo) return onChange(escolhidos[0] === id ? [] : [id]);
    onChange(escolhidos.includes(id) ? escolhidos.filter((x) => x !== id) : [...escolhidos, id]);
  };
  return (
    <div className="rounded-lg border">
      <div className="flex items-center gap-2 px-2 py-1.5 border-b">
        <Search className="w-4 h-4 text-muted-foreground shrink-0" />
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou setor..." className="h-8 border-0 shadow-none focus-visible:ring-0 px-1" />
        {multiplo && busca.trim() && marcaveis.length > 0 && (
          <button type="button" className="text-xs text-blue-600 hover:underline whitespace-nowrap" onClick={() => onChange(Array.from(new Set([...escolhidos, ...marcaveis.map((p) => p.id)])))}>
            Marcar os {marcaveis.length}
          </button>
        )}
      </div>
      <div className="max-h-60 overflow-y-auto py-1">
        {visiveis.length === 0 && <p className="text-xs text-muted-foreground px-3 py-4 text-center">Ninguém encontrado.</p>}
        {visiveis.map((p) => {
          const motivo = desabilitados?.get(p.id);
          const on = escolhidos.includes(p.id);
          return (
            <label key={p.id} className={`flex items-center gap-2.5 px-3 py-1.5 text-sm ${motivo ? "opacity-45 cursor-not-allowed" : "cursor-pointer hover:bg-muted/60"} ${on ? "bg-blue-50/70 dark:bg-blue-950/30" : ""}`}>
              <input type={multiplo ? "checkbox" : "radio"} className="h-4 w-4 accent-blue-600" checked={on} disabled={!!motivo} onChange={() => alternar(p.id)} />
              <span className="flex-1 min-w-0">
                <span className="block truncate font-medium">{p.nome}</span>
                <span className="block text-[11px] text-muted-foreground truncate">{p.empresaNome ?? ""}{p.setorNome ? ` · ${p.setorNome}` : ""}</span>
              </span>
              {motivo && <span className="text-[10px] text-muted-foreground whitespace-nowrap">{motivo}</span>}
            </label>
          );
        })}
      </div>
      {multiplo && escolhidos.length > 0 && (
        <div className="flex items-center justify-between px-3 py-1.5 border-t text-xs">
          <span className="font-semibold text-blue-700 dark:text-blue-300">{escolhidos.length} escolhido{escolhidos.length > 1 ? "s" : ""}</span>
          <button type="button" className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1" onClick={() => onChange([])}><X className="w-3 h-3" /> limpar</button>
        </div>
      )}
    </div>
  );
}

/** Seleção de linhas (ids) com marcar/desmarcar e marcar grupo. */
export function useSelecao() {
  const [sel, setSel] = useState<Set<number>>(new Set());
  return {
    sel,
    tem: (id: number) => sel.has(id),
    alternar: (id: number) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; }),
    alternarGrupo: (ids: number[]) => setSel((s) => {
      const n = new Set(s);
      const todos = ids.length > 0 && ids.every((i) => n.has(i));
      ids.forEach((i) => (todos ? n.delete(i) : n.add(i)));
      return n;
    }),
    estado: (ids: number[]) => ({ todos: ids.length > 0 && ids.every((i) => sel.has(i)), alguns: ids.some((i) => sel.has(i)) }),
    limpar: () => setSel(new Set()),
    manterSo: (ids: number[]) => setSel((s) => { const ok = new Set(ids); const n = new Set(Array.from(s).filter((i) => ok.has(i))); return n.size === s.size ? s : n; }),
  };
}

export function CaixaGrupo({ ids, sel, rotulo }: { ids: number[]; sel: ReturnType<typeof useSelecao>; rotulo: string }) {
  const { todos, alguns } = sel.estado(ids);
  return (
    <input type="checkbox" aria-label={rotulo} className="h-4 w-4 accent-blue-600 cursor-pointer" checked={todos}
      ref={(el) => { if (el) el.indeterminate = !todos && alguns; }} onChange={() => sel.alternarGrupo(ids)} />
  );
}

export const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
