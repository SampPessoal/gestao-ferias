// Peças de layout das telas de ponto, no mesmo padrão do resto do sistema
// (cartões de número como em Exames Periódicos e barra de filtros com rótulos em maiúsculas).
import type { ComponentType, CSSProperties, ReactNode } from "react";
import { FileDown, FileSpreadsheet, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const BORDA = "oklch(0.885 0.006 240)";
const SOMBRA = "0 1px 4px oklch(0.12 0.015 240 / 0.06)";

export type Tom = "neutro" | "azul" | "verde" | "amarelo" | "laranja" | "vermelho" | "roxo" | "cinza";
const TONS: Record<Tom, { bg: string; borda: string; valor: string }> = {
  neutro: { bg: "oklch(0.975 0.002 240)", borda: "oklch(0.885 0.006 240)", valor: "oklch(0.20 0.015 240)" },
  azul: { bg: "oklch(0.975 0.015 250)", borda: "oklch(0.85 0.06 250)", valor: "oklch(0.45 0.15 255)" },
  verde: { bg: "oklch(0.972 0.025 145)", borda: "oklch(0.82 0.07 145)", valor: "oklch(0.38 0.12 145)" },
  amarelo: { bg: "oklch(0.985 0.02 85)", borda: "oklch(0.88 0.07 85)", valor: "oklch(0.50 0.12 70)" },
  laranja: { bg: "oklch(0.98 0.02 55)", borda: "oklch(0.87 0.07 55)", valor: "oklch(0.55 0.15 50)" },
  vermelho: { bg: "oklch(0.975 0.015 25)", borda: "oklch(0.87 0.06 25)", valor: "oklch(0.50 0.15 25)" },
  roxo: { bg: "oklch(0.975 0.02 300)", borda: "oklch(0.86 0.06 300)", valor: "oklch(0.48 0.15 300)" },
  cinza: { bg: "oklch(0.97 0.003 240)", borda: "oklch(0.88 0.005 240)", valor: "oklch(0.45 0.01 240)" },
};

/** Cartão de número (padrão do sistema, mais enxuto): número, rótulo e explicação à esquerda; ícone em círculo à direita.
 *  Clicável quando recebe onClick (vira filtro). */
export function Kpi({ rotulo, valor, sub, tom = "neutro", ativo, onClick, carregando, icone: Icone }: {
  rotulo: string; valor: number | string; sub?: ReactNode; tom?: Tom; ativo?: boolean; onClick?: () => void; carregando?: boolean;
  icone?: ComponentType<{ className?: string; style?: CSSProperties }>;
}) {
  const t = TONS[tom];
  const conteudo = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-2xl font-bold leading-none tabular-nums" style={{ color: t.valor }}>{carregando ? "…" : valor}</p>
        <p className="text-xs font-semibold mt-1.5 text-foreground/80 truncate">{rotulo}</p>
        {sub != null && <p className="text-[11px] text-muted-foreground truncate">{sub}</p>}
      </div>
      {Icone && (
        <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ background: `color-mix(in oklch, ${t.valor} 14%, white)` }}>
          <Icone className="w-4 h-4" style={{ color: t.valor }} />
        </span>
      )}
    </div>
  );
  const estilo = { background: t.bg, border: `1px solid ${ativo ? t.valor : t.borda}`, boxShadow: SOMBRA };
  if (!onClick) return <div className="rounded-xl px-4 py-3" style={estilo}>{conteudo}</div>;
  return (
    <button type="button" onClick={onClick} style={estilo}
      className={`rounded-xl px-4 py-3 text-left transition hover:-translate-y-0.5 hover:shadow-md ${ativo ? "ring-2 ring-offset-1" : ""}`}>
      {conteudo}
    </button>
  );
}

/** Barra de filtros branca com borda, igual às outras telas. */
export function BarraFiltros({ children, rodape }: { children: ReactNode; rodape?: ReactNode }) {
  return (
    <div className="rounded-xl p-4 bg-card" style={{ border: `1px solid ${BORDA}`, boxShadow: SOMBRA }}>
      <div className="flex flex-wrap gap-3 items-end">{children}</div>
      {rodape && <div className="mt-3 text-[11px] text-muted-foreground">{rodape}</div>}
    </div>
  );
}

/** Campo da barra de filtros: rótulo em maiúsculas em cima do controle. */
export function Campo({ rotulo, children, className = "" }: { rotulo: string; children: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{rotulo}</label>
      {children}
    </div>
  );
}

/** Quadro com cabeçalho (título + extras à direita) e conteúdo. */
export function Quadro({ titulo, extra, children, className = "" }: { titulo: ReactNode; extra?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl bg-card overflow-hidden ${className}`} style={{ border: `1px solid ${BORDA}`, boxShadow: SOMBRA }}>
      <div className="px-4 py-3 border-b flex flex-wrap items-center gap-x-3 gap-y-1 min-h-[52px]">
        <div className="text-sm font-semibold flex items-center gap-2">{titulo}</div>
        {extra && <div className="ml-auto flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">{extra}</div>}
      </div>
      {children}
    </div>
  );
}

export type ItemFaixa = { chave: string; rotulo: string; valor: number | string; dica?: string; tom?: Tom; ativo?: boolean; onClick?: () => void };

/**
 * Faixa compacta de indicadores (estilo painel moderno): um só quadro dividido em células,
 * cada uma com um ponto de cor, o rótulo pequeno e o número. Clicáveis viram filtro.
 */
export function FaixaKpi({ itens, carregando, colunas = "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" }: { itens: ItemFaixa[]; carregando?: boolean; colunas?: string }) {
  return (
    <div className={`grid ${colunas} gap-px rounded-xl overflow-hidden`} style={{ background: BORDA, border: `1px solid ${BORDA}`, boxShadow: SOMBRA }}>
      {itens.map((it) => {
        const t = TONS[it.tom ?? "neutro"];
        const conteudo = (
          <>
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground truncate">
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: t.valor }} />{it.rotulo}
            </span>
            <span className="block text-xl font-bold leading-tight tabular-nums mt-0.5" style={{ color: t.valor }}>{carregando ? "…" : it.valor}</span>
          </>
        );
        const base = "px-3.5 py-2.5 text-left bg-card relative";
        if (!it.onClick) return <div key={it.chave} className={base} title={it.dica}>{conteudo}</div>;
        return (
          <button key={it.chave} type="button" onClick={it.onClick} title={it.dica}
            className={`${base} transition-colors hover:bg-muted/40 ${it.ativo ? "!bg-blue-50" : ""}`}>
            {it.ativo && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-500" />}
            {conteudo}
          </button>
        );
      })}
    </div>
  );
}

/** Botão "Relatório" das telas do Zorya: PDF (abre pronto para imprimir/salvar) e Excel. */
export function BotaoRelatorio({ onPdf, onExcel, disabled, tamanho = "default", rotulo = "Relatório" }: {
  onPdf: () => boolean | void; onExcel: () => void; disabled?: boolean; tamanho?: "default" | "sm"; rotulo?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size={tamanho} className="gap-1.5" disabled={disabled}><FileDown className="w-4 h-4" />{rotulo}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">Com os filtros aplicados na tela</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="gap-2" onClick={() => { if (onPdf() === false) toast.error("O navegador bloqueou a janela do relatório. Libere pop-ups para este site."); }}>
          <Printer className="w-4 h-4" />PDF (imprimir ou salvar)
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2" onClick={onExcel}><FileSpreadsheet className="w-4 h-4" />Planilha Excel</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
