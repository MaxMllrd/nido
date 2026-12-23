// deno test supabase/functions/serveur-prise/
import { allumer, type Envoyer, Refus } from "./logique.ts";

const PRISE = { hote: "shelly-1-eu.shelly.cloud", appareil: "abcdef123456", cle: "cle&secrete" };
const appareil = (output: boolean, apower: number | undefined, online = 1) => [{ id: PRISE.appareil, online, status: { "switch:0": { output, apower } } }];
function egal(a: unknown, b: unknown) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}
async function essai(etat: unknown, status = 200, reponseSwitch = 200) {
  const appels: { url: string; corps: unknown }[] = [];
  const envoyer: Envoyer = (url, corps) => {
    appels.push({ url, corps });
    return Promise.resolve(url.includes("/get?") ? { status, json: etat } : { status: reponseSwitch, json: null });
  };
  let refus: string | null = null;
  try {
    await allumer(PRISE, envoyer, () => Promise.resolve());
  } catch (e) {
    if (!(e instanceof Refus)) throw e;
    refus = e.message;
  }
  return { ordres: appels.filter((a) => a.url.includes("set/switch")).map((a) => a.corps), refus, appels };
}

Deno.test("tour éteinte, prise allumée : coupure de 10 s, la prise se rallume seule", async () => {
  const r = await essai(appareil(true, 2.4));
  egal(r.ordres, [{ id: PRISE.appareil, channel: 0, on: false, toggle_after: 10 }]);
  egal(r.refus, null);
  egal(r.appels[0].url, "https://shelly-1-eu.shelly.cloud/v2/devices/api/get?auth_key=cle%26secrete");
});
Deno.test("prise coupée : on remet seulement le courant", async () => {
  egal((await essai(appareil(false, 0))).ordres, [{ id: PRISE.appareil, channel: 0, on: true }]);
});
Deno.test("jamais de coupure si la tour tourne ou dans le doute", async () => {
  for (const etat of [appareil(true, 45), appareil(true, undefined), appareil(true, 2, 0), [{ id: "x", online: 1 }], [], null]) {
    const r = await essai(etat);
    egal(r.ordres, []);
    if (!r.refus) throw new Error("aurait dû être refusé");
  }
});
Deno.test("refus de Shelly : expliqué", async () => {
  if (!(await essai(null, 401)).refus?.includes("clé")) throw new Error("clé refusée mal expliquée");
  if (!(await essai(appareil(true, 2), 200, 400)).refus) throw new Error("échec de la prise ignoré");
});
