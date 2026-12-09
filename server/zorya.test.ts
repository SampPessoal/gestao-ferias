import { describe, expect, it } from "vitest";
import { lerEmpregadores, paraYYYYMMDD, urlRegistros } from "./zorya";
import { minutosTrabalhados, rotuloOrigem, separarDataHora } from "../shared/zorya";

describe("Zorya — chamada da API", () => {
  it("monta a URL com vários employerId e datas YYYYMMDD", () => {
    expect(paraYYYYMMDD("2024-01-31")).toBe("20240131");
    const u = new URL(urlRegistros(["abc123", "def 456"], "2024-01-01", "2024-01-31"));
    expect(u.origin + u.pathname).toBe("https://api.usezorya.ai/v1/attendance-records");
    expect(u.searchParams.getAll("employerId")).toEqual(["abc123", "def 456"]);
    expect(u.searchParams.get("startDate")).toBe("20240101");
    expect(u.searchParams.get("endDate")).toBe("20240131");
  });

  it("lê a lista de empregadores guardada, ignorando lixo", () => {
    expect(lerEmpregadores(null)).toEqual([]);
    expect(lerEmpregadores("não é json")).toEqual([]);
    expect(lerEmpregadores(JSON.stringify([{ id: " abc ", nome: "Sudoeste" }, { id: "" }, { id: "x" }]))).toEqual([
      { id: "abc", nome: "Sudoeste" }, { id: "x", nome: "x" },
    ]);
  });
});

describe("Zorya — exibição das marcações", () => {
  it("separa data e hora em formatos diferentes", () => {
    expect(separarDataHora("2024-01-15 08:01:23")).toEqual({ data: "2024-01-15", hora: "08:01" });
    expect(separarDataHora("2024-01-15T17:59:00")).toEqual({ data: "2024-01-15", hora: "17:59" });
    expect(separarDataHora("15/01/2024 08:01")).toEqual({ data: "2024-01-15", hora: "08:01" });
    // O Zorya manda a hora local com "Z": batida às 08:49 vem "T08:49:34Z" — não pode virar 05:49
    expect(separarDataHora("2026-12-09T08:49:34.199Z")).toEqual({ data: "2026-12-09", hora: "08:49" });
    expect(separarDataHora("2026-12-08T23:10:00Z")).toEqual({ data: "2026-12-08", hora: "23:10" });
    expect(separarDataHora("2024-01-15T11:00:00+00:00")).toEqual({ data: "2024-01-15", hora: "08:00" }); // fuso numérico real é convertido
  });

  it("soma as horas por pares de marcações", () => {
    expect(minutosTrabalhados(["08:00", "12:00", "13:00", "17:30"])).toBe(510);
    expect(minutosTrabalhados(["08:00", "12:00", "13:00"])).toBeNull();
    expect(minutosTrabalhados([])).toBeNull();
  });

  it("traduz a origem", () => {
    expect(rotuloOrigem(4)).toBe("Lançamento manual");
    expect(rotuloOrigem(99)).toBe("Origem 99");
  });
});

describe("Zorya — sincronização", () => {
  it("converte a resposta em linhas, só no período e sem repetidas", async () => {
    const { paraLinhas } = await import("./zoryaSync");
    const reg = (datahora: string, extra = {}) => ({ datahora, dentrodoraio: true, latitude: "-12.9", longitude: "-38.4", origem: 2, protocolo: `P-${datahora}`, status: true, ...extra });
    const dados = [{ idfuncionario: "f1", matricula: " 123 ", nome: " Ana  Lima ", registros: [
      reg("2026-12-01 08:00:00"), reg("2026-12-01 08:00:00"), reg("2026-12-02 12:00:00", { dentrodoraio: "NA", status: false }), reg("2026-12-09 08:00:00"),
    ] }];
    const linhas = paraLinhas(dados as any, "emp1", "2026-12-01", "2026-12-07", new Map([["ANA LIMA", 7]])); // liga pelo nome normalizado
    expect(linhas.map((l) => `${l.data} ${l.hora}`)).toEqual(["2026-12-01 08:00", "2026-12-02 12:00"]);
    expect(linhas[0]).toMatchObject({ empregador: "emp1", matricula: "123", colaboradorId: 7, dentrodoraio: true, status: true });
    expect(linhas[1]).toMatchObject({ dentrodoraio: null, status: false });
  });

  it("aponta dias com marcações ímpares ou fora do raio (sem contar hoje)", async () => {
    const { secaoPontoZorya } = await import("./zoryaSync");
    const m = (data: string, hora: string, extra = {}) => ({ colaboradorId: 1, nome: "ANA DA SILVA", data, hora, status: true, dentrodoraio: true, ...extra });
    const s = secaoPontoZorya("2026-12-05", [
      m("2026-12-03", "08:00"), m("2026-12-03", "12:00"), m("2026-12-03", "13:00"),           // ímpar
      m("2026-12-04", "08:00"), m("2026-12-04", "17:00", { dentrodoraio: false }),            // fora do raio
      m("2026-12-02", "08:00"), m("2026-12-02", "17:00"), m("2026-12-02", "18:00", { status: false }), // ok (desconsiderada não conta)
      m("2026-12-05", "08:00"),                                                               // hoje: ignora
    ]);
    expect(s.chave).toBe("ponto");
    expect(s.itens.map((i) => i.detalhe)).toEqual(["04/12: fora do raio às 17:00", "03/12: 3 marcação(ões) — falta entrada ou saída"]);
    expect(s.itens[0].nome).toBe("Ana da Silva");
    expect(s.itens[1].urgente).toBe(true);
  });
});

