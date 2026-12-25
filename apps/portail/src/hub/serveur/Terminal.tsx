import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as Xterm } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { avecCtrl, deBase64, ecrireTerminal, fermerTerminal, lireTerminal, ouvrirTerminal } from './donnees';

/**
 * Invite de commande de la tour. Les frappes et les réponses passent par la base (la tour n'ouvre aucun port) :
 * une lecture attend en permanence la suite, et les frappes partent une par une, regroupées si elles vont plus vite.
 */
type Etat = 'attente' | 'ouvert' | 'fini';
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Refus de la base (à ne pas réessayer), par opposition à une coupure d'Internet. */
const refuse = (e: unknown) => /réservé|inconnu|fermé|permission|JWT/i.test((e as Error).message);

export default function Terminal({ fermer }: { fermer: () => void }) {
  const cadre = useRef<HTMLDivElement>(null);
  const ecran = useRef<HTMLDivElement>(null);
  const envoyer = useRef<(t: string) => void>(() => {});
  const quitter = useRef<() => void>(() => {});
  const xterm = useRef<Xterm | null>(null);
  const [etat, setEtat] = useState<Etat>('attente');
  const [message, setMessage] = useState('La tour ouvre l’invite de commande, quelques secondes…');
  const [note, setNote] = useState('');
  const [ctrl, setCtrl] = useState(false);
  const ctrlRef = useRef(false);
  const basculerCtrl = (v: boolean) => {
    ctrlRef.current = v;
    setCtrl(v);
  };

  useEffect(() => {
    const t = new Xterm({
      fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
      fontSize: window.innerWidth < 720 ? 12 : 14,
      cursorBlink: true,
      scrollback: 5000,
      theme: { background: '#0d0e14', foreground: '#e6e6ee', cursor: '#f59e0b', selectionBackground: '#3b4261' },
    });
    const fit = new FitAddon();
    t.loadAddon(fit);
    t.open(ecran.current!);
    xterm.current = t;

    let vivant = true;
    let id: string | null = null;
    let n = 0;
    let attente = '';
    let envoi = false;
    let taille = '';
    const finir = (m: string) => {
      if (!vivant) return;
      vivant = false;
      t.options.cursorBlink = false;
      setEtat('fini');
      setMessage(m);
    };

    const vider = async () => {
      if (envoi || !id) return;
      envoi = true;
      while (vivant && (attente || taille !== `${t.rows}x${t.cols}`)) {
        // Par morceaux : un gros collage dépasserait la limite de la base.
        const morceau = attente.slice(0, 8000);
        attente = attente.slice(morceau.length);
        const [l, c] = [t.rows, t.cols];
        if (morceau) n += 1;
        for (let essai = 0; vivant; essai++) {
          try {
            await ecrireTerminal(id, n, morceau, l, c);
            break;
          } catch (e) {
            if (refuse(e) || essai > 30) return finir((e as Error).message);
            await pause(1000);
          }
        }
        taille = `${l}x${c}`;
      }
      envoi = false;
    };
    envoyer.current = (texte) => {
      if (!vivant) return;
      if (ctrlRef.current) {
        texte = avecCtrl(texte);
        basculerCtrl(false);
      }
      attente += texte;
      void vider();
    };
    quitter.current = () => {
      if (id && vivant) void fermerTerminal(id).catch(() => {});
      vivant = false;
    };

    const lire = async () => {
      let recu = 0;
      for (let echecs = 0; vivant; ) {
        try {
          const r = await lireTerminal(id!, recu);
          if (!vivant) return;
          echecs = 0;
          for (const s of r.sortie) {
            recu = s.n;
            t.write(deBase64(s.d));
          }
          if (r.statut !== 'demande') setEtat('ouvert');
          if (r.statut === 'ferme' && !r.sortie.length) return finir(r.raison ?? 'Terminal fermé.');
        } catch (e) {
          if (refuse(e) || ++echecs > 60) return finir((e as Error).message);
          await pause(1000);
        }
      }
    };

    const ajuster = () => {
      // Sur téléphone, le clavier recouvre la page : on ne garde que la partie visible.
      const v = window.visualViewport;
      if (cadre.current && v) {
        cadre.current.style.height = `${v.height}px`;
        cadre.current.style.top = `${v.offsetTop}px`;
      }
      fit.fit();
      void vider();
    };
    t.onData((d) => envoyer.current(d));
    t.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown' || !(e.ctrlKey || e.metaKey) || e.altKey) return true;
      const k = e.key.toLowerCase();
      if (k === 'c' && t.hasSelection()) {
        void navigator.clipboard.writeText(t.getSelection());
        t.clearSelection();
        e.preventDefault();
        return false;
      }
      return k !== 'v'; // le navigateur colle, xterm reçoit le texte
    });
    const observe = new ResizeObserver(ajuster);
    observe.observe(ecran.current!);
    window.visualViewport?.addEventListener('resize', ajuster);
    window.visualViewport?.addEventListener('scroll', ajuster);
    ajuster();
    t.focus();

    // Décalé d'un tour : en développement React monte deux fois, et un code n'ouvre qu'un seul terminal.
    const depart = setTimeout(async () => {
      try {
        const neuf = await ouvrirTerminal(t.rows, t.cols);
        id = neuf;
        if (!vivant) return void fermerTerminal(neuf).catch(() => {});
        taille = '';
        void vider();
        await lire();
      } catch (e) {
        finir((e as Error).message);
      }
    });

    const defilement = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(depart);
      quitter.current();
      observe.disconnect();
      window.visualViewport?.removeEventListener('resize', ajuster);
      window.visualViewport?.removeEventListener('scroll', ajuster);
      document.body.style.overflow = defilement;
      t.dispose();
    };
  }, []);

  const fleche = (lettre: string) => () => envoyer.current(`\x1b${xterm.current?.modes.applicationCursorKeysMode ? 'O' : '['}${lettre}`);
  const copier = () => {
    const t = xterm.current;
    if (!t) return;
    const b = t.buffer.active;
    const visible = Array.from({ length: t.rows }, (_, i) => b.getLine(b.viewportY + i)?.translateToString(true) ?? '').join('\n').trimEnd();
    void navigator.clipboard.writeText(t.getSelection() || visible).then(
      () => {
        setNote(t.hasSelection() ? 'Sélection copiée' : 'Écran copié');
        setTimeout(() => setNote(''), 2000);
      },
      () => {},
    );
  };
  const coller = () => void navigator.clipboard.readText().then((x) => xterm.current?.paste(x), () => {});
  const touches: [string, string, () => void][] = [
    ['Tab', 'Compléter', () => envoyer.current('\t')],
    ['Ctrl', 'Ctrl, puis une lettre', () => basculerCtrl(!ctrl)],
    ['^C', 'Arrêter la commande', () => (basculerCtrl(false), envoyer.current('\x03'))],
    ['Esc', 'Échap', () => envoyer.current('\x1b')],
    ['↑', 'Commande précédente', fleche('A')],
    ['↓', 'Commande suivante', fleche('B')],
    ['←', 'À gauche', fleche('D')],
    ['→', 'À droite', fleche('C')],
    ['Copier', 'Copier la sélection ou l’écran', copier],
    ['Coller', 'Coller', coller],
  ];

  return createPortal(
    <div className="s-terminal" ref={cadre} role="dialog" aria-modal="true" aria-label="Invite de commande de la tour">
      <header>
        <span className={`s-voyant ${etat}`} aria-hidden />
        <p role="status">{note || (etat === 'ouvert' ? 'Connecté à la tour' : message)}</p>
        <button className="p-btn small ghost" onClick={fermer}>
          Fermer
        </button>
      </header>
      <div className="s-ecran" ref={ecran} />
      <footer>
        {touches.map(([nom, aide, f]) => (
          <button
            key={nom}
            type="button"
            title={aide}
            aria-label={aide}
            aria-pressed={nom === 'Ctrl' ? ctrl : undefined}
            disabled={etat === 'fini' && nom !== 'Copier'}
            // Le clavier du téléphone reste ouvert : le bouton ne prend pas le curseur.
            onPointerDown={(e) => e.preventDefault()}
            onClick={f}
          >
            {nom}
          </button>
        ))}
      </footer>
    </div>,
    document.body,
  );
}
