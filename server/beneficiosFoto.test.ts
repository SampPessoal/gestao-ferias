import { describe, expect, it } from "vitest";
import { valoresDoLembrete } from "./beneficiosFoto";

describe("Valores do lembrete do desligamento", () => {
  it("lê VR, VT, notebook, auxílios e creche", () => {
    expect(valoresDoLembrete([
      "plano de saúde (FULANO)", "seguro de vida", "auxílio notebook R$ 150,00", "auxílio creche de PEDRO SILVA R$ 377,65",
      "VR R$ 41,22/dia", "VT R$ 11,80/dia", "auxílio veículo na folha R$ 1.000,00", "auxílio celular na folha R$ 50,00",
    ])).toEqual({ notebook: 150, creche: [{ filho: "PEDRO SILVA", valor: 377.65 }], vr: 41.22, vt: 11.8, auxilioVeiculo: 1000, auxilioCelular: 50 });
  });
});
