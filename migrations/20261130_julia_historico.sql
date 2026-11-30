-- Migração aditiva: cria public."juliaHistorico" (histórico das alterações da Júlia, usado pelo "desfazer").
-- Não altera nenhuma tabela existente. Idempotente (IF NOT EXISTS).
-- Executar com o papel proprietário das tabelas (o mesmo das migrações anteriores).

BEGIN;
SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '1min';

CREATE TABLE IF NOT EXISTS public."juliaHistorico" (
  "id" serial PRIMARY KEY,
  "criadoEm" timestamptz NOT NULL DEFAULT now(),
  "usuario" varchar(200),
  "tipo" varchar(40) NOT NULL,
  "descricao" varchar(500) NOT NULL,
  "dados" jsonb NOT NULL,
  "desfeito" boolean NOT NULL DEFAULT false,
  "desfeitoEm" timestamptz
);

-- Mesmas permissões da tabela planoSaude para o papel da aplicação
DO $grants$
DECLARE r record;
BEGIN
  FOR r IN SELECT grantee, privilege_type FROM information_schema.role_table_grants
            WHERE table_schema = 'public' AND table_name = 'planoSaude' AND grantee <> current_user
  LOOP
    EXECUTE format('GRANT %s ON public."juliaHistorico" TO %I', r.privilege_type, r.grantee);
  END LOOP;
  FOR r IN SELECT DISTINCT grantee FROM information_schema.role_usage_grants
            WHERE object_schema = 'public' AND object_name LIKE 'planoSaude_id_seq' AND grantee <> current_user
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public."juliaHistorico_id_seq" TO %I', r.grantee);
  END LOOP;
END
$grants$;

COMMIT;
