// Logique de la fonction « porte » : clés d'appareil (WebAuthn : Face ID, Touch ID, Windows Hello).
// Séparée de index.ts pour être testée sans base (un « magasin » en mémoire suffit).
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "npm:@simplewebauthn/server@14.2.1";
import type { AuthenticationResponseJSON, AuthenticatorTransport, RegistrationResponseJSON } from "npm:@simplewebauthn/server@14.2.1";

export type Appareil = {
  id: string;
  user_id: string;
  nom: string;
  credential_id: string;
  cle_publique: string;
  compteur: number;
  transports: string[];
  etat: "en_attente" | "approuve";
};

/** Accès à la base, fourni par index.ts (service_role) ou par les tests (mémoire). */
export interface Magasin {
  poserDefi(userId: string, defi: string, but: "inscrire" | "ouvrir"): Promise<void>;
  /** Rend le défi (et l'efface) s'il a moins de 5 minutes et le bon but. */
  prendreDefi(userId: string, but: "inscrire" | "ouvrir"): Promise<string | null>;
  appareils(userId: string): Promise<Appareil[]>;
  ajouterAppareil(a: Omit<Appareil, "id" | "etat">): Promise<string>;
  majCompteur(id: string, compteur: number): Promise<void>;
  delai(userId: string): Promise<number>;
  /** Ouvre la porte pour cette session (refuse si la session est à quelqu'un d'autre). */
  ouvrirPorte(sessionId: string, userId: string, appareilId: string, minutes: number): Promise<string | null>;
}

export type Config = { rpID: string; origines: string[]; rpName: string };
export type Contexte = { userId: string; sessionId: string };
export type Reponse = { status: number; corps: Record<string, unknown> };

const ok = (corps: Record<string, unknown>): Reponse => ({ status: 200, corps });
const non = (status: number, message: string): Reponse => ({ status, corps: { erreur: message } });

const enOctets = (b64url: string) => {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};
const enB64url = (o: Uint8Array) => btoa(String.fromCharCode(...o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const uuidEnOctets = (u: string) => Uint8Array.from((u.replace(/-/g, "").match(/../g) ?? []).map((h) => parseInt(h, 16)));

export function nomPropre(n: unknown): string | null {
  if (typeof n !== "string") return null;
  const t = n.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60);
  return t || null;
}

/** Lit sub et session_id dans le jeton (déjà vérifié par la passerelle, verify_jwt = true). */
export function contexteDuJeton(auth: string | null): Contexte | null {
  const m = /^bearer\s+([\w-]+)\.([\w-]+)\.([\w-]+)$/i.exec(auth ?? "");
  if (!m) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(enOctets(m[2]))) as { sub?: string; session_id?: string; role?: string };
    const uuid = /^[0-9a-f-]{36}$/i;
    if (p.role !== "authenticated" || !uuid.test(p.sub ?? "") || !uuid.test(p.session_id ?? "")) return null;
    return { userId: p.sub!, sessionId: p.session_id! };
  } catch {
    return null;
  }
}

export async function traiter(action: string, corps: Record<string, unknown>, ctx: Contexte, m: Magasin, cfg: Config): Promise<Reponse> {
  switch (action) {
    case "options-inscription": {
      const existants = await m.appareils(ctx.userId);
      if (existants.length >= 10) return non(400, "Dix appareils au plus : retires-en un dans Réglages.");
      const options = await generateRegistrationOptions({
        rpName: cfg.rpName,
        rpID: cfg.rpID,
        userName: "Nido",
        userDisplayName: "Nido",
        userID: uuidEnOctets(ctx.userId),
        attestationType: "none",
        excludeCredentials: existants.map((a) => ({ id: a.credential_id, transports: a.transports as AuthenticatorTransport[] })),
        authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
        supportedAlgorithmIDs: [-7, -257],
      });
      await m.poserDefi(ctx.userId, options.challenge, "inscrire");
      return ok({ options });
    }
    case "inscrire": {
      const nom = nomPropre(corps.nom) ?? "Appareil";
      const defi = await m.prendreDefi(ctx.userId, "inscrire");
      if (!defi) return non(400, "Demande expirée, recommence.");
      let v;
      try {
        v = await verifyRegistrationResponse({
          response: corps.reponse as RegistrationResponseJSON,
          expectedChallenge: defi,
          expectedOrigin: cfg.origines,
          expectedRPID: cfg.rpID,
          requireUserVerification: true,
        });
      } catch {
        return non(400, "Clé de l'appareil refusée.");
      }
      if (!v.verified || !v.registrationInfo) return non(400, "Clé de l'appareil refusée.");
      const c = v.registrationInfo.credential;
      const id = await m.ajouterAppareil({
        user_id: ctx.userId,
        nom,
        credential_id: c.id,
        cle_publique: enB64url(c.publicKey),
        compteur: c.counter,
        transports: (c.transports ?? []).slice(0, 6),
      });
      return ok({ appareil: { id, nom, credential_id: c.id, etat: "en_attente" } });
    }
    case "options-ouverture": {
      const approuves = (await m.appareils(ctx.userId)).filter((a) => a.etat === "approuve");
      if (!approuves.length) return non(409, "Aucun appareil approuvé pour ce compte.");
      const options = await generateAuthenticationOptions({
        rpID: cfg.rpID,
        userVerification: "required",
        allowCredentials: approuves.map((a) => ({ id: a.credential_id, transports: a.transports as AuthenticatorTransport[] })),
      });
      await m.poserDefi(ctx.userId, options.challenge, "ouvrir");
      return ok({ options });
    }
    case "ouvrir": {
      const reponse = corps.reponse as AuthenticationResponseJSON | undefined;
      const defi = await m.prendreDefi(ctx.userId, "ouvrir");
      if (!defi) return non(400, "Demande expirée, recommence.");
      const appareil = (await m.appareils(ctx.userId)).find((a) => a.credential_id === reponse?.id);
      if (!appareil) return non(403, "Cet appareil n'est pas enregistré sur ce compte.");
      if (appareil.etat !== "approuve") return non(403, "Cet appareil attend encore d'être approuvé.");
      let v;
      try {
        v = await verifyAuthenticationResponse({
          response: reponse!,
          expectedChallenge: defi,
          expectedOrigin: cfg.origines,
          expectedRPID: cfg.rpID,
          requireUserVerification: true,
          credential: {
            id: appareil.credential_id,
            publicKey: enOctets(appareil.cle_publique),
            counter: appareil.compteur,
            transports: appareil.transports as AuthenticatorTransport[],
          },
        });
      } catch {
        return non(403, "Clé de l'appareil refusée.");
      }
      if (!v.verified) return non(403, "Clé de l'appareil refusée.");
      await m.majCompteur(appareil.id, v.authenticationInfo.newCounter);
      const jusqua = await m.ouvrirPorte(ctx.sessionId, ctx.userId, appareil.id, await m.delai(ctx.userId));
      if (!jusqua) return non(409, "Session expirée, reconnecte-toi.");
      return ok({ ouverte: true, jusqua, appareil: appareil.id });
    }
    default:
      return non(404, "Action inconnue.");
  }
}
