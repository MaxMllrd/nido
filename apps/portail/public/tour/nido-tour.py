#!/usr/bin/env python3
"""Nido Tour : relie le serveur maison à l'onglet « Serveur » de Nido.

- Aucun port ouvert : toutes les 15 secondes, ce programme APPELLE Nido, donne l'état de la tour et repart avec les ordres.
- Ses boutons ne font que les actions de la liste ACTIONS ci-dessous : les noms de service viennent d'une liste fixe,
  les conteneurs doivent déjà exister, et rien ne passe par un shell.
- L'invite de commande est à part (service nido-terminal, lancé seulement quand l'admin l'ouvre avec son code) : elle donne
  le compte ordinaire de la tour, jamais root. sudo y demande le mot de passe, comme en SSH.
- Il ne se met jamais à jour tout seul : relancer l'installateur pour changer de version.

Usage : nido-tour.py            boucle (lancée par systemd)
        nido-tour.py --etat     affiche ce qui serait envoyé à Nido
        nido-tour.py --arret    annonce l'arrêt (lancé par systemd)
        nido-tour.py --terminal ouvre l'invite de commande attendue par Nido (lancé par systemd)
"""
import base64
import fcntl
import glob
import http.client
import json
import os
import pty
import pwd
import queue
import select
import shutil
import signal
import struct
import subprocess
import sys
import termios
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

VERSION = '1.1'
CONFIG = os.environ.get('NIDO_TOUR_CONFIG', '/etc/nido-tour/config.json')
PERIODE = 15
UNITE_TERMINAL = '/etc/systemd/system/nido-terminal.service'  # l'effacer suffit à interdire l'invite de commande
SERVICES = ['ssh', 'docker', 'tailscaled', 'cron', 'systemd-timesyncd', 'nido-tour']
# nido-tour n'est pas redémarrable d'ici : il couperait sa propre réponse.
REDEMARRABLES = [s for s in SERVICES if s != 'nido-tour']


def lancer(*commande, delai=20):
    """Lance un programme (jamais un shell). Rend (réussi, sortie)."""
    try:
        r = subprocess.run(commande, capture_output=True, text=True, errors='replace', timeout=delai,
                           env={'PATH': '/usr/sbin:/usr/bin:/sbin:/bin', 'LC_ALL': 'C.UTF-8', 'DEBIAN_FRONTEND': 'noninteractive'})
        return r.returncode == 0, (r.stdout if r.returncode == 0 else r.stdout + r.stderr).strip()
    except (OSError, subprocess.TimeoutExpired) as e:
        return False, 'délai dépassé' if isinstance(e, subprocess.TimeoutExpired) else str(e)


def lire(chemin, defaut=''):
    try:
        with open(chemin, encoding='utf-8', errors='replace') as f:
            return f.read().strip()
    except OSError:
        return defaut


def sur(f, defaut=None):
    """Une mesure impossible ne doit pas empêcher d'envoyer les autres."""
    try:
        return f()
    except Exception as e:  # noqa: BLE001
        print(f'mesure impossible ({getattr(f, "__name__", "?")}) : {e}', file=sys.stderr)
        return defaut


# ---------- État de la tour ----------

