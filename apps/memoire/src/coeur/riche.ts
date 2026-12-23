/**
 * Les notes mises en forme. Elles restent rangées en Markdown : la recherche, l'export (Obsidian) et l'IA les lisent telles
 * quelles, et les anciennes notes sans mise en forme s'ouvrent sans rien changer.
 */
import MarkdownIt from 'markdown-it'
import { defaultMarkdownParser, defaultMarkdownSerializer, MarkdownParser, MarkdownSerializer, schema as base } from 'prosemirror-markdown'
import { Schema, type Node } from 'prosemirror-model'

const { image: _image, ...noeuds } = Object.fromEntries(['doc', 'paragraph', 'blockquote', 'horizontal_rule', 'heading', 'code_block', 'ordered_list', 'bullet_list', 'list_item', 'text', 'image', 'hard_break']
  .map((n) => [n, base.spec.nodes.get(n)!]))

/** Sans images : une image venue d'une autre adresse dirait à son site quand on lit la note. */
export const schema = new Schema({
  nodes: {
    ...noeuds,
    heading: { ...noeuds.heading, content: 'text*' },
    // `coche` : null = simple point de liste, sinon case à cocher.
    list_item: { ...noeuds.list_item, attrs: { coche: { default: null } } },
  },
  marks: {
    link: { ...base.spec.marks.get('link')!, toDOM: () => ['span', { class: 'mm-lien-texte' }, 0] },
    em: base.spec.marks.get('em')!,
    strong: base.spec.marks.get('strong')!,
    strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] },
    code: base.spec.marks.get('code')!,
  },
})

const CASE = /^\[([ xX])\](?:\s+|$)/
const lecteur = new MarkdownIt('commonmark', { html: false, breaks: true }).enable('strikethrough').disable('image')
lecteur.core.ruler.push('cases', (etat) => {
  etat.tokens.forEach((t, i) => {
    const ligne = etat.tokens[i + 2]
    const m = t.type === 'list_item_open' && ligne?.type === 'inline' ? CASE.exec(ligne.content) : null
    const premier = ligne?.children?.[0]
    if (!m || premier?.type !== 'text') return
    t.meta = { coche: m[1] !== ' ' }
    premier.content = premier.content.replace(CASE, '')
  })
})

const { image: _i, softbreak: _s, ...jetons } = defaultMarkdownParser.tokens
const analyseur = new MarkdownParser(schema, lecteur, {
  ...jetons,
  list_item: { block: 'list_item', getAttrs: (t) => ({ coche: (t.meta as { coche: boolean } | null)?.coche ?? null }) },
  s: { mark: 'strike' },
  softbreak: { node: 'hard_break' },
})

/** Markdown n'a pas de ligne vide en plus : une espace insécable la garde. Elle redevient une ligne vide à la lecture. */
const VIDE = '\u00a0'
const rendu = new MarkdownSerializer({
  ...defaultMarkdownSerializer.nodes,
  paragraph(s, n) {
    if (n.childCount) s.renderInline(n)
    else s.write(VIDE)
    s.closeBlock(n)
  },
  bullet_list(s, n) { s.renderList(n, '  ', () => '- ') },
  list_item(s, n) {
    if (n.attrs.coche !== null) s.write(n.attrs.coche ? '[x] ' : '[ ] ')
    s.renderContent(n)
  },
  hard_break(s) { s.write('\n') },
  // Après un retour à la ligne, un « - » ou un « # » tapé tel quel ne doit pas devenir une liste ou un titre.
  text(s, n, parent, i) { s.text(i && parent.child(i - 1).type.name === 'hard_break' ? s.esc(n.text!, true) : n.text!, !(i && parent.child(i - 1).type.name === 'hard_break')) },
}, { ...defaultMarkdownSerializer.marks, strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true } })

export const lireRiche = (markdown: string): Node => analyseur.parse(markdown)
export const ecrireRiche = (doc: Node): string => rendu.serialize(doc, { tightLists: true }).replace(/[\s\u00a0]+$/, '')
