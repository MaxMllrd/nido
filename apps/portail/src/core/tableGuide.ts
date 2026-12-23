/**
 * Feuille de route des meubles à piètement (table, banc, établi), à partir des vraies cotes.
 */
import type { AssemblyGuide, AssemblyStep } from './assembly';
import type { CabinetDesign, CabinetParams } from './models/cabinet';
import type { NestingResult } from './nesting';

const fmt = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',');

export function buildTableGuide(p: CabinetParams, d: CabinetDesign, nesting: Map<string, NestingResult>): AssemblyGuide {
  const T = d.table;
  if (!T || !d.parts.length) return { steps: [], tools: [] };
  const ref = (name: string) => d.parts.filter((x) => x.name.startsWith(name)).map((x) => x.id);
  const sheets = [...nesting.values()].reduce((a, n) => a + n.sheets.length, 0);
  const square = T.table.legStyle === 'square';
  const lam = square ? Math.round(T.legSize / T.t) : 0;
  const dowels = p.joinery === 'dowels' || p.joinery === 'domino';
  const steps: AssemblyStep[] = [];
  steps.push({
    title: 'Préparer et débiter',
    items: [
      `Achète les ${sheets} panneau${sheets > 1 ? 'x' : ''} et la quincaillerie de l'onglet Achats, laisse-les 48 h à plat dans l'atelier.`,
      'Suis le calepinage : déligne un bord de référence, refends en bandes, puis recoupe à longueur.',
      square ? `Coupe les ${4 * lam} lames de pied d'un coup, à la même longueur (${fmt(T.legHeight)} mm) : une butée sur la scie garantit des pieds identiques.` : `Coupe les deux pieds à ${fmt(T.legHeight)} mm, l'un sur l'autre, pour qu'ils soient identiques.`,
      'Note le repère de chaque pièce au crayon.',
    ],
    tools: ['Scie sur table ou scie plongeante sur rail', 'Mètre ruban et réglet', 'Équerre de menuisier', 'Crayon'],
    parts: d.parts.map((x) => x.id),
  });
  if (square) {
    steps.push({
      title: 'Contre-coller les pieds',
      items: [
        `Encolle les faces et serre ${lam} lames par pied, chants bien alignés (pied de ${fmt(T.legSize)} × ${fmt(T.legSize)} mm).`,
        'Serre tous les 15 cm, essuie la colle qui perle, laisse sécher une nuit.',
        'Affleure les faces au rabot ou à la ponceuse, casse les arêtes (chanfrein de 2 mm) pour que les pieds ne s\'écaillent pas.',
      ],
      tools: ['Serre-joints (au moins 6)', 'Colle à bois', 'Ponceuse orbitale', 'Rabot ou affleureuse'],
      parts: ref('Lame de pied'),
    });
  } else {
    steps.push({
      title: 'Découper les pieds',
      items: [
        "Trace l'arche du bas d'un pied avec le gabarit (Plan et montage), découpe-la à la scie sauteuse, ponce jusqu'au trait.",
        "Sers-toi du premier pied comme gabarit pour le second (affleureuse avec roulement, ou trace et scie).",
        'Plaque le chant sur les bords visibles, puis ponce.',
      ],
      tools: ['Scie sauteuse', 'Ponceuse orbitale', 'Affleureuse (option)'],
      parts: ref('Pied'),
    });
  }
  if (T.table.topLayers === 2) {
    steps.push({
      title: 'Coller le plateau en deux épaisseurs',
      items: [
        `Encolle généreusement une face, pose le second panneau dessus, chants alignés (plateau de ${fmt(T.topThickness)} mm).`,
        'Visse par-dessous tous les 200 mm pour serrer pendant le séchage, en quinconce.',
        'Après séchage, affleure les chants et casse les arêtes. Un établi ne se vernit pas : une huile suffit, la colle n\'y accroche pas.',
      ],
      tools: ['Rouleau ou spatule à colle', 'Visseuse', 'Rabot ou affleureuse'],
      parts: ref('Plateau'),
    });
  }
  if (square) {
    steps.push({
      title: 'Assembler le piètement',
      items: [
        `Assemble d'abord les deux côtés courts : deux pieds reliés par une ceinture courte, en retrait de ${fmt(T.table.apronSetback)} mm de leur face extérieure, le dessus affleurant le haut des pieds.`,
        dowels ? 'Perce deux tourillons par about (gabarit de tourillonnage), encolle, serre, vérifie l\'équerrage aux diagonales.' : 'Perce deux trous de vis de poche par about (gabarit de poche, côté intérieur), encolle et visse avec les vis 4×50.',
        'Relie ensuite les deux côtés par les ceintures longues, sur une surface plane, et contrôle les diagonales du dessus : elles doivent être égales.',
        T.lowerY ? `Pose les traverses basses (dessus à ${fmt(T.lowerY)} mm du sol), visse les tasseaux à l'intérieur des traverses longues, puis pose la tablette basse.` : 'Laisse sécher la colle avant de manipuler le piètement.',
      ],
      tools: dowels ? ['Gabarit de tourillonnage', 'Perceuse', 'Serre-joints', 'Maillet'] : ['Gabarit de vis de poche', 'Visseuse', 'Serre-joints'],
      parts: [...ref('Ceinture'), ...ref('Traverse'), ...ref('Tasseau'), ...ref('Tablette')],
    });
  } else {
    steps.push({
      title: 'Assembler le piètement',
      items: [
        'Pose les deux pieds debout, à la distance du plateau moins les débords, et visse la traverse entre eux, au milieu de la profondeur, son dessus affleurant le haut des pieds.',
        T.lowerY ? `Visse la tablette basse entre les pieds, son dessus à ${fmt(T.lowerY)} mm du sol (3 vis de chaque côté).` : 'Contrôle que les pieds sont bien d\'équerre avec la traverse.',
      ],
      tools: ['Visseuse', 'Équerre de menuisier', 'Serre-joints'],
      parts: [...ref('Traverse'), ...ref('Tablette')],
    });
  }
  steps.push({
    title: 'Fixer le plateau',
    items: [
      `Pose le plateau à l'envers sur des tréteaux, centre le piètement dessus (débord de ${fmt(T.table.overhang)} mm).`,
      'Fixe-le par des pattes ou des taquets vissés dans les ceintures (vis 4×40), sans colle : le bois massif et les panneaux doivent pouvoir travailler.',
      'Retourne le meuble, vérifie qu\'il ne boite pas ; au besoin, ponce un peu le pied trop long.',
    ],
    tools: ['Visseuse', 'Mètre'],
    parts: ref('Plateau'),
  });
  steps.push({
    title: 'Finition',
    items: ['Ponce au grain 120 puis 180, dépoussière.', d.table && p.kind === 'etabli' ? "Passe deux couches d'huile dure sur le plateau, rien sur les faces de serrage." : "Applique 2 à 3 couches d'huile ou de vernis, en égrenant au grain 240 entre les couches.", 'Colle des patins sous les pieds pour protéger le sol.'],
    tools: ['Ponceuse orbitale', 'Abrasifs 120, 180, 240', 'Pinceau ou chiffon'],
  });
  const tools = [...new Set(steps.flatMap((s) => s.tools))];
  return { steps, tools };
}
