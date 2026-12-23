import type { CabinetDesign, CabinetParams } from './models/cabinet';
import type { NestingResult } from './nesting';
import { round1 } from './niche';
import { buildTableGuide } from './tableGuide';
import type { Mm } from './types';
import { HINGE_CUP_AXIS, HINGE_EDGE, type DoorItem, type DrawerItem } from './models/fronts';

/**
 * Guide de fabrication : la feuille de route de l'atelier, de l'achat à la pose,
 * générée à partir des cotes réelles du meuble.
 */
export interface AssemblyStep {
  title: string;
  items: string[];
  tools: string[];
  /** Repères des pièces concernées (P1, P2…). */
  parts?: string[];
}

export interface AssemblyGuide {
  steps: AssemblyStep[];
  tools: string[];
}

const SHELF_PIN_EDGE: Mm = 37; // distance des rangées de taquets aux chants (système 32)
const SHELF_PIN_PITCH: Mm = 32;

export function buildAssemblyGuide(
  p: CabinetParams,
  d: CabinetDesign,
  ctx: { nesting: Map<string, NestingResult>; outOfSquare: Mm },
): AssemblyGuide {
  if (d.table) return buildTableGuide(p, d, ctx.nesting);
  if (d.corner) {
    // Meuble d'angle : le guide de l'aile A, puis l'aile B montée de la même façon, puis la jonction.
    const [A, B] = d.corner.wings;
    const remap = (w: typeof A, ids?: string[]) => ids?.map((id) => w.ids.get(id) ?? id);
    const gA = buildAssemblyGuide(A.params, A.design, ctx);
    const gB = buildAssemblyGuide(B.params, B.design, ctx);
    const skip = new Set(['Préparer les panneaux', 'Débiter les pièces']);
    const steps: AssemblyStep[] = [
      ...gA.steps.filter((st) => !/^(Finition|Installer)/.test(st.title)).map((st) => ({ ...st, title: skip.has(st.title) ? st.title : `Aile A : ${st.title}`, parts: skip.has(st.title) ? undefined : remap(A, st.parts) })),
      ...gB.steps.filter((st) => !skip.has(st.title) && !/^(Finition|Installer)/.test(st.title)).map((st) => ({ ...st, title: `Aile B : ${st.title}`, parts: remap(B, st.parts) })),
      {
        title: 'Assembler les deux ailes',
        items: [
          `Pose l'aile A contre le mur du fond, puis l'aile B dos au mur de ${d.corner.side === 'right' ? 'droite' : 'gauche'}, son côté contre la façade de l'aile A.`,
          "Cale les deux ailes à la même hauteur et d'aplomb, serre-les au serre-joint.",
          `Visse le côté de l'aile B dans l'aile A (vis 4×50 tous les 300 mm, avant-trous Ø3), en passant par l'intérieur de l'aile B.`,
          'Fixe les deux ailes au mur avec les équerres anti-basculement.',
        ],
        tools: ['Serre-joints', 'Visseuse', 'Niveau'],
      },
    ];
    steps.push(...gA.steps.filter((st) => /^(Finition|Installer)/.test(st.title)).map((st) => ({ ...st, parts: undefined })));
    return { steps, tools: [...new Set([...gA.tools, ...gB.tools, 'Serre-joints', 'Niveau'])] };
  }
  const L = d.layout;
  if (!L || !d.parts.length) return { steps: [], tools: [] };
  const mat = d.stocks[0];
  const backMat = p.back === 'none' ? undefined : d.stocks.find((m) => m.materialId === p.backMaterialId && m.thickness === p.backThickness);
  const ref = (name: string) => d.parts.filter((x) => x.name === name).map((x) => x.id);
  const W = d.outer.width;
  const H = d.outer.height;
  const steps: AssemblyStep[] = [];
  const anyShelf = L.columns.some((c) => c.keptShelfY.length > 0);
  const fixedShelves = p.shelfType === 'fixed' && anyShelf;
  const adjustable = p.shelfType === 'adjustable' && anyShelf;
  const multiCol = L.columns.length > 1;
  /** Hauteurs des étagères : une seule liste si toutes les colonnes sont pareilles, sinon colonne par colonne. */
  const shelfHeights = (): string => {
    const lists = L.columns.map((c) => c.keptShelfY.map(fmt).join(', '));
    if (!multiCol || lists.every((x) => x === lists[0])) return `${lists[0]} mm`;
    return L.columns.map((c, i) => `colonne ${i + 1} : ${c.keptShelfY.length ? `${c.keptShelfY.map(fmt).join(', ')} mm` : 'aucune'}`).join(' ; ');
  };
  const widthsTxt = [...new Set(L.columns.map((c) => fmt(c.width)))].join(', ');
  const sheetsCount = [...ctx.nesting.values()].reduce((a, n) => a + n.sheets.length, 0);

  // 1. Préparation
  steps.push({
    title: 'Préparer les panneaux',
    items: [
      `Achète les ${sheetsCount} panneau${sheetsCount > 1 ? 'x' : ''} et la quincaillerie de l'onglet Achats.`,
      'Laisse les panneaux 48 h à plat dans l\'atelier pour qu\'ils se stabilisent avant la coupe.',
      `Choisis la plus belle face de chaque panneau pour l'extérieur du meuble${mat?.hasGrain ? ', et repère le sens du fil' : ''}.`,
    ],
    tools: [],
  });

  // 2. Débit
  steps.push({
    title: 'Débiter les pièces',
    items: [
      'Suis le calepinage : déligne d\'abord un bord de chaque panneau pour avoir une référence droite.',
      'Refends en bandes dans la longueur, puis recoupe chaque bande à longueur (coupes guillotine, dans l\'ordre du plan).',
      'Coupe une pièce d\'essai et vérifie la cote réelle avant d\'enchaîner les pièces identiques.',
      'Note au crayon le repère de chaque pièce (P1, P2…) et une flèche vers l\'avant.',
      'Contrôle l\'équerrage de chaque pièce à l\'équerre ou en comparant les diagonales.',
    ],
    tools: ['Scie sur table ou scie plongeante sur rail', 'Mètre ruban et réglet', 'Équerre de menuisier', 'Crayon'],
  });

  // 3. Usinages
  const mach: string[] = [];
  const machTools = new Set<string>();
  const carcassRefs = [...ref('Côté'), ...ref('Côté gauche'), ...ref('Côté droit'), ...ref('Dessus'), ...ref('Dessous')];
  if (p.back === 'rabbet' && backMat) {
    mach.push(`Feuillure pour le fond : ${round1(L.backThickness + 0.5)} mm de large × ${p.backEngagement} mm de profondeur, sur le chant arrière intérieur des côtés, du dessus et du dessous.`);
    machTools.add('Défonceuse avec fraise à feuillurer (ou scie sur table en deux passes)');
  }
  if (p.back === 'groove' && backMat) {
    mach.push(`Rainure pour le fond : ${round1(L.backThickness + 0.5)} mm de large × ${p.backEngagement} mm de profondeur, à ${p.grooveOffset} mm de l'arrière, sur la face intérieure des côtés, du dessus et du dessous.`);
    if (p.construction === 'sides-full') mach.push('Sur les côtés, arrête la rainure dans l\'épaisseur du dessus et du dessous pour qu\'elle ne se voie pas sur le chant du haut.');
    machTools.add('Défonceuse avec fraise à rainurer droite et guide parallèle');
  }
  if (fixedShelves && p.fixedShelfJoint === 'dado') {
    mach.push(
      `Rainures pour étagères fixes : ${L.shelfThickness} mm de large × ${p.dadoDepth} mm de profondeur, sur la face intérieure des côtés${L.dividerX.length ? ' et sur les deux faces des montants (décalées pour ne pas traverser)' : ''}, à ces hauteurs (bas de l'étagère, depuis le dessus du panneau bas) : ${shelfHeights()}.`,
    );
    machTools.add('Défonceuse avec fraise droite et règle de guidage');
  }
  if (adjustable) {
    const firstHole = 80;
    const lastHole = L.innerHeight - 80;
    const count = Math.max(0, Math.floor((lastHole - firstHole) / SHELF_PIN_PITCH) + 1);
    mach.push(
      `Trous de taquets Ø5 × 12 mm : deux rangées à ${SHELF_PIN_EDGE} mm de l'avant et de l'arrière de l'espace intérieur (profondeur utile ${fmt(L.interiorDepth)} mm), tous les ${SHELF_PIN_PITCH} mm, de ${firstHole} à ${fmt(firstHole + (count - 1) * SHELF_PIN_PITCH)} mm au-dessus du panneau bas (${count} trous par rangée).`,
    );
    if (L.dividerX.length) mach.push('Sur les montants, perce les deux faces à 10 mm de profondeur seulement, avec les rangées décalées de 16 mm d\'une face à l\'autre pour ne pas traverser.');
    mach.push('Perce les côtés gauche et droit en miroir, en partant toujours du bas, avec un gabarit pour que toutes les étagères soient de niveau.');
    machTools.add('Perceuse avec foret Ø5 à butée de profondeur');
    machTools.add('Gabarit de perçage système 32 (ou réglet percé maison)');
  }
  const joinTxt: Record<CabinetParams['joinery'], { text: string; tool: string }> = {
    confirmat: {
      text: 'Vis de confirmat : perce les côtés avec le foret étagé confirmat (Ø7 dans le côté, Ø5 dans le chant de l\'autre pièce), à 50 mm de l\'avant et de l\'arrière puis tous les 150 mm environ. Serre les pièces à l\'équerre pendant le perçage.',
      tool: 'Foret étagé pour confirmat + embout hexagonal',
    },
    screws: {
      text: 'Vis bois : trace l\'axe de chaque assemblage sur l\'extérieur des côtés, puis fais des avant-trous Ø3 et une fraisure, à 50 mm des bords puis tous les 150 mm.',
      tool: 'Foret Ø3 et fraise conique',
    },
    dowels: {
      text: 'Tourillons Ø8 : perce les chants et les faces avec un gabarit à tourillons, à 50 mm des bords puis tous les 120 mm, profondeur 18 mm dans le chant et 13 mm dans la face.',
      tool: 'Gabarit à tourillons et foret Ø8 à butée',
    },
    domino: {
      text: 'Lamelles / dominos : trace les mortaises à 50 mm des bords puis tous les 150 mm et usine-les sur les chants et les faces correspondantes.',
      tool: 'Fraiseuse à lamelles ou Domino',
    },
  };
  mach.push(joinTxt[p.joinery].text);
  machTools.add(joinTxt[p.joinery].tool);
  if (L.slopeBack) {
    mach.push(
      `Mansarde (${fmt(L.slopeBack.angle)}°) : le meuble fait ${fmt(L.slopeBack.front)} mm de haut devant et ${fmt(L.slopeBack.back)} mm au fond. Trace la pente sur les côtés${L.dividerX.length ? ' et les montants' : ''} (règle entre les deux hauteurs), coupe à la scie plongeante sur rail, puis coupe les chants avant et arrière du dessus à ${fmt(L.slopeBack.angle)}°. Fais un essai sur une chute.`,
    );
  }
  if (L.slope) {
    mach.push(
      `Sous-pente (${fmt(L.slope.angle)}°) : le meuble fait ${fmt(L.slope.left)} mm de haut à gauche et ${fmt(L.slope.right)} mm à droite. Coupe le haut des côtés${L.dividerX.length ? ' et des montants' : ''} et les deux bouts du dessus à ${fmt(L.slope.angle)}° (scie plongeante inclinée ou scie circulaire avec guide). Reporte l'angle sur une chute et fais un essai avant.`,
    );
    machTools.add('Fausse équerre pour reporter l\'angle');
  }
  const skirt = d.parts.find((x) => x.notes?.includes('plinthe du mur'));
  if (skirt) {
    mach.push('Encoche de plinthe : découpe à la scie sauteuse le coin arrière bas des deux côtés (cote dans la liste de débit), pour que le meuble touche le mur au-dessus de la plinthe.');
    machTools.add('Scie sauteuse');
  }
  if (L.dividerX.length) {
    mach.push(`Trace l'emplacement des montants sur le dessus et le dessous : bord gauche à ${L.dividerX.map(fmt).join(', ')} mm de l'extérieur gauche du caisson.`);
  }
  steps.push({ title: 'Usiner les pièces', items: mach, tools: [...machTools], parts: carcassRefs });

  // 3 bis. Formes
  const shapedParts = d.parts.filter((x) => x.outline);
  const round = p.shape?.edgeRound ?? 0;
  if (shapedParts.length || round > 0) {
    const items: string[] = [];
    const tools: string[] = [];
    if (shapedParts.length) {
      items.push(
        `Trace les contours sur : ${shapedParts.map((x) => `${x.name} (${x.id})`).join(', ')}. Les gabarits cotés sont dans l'onglet Plan et montage : imprime-les ou reporte les points au crayon.`,
        'Pour les pièces en plusieurs exemplaires (côtés, étagères), découpe d\'abord un gabarit en MDF 5 mm, ponce-le parfaitement, puis copie-le à la défonceuse avec une fraise à copier : toutes les pièces seront identiques.',
        'Découpe à la scie sauteuse à 1 ou 2 mm du trait, lame fine pour les courbes, côté parement en dessous si la lame coupe en remontant.',
        'Finis les courbes à la ponceuse à bande ou au rouleau abrasif, et vérifie que les côtés gauche et droit se superposent.',
      );
      tools.push('Scie sauteuse avec lame courbe fine', 'Défonceuse avec fraise à copier', 'MDF 5 mm pour les gabarits', 'Ponceuse à bande ou rouleau abrasif');
    }
    if (round > 0) {
      items.push(`Arrondis les arêtes avant visibles avec une fraise quart-de-rond R${round} à roulement, en une passe régulière, après avoir plaqué les chants.`);
      tools.push(`Défonceuse ou affleureuse avec fraise quart-de-rond R${round}`);
    }
    steps.push({ title: 'Découper les formes', items, tools, parts: shapedParts.map((x) => x.id) });
  }

  // 4. Chants
  const banded = d.parts.filter((x) => x.edgeBanding.length);
  if (banded.length) {
    steps.push({
      title: 'Plaquer les chants',
      items: [
        `Plaque le chant sur l'avant de : ${banded.filter((x) => x.edgeBanding.length < 4).map((x) => `${x.name} (${x.id})`).join(', ') || '(aucune autre pièce)'}.`,
        ...(banded.some((x) => x.edgeBanding.length === 4) ? [`Plaque les quatre chants de : ${banded.filter((x) => x.edgeBanding.length === 4).map((x) => `${x.name} (${x.id})`).join(', ')} (les deux chants courts d'abord, puis les longs qui les recouvrent).`] : []),
        'Fer à repasser sans vapeur, position coton : appuie avec une cale en bois pendant le refroidissement.',
        'Affleure les débords au rabot à chants ou au cutter, puis casse l\'arête au papier 180.',
      ],
      tools: ['Fer à repasser', 'Affleureur de chant ou cutter', 'Cale à poncer'],
      parts: banded.map((x) => x.id),
    });
  }

  // 5. Ponçage
  steps.push({
    title: 'Poncer avant assemblage',
    items: ['Ponce les faces intérieures au grain 120 puis 180 : c\'est bien plus facile avant que le meuble soit fermé.', 'Dépoussière soigneusement.'],
    tools: ['Ponceuse orbitale', 'Abrasifs 120 et 180'],
  });

  // 6. Montage à blanc
  steps.push({
    title: 'Monter à blanc',
    items: ['Assemble tout sans colle et sans serrer à fond pour vérifier que chaque pièce tombe juste.', 'Corrige maintenant un usinage ou une cote, puis démonte.'],
    tools: ['Serre-joints'],
  });

  // 7. Caisson
  const diag = Math.round(Math.sqrt(W * W + H * H));
  const car: string[] = [];
  const glue = p.joinery === 'dowels' || p.joinery === 'domino' ? ' Encolle les tourillons ou lamelles et les chants.' : '';
  if (p.construction === 'sides-full') {
    car.push('Couche un côté sur l\'établi, face intérieure vers le haut.');
    car.push(`Fixe le dessous ${L.plinth > 0 ? `à ${L.plinth} mm du bas du côté (hauteur du socle)` : 'au ras du bas du côté'}, puis le dessus au ras du haut.${glue}`);
  } else {
    car.push('Pose le dessous à plat, face intérieure vers le haut.');
    car.push(`Fixe les deux côtés dessus, à fleur des bords gauche et droit.${glue}`);
  }
  if (p.back === 'groove' && backMat) car.push('Glisse le fond dans les rainures avant de fermer le caisson.');
  car.push(p.construction === 'sides-full' ? 'Fixe le deuxième côté.' : 'Pose et fixe le dessus.');
  car.push(
    L.slope
      ? 'Contrôle l\'équerrage à l\'équerre de menuisier dans les deux angles du bas (avec la pente, les diagonales ne sont pas égales).'
      : `Contrôle l'équerrage : les deux diagonales de la façade doivent mesurer ${diag} mm. Ajuste avec un serre-joint en diagonale si besoin.`,
  );
  steps.push({
    title: 'Assembler le caisson',
    items: car,
    tools: ['Visseuse', 'Serre-joints', 'Mètre ruban', ...(glue ? ['Colle à bois'] : [])],
    parts: [...carcassRefs, ...(p.back === 'groove' ? ref('Fond') : [])],
  });

  // 8. Socle
  if (L.plinth > 0) {
    steps.push({
      title: 'Poser la plinthe',
      items: [`Fixe la plinthe sous le dessous, entre les côtés, en retrait de ${p.plinthSetback} mm par rapport à la façade (vis par le dessus du panneau bas ou tasseaux).`],
      tools: ['Visseuse'],
      parts: ref('Plinthe'),
    });
  }

  // 9. Montants
  if (L.dividerX.length) {
    steps.push({
      title: 'Poser les montants',
      items: [
        `Positionne chaque montant sur ses traits (bord gauche à ${L.dividerX.map(fmt).join(', ')} mm de l'extérieur gauche) : les colonnes font ${multiCol && new Set(L.columns.map((c) => c.width)).size > 1 ? L.columns.map((c) => fmt(c.width)).join(', ') : widthsTxt} mm de vide, de gauche à droite.`,
        'Vérifie qu\'il est d\'aplomb, puis fixe-le par le dessus et par le dessous.',
      ],
      tools: ['Niveau', 'Visseuse'],
      parts: d.parts.filter((x) => x.name.startsWith('Montant')).map((x) => x.id),
    });
  }

  // 10. Fond
  if (p.back !== 'none' && p.back !== 'groove' && backMat) {
    steps.push({
      title: 'Fixer le fond',
      items: [
        L.slope ? 'Recontrôle l\'équerrage des angles du bas : le fond va le bloquer.' : `Recontrôle les diagonales (${diag} mm) : le fond va bloquer l'équerrage.`,
        p.back === 'rabbet' ? 'Pose le fond dans la feuillure.' : 'Pose le fond à fleur sur l\'arrière du caisson.',
        'Visse ou pointe tous les 150 mm sur le pourtour' + (L.dividerX.length ? ', et le long de chaque montant.' : '.'),
      ],
      tools: ['Visseuse', 'Mètre ruban'],
      parts: ref('Fond'),
    });
  }

  // 11. Étagères
  if (fixedShelves) {
    steps.push({
      title: 'Poser les étagères fixes',
      items: [
        `Hauteurs du dessous de chaque étagère, depuis le dessus du panneau bas : ${shelfHeights()}.`,
        p.fixedShelfJoint === 'dado' ? 'Encolle les rainures et glisse les étagères par l\'avant.' : 'Coupe deux cales à la hauteur voulue pour poser chaque étagère bien de niveau, puis visse à travers les côtés.',
      ],
      tools: ['Visseuse', 'Niveau'],
      parts: d.parts.filter((x) => x.name.startsWith('Étagère')).map((x) => x.id),
    });
  }
  if (adjustable) {
    steps.push({
      title: 'Poser les étagères mobiles',
      items: [`Mets 4 taquets par étagère. Position de départ conseillée (dessous d'étagère, au-dessus du panneau bas) : ${shelfHeights()}.`],
      tools: [],
      parts: d.parts.filter((x) => x.name.startsWith('Étagère')).map((x) => x.id),
    });
  }

  // 11 bis. Tiroirs et portes
  const fronts = L.fronts?.items ?? [];
  const drawers = fronts.filter((x): x is DrawerItem => x.kind === 'drawer');
  const doors = fronts.filter((x): x is DoorItem => x.kind === 'door');
  const colName = (c: number) => (L.dividerX.length ? `colonne ${c + 1}` : 'meuble');
  if (drawers.length) {
    const inset = L.fronts.mount === 'inset';
    const byCol = new Map<number, DrawerItem[]>();
    for (const dr of drawers) byCol.set(dr.col, [...(byCol.get(dr.col) ?? []), dr]);
    const heights = [...byCol].map(([c, list]) => `${colName(c)} : ${list.map((x) => fmt(x.slideAxis)).join(', ')} mm`).join(' ; ');
    const b = drawers[0].box;
    steps.push({
      title: 'Monter et poser les tiroirs',
      items: [
        `Assemble chaque caisson de tiroir (${drawers.length} en tout, ${fmt(b.width)} mm de large hors tout × ${fmt(b.depth)} mm de profondeur) : les côtés couvrent l'avant et l'arrière, collés et vissés 4×40 (2 vis par angle, avant-trous Ø3).`,
        'Vérifie que les diagonales sont égales, puis visse le fond dessous tous les 100 mm : il remet le tiroir d\'équerre.',
        `Sépare chaque coulisse en deux. Visse la partie fixe dans le caisson${inset ? `, en retrait de ${fmt(L.fronts.insetDepth)} mm (épaisseur de la façade)` : ', à fleur de l\'avant'}, axe à ces hauteurs au-dessus du panneau bas : ${heights}. Une cale coupée à la bonne hauteur garantit les deux côtés identiques.`,
        'Visse la partie mobile sur chaque côté du tiroir, alignée en bas et à l\'avant, puis emboîte le tiroir : il doit coulisser sans forcer.',
        `Pose les façades : cales de ${inset ? 2 : 3} mm entre elles${inset ? ' et avec le caisson' : ''}, adhésif double face pour les tenir, ouvre le tiroir et visse de l'intérieur (4 vis 4×30). Perce ensuite les poignées (entraxe 128 mm) avec un gabarit.`,
      ],
      tools: ['Visseuse', 'Serre-joints', 'Équerre de menuisier', 'Cales de réglage', 'Adhésif double face', 'Foret Ø5 pour les poignées'],
      parts: [...ref('Côté de tiroir'), ...ref('Avant et arrière de tiroir'), ...ref('Fond de tiroir'), ...ref('Façade de tiroir')],
    });
  }
  if (doors.length) {
    const types = [...new Set(doors.map((x) => x.hingeType))];
    const typeTxt: Record<DoorItem['hingeType'], string> = {
      full: 'en applique (porte qui couvre le côté)',
      half: 'en demi-applique (deux portes qui se partagent un montant)',
      inset: 'encloisonnées (porte à l\'intérieur du caisson)',
    };
    const hingesTotal = doors.reduce((a, x) => a + x.hinges, 0);
    steps.push({
      title: 'Poser les portes',
      items: [
        `Perce les cuvettes des ${hingesTotal} charnières : Ø35 × 12 mm de profondeur, axe à ${fmt(HINGE_CUP_AXIS)} mm du chant côté charnières, à ${HINGE_EDGE} mm du haut et du bas de chaque porte, les autres réparties entre les deux.`,
        `Charnières ${types.map((x) => typeTxt[x]).join(', ')}.`,
        'Visse les embases sur la face intérieure des côtés (ou des montants), à 37 mm de l\'avant, à la hauteur exacte des cuvettes : reporte-la avec la porte tenue en place.',
        `Clipse les portes, puis règle les jeux à ${L.fronts.mount === 'inset' ? 2 : 3} mm avec les vis de réglage des charnières (profondeur, hauteur, côté).`,
        'Perce les poignées côté ouverture, vers 1 m du sol pour une grande porte.',
      ],
      tools: ['Mèche Forstner Ø35 avec butée (ou gabarit de perçage de charnières)', 'Perceuse', 'Tournevis cruciforme'],
      parts: ref('Porte'),
    });
  }

  // 12. Finition
  steps.push({
    title: 'Finition',
    items: [
      'Ponce l\'extérieur au grain 180, dépoussière.',
      mat?.kind === 'melamine' ? 'Mélaminé : pas de finition nécessaire, nettoie simplement les traces.' : 'Applique 2 à 3 couches d\'huile, de vernis ou de peinture, en égrenant au grain 240 entre les couches.',
    ],
    tools: ['Ponceuse orbitale', 'Pinceau ou chiffon', 'Abrasif 240'],
  });

  // 13. Installation
  const inst: string[] = ['Mets le meuble en place et cale-le pour qu\'il soit d\'aplomb dans les deux sens.'];
  if (H > 1200) inst.push('Fixe-le au mur avec les équerres anti-basculement, dans des chevilles adaptées au mur.');
  if (ctx.outOfSquare > 5) inst.push(`Les murs ont ${ctx.outOfSquare} mm de faux équerrage : ajuste une fileuse en reportant la forme du mur avec un compas, puis rabote-la.`);
  steps.push({ title: 'Installer le meuble', items: inst, tools: ['Niveau', 'Perceuse', ...(H > 1200 ? ['Chevilles adaptées au mur'] : [])] });

  const tools = [...new Set(steps.flatMap((s) => s.tools))];
  return { steps, tools };
}

function fmt(v: number) {
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ',');
}
