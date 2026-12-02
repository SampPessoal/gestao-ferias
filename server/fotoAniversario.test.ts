import { describe, expect, it } from "vitest";
import { pessoaDaFoto } from "../shared/fotoAniversario";

const pessoas = [
  { id: 1, nome: "SILVIA UCHOA LINS" },
  { id: 2, nome: "JOÃO VITOR PRATES" },
  { id: 3, nome: "JOÃO PEDRO SANTOS" },
  { id: 4, nome: "MARIA RAIMUNDA FONTES DA HORA" },
];

describe("foto do aniversariante pelo nome do arquivo", () => {
  it("acha pelo nome completo ou parte dele, sem ligar para acento, maiúscula ou extensão", () => {
    expect(pessoaDaFoto("Silvia Uchoa Lins.jpg", pessoas)?.id).toBe(1);
    expect(pessoaDaFoto("silvia.jpeg", pessoas)?.id).toBe(1);
    expect(pessoaDaFoto("IMG_silvia_lins (1).PNG", pessoas)?.id).toBe(1);
    expect(pessoaDaFoto("joao-vitor.jpg", pessoas)?.id).toBe(2);
    expect(pessoaDaFoto("Maria da Hora.webp", pessoas)?.id).toBe(4);
  });
  it("não chuta quando há dúvida ou ninguém combina", () => {
    expect(pessoaDaFoto("joao.jpg", pessoas)).toBeNull();
    expect(pessoaDaFoto("WhatsApp Image 2026-11-28 at 10.04.07.jpeg", pessoas)).toBeNull();
    expect(pessoaDaFoto("carlos.jpg", pessoas)).toBeNull();
  });
});
