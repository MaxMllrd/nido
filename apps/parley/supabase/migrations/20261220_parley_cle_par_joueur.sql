-- Plus de clé Gemini commune : chaque joueur utilise la sienne, enregistrée dans
-- « Mes ateliers › Réglages › Clés API » (portail_api_keys + Vault, lue par la
-- fonction parley-ai via portail_get_api_key_for).
drop function if exists public.parley_get_gemini_key();
delete from vault.secrets where name = 'parley_gemini_api_key';
