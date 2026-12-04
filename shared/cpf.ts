/** CPF com os dígitos verificadores corretos (aceita com ou sem pontuação). */
export function cpfValido(cpf: string | null | undefined): boolean {
  const s = (cpf ?? "").replace(/\D/g, "");
  if (s.length !== 11 || /^(\d)\1{10}$/.test(s)) return false;
  const dv = (n: number) => {
    let t = 0;
    for (let i = 0; i < n; i++) t += Number(s[i]) * (n + 1 - i);
    const r = (t * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(s[9]) && dv(10) === Number(s[10]);
}

/** Aviso para mostrar embaixo do campo (vazio = sem aviso). */
export function avisoCpf(cpf: string | null | undefined): string {
  const s = (cpf ?? "").replace(/\D/g, "");
  if (!s) return "";
  if (s.length < 11) return "CPF incompleto";
  return cpfValido(s) ? "" : "CPF inválido: confira os números";
}
