import { useEffect, useRef, useState } from 'react'
import { baseKeymap, chainCommands, exitCode, setBlockType, toggleMark, wrapIn, lift } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { InputRule, inputRules, textblockTypeInputRule, wrappingInputRule } from 'prosemirror-inputrules'
import { keymap } from 'prosemirror-keymap'
import type { MarkType, Node, NodeType } from 'prosemirror-model'
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list'
import { EditorState, Plugin, type Command, type Transaction } from 'prosemirror-state'
import { EditorView, type NodeView } from 'prosemirror-view'
import { ecrireRiche, lireRiche, schema } from '../coeur/riche'
import { Icone, type NomIcone } from './icones'

const { nodes: N, marks: M } = schema
/** Le serveur refuse les notes plus longues (400 000 caractères une fois chiffrées). */
const LONGUEUR_MAX = 140_000

/** La liste qui contient le curseur, et son élément. */
function listeDe(s: EditorState) {
  const { $from } = s.selection
  for (let p = $from.depth; p > 0; p--) {
    if ($from.node(p).type === N.list_item) return { liste: $from.node(p - 1), place: $from.before(p - 1), element: $from.node(p) }
  }
  return null
}
type Genre = 'points' | 'numeros' | 'cases'
const genreDe = (l: NonNullable<ReturnType<typeof listeDe>>): Genre => (l.element.attrs.coche !== null ? 'cases' : l.liste.type === N.ordered_list ? 'numeros' : 'points')

/** Met en liste, change de sorte de liste, ou en sort si c'est déjà la bonne. */
const enListe = (genre: Genre): Command => (s, envoyer) => {
  const type: NodeType = genre === 'numeros' ? N.ordered_list : N.bullet_list
  const la = listeDe(s)
  if (la && genreDe(la) === genre) return liftListItem(N.list_item)(s, envoyer)
  let tr: Transaction | null = null
  if (la) {
    tr = s.tr.setNodeMarkup(la.place, type, { tight: true })
    let place = la.place + 1
    la.liste.forEach((e) => { tr!.setNodeMarkup(place, null, { coche: genre === 'cases' ? (e.attrs.coche ?? false) : null }); place += e.nodeSize })
  } else {
    if (!wrapInList(type, { tight: true })(s, (t) => { tr = t }) || !tr) return false
    const t = tr as Transaction
    if (genre === 'cases') t.doc.nodesBetween(t.selection.from, t.selection.to, (n, p) => { if (n.type === N.list_item) t.setNodeMarkup(p, null, { coche: false }) })
  }
  envoyer?.(tr.scrollIntoView())
  return true
}
/** Une case cochée ne doit pas en ouvrir une autre déjà cochée. */
const couper: Command = (s, envoyer) => splitListItem(N.list_item, { coche: listeDe(s)?.element.attrs.coche == null ? null : false })(s, envoyer)
const titreDe = (s: EditorState): number => (s.selection.$from.parent.type === N.heading ? (s.selection.$from.parent.attrs.level as number) : 0)
const enTitre: Command = (s, envoyer) => {
  const suivant = { 0: 1, 1: 2 }[titreDe(s)]
  return setBlockType(suivant ? N.heading : N.paragraph, suivant ? { level: suivant } : null)(s, envoyer)
}
const enCitation: Command = (s, envoyer) => {
  const { $from } = s.selection
  for (let p = $from.depth; p > 0; p--) if ($from.node(p).type === N.blockquote) return lift(s, envoyer)
  return wrapIn(N.blockquote)(s, envoyer)
}
const aLaLigne: Command = (s, envoyer) => { envoyer?.(s.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView()); return true }