class Mesures:
    def __init__(self):
        self.cpu_avant = None
        self.reseau_avant = None
        self.lent = {}
        self.lent_le = 0.0

    def cpu(self):
        v = [int(x) for x in lire('/proc/stat').splitlines()[0].split()[1:9]]
        total, repos = sum(v), v[3] + v[4]
        avant, self.cpu_avant = self.cpu_avant, (total, repos)
        dt = total - avant[0] if avant else 0
        pourcent = round(100 * (1 - (repos - avant[1]) / dt), 1) if dt > 0 else None
        modele = next((l.split(':', 1)[1].strip() for l in lire('/proc/cpuinfo').splitlines() if l.startswith('model name')), None)
        return {'pourcent': pourcent, 'coeurs': os.cpu_count(), 'charge': [round(x, 2) for x in os.getloadavg()], 'modele': modele}

    def reseau(self):
        maintenant, cartes = time.monotonic(), {}
        for ligne in lire('/proc/net/dev').splitlines()[2:]:
            nom, reste = ligne.split(':', 1)
            c = reste.split()
            if not nom.strip().startswith(('lo', 'veth', 'br-', 'docker')):
                cartes[nom.strip()] = (int(c[0]), int(c[8]))
        avant, self.reseau_avant = self.reseau_avant, (maintenant, cartes)
        adresses = {}
        ok, sortie = lancer('ip', '-j', '-4', 'addr')
        if ok and sortie:
            adresses = {i['ifname']: [a['local'] for a in i.get('addr_info', [])] for i in json.loads(sortie)}
        ondes = {l.split(':')[0].strip(): int(float(l.split()[3])) for l in lire('/proc/net/wireless').splitlines()[2:]}
        res = []
        for nom, (recu, envoye) in cartes.items():
            if not adresses.get(nom):
                continue
            debit = [None, None]
            if avant and nom in avant[1]:
                dt = max(0.1, maintenant - avant[0])
                debit = [max(0, round((recu - avant[1][nom][0]) / dt)), max(0, round((envoye - avant[1][nom][1]) / dt))]
            res.append({'nom': nom, 'adresses': adresses[nom], 'recu': recu, 'envoye': envoye, 'debit_recu': debit[0],
                        'debit_envoye': debit[1], 'signal': ondes.get(nom)})
        return res

    def tout(self):
        # Ce qui change peu est relu toutes les 30 minutes, ou après une mise à jour (lent_le = 0).
        if time.monotonic() - self.lent_le > 1800 or not self.lent:
            self.lent = {'systeme': sur(systeme, {}), 'mises_a_jour': sur(mises_a_jour), 'sante_disques': sur(sante_disques, [])}
            self.lent_le = time.monotonic()
        return {'version': VERSION, 'cpu': sur(self.cpu, {}), 'memoire': sur(memoire, {}), 'temperature': sur(temperature),
                'disques': sur(disques, []), 'reseau': sur(self.reseau, []), 'services': sur(services, []),
                'pannes': sur(pannes, []), 'conteneurs': sur(conteneurs), 'gourmands': sur(gourmands, []),
                'sessions': sur(sessions, []), 'terminal': os.path.exists(UNITE_TERMINAL), **self.lent}


def memoire():
    m = {l.split(':')[0]: int(l.split()[1]) * 1024 for l in lire('/proc/meminfo').splitlines() if len(l.split()) > 1}
    total, libre = m['MemTotal'], m.get('MemAvailable', m['MemFree'])
    return {'total': total, 'utilise': total - libre, 'pourcent': round(100 * (total - libre) / total, 1),
            'echange_total': m.get('SwapTotal', 0), 'echange_utilise': m.get('SwapTotal', 0) - m.get('SwapFree', 0)}


def temperature():
    """La plus chaude des sondes du processeur."""
    t = [int(lire(f, '0')) / 1000 for h in glob.glob('/sys/class/hwmon/hwmon*') if lire(h + '/name') in ('coretemp', 'k10temp')
         for f in glob.glob(h + '/temp*_input')]
    return round(max(t), 1) if t else None


def disques():
    vus, res = set(), []
    for ligne in lire('/proc/mounts').splitlines():
        source, point, genre = ligne.split()[:3]
        if not source.startswith('/dev/') or source in vus or genre in ('squashfs', 'iso9660'):
            continue
        vus.add(source)
        s = os.statvfs(point)
        total, libre = s.f_blocks * s.f_frsize, s.f_bavail * s.f_frsize
        utilise = (s.f_blocks - s.f_bfree) * s.f_frsize
        if total:
            res.append({'point': point, 'total': total, 'utilise': utilise, 'libre': libre, 'pourcent': round(100 * utilise / max(1, utilise + libre), 1)})
    return res


def services():
    res = []
    for nom in SERVICES:
        ok, sortie = lancer('systemctl', 'show', nom, '--property=LoadState,ActiveState,ActiveEnterTimestampMonotonic')
        p = dict(l.split('=', 1) for l in sortie.splitlines() if '=' in l)
        if ok and p.get('LoadState') == 'loaded':
            res.append({'nom': nom, 'actif': p.get('ActiveState') == 'active', 'etat': p.get('ActiveState'), 'redemarrable': nom in REDEMARRABLES})
    return res


def pannes():
    ok, sortie = lancer('systemctl', 'list-units', '--failed', '--plain', '--no-legend', '--no-pager')
    return [l.split()[0] for l in sortie.splitlines() if l.split()][:20] if ok else []


