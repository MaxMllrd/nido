import { hub } from '../auth';

/**
 * Nido Drive : l'écran parle directement à la tour (Nextcloud), sans passer par Supabase.
 * Nido donne un billet à usage unique, la tour l'échange contre une clé de 12 heures, gardée en mémoire seulement.
 * Côté tour : apps/portail/public/tour/drive/. Côté base : migration 20261225090000_drive.
 */
export type VueDrive = { installe: boolean; porte: boolean; compte: string | null; adresse: string | null; tour: string | null };
export type Element = {
  /** Chemin depuis la racine du Drive, sans barre à la fin : « /Photos/chat.jpg ». */
  chemin: string;
  nom: string;
  dossier: boolean;
  taille: number;
  modifie: string;
  mime: string;
  id: string;
  apercu: boolean;
  partage: boolean;
};
export type Jete = { cle: string; nom: string; origine: string; le: string; dossier: boolean };
export type Lien = { id: string; url: string; fin: string | null };
export type Place = { utilise: number; libre: number };

export class TourInjoignable extends Error {}
export class Refus extends Error {
  constructor(readonly statut: number) {
    super(
      statut === 507 ? 'Il n’y a plus de place sur le Drive.'
      : statut === 404 ? 'Ce fichier n’existe plus.'
      : statut === 412 || statut === 405 ? 'Un élément porte déjà ce nom.'
      : statut === 423 ? 'Ce fichier est en cours d’utilisation, réessaie dans un instant.'
      : statut === 403 ? 'La tour refuse cette action.'
      : `La tour a répondu par une erreur (${statut}).`,
    );
  }
}

async function rpc<T>(nom: string): Promise<T> {
  const { data, error } = await hub().rpc(nom);
  if (error) throw new Error(error.message);
  return data as T;
}
export const lireVue = () => rpc<VueDrive>('drive_vue');

/** Adresse qui ouvre une page du Drive complet, déjà connecté. */
export async function adresseEntree(adresse: string, suite: string): Promise<string> {
  const billet = await rpc<string>('drive_billet');
  return `https://${adresse}/index.php/apps/nido/entrer?${new URLSearchParams({ billet, suite })}`;
}

/** « /Photos/été #1.jpg » → « /Photos/%C3%A9t%C3%A9%20%231.jpg » */
export const coder = (chemin: string) => chemin.split('/').map(encodeURIComponent).join('/');
export const parent = (chemin: string) => chemin.slice(0, chemin.lastIndexOf('/'));
export const nomDe = (chemin: string) => chemin.slice(chemin.lastIndexOf('/') + 1);

/** Un nom qui n'écrase rien : « photo.jpg » → « photo (2).jpg ». */
export function nomLibre(nom: string, pris: Set<string>): string {
  const point = nom.lastIndexOf('.');
  const [base, ext] = point > 0 ? [nom.slice(0, point), nom.slice(point)] : [nom, ''];
  let essai = nom;
  for (let i = 2; pris.has(essai.toLowerCase()); i++) essai = `${base} (${i})${ext}`;
  return essai;
}

