-- Nido Core, S3 : les clés d'IA ne sortent plus du serveur.
-- Les applis passent par l'Edge Function ia-relais (Auto dIAg) ou parley-ai (Parley), qui lisent
-- la clé avec portail_get_api_key_for (service_role seulement). Un navigateur connecté ne peut
-- plus lire sa clé en clair : une faille XSS dans une appli ne suffit plus à la voler.
-- À appliquer APRÈS la mise en ligne d'Auto dIAg avec le relais (sinon son IA perd la clé du portail).
-- On garde la fonction (rien n'est supprimé) : seul le droit d'exécution change.
revoke execute on function public.portail_get_api_key(text) from authenticated;
comment on function public.portail_get_api_key(text) is
  'Plus appelable par les navigateurs depuis S3 : passer par ia-relais (portail_get_api_key_for).';