def conteneurs():
    if not shutil.which('docker'):
        return None
    ok, sortie = lancer('docker', 'ps', '-a', '--format', '{{json .}}')
    if not ok:
        return None
    return [{'nom': c['Names'], 'image': c['Image'], 'etat': c['State'], 'detail': c['Status']}
            for c in (json.loads(l) for l in sortie.splitlines())][:50]


def gourmands():
    # Nom du programme seulement : ses arguments peuvent contenir un secret.
    ok, sortie = lancer('ps', '-eo', 'rss=,comm=', '--sort=-rss')
    return [{'nom': l.split(None, 1)[1], 'memoire': int(l.split()[0]) * 1024} for l in sortie.splitlines()[:6]] if ok else []


def sessions():
    ok, sortie = lancer('loginctl', 'list-sessions', '--no-legend', '--no-pager')
    return sorted({l.split()[2] for l in sortie.splitlines() if len(l.split()) > 2}) if ok else []


def compte_principal():
    return next((u.pw_name for u in pwd.getpwall() if u.pw_uid == 1000), None)


def systeme():
    d = dict(l.split('=', 1) for l in lire('/etc/os-release').splitlines() if '=' in l)
    return {'nom': os.uname().nodename, 'compte': compte_principal(), 'version': d.get('PRETTY_NAME', '').strip('"'), 'noyau': os.uname().release}


def mises_a_jour():
    ok, sortie = lancer('apt-get', '-s', '-o', 'Debug::NoLocking=1', 'upgrade', delai=60)
    if not ok:
        return None
    paquets = [l.split() for l in sortie.splitlines() if l.startswith('Inst ')]
    return {'nombre': len(paquets), 'securite': sum('security' in ' '.join(p) for p in paquets), 'paquets': [p[1] for p in paquets][:60],
            'redemarrage': os.path.exists('/run/reboot-required')}


def sante_disques():
    ok, sortie = lancer('lsblk', '-J', '-d', '-b', '-o', 'NAME,MODEL,SIZE,TYPE,ROTA')
    res = []
    for d in json.loads(sortie)['blockdevices'] if ok else []:
        if d['type'] != 'disk' or d['name'].startswith(('loop', 'zram', 'ram')):
            continue
        sante = {}
        if shutil.which('smartctl'):
            _, s = lancer('smartctl', '-H', '-A', '-j', '/dev/' + d['name'])
            sante = sur(lambda s=s: json.loads(s), {}) or {}
        secteurs = next((a['raw']['value'] for a in sante.get('ata_smart_attributes', {}).get('table', []) if a['id'] == 5), None)
        res.append({'nom': d['name'], 'modele': (d['model'] or '').strip(), 'taille': d['size'], 'ok': sante.get('smart_status', {}).get('passed'),
                    'heures': sante.get('power_on_time', {}).get('hours'), 'temperature': sante.get('temperature', {}).get('current'), 'secteurs': secteurs})
    return res


# ---------- Actions : la liste fermée ----------

def conteneur(verbe):
    def faire(cible):
        if cible not in [c['nom'] for c in conteneurs() or []]:
            return False, 'conteneur inconnu'
        return lancer('docker', verbe, '--', cible, delai=90)
    return faire


def service_redemarrer(cible):
    return lancer('systemctl', 'restart', cible, delai=60) if cible in REDEMARRABLES else (False, 'service hors de la liste')


def journaux(cible):
    if cible == 'systeme':
        ok, texte = lancer('journalctl', '-b', '-p', 'warning', '-n', '200', '--no-pager', '-o', 'short-iso')
    elif cible in SERVICES:
        ok, texte = lancer('journalctl', '-u', cible, '-n', '200', '--no-pager', '-o', 'short-iso')
    elif cible in [c['nom'] for c in conteneurs() or []]:
        ok, texte = lancer('docker', 'logs', '--tail', '200', '--', cible)
    else:
        return False, 'journal inconnu'
    return ok, texte[-50000:] or '(vide)'


def a_part(*commande, delai):
    """apt tourne dans sa propre unité systemd : relancer nido-tour au milieu ne casse pas une mise à jour."""
    return lancer('systemd-run', '--wait', '--collect', '--pipe', '--quiet', '--setenv=DEBIAN_FRONTEND=noninteractive', *commande, delai=delai)


def maj_verifier(_):
    ok, texte = a_part('apt-get', '-q', 'update', delai=300)
    return ok, 'Liste des mises à jour relue.' if ok else texte[-2000:]


