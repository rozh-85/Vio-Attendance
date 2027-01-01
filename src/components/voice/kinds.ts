import type { PointKind } from '@/services/voice/store';

/**
 * The page once asked for a problem, a suggestion and a good thing apart. It
 * now has one box, and only the texts from then still carry their kind.
 */
export const KIND_LABEL: Record<PointKind, { en: string; ku: string }> = {
  problem: { en: 'Problem', ku: 'کێشە' },
  idea: { en: 'Idea', ku: 'پێشنیار' },
  good: { en: 'Good', ku: 'شتی باش' },
};
