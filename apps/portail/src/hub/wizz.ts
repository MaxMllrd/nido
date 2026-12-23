/**
 * Wizz, façon messageries des années 2000 : la fenêtre tremble et un bourdonnement retentit.
 * - Un wizz est un message du Social avec un texte spécial (WIZZ) : il passe par social_envoyer, ses droits et
 *   ses limites (30 messages par minute), et reste dans l'historique de la discussion.
 * - Le son est synthétisé ici (Web Audio), aucun fichier d'une autre messagerie n'est dans le dépôt. Chacun peut
 *   choisir son propre fichier dans Réglages › Notifications : il reste sur l'appareil (IndexedDB), rien n'est envoyé.
 * - Côté réception, il respecte Réglages › Notifications (genre « Wizz » et coupure générale).
 */

/** Texte d'un wizz. Le séparateur invisible en tête évite qu'un message tapé à la main soit pris pour un wizz. */
export const WIZZ = '\u2063🫨 Wizz !';
export const estWizz = (texte: string | null | undefined) => texte === WIZZ;

/** Un wizz par ami toutes les 15 secondes au plus (le serveur limite aussi à 30 messages par minute). */
export const ATTENTE_WIZZ = 15_000;
const derniers = new Map<string, number>();
export function wizzPossible(ami: string, maintenant = Date.now()): number {
  const dernier = derniers.get(ami);
  return dernier === undefined ? 0 : Math.max(0, dernier + ATTENTE_WIZZ - maintenant);
}
export function noterWizz(ami: string, maintenant = Date.now()) {
  derniers.set(ami, maintenant);
}

/* ---------- Son ---------- */

let contexte: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  contexte ??= new Ctx();
  if (contexte.state === 'suspended') void contexte.resume().catch(() => {});
  return contexte;
}
// Les navigateurs n'autorisent le son qu'après un geste : on prépare l'audio au premier clic ou toucher.
if (typeof window !== 'undefined') {
  const deverrouiller = () => {
    audio();
    window.removeEventListener('pointerdown', deverrouiller);
    window.removeEventListener('keydown', deverrouiller);
  };
  window.addEventListener('pointerdown', deverrouiller);
  window.addEventListener('keydown', deverrouiller);
}

/* ---------- Son personnalisé (gardé sur cet appareil, jamais envoyé) ---------- */

const BASE = 'nido-wizz';
const ouvrirBase = () =>
  new Promise<IDBDatabase>((ok, ko) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('son');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
async function base<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await ouvrirBase();
  return new Promise<T>((ok, ko) => {
    const r = f(db.transaction('son', mode).objectStore('son'));
    r.onsuccess = () => ok(r.result as T);
    r.onerror = () => ko(r.error);
  });
}
export const TAILLE_MAX_SON = 2 * 1024 * 1024;
let sonPerso: Blob | null | undefined;
export async function lireSonPerso(): Promise<Blob | null> {
  if (sonPerso !== undefined) return sonPerso;
  try {
    sonPerso = (await base<Blob | undefined>('readonly', (s) => s.get('perso'))) ?? null;
  } catch {
    sonPerso = null;
  }
  return sonPerso;
}
export async function choisirSonPerso(f: File | null) {
  if (f && (f.size > TAILLE_MAX_SON || !f.type.startsWith('audio/'))) throw new Error('Choisis un fichier audio de 2 Mo au plus.');
  await base('readwrite', (s) => (f ? s.put(f, 'perso') : s.delete('perso')));
  sonPerso = f;
}
if (typeof indexedDB !== 'undefined') void lireSonPerso();

function jouerFichier(b: Blob): boolean {
  try {
    const url = URL.createObjectURL(b);
    const a = new Audio(url);
    a.onended = () => URL.revokeObjectURL(url);
    void a.play().catch(() => URL.revokeObjectURL(url));
    return true;
  } catch {
    return false;
  }
}