def maj_installer(_):
    ok, texte = a_part('apt-get', '-q', 'update', delai=300)
    if ok:
        # Garde les réglages existants quand un paquet propose les siens.
        ok, texte = a_part('apt-get', '-q', '-y', '-o', 'Dpkg::Options::=--force-confdef', '-o', 'Dpkg::Options::=--force-confold', 'upgrade', delai=3600)
    return ok, 'Mises à jour installées.' if ok else texte[-2000:]


def nettoyer(_):
    avant = shutil.disk_usage('/').free
    ok, texte = a_part('apt-get', '-q', 'clean', delai=120)
    ok2, texte2 = lancer('journalctl', '--vacuum-time=30d', delai=120)
    gagne = max(0, shutil.disk_usage('/').free - avant) // 1_000_000
    return ok and ok2, f'{gagne} Mo libérés (paquets téléchargés et journaux de plus de 30 jours).' if ok and ok2 else (texte + texte2)[-2000:]


ACTIONS = {
    'service_redemarrer': service_redemarrer, 'journaux': journaux, 'maj_verifier': maj_verifier, 'maj_installer': maj_installer, 'nettoyer': nettoyer,
    'conteneur_demarrer': conteneur('start'), 'conteneur_arreter': conteneur('stop'), 'conteneur_redemarrer': conteneur('restart'),
}
ALIMENTATION = {'eteindre': 'poweroff', 'redemarrer': 'reboot'}


# ---------- Échanges avec Nido ----------

class JetonRefuse(Exception):
    pass


def appeler(config, fonction, delai=20, **corps):
    req = urllib.request.Request(f"{config['url']}/rest/v1/rpc/{fonction}", data=json.dumps(corps).encode(),
                                 headers={'apikey': config['cle'], 'content-type': 'application/json', 'user-agent': 'nido-tour/' + VERSION})
    try:
        with urllib.request.urlopen(req, timeout=delai) as r:
            return json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e:
        texte = e.read(500).decode(errors='replace')
        if 'tour inconnue' in texte:
            raise JetonRefuse from e
        raise OSError(f'{e.code} {texte}') from e


def notifier(canal, titre, texte, priorite='high'):
    """Notification sur les téléphones abonnés (service gratuit ntfy.sh). Le nom du canal est secret."""
    req = urllib.request.Request('https://ntfy.sh/' + canal, data=texte.encode(),
                                 headers={'Title': titre, 'Priority': priorite, 'Tags': 'warning'})
    with urllib.request.urlopen(req, timeout=15):
        pass


def alerter(alerte):
    notifier(alerte['canal'], 'Nido : la tour est allumee', alerte['texte'])
    return alerte['id']


