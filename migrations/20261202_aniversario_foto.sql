-- Migração aditiva: cria public."aniversarioFoto" (foto de cada colaborador usada no card de aniversário).
-- Não altera nenhuma tabela existente. Idempotente (IF NOT EXISTS).
-- Executar com o papel proprietário das tabelas (o mesmo das migrações anteriores).

BEGIN;
SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '1min';

CREATE TABLE IF NOT EXISTS public."aniversarioFoto" (
  "colaboradorId" integer PRIMARY KEY,
  "foto" text NOT NULL,
  "atualizadoEm" timestamptz NOT NULL DEFAULT now(),
  "enviadoPor" varchar(200)
);

-- Mesmas permissões da tabela planoSaude para o papel da aplicação
DO $grants$
DECLARE r record;
BEGIN
  FOR r IN SELECT grantee, privilege_type FROM information_schema.role_table_grants
            WHERE table_schema = 'public' AND table_name = 'planoSaude' AND grantee <> current_user
  LOOP
    EXECUTE format('GRANT %s ON public."aniversarioFoto" TO %I', r.privilege_type, r.grantee);
  END LOOP;
END
$grants$;

COMMIT;
