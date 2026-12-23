/**
 * Wizz, façon messageries des années 2000 : la fenêtre tremble et un bourdonnement retentit.
 * - Un wizz est un message du Social avec un texte spécial (WIZZ) : il passe par social_envoyer, ses droits et
 *   ses limites (30 messages par minute), et reste dans l'historique de la discussion.
 * - Le son est synthétisé ici (Web Audio), aucun fichier d'une autre messagerie n'est utilisé.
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

/**
 * Bourdonnement « brrr-brrr » d'environ 0,8 s : une note grave en dents de scie, hachée très vite
 * (effet de vibreur qui claque), plus un grésillement filtré, en deux salves.
 */
export function jouerWizz() {
  const ctx = audio();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02;
  const sortie = ctx.createGain();
  sortie.gain.value = 0.32;
  sortie.connect(ctx.destination);

  // Bruit blanc commun aux deux salves.
  const duree = 0.85;
  const bruit = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duree), ctx.sampleRate);
  const d = bruit.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  const salve = (debut: number, longueur: number, note: number) => {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, debut);
    env.gain.exponentialRampToValueAtTime(1, debut + 0.02);
    env.gain.setValueAtTime(1, debut + longueur - 0.06);
    env.gain.exponentialRampToValueAtTime(0.0001, debut + longueur);
    env.connect(sortie);

    // Hachage rapide du volume (le « rrrr » du vibreur).
    const hache = ctx.createGain();
    hache.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(34, debut);
    lfo.frequency.linearRampToValueAtTime(26, debut + longueur);
    const prof = ctx.createGain();
    prof.gain.value = 0.5;
    lfo.connect(prof).connect(hache.gain);
    hache.connect(env);

    const grave = ctx.createOscillator();
    grave.type = 'sawtooth';
    grave.frequency.setValueAtTime(note, debut);
    grave.frequency.exponentialRampToValueAtTime(note * 0.82, debut + longueur);
    const filtre = ctx.createBiquadFilter();
    filtre.type = 'lowpass';
    filtre.frequency.value = 900;
    grave.connect(filtre).connect(hache);

    const gresil = ctx.createBufferSource();
    gresil.buffer = bruit;
    const bande = ctx.createBiquadFilter();
    bande.type = 'bandpass';
    bande.frequency.value = 2400;
    bande.Q.value = 1.4;
    const gBruit = ctx.createGain();
    gBruit.gain.value = 0.35;
    gresil.connect(bande).connect(gBruit).connect(hache);

    for (const s of [lfo, grave, gresil]) {
      s.start(debut);
      s.stop(debut + longueur + 0.02);
    }
  };
  salve(t0, 0.36, 118);
  salve(t0 + 0.42, 0.42, 104);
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