describe("buscarRegistros com vários empregadores", () => {
  it("consulta um employerId por vez e junta os resultados", async () => {
    const { buscarRegistros } = await import("./zorya");
    const chamadas: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      chamadas.push(String(url));
      const id = new URL(String(url)).searchParams.getAll("employerId");
      return new Response(JSON.stringify([{ idfuncionario: id[0], nome: id[0], registros: [] }]), { status: 200 });
    }) as unknown as typeof fetch;
    try {
      const r = await buscarRegistros("tk", ["a", "b", "a"], "2026-12-09", "2026-12-09");
      expect(chamadas).toHaveLength(2);
      for (const u of chamadas) expect(new URL(u).searchParams.getAll("employerId")).toHaveLength(1);
      expect(r.map((x: any) => x.idfuncionario)).toEqual(["a", "b"]);
    } finally { globalThis.fetch = original; }
  });
});

describe("Zorya — ligação pelo nome", () => {
  it("normaliza acentos, maiúsculas e espaços", async () => {
    const { normalizarNome } = await import("../shared/zorya");
    expect(normalizarNome(" João  Pedro Matos Coutinho ")).toBe("JOAO PEDRO MATOS COUTINHO");
    expect(normalizarNome("KAYLA DA HORA FALCÃO")).toBe(normalizarNome("kayla da hora falcao"));
  });
});

describe("Zorya — ponto de hoje", () => {
  it("nomeia as batidas e diz a situação", async () => {
    const { classificarDia } = await import("./zoryaHoje");
    expect(classificarDia([])).toEqual({ tipos: [], situacao: "nao_bateu" });
    expect(classificarDia(["08:00"]).situacao).toBe("trabalhando");
    expect(classificarDia(["08:00", "12:00"])).toEqual({ tipos: ["Entrada", "Saída p/ intervalo"], situacao: "intervalo" });
    expect(classificarDia(["06:00", "14:00"])).toEqual({ tipos: ["Entrada", "Saída"], situacao: "saiu" }); // jornada sem intervalo
    expect(classificarDia(["08:00", "12:00", "13:00"]).situacao).toBe("trabalhando");
    expect(classificarDia(["08:00", "12:00", "13:00", "17:00"])).toEqual({ tipos: ["Entrada", "Saída p/ intervalo", "Volta do intervalo", "Saída"], situacao: "saiu" });
  });
});

describe("Zorya — nomes com grafia diferente", () => {
  it("liga mesmo com partículas, apóstrofo e uma letra trocada", async () => {
    const { acharPorNome } = await import("../shared/zorya");
    const cad = [
      { id: 1, nome: "GABRIEL AGUADE DO COUTO" }, { id: 2, nome: "ROSANA MARIA SANTOS SANTANA" },
      { id: 3, nome: "SHEILA MACEDO SILVA" }, { id: 4, nome: "STHEFANY THAIANY SANTOS NOVAES" },
      { id: 5, nome: "ANA LIMA" }, { id: 6, nome: "ANA LIMO" },
    ];
    expect(acharPorNome("GABRIEL AGUADE DE COUTO", cad)?.id).toBe(1);
    expect(acharPorNome("ROSANA MARIA SANTOS SANT’ANA", cad)?.id).toBe(2);
    expect(acharPorNome("SHEILA MACEDO DA SILVA", cad)?.id).toBe(3);
    expect(acharPorNome("STHEFANY THAIANY SANTOS NOVAIS", cad)?.id).toBe(4);
    expect(acharPorNome("GABRIELL AGUADE DO COUTO", cad)?.id).toBe(1); // 1ª palavra com letra a mais
    expect(acharPorNome("ANA LIMA", cad)?.id).toBe(5);       // igual tem prioridade
    expect(acharPorNome("ANA LIME", cad)).toBeNull();         // dois parecidos: não arrisca
    expect(acharPorNome("JOSE SANTOS", cad)).toBeNull();
  });
});
