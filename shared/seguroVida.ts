/** Seguro de vida: empresa paga 50% arredondado para baixo no centavo; o colaborador paga o resto. Conta em centavos (sem erro de arredondamento). */
export function metadeEmpresa(valor: number): number {
  const centavos = Math.round(valor * 100);
  return Math.floor(centavos / 2) / 100;
}
