-- Bancos que aplicaram a migration 009 de ciclo de vida antes da mesclagem
-- com a main ficaram na versão 9 e nunca executaram 009_remove_password_reset_tokens.
-- Esta migration garante a remoção idempotente da tabela legada.
DROP TABLE IF EXISTS password_reset_tokens;