class Tour:
    def __init__(self, config):
        self.config, self.mesures = config, Mesures()
        self.boot = lire('/proc/sys/kernel/random/boot_id')
        demarre = time.time() - float(lire('/proc/uptime', '0').split()[0])
        self.demarre_le = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(demarre))
        self.resultats, self.alerte_envoyee = [], None
        self.file, self.occupe = queue.Queue(), None
        threading.Thread(target=self.ouvrier, daemon=True).start()

    def ouvrier(self):
        """Les actions passent une par une, à côté du battement : la tour reste « allumée » pendant une mise à jour."""
        while True:
            o = self.file.get()
            self.occupe = o['action']
            try:
                ok, texte = ACTIONS[o['action']](o.get('cible'))
            except Exception as e:  # noqa: BLE001
                ok, texte = False, str(e)
            if o['action'].startswith('maj_'):
                self.mesures.lent_le = 0
            self.occupe = None
            self.resultats.append({'id': o['id'], 'ok': ok, 'texte': texte})

    def alimentation(self, o):
        if self.occupe == 'maj_installer':
            self.resultats.append({'id': o['id'], 'ok': False, 'texte': 'Une mise à jour est en cours : réessaie quand elle est finie.'})
            return
        ok, texte = lancer('systemctl', ALIMENTATION[o['action']])
        if not ok:
            self.resultats.append({'id': o['id'], 'ok': False, 'texte': texte[-500:]})

    def battre(self):
        envoyes, alerte = list(self.resultats), self.alerte_envoyee
        r = appeler(self.config, 'serveur_battement', p_jeton=self.config['jeton'], p_boot=self.boot, p_demarre_le=self.demarre_le,
                    p_etat={**self.mesures.tout(), 'occupe': self.occupe}, p_resultats=envoyes, p_alerte_envoyee=alerte)
        for x in envoyes:  # l'autre fil peut en avoir ajouté entre-temps
            self.resultats.remove(x)
        if r.get('alerte') and r['alerte']['id'] != alerte:
            self.alerte_envoyee = sur(lambda: alerter(r['alerte']))
        for o in r['ordres']:
            print(f"ordre {o['id']} : {o['action']} {o.get('cible') or ''}", flush=True)
            if o['action'] in ALIMENTATION:
                self.alimentation(o)
            elif o['action'] in ACTIONS:
                self.file.put(o)
            else:
                self.resultats.append({'id': o['id'], 'ok': False, 'texte': 'action inconnue de cette version : relance l\'installateur'})

    def terminal(self):
        """Un terminal est-il attendu ? Il tourne dans son propre service : celui-ci est bridé, il ne pourrait rien y faire."""
        if os.path.exists(UNITE_TERMINAL) and appeler(self.config, 'serveur_terminal_attendu', p_jeton=self.config['jeton']):
            print('ouverture de l\'invite de commande', flush=True)
            lancer('systemctl', 'start', '--no-block', 'nido-terminal.service')

    def boucle(self):
        while True:
            debut = time.monotonic()
            try:
                self.battre()
            except JetonRefuse:
                print('Nido ne reconnaît plus cette tour : relance l\'installateur avec un nouveau code.', file=sys.stderr, flush=True)
                time.sleep(600)
            except Exception as e:  # noqa: BLE001
                print(f'Nido injoignable : {e}', file=sys.stderr, flush=True)
            # Un résultat prêt part vite, sinon on attend le prochain tour.
            vu = debut
            while time.monotonic() - debut < (4 if self.resultats else PERIODE):
                time.sleep(1)
                if time.monotonic() - vu >= 4:
                    vu = time.monotonic()
                    try:
                        self.terminal()
                    except Exception as e:  # noqa: BLE001
                        print(f'terminal : {e}', file=sys.stderr, flush=True)


# ---------- Invite de commande ----------

class Ligne:
    """Une connexion gardée ouverte : chaque frappe ferait sinon une nouvelle poignée de main TLS."""

    def __init__(self, config):
        self.config, self.url, self.http = config, urllib.parse.urlsplit(config['url']), None

    def appeler(self, fonction, **corps):
        """Insiste une minute si Internet tombe. Les envois sont numérotés : en répéter un ne le compte pas deux fois."""
        fin = time.monotonic() + 60
        while True:
            try:
                if not self.http:
                    genre = http.client.HTTPSConnection if self.url.scheme == 'https' else http.client.HTTPConnection
                    self.http = genre(self.url.netloc, timeout=15)
                self.http.request('POST', f'/rest/v1/rpc/{fonction}', json.dumps({'p_jeton': self.config['jeton'], **corps}).encode(),
                                  {'apikey': self.config['cle'], 'content-type': 'application/json', 'user-agent': 'nido-tour/' + VERSION})
                r = self.http.getresponse()
                texte = r.read()
                if r.status < 300:
                    return json.loads(texte or b'null')
                if b'tour inconnue' in texte:
                    raise JetonRefuse
                raise OSError(f'{r.status} {texte[:300]!r}')
            except (OSError, http.client.HTTPException, ValueError) as e:
                if self.http:
                    self.http.close()
                self.http = None
                if time.monotonic() > fin:
                    raise
                print(f'terminal, nouvel essai : {e}', file=sys.stderr, flush=True)
                time.sleep(1)


def regler_taille(fd, lignes, colonnes):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', lignes, colonnes, 0, 0))


