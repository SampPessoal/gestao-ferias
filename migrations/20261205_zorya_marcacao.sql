-- Migração aditiva: cria public."zoryaMarcacao" (cópia das marcações de ponto do Zorya, sincronizada pelo sistema).
-- Não altera nenhuma tabela existente. Idempotente (IF NOT EXISTS).
-- Executar com o papel proprietário das tabelas (o mesmo das migrações anteriores).

BEGIN;
SET LOCAL lock_timeout = '15s';
SET LOCAL statement_timeout = '1min';

CREATE TABLE IF NOT EXISTS public."zoryaMarcacao" (
  "idfuncionario" varchar(100) NOT NULL,
  "datahora" varchar(40) NOT NULL,
  "protocolo" varchar(150) NOT NULL DEFAULT '',
  "empregador" varchar(100),
  "data" date NOT NULL,
  "hora" varchar(5) NOT NULL,
  "matricula" varchar(50),
  "nome" varchar(200),
  "colaboradorId" integer,
  "dentrodoraio" boolean,
  "latitude" varchar(40),
  "longitude" varchar(40),
  "origem" smallint,
  "status" boolean NOT NULL DEFAULT true,
  "sincronizadoEm" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("idfuncionario", "datahora", "protocolo")
);
CREATE INDEX IF NOT EXISTS "zoryaMarcacao_data_idx" ON public."zoryaMarcacao" ("data");
CREATE INDEX IF NOT EXISTS "zoryaMarcacao_colaborador_idx" ON public."zoryaMarcacao" ("colaboradorId", "data");

-- Mesmas permissões da tabela planoSaude para o papel da aplicação
DO $grants$
DECLARE r record;
BEGIN
  FOR r IN SELECT grantee, privilege_type FROM information_schema.role_table_grants
            WHERE table_schema = 'public' AND table_name = 'planoSaude' AND grantee <> current_user
  LOOP
    EXECUTE format('GRANT %s ON public."zoryaMarcacao" TO %I', r.privilege_type, r.grantee);
  END LOOP;
END
$grants$;

COMMIT;
