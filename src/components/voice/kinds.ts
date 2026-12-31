import type { ReactElement, SVGProps } from 'react';
import { AlertTriangle, Lightbulb, ThumbsUp } from '@/components/icons';
import type { PointKind } from '@/services/voice/store';

/**
 * The three kinds of point, in the order both pages show them, each with one
 * icon and one colour: the employee and the owner see the same thing.
 */
export const KINDS: {
  id: PointKind;
  icon: (p: SVGProps<SVGSVGElement>) => ReactElement;
  /** Behind and on the icon. */
  tint: string;
  /** The name of the owner's column; short, four tabs share a phone's width. */
  label: string;
}[] = [
  { id: 'problem', icon: AlertTriangle, tint: 'bg-rose-50 text-rose-600', label: 'Problems' },
  { id: 'idea', icon: Lightbulb, tint: 'bg-amber-50 text-amber-700', label: 'Ideas' },
  { id: 'good', icon: ThumbsUp, tint: 'bg-emerald-50 text-emerald-700', label: 'Good' },
];
