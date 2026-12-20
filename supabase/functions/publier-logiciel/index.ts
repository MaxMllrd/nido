// Reçoit la nouvelle version PC envoyée par GitHub Actions et la range dans le
// bucket privé « logiciels », en supprimant l'ancienne.
// Pas de clé secrète à copier dans GitHub : l'appel est prouvé par le jeton
// OIDC que GitHub délivre au workflow (dépôt et branche vérifiés ici).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5';

const ISSUER = 'https://token.actions.githubusercontent.com';
const AUDIENCE = 'supabase-logiciels';
const JWKS = createRemoteJWKSet(new URL(`${ISSUER}/.well-known/jwks`));

/** Anciens dépôts (avant le dépôt mère) -> dossier du bucket. À retirer une fois archivés. */
const APPS: Record<string, string> = {
  'MaxMllrd/Auto-dIAg': 'autodiag',
  'MaxMllrd/dIAy': 'diay',
};

/** Dépôt mère Nido : le dossier dépend du workflow qui publie. */
const DEPOT_MERE = 'MaxMllrd/nido';
const WORKFLOWS: Record<string, string> = {
  '.github/workflows/diay-logiciels.yml': 'diay',
  '.github/workflows/auto-diag-logiciels.yml': 'autodiag',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST attendu' });
  const token = req.headers.get('x-github-oidc') ?? '';
  let repo: string;
  let workflowRef = '';
  try {
    const { payload } = await jwtVerify(token, JWKS, { issuer: ISSUER, audience: AUDIENCE });
    repo = String(payload.repository ?? '');
    workflowRef = String(payload.workflow_ref ?? '');
    if (payload.ref !== 'refs/heads/main') return json(403, { error: 'seule la branche main publie' });
  } catch (e) {
    return json(401, { error: `jeton GitHub refusé : ${(e as Error).message}` });
  }
  let folder = Object.entries(APPS).find(([r]) => r.toLowerCase() === repo.toLowerCase())?.[1];
  if (repo.toLowerCase() === DEPOT_MERE.toLowerCase()) {
    // workflow_ref = « MaxMllrd/nido/.github/workflows/xxx.yml@refs/heads/main »
    const fichier = workflowRef.slice(repo.length + 1).split('@')[0];
    folder = WORKFLOWS[fichier];
  }
  if (!folder) return json(403, { error: `dépôt non autorisé : ${repo}` });

  const name = new URL(req.url).searchParams.get('name') ?? '';
  if (!/^[A-Za-z0-9._-]{1,120}\.(zip|exe|msi|dmg)$/.test(name)) return json(400, { error: 'nom de fichier invalide' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const bucket = db.storage.from('logiciels');
  const path = `${folder}/${name}`;
  const step = new URL(req.url).searchParams.get('step');

  // 1. GitHub demande une adresse d'envoi à usage unique, puis y envoie le fichier directement.
  if (step === 'prepare') {
    const { data, error } = await bucket.createSignedUploadUrl(path, { upsert: true });
    if (error) return json(500, { error: error.message });
    return json(200, { url: data.signedUrl, path });
  }

  // 2. Fichier bien arrivé : on supprime la ou les anciennes versions du même
  //    système (« AutoDiag-Windows-… » ne remplace pas « AutoDiag-Mac-… »).
  if (step === 'finish') {
    const { data: list, error } = await bucket.list(folder, { limit: 100 });
    if (error) return json(500, { error: error.message });
    if (!(list ?? []).some((f) => f.name === name)) return json(409, { error: 'nouvelle version introuvable' });
    const kind = (n: string) => n.replace(/-\d{4}-\d{2}-\d{2}-.*$/, '');
    const old = (list ?? [])
      .filter((f) => f.name !== name && kind(f.name) === kind(name))
      .map((f) => `${folder}/${f.name}`);
    if (old.length) await bucket.remove(old);
    return json(200, { ok: true, path, removed: old });
  }
  return json(400, { error: 'step=prepare ou step=finish attendu' });
});