const greffons = () => [
  inputRules({ rules: [
    // Déjà dans une liste : retaper « - » par habitude n'en ouvre pas une autre dedans.
    new InputRule(/^\s*(?:[-+*]|\d+\.)\s$/, (s, _m, a, b) => (listeDe(s) ? s.tr.delete(a, b) : null)),
    wrappingInputRule(/^\s*([-+*])\s$/, N.bullet_list, { tight: true }),
    wrappingInputRule(/^(\d+)\.\s$/, N.ordered_list, (m) => ({ order: Number(m[1]), tight: true }), (m, n) => n.childCount + (n.attrs.order as number) === Number(m[1])),
    wrappingInputRule(/^\s*>\s$/, N.blockquote),
    textblockTypeInputRule(/^(#{1,3})\s$/, N.heading, (m) => ({ level: m[1].length })),
  ] }),
  keymap({
    'Mod-z': undo, 'Mod-y': redo, 'Mod-Shift-z': redo,
    'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em), 'Mod-Shift-x': toggleMark(M.strike),
    'Mod-Alt-1': setBlockType(N.heading, { level: 1 }), 'Mod-Alt-2': setBlockType(N.heading, { level: 2 }), 'Mod-Alt-0': setBlockType(N.paragraph),
    'Mod-Shift-7': enListe('numeros'), 'Mod-Shift-8': enListe('points'), 'Mod-Shift-9': enListe('cases'),
    Enter: couper, 'Shift-Enter': chainCommands(exitCode, aLaLigne),
    Tab: sinkListItem(N.list_item), 'Shift-Tab': liftListItem(N.list_item),
  }),
  keymap(baseKeymap),
  history(),
  new Plugin({ filterTransaction: (tr, s) => !tr.docChanged || tr.doc.content.size <= LONGUEUR_MAX || tr.doc.content.size <= s.doc.content.size }),
]

/** Un élément de liste, avec sa case si c'en est une. */
function vueElement(depart: Node, vue: EditorView, place: () => number | undefined): NodeView {
  let n = depart
  const dom = document.createElement('li')
  if (n.attrs.coche === null) return { dom, contentDOM: dom, update: (x) => x.type === n.type && x.attrs.coche === null }
  const bouton = document.createElement('button')
  bouton.type = 'button'
  bouton.contentEditable = 'false'
  bouton.setAttribute('role', 'checkbox')
  bouton.setAttribute('aria-label', 'Fait')
  // Cocher ne doit pas ouvrir le clavier du téléphone.
  bouton.addEventListener('mousedown', (e) => e.preventDefault())
  bouton.addEventListener('click', () => { const p = place(); if (p !== undefined) vue.dispatch(vue.state.tr.setNodeMarkup(p, null, { coche: !n.attrs.coche })) })
  const contentDOM = document.createElement('div')
  dom.append(bouton, contentDOM)
  const montrer = () => { dom.className = n.attrs.coche ? 'mm-coche faite' : 'mm-coche'; bouton.setAttribute('aria-checked', String(n.attrs.coche)) }
  montrer()
  return {
    dom, contentDOM,
    update: (x) => { if (x.type !== n.type || x.attrs.coche === null) return false; n = x; montrer(); return true },
    stopEvent: (e) => e.target === bouton,
    ignoreMutation: (m) => m.type !== 'selection' && (m.target === bouton || m.target === dom),
  }
}

type Actif = { titre: number; gras: boolean; italique: boolean; barre: boolean; liste: Genre | null; citation: boolean; annuler: boolean; retablir: boolean }
function actif(s: EditorState): Actif {
  const a = (m: MarkType) => {
    const { from, to, empty, $from } = s.selection
    return empty ? !!m.isInSet(s.storedMarks ?? $from.marks()) : s.doc.rangeHasMark(from, to, m)
  }
  const la = listeDe(s)
  const { $from } = s.selection
  return {
    titre: titreDe(s), gras: a(M.strong), italique: a(M.em), barre: a(M.strike), liste: la && genreDe(la),
    citation: Array.from({ length: $from.depth }, (_, p) => $from.node(p + 1).type).includes(N.blockquote), annuler: undo(s), retablir: redo(s),
  }
}

/**
 * Le texte de la note, mis en forme pendant qu'on écrit. `depart` n'est lu qu'à l'ouverture. Sur ordinateur, la barre est en
 * haut du texte, avec les raccourcis clavier ; au doigt, elle se pose sur le clavier et ne montre que de gros boutons.
 */
export function TexteRiche({ depart, focus, onChange }: { depart: string; focus: boolean; onChange: (markdown: string) => void }) {
  const place = useRef<HTMLDivElement>(null)
  const barre = useRef<HTMLDivElement>(null)
  const vue = useRef<EditorView | null>(null)
  const suivre = useRef(onChange)
  const [etat, setEtat] = useState<Actif | null>(null)
  const [ecrit, setEcrit] = useState(false)
  useEffect(() => { suivre.current = onChange }, [onChange])

  useEffect(() => {
    const v = new EditorView(place.current, {
      state: EditorState.create({ doc: lireRiche(depart), plugins: greffons() }),
      nodeViews: { list_item: (n, x, p) => vueElement(n, x, p) },
      attributes: { class: 'mm-riche', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texte', 'data-vide': 'Écris ici…', autocapitalize: 'sentences', spellcheck: 'true' },
      // Coller garde les liens et la mise en forme connue ; le reste devient du texte.
      dispatchTransaction(tr) {
        const s = v.state.apply(tr)
        v.updateState(s)
        setEtat(actif(s))
        v.dom.classList.toggle('vide', estVide(s.doc))
        if (tr.docChanged) suivre.current(ecrireRiche(s.doc))
      },
      handleDOMEvents: { focus: () => { setEcrit(true); return false }, blur: () => { setEcrit(false); return false } },
    })
    v.dom.classList.toggle('vide', estVide(v.state.doc))
    vue.current = v
    setEtat(actif(v.state))
    if (focus) v.focus()
    return () => { vue.current = null; v.destroy() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Au doigt : la barre suit le haut du clavier. Safari ne remonte pas ce qui est fixé en bas quand le clavier s'ouvre.
  useEffect(() => {
    const ecran = window.visualViewport
    if (!ecran) return
    const poser = () => barre.current?.style.setProperty('--mm-clavier', `${Math.max(0, Math.round(window.innerHeight - ecran.height - ecran.offsetTop))}px`)
    poser()
    ecran.addEventListener('resize', poser)
    ecran.addEventListener('scroll', poser)
    return () => { ecran.removeEventListener('resize', poser); ecran.removeEventListener('scroll', poser) }
  }, [])

  const faire = (c: Command) => () => { const v = vue.current; if (!v) return; c(v.state, v.dispatch, v); v.focus() }
  const bouton = (icone: NomIcone, nom: string, c: Command, choisi: boolean, touches = '', inactif = false) => (
    <button key={nom} type="button" aria-label={nom} title={touches ? `${nom} (${touches})` : nom} aria-pressed={choisi} disabled={inactif} onClick={faire(c)}><Icone nom={icone} /></button>
  )
  return (
    <>
      <div ref={barre} className={`mm-barre${ecrit ? ' ecrit' : ''}`} role="toolbar" aria-label="Mise en forme"
        // Sans cela, toucher un bouton ferait perdre la sélection et fermerait le clavier.
        onMouseDown={(e) => e.preventDefault()}>
        {etat && (
          <>
            {bouton('titre', ['Titre', 'Sous-titre', 'Texte normal'][Math.min(etat.titre, 2)], enTitre, etat.titre > 0, 'Ctrl+Alt+1')}
            {bouton('gras', 'Gras', toggleMark(M.strong), etat.gras, 'Ctrl+B')}
            {bouton('italique', 'Italique', toggleMark(M.em), etat.italique, 'Ctrl+I')}
            {bouton('barre', 'Barré', toggleMark(M.strike), etat.barre, 'Ctrl+Maj+X')}
            <i />
            {bouton('cases', 'Cases à cocher', enListe('cases'), etat.liste === 'cases', 'Ctrl+Maj+9')}
            {bouton('points', 'Liste', enListe('points'), etat.liste === 'points', 'Ctrl+Maj+8')}
            {bouton('numeros', 'Liste numérotée', enListe('numeros'), etat.liste === 'numeros', 'Ctrl+Maj+7')}
            {etat.liste && bouton('decaler', 'Décaler', sinkListItem(N.list_item), false, 'Tab')}
            {bouton('citation', 'Citation', enCitation, etat.citation)}
            <i />
            {bouton('annuler', 'Annuler', undo, false, 'Ctrl+Z', !etat.annuler)}
            {bouton('retablir', 'Rétablir', redo, false, 'Ctrl+Y', !etat.retablir)}
          </>
        )}
      </div>
      <div ref={place} />
    </>
  )
}
const estVide = (d: Node) => d.childCount === 1 && d.firstChild!.type === N.paragraph && !d.firstChild!.childCount