/** Vide si le nom convient, sinon ce qui ne va pas. */
export function nomRefuse(nom: string): string {
  if (!nom.trim()) return 'Donne un nom.';
  if (/[\\/:*?"<>|]/.test(nom)) return 'Un nom ne peut pas contenir \\ / : * ? " < > |';
  if (nom.startsWith('.') || /[. ]$/.test(nom)) return 'Un nom ne peut ni commencer ni finir par un point.';
  return nom.length > 200 ? 'Ce nom est trop long.' : '';
}

const MORCEAU = 20 * 1024 * 1024;
const DUREE_CLE = 11 * 3600_000;
const PROPS = `<d:prop><d:getlastmodified/><d:getcontentlength/><d:resourcetype/><d:getcontenttype/><oc:fileid/><oc:size/><nc:has-preview/><oc:share-types/></d:prop>`;
const ESPACES = 'xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns" xmlns:nc="http://nextcloud.org/ns"';
const xml = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
const texte = (e: Element_, nom: string) => e.getElementsByTagNameNS('*', nom)[0]?.textContent ?? '';
type Element_ = globalThis.Element;

export class Drive {
  private cle: Promise<{ compte: string; auth: string }> | null = null;
  private depuis = 0;

  constructor(readonly adresse: string) {}

  private entrer() {
    if (!this.cle || Date.now() - this.depuis > DUREE_CLE) {
      this.depuis = Date.now();
      this.cle = (async () => {
        const billet = await rpc<string>('drive_billet');
        const r = await this.joindre('/index.php/apps/nido/cle', { method: 'POST', body: new URLSearchParams({ billet }) });
        if (!r.ok) throw new Refus(r.status);
        const { compte, cle } = (await r.json()) as { compte: string; cle: string };
        return { compte, auth: `Basic ${btoa(`${compte}:${cle}`)}` };
      })();
      this.cle.catch(() => (this.cle = null));
    }
    return this.cle;
  }

  /** Sans réponse du tout : la tour est éteinte, ou l'appareil n'a pas de réseau. */
  private async joindre(chemin: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(`https://${this.adresse}${chemin}`, { credentials: 'omit', cache: 'no-store', ...init });
    } catch (e) {
      if ((e as Error).name === 'AbortError') throw e;
      throw new TourInjoignable('La tour ne répond pas.');
    }
  }

  private async appeler(methode: string, chemin: (compte: string) => string, init: RequestInit = {}, encore = true): Promise<Response> {
    const { compte, auth } = await this.entrer();
    const r = await this.joindre(chemin(encodeURIComponent(compte)), {
      ...init,
      method: methode,
      headers: { ...(init.headers as Record<string, string>), Authorization: auth },
    });
    if (r.status === 401 && encore) {
      this.cle = null;
      return this.appeler(methode, chemin, init, false);
    }
    if (!r.ok) throw new Refus(r.status);
    return r;
  }

  private fichier = (chemin: string) => (compte: string) => `/remote.php/dav/files/${compte}${coder(chemin)}`;
  private destination = async (chemin: string) => {
    const { compte } = await this.entrer();
    return `https://${this.adresse}${this.fichier(chemin)(encodeURIComponent(compte))}`;
  };

  private async lire(r: Response): Promise<Element[]> {
    const doc = new DOMParser().parseFromString(await r.text(), 'application/xml');
    return [...doc.getElementsByTagNameNS('DAV:', 'response')].map((e) => {
      const chemin = decodeURIComponent(new URL(texte(e, 'href'), 'https://x').pathname).replace(/^\/remote\.php\/dav\/files\/[^/]+/, '').replace(/\/$/, '');
      return {
        chemin,
        nom: nomDe(chemin),
        dossier: e.getElementsByTagNameNS('DAV:', 'collection').length > 0,
        taille: Number(texte(e, 'size') || texte(e, 'getcontentlength') || 0),
        modifie: texte(e, 'getlastmodified'),
        mime: texte(e, 'getcontenttype'),
        id: texte(e, 'fileid'),
        apercu: texte(e, 'has-preview') === 'true',
        partage: e.getElementsByTagNameNS('*', 'share-type').length > 0,
      };
    });
  }

  async lister(dossier: string): Promise<Element[]> {
    const r = await this.appeler('PROPFIND', this.fichier(dossier || '/'), {
      headers: { Depth: '1', 'Content-Type': 'application/xml' },
      body: `<?xml version="1.0"?><d:propfind ${ESPACES}>${PROPS}</d:propfind>`,
    });
    return ranger((await this.lire(r)).filter((e) => e.chemin !== dossier));
  }

  async chercher(mots: string): Promise<Element[]> {
    const { compte } = await this.entrer();
    const motif = xml(`%${mots.replace(/[\\%_]/g, '\\$&')}%`);
    const r = await this.appeler('SEARCH', () => '/remote.php/dav/', {
      headers: { 'Content-Type': 'text/xml' },
      body: `<?xml version="1.0"?><d:searchrequest ${ESPACES}><d:basicsearch><d:select>${PROPS}</d:select><d:from><d:scope><d:href>/files/${xml(compte)}</d:href><d:depth>infinity</d:depth></d:scope></d:from><d:where><d:like><d:prop><d:displayname/></d:prop><d:literal>${motif}</d:literal></d:like></d:where><d:limit><d:nresults>100</d:nresults></d:limit></d:basicsearch></d:searchrequest>`,
    });
    return ranger(await this.lire(r));
  }

  async place(): Promise<Place> {
    const r = await this.appeler('PROPFIND', this.fichier('/'), {
      headers: { Depth: '0', 'Content-Type': 'application/xml' },
      body: `<?xml version="1.0"?><d:propfind ${ESPACES}><d:prop><oc:size/><d:quota-available-bytes/></d:prop></d:propfind>`,
    });
    const doc = new DOMParser().parseFromString(await r.text(), 'application/xml').documentElement;
    return { utilise: Number(texte(doc, 'size')), libre: Number(texte(doc, 'quota-available-bytes')) };
  }

  creerDossier = (chemin: string) => this.appeler('MKCOL', this.fichier(chemin));
  effacer = (chemin: string) => this.appeler('DELETE', this.fichier(chemin));
  deplacer = async (de: string, vers: string) =>
    this.appeler('MOVE', this.fichier(de), { headers: { Destination: await this.destination(vers), Overwrite: 'F' } });

  /** Envoi en morceaux de 20 Mo au-delà : une coupure ne fait pas tout recommencer, et le relais de Tailscale suit. */
  async envoyer(f: File, chemin: string, progres: (part: number) => void, signal: AbortSignal) {
    const date = { 'X-OC-Mtime': String(Math.floor(f.lastModified / 1000)) };
    if (f.size <= MORCEAU) return this.poser(this.fichier(chemin), f, (o) => progres(o / (f.size || 1)), signal, { ...date, Overwrite: 'F' });
    const envoi = (compte: string) => `/remote.php/dav/uploads/${compte}/nido-${id}`;
    const id = crypto.randomUUID();
    const cible = { Destination: await this.destination(chemin) };
    await this.appeler('MKCOL', envoi, { headers: cible });
    try {
      for (let i = 0; i * MORCEAU < f.size; i++) {
        const debut = i * MORCEAU;
        const morceau = f.slice(debut, debut + MORCEAU);
        const ou = (compte: string) => `${envoi(compte)}/${String(i + 1).padStart(5, '0')}`;
        const deposer = () => this.poser(ou, morceau, (o) => progres((debut + o) / f.size), signal, cible);
        for (let reste = 3; ; reste--) {
          try {
            await deposer();
            break;
          } catch (e) {
            if (!(e instanceof TourInjoignable) || reste === 0) throw e;
            await new Promise((ok) => setTimeout(ok, 2000));
          }
        }
      }
      await this.appeler('MOVE', (compte) => `${envoi(compte)}/.file`, { headers: { ...cible, ...date, Overwrite: 'F' }, signal });
    } catch (e) {
      void this.appeler('DELETE', envoi).catch(() => {});
      throw e;
    }
  }

  /** XMLHttpRequest : fetch ne dit pas où en est un envoi. */
  private async poser(chemin: (compte: string) => string, corps: Blob, progres: (octets: number) => void, signal: AbortSignal, entetes: Record<string, string>) {
    const { compte, auth } = await this.entrer();
    await new Promise<void>((ok, ko) => {
      const x = new XMLHttpRequest();
      const arreter = () => x.abort();
      const fini = (f: () => void) => () => (signal.removeEventListener('abort', arreter), f());
      if (signal.aborted) return ko(new DOMException('Envoi arrêté', 'AbortError'));
      x.open('PUT', `https://${this.adresse}${chemin(encodeURIComponent(compte))}`);
      for (const [k, v] of Object.entries({ ...entetes, Authorization: auth })) x.setRequestHeader(k, v);
      x.upload.onprogress = (e) => progres(e.loaded);
      x.onload = fini(() => (x.status < 300 ? ok() : ko(new Refus(x.status))));
      x.onerror = fini(() => ko(new TourInjoignable('La connexion avec la tour a coupé.')));
      x.onabort = fini(() => ko(new DOMException('Envoi arrêté', 'AbortError')));
      signal.addEventListener('abort', arreter);
      x.send(corps);
    });
  }

  async apercu(id: string, taille: number, signal?: AbortSignal): Promise<Blob> {
    const r = await this.appeler('GET', () => `/index.php/core/preview?fileId=${id}&x=${taille}&y=${taille}&a=1`, { cache: 'default', signal });
    return r.blob();
  }

  private async ocs<T>(methode: string, chemin: string, corps?: Record<string, string>): Promise<T> {
    const r = await this.appeler(methode, () => `/ocs/v2.php/apps/${chemin}`, {
      headers: { 'OCS-APIRequest': 'true', Accept: 'application/json' },
      body: corps && new URLSearchParams(corps),
    });
    return ((await r.json()) as { ocs: { data: T } }).ocs.data;
  }

  /** Adresse directe du fichier, sans clé, valable quelques heures : pour lire une vidéo ou télécharger. */
  adresseDirecte = async (id: string) => (await this.ocs<{ url: string }>('POST', 'dav/api/v1/direct', { fileId: id })).url;

  async liens(chemin: string): Promise<Lien[]> {
    const tous = await this.ocs<{ id: string; url: string; share_type: number; expiration: string | null }[]>(
      'GET', `files_sharing/api/v1/shares?${new URLSearchParams({ path: chemin })}`);
    return tous.filter((l) => l.share_type === 3).map((l) => ({ id: l.id, url: l.url, fin: l.expiration }));
  }
  /** Lien en lecture seule. `jours` à 0 : sans date de fin. */
  partager = (chemin: string, jours: number) =>
    this.ocs('POST', 'files_sharing/api/v1/shares', {
      path: chemin, shareType: '3', permissions: '1',
      ...(jours > 0 && { expireDate: new Date(Date.now() + jours * 86400_000).toISOString().slice(0, 10) }),
    });
  arreterPartage = (id: string) => this.ocs('DELETE', `files_sharing/api/v1/shares/${encodeURIComponent(id)}`);

  async corbeille(): Promise<Jete[]> {
    const r = await this.appeler('PROPFIND', (c) => `/remote.php/dav/trashbin/${c}/trash`, {
      headers: { Depth: '1', 'Content-Type': 'application/xml' },
      body: `<?xml version="1.0"?><d:propfind ${ESPACES}><d:prop><d:resourcetype/><nc:trashbin-filename/><nc:trashbin-original-location/><nc:trashbin-deletion-time/></d:prop></d:propfind>`,
    });
    const doc = new DOMParser().parseFromString(await r.text(), 'application/xml');
    return [...doc.getElementsByTagNameNS('DAV:', 'response')]
      .slice(1)
      .map((e) => ({
        cle: decodeURIComponent(texte(e, 'href').replace(/\/$/, '').split('/').pop() ?? ''),
        nom: texte(e, 'trashbin-filename'),
        origine: texte(e, 'trashbin-original-location'),
        le: new Date(Number(texte(e, 'trashbin-deletion-time')) * 1000).toISOString(),
        dossier: e.getElementsByTagNameNS('DAV:', 'collection').length > 0,
      }))
      .sort((a, b) => b.le.localeCompare(a.le));
  }
  restaurer = async (cle: string) => {
    const { compte } = await this.entrer();
    const base = `/remote.php/dav/trashbin/${encodeURIComponent(compte)}`;
    return this.appeler('MOVE', () => `${base}/trash/${encodeURIComponent(cle)}`, {
      headers: { Destination: `https://${this.adresse}${base}/restore/${encodeURIComponent(cle)}` },
    });
  };
}

/** Dossiers d'abord, puis par nom, « 2 » avant « 10 ». */
export function ranger(l: Element[]): Element[] {
  return [...l].sort((a, b) => Number(b.dossier) - Number(a.dossier) || a.nom.localeCompare(b.nom, 'fr', { numeric: true, sensitivity: 'base' }));
}
