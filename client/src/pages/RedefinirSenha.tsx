// Página pública aberta pelo link do e-mail "Esqueci minha senha": cria a nova senha.
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, XCircle } from "lucide-react";

const regras = (s: string) => [
  { ok: s.length >= 8, txt: "Pelo menos 8 caracteres" },
  { ok: /[A-Z]/.test(s), txt: "Uma letra maiúscula" },
  { ok: /[0-9]/.test(s), txt: "Um número" },
];

export default function RedefinirSenha() {
  const token = new URLSearchParams(window.location.search).get("t") ?? "";
  const valido = trpc.systemUsers.codigoSenhaValido.useQuery({ token }, { enabled: !!token, retry: false, refetchOnWindowFocus: false });
  const [senha, setSenha] = useState("");
  const [confirma, setConfirma] = useState("");
  const [ver, setVer] = useState(false);
  const [erro, setErro] = useState("");
  const redefinir = trpc.systemUsers.redefinirSenha.useMutation({ onError: (e) => setErro(e.message) });

  const rs = regras(senha);
  const pronto = rs.every((r) => r.ok) && senha === confirma;
  const irLogin = () => { window.location.href = "/"; };

  const card = (conteudo: React.ReactNode) => (
    <div className="min-h-screen w-full flex items-center justify-center px-6 py-10" style={{ background: "oklch(0.98 0.005 248)" }}>
      <div className="w-full max-w-[420px]">
        <div className="flex items-center gap-3 mb-8 justify-center">
          <img src="/logo-gestao-rh.svg" alt="" className="w-11 h-11 rounded-2xl object-contain" style={{ background: "oklch(0.18 0.06 252)" }} />
          <p className="font-bold text-xl" style={{ fontFamily: "var(--font-display)" }}>Gestão de RH</p>
        </div>
        <div className="rounded-2xl p-8 bg-white border shadow-[0_8px_40px_rgba(15,23,42,0.10)]">{conteudo}</div>
      </div>
    </div>
  );

  if (!token || valido.data?.valido === false) return card(
    <div className="text-center space-y-4">
      <XCircle className="w-12 h-12 mx-auto text-rose-500" />
      <h1 className="text-xl font-bold">Link vencido ou já usado</h1>
      <p className="text-sm text-muted-foreground">O link vale 30 minutos e só pode ser usado uma vez. Peça um novo na tela de entrada, em <b>Esqueci minha senha</b>.</p>
      <Button onClick={irLogin} className="w-full h-11 rounded-xl">Ir para a entrada</Button>
    </div>
  );
  if (valido.isLoading) return card(<div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>);
  if (redefinir.isSuccess) return card(
    <div className="text-center space-y-4">
      <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-500" />
      <h1 className="text-xl font-bold">Senha alterada!</h1>
      <p className="text-sm text-muted-foreground">Agora é só entrar com o seu e-mail e a senha nova.</p>
      <Button onClick={irLogin} className="w-full h-11 rounded-xl">Entrar no sistema</Button>
    </div>
  );

  return card(
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); setErro(""); if (pronto) redefinir.mutate({ token, novaSenha: senha }); }}>
      <div>
        <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mb-3"><KeyRound className="w-5 h-5" /></div>
        <h1 className="text-2xl font-bold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Criar nova senha</h1>
        <p className="text-sm text-muted-foreground mt-1">Escolha uma senha que você não usa em outro lugar.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="nova">Nova senha</Label>
        <div className="relative">
          <Input id="nova" type={ver ? "text" : "password"} value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" autoFocus className="h-12 rounded-xl pr-12" />
          <button type="button" tabIndex={-1} onClick={() => setVer(!ver)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground p-1">{ver ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
        </div>
        <ul className="space-y-1 pt-1">
          {rs.map((r) => <li key={r.txt} className={`text-xs flex items-center gap-1.5 ${r.ok ? "text-emerald-600" : "text-muted-foreground"}`}><CheckCircle2 className={`w-3.5 h-3.5 ${r.ok ? "" : "opacity-30"}`} /> {r.txt}</li>)}
        </ul>
      </div>
      <div className="space-y-2">
        <Label htmlFor="conf">Repita a nova senha</Label>
        <Input id="conf" type={ver ? "text" : "password"} value={confirma} onChange={(e) => setConfirma(e.target.value)} autoComplete="new-password" className="h-12 rounded-xl" />
        {confirma && confirma !== senha && <p className="text-xs text-rose-600">As senhas não são iguais.</p>}
      </div>
      {erro && <p className="text-sm text-rose-600">{erro}</p>}
      <Button type="submit" disabled={!pronto || redefinir.isPending} className="w-full h-12 rounded-xl font-semibold text-white"
        style={{ background: "linear-gradient(135deg, oklch(0.25 0.09 248) 0%, oklch(0.32 0.12 260) 100%)" }}>
        {redefinir.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Salvar nova senha"}
      </Button>
    </form>
  );
}
