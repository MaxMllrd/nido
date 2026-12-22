// deno test supabase/functions/banque-relais/
import { autorise, centimes, enTetesPresence, niveau, nomsSecrets, preparer, reduire, Refus, signer, traduire } from "./logique.ts";

function egal(a: unknown, b: unknown) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
}
function refuse(f: () => unknown) {
  try {
    f();
  } catch (e) {
    if (e instanceof Refus) return;
    throw e;
  }
  throw new Error("aurait dû être refusé");
}
const ID = "497f6eca-6276-4993-bfeb-53cbbbba6f08";

Deno.test("les demandes prévues, et elles seules", () => {
  egal(preparer({ action: "banques" }).chemin, "/aspsps?country=FR&psu_type=personal&service=AIS");
  egal(preparer({ action: "operations", compte: ID }).chemin, `/accounts/${ID}/transactions?strategy=longest`);
  egal(preparer({ action: "operations", compte: ID, depuis: "2026-12-01", suite: "a&b=c" }).chemin,
    `/accounts/${ID}/transactions?date_from=2026-12-01&continuation_key=a%26b%3Dc`);
  egal(preparer({ action: "fermer", session: ID }), { methode: "DELETE", chemin: `/sessions/${ID}`, enLigne: true });
  for (const d of [
    {}, { action: "payments" }, { action: "operations", compte: "../payments" }, { action: "operations", compte: ID, depuis: "hier" },
    { action: "fermer", session: `${ID}/../x` }, { action: "autoriser", banque: "LCL", etat: "x" }, { action: "ouvrir" },
  ]) refuse(() => preparer(d));
  refuse(() => preparer(null as unknown as Record<string, unknown>));
});

Deno.test("autorisation : 180 jours au plus, retour fixe, lecture seule", () => {
  const t = Date.UTC(2027, 0, 1);
  // deno-lint-ignore no-explicit-any
  const c = preparer({ action: "autoriser", banque: "LCL", etat: ID, duree: 1e12, redirect_url: "https://pirate.test" }, t).corps as any;
  egal(c.access.valid_until, new Date(t + (180 * 86400 - 60) * 1000).toISOString());
  egal([c.redirect_url, c.aspsp, c.access.balances], ["https://nido-banque.vercel.app/", { name: "LCL", country: "FR" }, false]);
});

Deno.test("jeton signé, même si la clé a perdu ses retours à la ligne", async () => {
  const p = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", p.privateKey));
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...der)).replace(/.{64}/g, "$&\n")}\n-----END PRIVATE KEY-----\n`;
  for (const forme of [pem, pem.replaceAll("\n", " "), pem.replaceAll("\n", "\\n")]) {
    const [h, c, s] = (await signer("appli-1", forme)).split(".");
    const de = (x: string) => atob(x.replaceAll("-", "+").replaceAll("_", "/"));
    egal(JSON.parse(de(h)), { typ: "JWT", alg: "RS256", kid: "appli-1" });
    const corps = JSON.parse(de(c));
    egal([corps.aud, corps.exp - corps.iat], ["api.enablebanking.com", 300]);
    egal(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", p.publicKey, Uint8Array.from(de(s), (x) => x.charCodeAt(0)),
      new TextEncoder().encode(`${h}.${c}`)), true);
  }
  let code = "";
  await signer("a", "n'importe quoi").catch((e) => code = e.code);
  egal(code, "cle_invalide");
});

Deno.test("niveau de connexion et noms des secrets", () => {
  egal(niveau(`Bearer x.${btoa('{"aal":"aal2"}')}.y`), "aal2");
  egal(niveau("Bearer cassé"), null);
  egal(nomsSecrets(ID).cle, "BANQUE_CLE_497F6ECA62764993BFEB53CBBBBA6F08");
});

Deno.test("centimes exacts", () => {
  egal(["12.3", "0.10", "1234.560", "-5", "1.234", "x", undefined].map(centimes), [1230, 10, 123456, 500, null, null, null]);
});

Deno.test("opérations : comptabilisées en euros, sans IBAN ni données inutiles", () => {
  const base = { status: "BOOK", booking_date: "2026-12-20", value_date: "2026-12-21", transaction_amount: { currency: "EUR", amount: "3.50" } };
  const r = reduire("operations", {
    continuation_key: "k",
    transactions: [
      { ...base, credit_debit_indicator: "DBIT", remittance_information: ["CB  BOULANGERIE"], creditor: { name: "BOULANGERIE DU PORT" }, debtor_account: { iban: "FR7630006000011234567890189" } },
      { ...base, credit_debit_indicator: "CRDT", debtor: { name: "SOCIETE" }, debtor_account: { iban: "FR7630006000011234567890189" }, creditor: { name: "MOI" } },
      { ...base, status: "PDNG", credit_debit_indicator: "DBIT" },
      { ...base, credit_debit_indicator: "DBIT", transaction_amount: { currency: "USD", amount: "1" } },
    ],
  });
  egal(r, {
    operations: [
      { date: "2026-12-20", montant: -350, libelle: "CB BOULANGERIE", detail: "BOULANGERIE DU PORT" },
      { date: "2026-12-20", montant: 350, libelle: "SOCIETE", virement: true },
    ],
    ignorees: 1,
    suite: "k",
  });
});

Deno.test("comptes : ni titulaire ni IBAN entier ; redirection vers Enable Banking seulement", () => {
  const r = JSON.stringify(reduire("ouvrir", {
    session_id: ID, access: { valid_until: "2027-06-01T00:00:00Z" },
    accounts: [{ uid: ID, identification_hash: "h", name: "M PRENOM NOM", product: "Compte chèques", currency: "EUR", account_id: { iban: "FR7630006000011234567890189" } }],
  }));
  if (/NOM"|FR76/.test(r) || !r.includes('"fin":"0189"')) throw new Error(r);
  egal(reduire("autoriser", { url: "https://auth.enablebanking.com/ais/start?sessionid=1" }), { url: "https://auth.enablebanking.com/ais/start?sessionid=1" });
  refuse(() => reduire("autoriser", { url: "https://enablebanking.com.pirate.test/" }));
});

Deno.test("erreurs, présence et débit", () => {
  egal(traduire(401, "EXPIRED_SESSION").code, "expire");
  egal(traduire(403, "ACCESS_DENIED").code, "acces");
  egal(enTetesPresence(new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1", "user-agent": "Safari" }))["Psu-Ip-Address"], "1.2.3.4");
  let n = 0;
  while (autorise("u", 0)) n++;
  egal(n, 120);
  egal(autorise("u", 60_001), true);
});
