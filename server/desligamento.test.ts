import { describe, expect, it } from "vitest";
import { novoDesligamento, rotuloMotivo, tarefasAbertas } from "../shared/desligamento";
import { cmdStatus, motivoDoTexto } from "./juliaBloco1";
import { PEDE_CHECKLIST, PEDE_MOTIVOS } from "./juliaGestao";

const n = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

describe("Checklist de desligamento", () => {
  it("benefícios já saem marcados; o resto fica pendente", () => {
    const x = novoDesligamento(1, "2026-12-10", "pedido", null, "João", "2026-12-14T12:00:00Z");
    expect(tarefasAbertas(x).map((t) => t.chave)).toEqual(["notebook", "celular", "cracha", "acessos", "exame", "entrevista", "rescisao"]);
    x.tarefas.notebook = { feito: false, naoSeAplica: true, por: null, em: "" };
    x.tarefas.exame = { feito: true, por: null, em: "" };
    expect(tarefasAbertas(x).length).toBe(5);
    expect(rotuloMotivo("acordo")).toBe("Acordo entre as partes");
    expect(rotuloMotivo(null)).toBe("Motivo não informado");
  });
  it("Júlia entende o motivo ao desligar", () => {
    expect(motivoDoTexto(n("desligar Ana por pedido de demissão"))).toBe("pedido");
    expect(motivoDoTexto(n("demitir Ana sem justa causa"))).toBe("sem_justa_causa");
    expect(motivoDoTexto(n("desligar Ana por justa causa"))).toBe("justa_causa");
    expect(motivoDoTexto(n("desligar Ana fim do contrato de experiência"))).toBe("fim_experiencia");
    expect(motivoDoTexto(n("desligar Ana"))).toBeNull();
    const cs = [{ id: 1, nome: "ANA LIMA", status: "ativo", empresa: "SOLAR" }] as any;
    const r = cmdStatus(n("desligar Ana Lima por pedido de demissão"), cs)!;
    expect(r.texto).toContain("motivo: Pedido de demissão");
    expect((r as any).acao.itens[0].dados.motivo).toBe("pedido");
    expect(cmdStatus(n("checklist de desligamento da Ana"), cs)).toBeNull();
  });
  it("frases de consulta", () => {
    for (const q of ["checklist de desligamento", "desligamentos pendentes", "checklist de desligamento do Pedro"]) expect(PEDE_CHECKLIST.test(n(q))).toBe(true);
    for (const q of ["motivos de desligamento", "por que as pessoas estão saindo"]) expect(PEDE_MOTIVOS.test(n(q))).toBe(true);
  });
});