/**
 * Le son de Nido, recréé de zéro : un seul « drrrrr-ing » d'environ 0,75 s, comme un vibreur qui claque contre une
 * table. Une note grave hachée très vite (le claquement), des harmoniques métalliques non accordées qui suivent
 * le même hachage (le tintement), un grésillement filtré, une attaque sèche et une fin qui retombe en hauteur.
 */
export function jouerWizz(forcerSynthese = false) {
  if (!forcerSynthese && sonPerso && jouerFichier(sonPerso)) return;
  const ctx = audio();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02;
  const duree = 0.75;
  const sortie = ctx.createGain();
  sortie.gain.value = 0.5;
  const compresseur = ctx.createDynamicsCompressor();
  sortie.connect(compresseur).connect(ctx.destination);

  // Enveloppe générale : attaque sèche, tenue, chute.
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(1, t0 + 0.012);
  env.gain.setValueAtTime(1, t0 + 0.08);
  env.gain.exponentialRampToValueAtTime(0.55, t0 + duree * 0.7);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + duree);
  env.connect(sortie);

  // Hachage : ~22 coups par seconde, qui ralentit un peu à la fin (le claquement du vibreur).
  const hache = ctx.createGain();
  hache.gain.value = 0;
  const lfo = ctx.createOscillator();
  lfo.type = 'square';
  lfo.frequency.setValueAtTime(23, t0);
  lfo.frequency.linearRampToValueAtTime(17, t0 + duree);
  const prof = ctx.createGain();
  prof.gain.value = 0.5;
  const decal = ctx.createConstantSource();
  decal.offset.value = 0.5;
  lfo.connect(prof).connect(hache.gain);
  decal.connect(hache.gain);
  hache.connect(env);

  // Corps grave : deux ondes carrées légèrement désaccordées.
  const corps = ctx.createBiquadFilter();
  corps.type = 'bandpass';
  corps.frequency.value = 520;
  corps.Q.value = 0.9;
  corps.connect(hache);
  const graves = [92, 94.5].map((f) => {
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(f, t0);
    o.frequency.exponentialRampToValueAtTime(f * 0.86, t0 + duree);
    o.connect(corps);
    return o;
  });

  // Tintement métallique : partiels non harmoniques, plus discrets.
  const metal = ctx.createGain();
  metal.gain.value = 0.18;
  metal.connect(hache);
  const partiels = [1460, 2210, 3170].map((f, i) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t0);
    o.frequency.exponentialRampToValueAtTime(f * 0.93, t0 + duree);
    const g = ctx.createGain();
    g.gain.value = 1 / (i + 1);
    o.connect(g).connect(metal);
    return o;
  });

  // Grésillement.
  const bruit = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duree), ctx.sampleRate);
  const d = bruit.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const gresil = ctx.createBufferSource();
  gresil.buffer = bruit;
  const bande = ctx.createBiquadFilter();
  bande.type = 'bandpass';
  bande.frequency.value = 3200;
  bande.Q.value = 2;
  const gBruit = ctx.createGain();
  gBruit.gain.value = 0.22;
  gresil.connect(bande).connect(gBruit).connect(hache);

  for (const s of [lfo, decal, gresil, ...graves, ...partiels]) {
    s.start(t0);
    s.stop(t0 + duree + 0.02);
  }
}

/* ---------- Tremblement ---------- */

export function tremblerWizz() {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  // Animations coupées dans les réglages ou par le système : le son suffit.
  if (el.dataset.animations === 'non' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  el.classList.remove('p-wizz');
  // Relance l'animation même si un wizz est déjà en cours.
  void el.offsetWidth;
  el.classList.add('p-wizz');
  window.setTimeout(() => el.classList.remove('p-wizz'), 900);
  if ('vibrate' in navigator) navigator.vibrate?.([120, 60, 160]);
}

export function wizz() {
  jouerWizz();
  tremblerWizz();
}
