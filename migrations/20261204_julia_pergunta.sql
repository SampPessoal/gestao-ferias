-- Migração aditiva: cria public."juliaPergunta" (perguntas que a Júlia não entendeu, para o RH ensinar depois).
-- Não altera nenhuma tabela existente. Idempotente (IF NOT EXISTS).
-- Executar com o papel proprietário das tabelas (o mesmo das migrações anteriores).

BEGIN;
SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '1min';

CREATE TABLE IF NOT EXISTS public."juliaPergunta" (
  "id" serial PRIMARY KEY,
  "criadoEm" timestamptz NOT NULL DEFAULT now(),
  "usuario" varchar(200),
  "pergunta" varchar(500) NOT NULL,
  "resposta" varchar(300)
);

-- Mesmas permissões da tabela planoSaude para o papel da aplicação (tabela e sequência do id)
DO $grants$
DECLARE r record;
BEGIN
  FOR r IN SELECT grantee, privilege_type FROM information_schema.role_table_grants
            WHERE table_schema = 'public' AND table_name = 'planoSaude' AND grantee <> current_user
  LOOP
    EXECUTE format('GRANT %s ON public."juliaPergunta" TO %I', r.privilege_type, r.grantee);
  END LOOP;
  FOR r IN SELECT DISTINCT grantee FROM information_schema.role_table_grants
            WHERE table_schema = 'public' AND table_name = 'planoSaude' AND grantee <> current_user
  LOOP
    EXECUTE format('GRANT USAGE, SELECT ON SEQUENCE public."juliaPergunta_id_seq" TO %I', r.grantee);
  END LOOP;
END
$grants$;

COMMIT;
