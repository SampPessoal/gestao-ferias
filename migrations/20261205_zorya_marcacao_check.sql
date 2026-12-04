-- Pós-checagem (somente leitura) da migração 20261205_zorya_marcacao.sql.
SELECT to_regclass('public."zoryaMarcacao"') IS NOT NULL AS tabela_existe;
SELECT grantee, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privilegios
  FROM information_schema.role_table_grants
 WHERE table_schema = 'public' AND table_name = 'zoryaMarcacao'
 GROUP BY grantee;
