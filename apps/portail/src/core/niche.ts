import type { Mm, Warning } from './types';

/**
 * Espace disponible entre deux murs. Les murs sont rarement d'équerre :
 * on mesure la largeur en haut, au milieu et en bas, et la hauteur à gauche et à droite.
 */
export interface Niche {
  widthTop: Mm;
  widthMiddle: Mm;
  widthBottom: Mm;
  heightLeft: Mm;
  heightRight: Mm;
  depth: Mm;
  /** Jeu de pose de chaque côté (gauche et droite). */
  sideClearance: Mm;
  /** Jeu de pose en haut (le meuble est posé au sol). */
  topClearance: Mm;
  /** Plafond en pente (sous-pente) : le meuble suit les deux hauteurs au lieu de prendre la plus petite. */
  followSlope?: boolean;
}

export interface NicheFit {
  width: Mm;
  height: Mm;
  depth: Mm;
  outOfSquareWidth: Mm;
  outOfSquareHeight: Mm;
  warnings: Warning[];
}

/** Seuil au-delà duquel on conseille une fileuse ou un chant à scribe. */
export const OUT_OF_SQUARE_THRESHOLD: Mm = 5;

export function fitNiche(n: Niche): NicheFit {
  const widths = [n.widthTop, n.widthMiddle, n.widthBottom].filter((v) => v > 0);
  const heights = [n.heightLeft, n.heightRight].filter((v) => v > 0);
  const warnings: Warning[] = [];

  if (widths.length === 0 || heights.length === 0 || n.depth <= 0) {
    return {
      width: 0,
      height: 0,
      depth: 0,
      outOfSquareWidth: 0,
      outOfSquareHeight: 0,
      warnings: [{ level: 'error', message: 'Renseigne au moins une largeur, une hauteur et la profondeur de la niche.' }],
    };
  }

  const minW = Math.min(...widths);
  const minH = Math.min(...heights);
  const outW = Math.max(...widths) - minW;
  const outH = Math.max(...heights) - minH;

  const width = round1(minW - 2 * n.sideClearance);
  const height = round1(minH - n.topClearance);

  if (outW > OUT_OF_SQUARE_THRESHOLD) {
    warnings.push({
      level: 'warning',
      message: `Les murs ont ${round1(outW)} mm d'écart en largeur : prévois une fileuse ou un côté à ajuster au mur pour fermer le jour.`,
    });
  }
  if (outH > OUT_OF_SQUARE_THRESHOLD && !n.followSlope) {
    warnings.push({
      level: 'warning',
      message: `Le plafond ou le sol a ${round1(outH)} mm d'écart : prévois des pieds réglables ou une plinthe à ajuster.`,
    });
  }

  return { width, height, depth: n.depth, outOfSquareWidth: round1(outW), outOfSquareHeight: round1(outH), warnings };
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
