-- Migração aditiva: cria public."configuracao" (parâmetros do sistema, ex.: token da IA Gemini, guardado cifrado).
-- Não altera nenhuma tabela existente. Idempotente (IF NOT EXISTS).
-- Executar com o papel proprietário das tabelas (o mesmo das migrações anteriores).

BEGIN;
SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '1min';

CREATE TABLE IF NOT EXISTS public."configuracao" (
  "chave" varchar(80) PRIMARY KEY,
  "valor" text NOT NULL,
  "atualizadoEm" timestamptz NOT NULL DEFAULT now(),
  "atualizadoPor" varchar(200)
);

-- Mesmas permissões da tabela planoSaude para o papel da aplicação
DO $grants$
DECLARE r record;
BEGIN
  FOR r IN SELECT grantee, privilege_type FROM information_schema.role_table_grants
            WHERE table_schema = 'public' AND table_name = 'planoSaude' AND grantee <> current_user
  LOOP
    EXECUTE format('GRANT %s ON public."configuracao" TO %I', r.privilege_type, r.grantee);
  END LOOP;
END
$grants$;

COMMIT;
