-- Migração aditiva: cria public."auxilioOculto" (registros que o RH "apagou" do painel Auxílios & Bônus).
-- Só esconde do painel; as tabelas de movimentação não mudam. Idempotente (IF NOT EXISTS).
-- Executar com o papel proprietário das tabelas (o mesmo das migrações anteriores).

BEGIN;
SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '1min';

CREATE TABLE IF NOT EXISTS public."auxilioOculto" (
  "aba" varchar(20) NOT NULL,
  "registroId" integer NOT NULL,
  "ocultadoEm" timestamptz NOT NULL DEFAULT now(),
  "ocultadoPor" varchar(200),
  PRIMARY KEY ("aba", "registroId")
);

-- Mesmas permissões da tabela planoSaude para o papel da aplicação
DO $grants$
DECLARE r record;
BEGIN
  FOR r IN SELECT grantee, privilege_type FROM information_schema.role_table_grants
            WHERE table_schema = 'public' AND table_name = 'planoSaude' AND grantee <> current_user
  LOOP
    EXECUTE format('GRANT %s ON public."auxilioOculto" TO %I', r.privilege_type, r.grantee);
  END LOOP;
END
$grants$;

COMMIT;
