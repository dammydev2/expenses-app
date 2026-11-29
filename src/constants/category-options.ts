/**
 * Choices offered when adding or editing a category.
 * Icons are MaterialCommunityIcons names (checked against the glyph map in a test).
 * Colours are the validated chart palette plus the neutral grey, stored as the LIGHT hex.
 */
import { CATEGORICAL, NEUTRAL } from '@/constants/chart-palette';

export const CATEGORY_ICONS = [
  // Home and bills
  'home', 'lightning-bolt', 'water', 'fire', 'wifi', 'cellphone', 'television', 'sofa',
  'hammer-wrench', 'shield-check',
  // Food
  'cart', 'basket', 'silverware-fork-knife', 'coffee', 'glass-cocktail', 'food-apple',
  // Getting around
  'car', 'gas-station', 'bus', 'train', 'bike', 'airplane', 'parking', 'taxi',
  // Health and personal
  'medical-bag', 'pill', 'tooth', 'dumbbell', 'content-cut', 'lipstick', 'tshirt-crew',
  // Family
  'baby-carriage', 'school', 'paw', 'gift', 'heart', 'hand-heart',
  // Leisure
  'movie-open', 'music', 'gamepad-variant', 'book-open-variant', 'beach', 'ticket',
  // Money
  'autorenew', 'bank', 'credit-card', 'cash', 'piggy-bank', 'receipt', 'briefcase',
  // Other
  'shopping', 'package-variant', 'tag', 'dots-horizontal',
] as const;

export type CategoryColorOption = { light: string; label: string };

export const CATEGORY_COLORS: CategoryColorOption[] = [
  ...CATEGORICAL.map((c) => ({ light: c.light, label: c.name })),
  { light: NEUTRAL.light, label: 'grey' },
];

/**
 * A colour for a new category: the palette hue used by the fewest active categories
 * (first in palette order on a tie). Grey is never suggested, since grey categories are
 * grouped into "Other" on the charts.
 */
export function suggestCategoryColor(usedColors: readonly string[]): string {
  const counts = new Map<string, number>(CATEGORICAL.map((c) => [c.light, 0]));
  for (const color of usedColors) {
    const key = color.toLowerCase();
    if (counts.has(key)) counts.set(key, counts.get(key)! + 1);
  }
  let best: string = CATEGORICAL[0].light;
  for (const { light } of CATEGORICAL) {
    if (counts.get(light)! < counts.get(best)!) best = light;
  }
  return best;
}
