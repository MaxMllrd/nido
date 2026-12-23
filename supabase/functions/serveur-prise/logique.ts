// Allumer la tour avec sa prise connectée Shelly (API cloud v2 officielle), sans réseau ici : `envoyer` est fourni.
// Principe : la carte mère démarre quand le courant revient. On coupe donc la prise 10 secondes, puis elle se rallume
// SEULE (toggle_after) : même si Nido ou Internet tombe entre-temps, la tour ne reste jamais sans courant.
export type Prise = { hote: string; appareil: string; cle: string };
export type Reponse = { status: number; json: unknown };
export type Envoyer = (url: string, corps: unknown) => Promise<Reponse>;

/** Au-dessus, la tour tourne encore : couper le courant abîmerait ses disques (éteinte, elle prend quelques watts). */
export const WATTS_ETEINTE = 12;
export const COUPURE_S = 10;

export class Refus extends Error {}

type Appareil = { id: string; online?: number; status?: { "switch:0"?: { output?: boolean; apower?: number } } };

export async function allumer(prise: Prise, envoyer: Envoyer, attendre: (ms: number) => Promise<void>): Promise<string> {
  const url = (chemin: string) => `https://${prise.hote}/v2/devices/api/${chemin}?auth_key=${encodeURIComponent(prise.cle)}`;
  const lu = await envoyer(url("get"), { ids: [prise.appareil], select: ["status"] });
  if (lu.status === 401 || lu.status === 403) throw new Refus("La clé Shelly est refusée : remets-la dans Nido.");
  const appareil = lu.status === 200 && Array.isArray(lu.json) ? (lu.json as Appareil[])[0] : undefined;
  if (!appareil) throw new Refus("Prise introuvable chez Shelly : vérifie son identifiant.");
  if (!appareil.online) throw new Refus("La prise est hors ligne : pas de courant ou pas de Wi-Fi à la maison.");
  const sortie = appareil.status?.["switch:0"];
  if (!sortie || typeof sortie.output !== "boolean") throw new Refus("La prise ne donne pas son état : je ne coupe rien.");

  await attendre(1100); // Shelly accepte une demande par seconde.
  let corps: Record<string, unknown> = { id: prise.appareil, channel: 0, on: true };
  if (sortie.output) {
    if (typeof sortie.apower !== "number") throw new Refus("La prise ne donne pas la consommation : je ne coupe rien.");
    if (sortie.apower > WATTS_ETEINTE) {
      throw new Refus(`La tour consomme ${Math.round(sortie.apower)} W : elle semble encore allumée, je ne coupe pas le courant.`);
    }
    corps = { id: prise.appareil, channel: 0, on: false, toggle_after: COUPURE_S };
  }
  const fait = await envoyer(url("set/switch"), corps);
  if (fait.status !== 200) throw new Refus("La prise n'a pas obéi, réessaie dans une minute.");
  return "Courant remis : la tour démarre, compte une à deux minutes.";
}