def terminal(config):
    """Un vrai terminal (pty) avec le compte ordinaire, relié à Nido. Rend la main quand il est fermé d'un côté ou de l'autre."""
    ecrit = Ligne(config)
    s = ecrit.appeler('serveur_terminal_prendre')
    if not s:
        return
    compte = compte_principal()
    if not compte:
        ecrit.appeler('serveur_terminal_tour_ecrire', p_terminal=s['id'], p_n=1, p_donnees='', p_fin='Aucun compte ordinaire sur la tour.')
        return
    pid, fd = pty.fork()
    if pid == 0:
        os.environ.update(TERM='xterm-256color', LANG=os.environ.get('LANG', 'C.UTF-8'))
        for k in ('NOTIFY_SOCKET', 'INVOCATION_ID', 'JOURNAL_STREAM'):
            os.environ.pop(k, None)
        # Python et systemd ignorent certains signaux, et le shell en hériterait : Ctrl+C ou « | head » n'arrêteraient rien.
        for k in (signal.SIGINT, signal.SIGQUIT, signal.SIGPIPE, signal.SIGHUP, signal.SIGTSTP):
            signal.signal(k, signal.SIG_DFL)
        os.execvp('su', ['su', '-l', compte])
    regler_taille(fd, s['lignes'], s['colonnes'])
    threading.Thread(target=lambda: sur(lambda: notifier(s['canal'], 'Nido : invite de commande ouverte',
                                                         'Quelqu\'un vient d\'ouvrir l\'invite de commande de la tour depuis Nido. Si ce n\'est pas toi, éteins la tour et change ton mot de passe Nido.',
                                                         'default')), daemon=True).start()
    fini = threading.Event()

    def frappes():
        lit, recu, taille = Ligne(config), 0, (s['lignes'], s['colonnes'])
        try:
            while not fini.is_set():
                r = lit.appeler('serveur_terminal_tour_lire', p_terminal=s['id'], p_recu=recu)
                if r['ferme']:
                    break
                if (r['lignes'], r['colonnes']) != taille:
                    taille = (r['lignes'], r['colonnes'])
                    regler_taille(fd, *taille)
                for e in r['entree']:
                    recu, octets = e['n'], base64.b64decode(e['d'])
                    while octets:
                        # Ctrl+C part seul : bash mélange ce qui suit à la ligne annulée si tout arrive d'un coup.
                        fin = octets.find(b'\x03') + 1 or len(octets)
                        octets = octets[os.write(fd, octets[:fin]):]
                        if octets:
                            time.sleep(0.06)
        except Exception as e:  # noqa: BLE001
            print(f'terminal, lecture : {e}', file=sys.stderr, flush=True)
        fini.set()

    threading.Thread(target=frappes, daemon=True).start()
    n = 0
    try:
        while not fini.is_set():
            if not select.select([fd], [], [], 0.3)[0]:
                continue
            octets = b''
            try:
                octets = os.read(fd, 48000)
                # Un long texte arrive par petits bouts : on les regroupe avant d'envoyer.
                while octets and len(octets) < 44000 and select.select([fd], [], [], 0.01)[0]:
                    octets += os.read(fd, 4096)
            except OSError:  # plus personne au bout : « exit »
                if not octets:
                    break
            if not octets:
                break
            n += 1
            while not ecrit.appeler('serveur_terminal_tour_ecrire', p_terminal=s['id'], p_n=n, p_donnees=base64.b64encode(octets).decode()):
                if fini.wait(0.2):
                    break
    finally:
        # Comme une fenêtre qu'on ferme : ce qui tourne au premier plan s'arrête avec elle.
        sur(lambda: ecrit.appeler('serveur_terminal_tour_ecrire', p_terminal=s['id'], p_n=n + 1, p_donnees='', p_fin='Terminal fermé.'))
        os.close(fd)
        for coup in (signal.SIGHUP, signal.SIGKILL):
            for _ in range(20):
                if os.waitpid(pid, os.WNOHANG)[0]:
                    return
                if _ == 0:
                    os.kill(pid, coup)
                time.sleep(0.1)


def annoncer_arret(config):
    """Appelé quand systemd arrête le service : on n'annonce que si c'est toute la tour qui s'arrête."""
    _, etat = lancer('systemctl', 'is-system-running')
    if 'stopping' not in etat:
        return
    _, taches = lancer('systemctl', 'list-jobs', '--no-legend', '--plain')
    appeler(config, 'serveur_arret', delai=8, p_jeton=config['jeton'], p_raison='redemarrage' if 'reboot.target' in taches else 'arret')


if __name__ == '__main__':
    if '--etat' in sys.argv:
        m = Mesures()
        m.tout()
        time.sleep(1)
        print(json.dumps(m.tout(), ensure_ascii=False, indent=2))
        sys.exit()
    with open(CONFIG, encoding='utf-8') as fichier:
        reglages = json.load(fichier)
    if '--arret' in sys.argv:
        sur(lambda: annoncer_arret(reglages))
    elif '--terminal' in sys.argv:
        terminal(reglages)
    else:
        Tour(reglages).boucle()
