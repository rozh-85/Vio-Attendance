import { countsAsSale, isSparePart } from './options';
import { catalogImage, wholesaleFor } from './products';
import {
  DEFAULT_USD_RATE,
  PREVIOUS_USD_RATE,
  costsToKeep,
  isTracked,
  modelKey,
  ownCostOf,
  type ModelCost,
  type ProfitData,
} from './profit';
import type { SalesOrder } from './types';

/**
 * Costs that are not the catalogue's, for the owner to approve one by one on
 * the Products page. Nothing here saves anything: it compares the cost of
 * every product, and of every counted sale, with the wholesale price list at
 * today's dollar rate and lists what differs.
 */

/** One cost that would change: a product's, or one sold order's. */
export interface CostChange {
  /** `p:V521` for a product, `o:<order id>` for an order. */
  id: string;
  /** The order it is about; none for the product itself, whose cost is for new orders. */
  order?: SalesOrder;
  /** What it costs now — one piece of a product, all pieces of an order; null for none yet. */
  now: number | null;
  next: number;
  /** A product without a cost: how many sold orders get theirs from it. */
  waiting?: number;
}

/** Everything to approve about one model. */
export interface CostGroup {
  key: string;
  label: string;
  name: string;
  image: string;
  /** The catalogue's price of one piece in dollars; null when the cost comes from the owner's own product. */
  usd: number | null;
  /** False when only an older price list has the model. */
  listed: boolean;
  changes: CostChange[];
}

/** A colour, or other letters only, after a product's model: V-657W or V.801BLACK. */
const LETTERS = /^[A-Z]{1,5}$/;

/**
 * The product an order surely is: the seller wrote a product's model with only
 * letters after it — a colour, as V-657W or V.801BLACK — and no other product
 * fits as well.
 */
export function sureProduct(model: string, products: ModelCost[]): ModelCost | undefined {
  const key = modelKey(model);
  const fits = products.filter((p) => p.cost && p.key.length >= 4 && key.startsWith(p.key) && LETTERS.test(key.slice(p.key.length)));
  const longest = Math.max(0, ...fits.map((p) => p.key.length));
  const best = fits.filter((p) => p.key.length === longest);
  return best.length === 1 ? best[0] : undefined;
}

/** The dollar rate a cost would be the catalogue's at, when it is a round one: "100 $ = 150,000 IQD". */
export function impliedRate(cost: number, usd: number): number | null {
  const per100 = (cost / usd) * 100;
  const round = Math.round(per100 / 500) * 500;
  return round >= 130_000 && round <= 180_000 && Math.round((usd * round) / 100) === cost ? round : null;
}

export function checkCosts(orders: SalesOrder[], data: ProfitData, rate: number): CostGroup[] {
  const products = Object.values(data.models);
  // An order sold at an earlier dollar rate has the catalogue's cost of that day.
  const rates = new Set([rate, DEFAULT_USD_RATE, PREVIOUS_USD_RATE, ...products.flatMap((p) => (p.rate ? [p.rate] : []))]);
  const isCatalogues = (cost: number, usd: number, pieces: number) => [...rates].some((r) => Math.round(usd * r) * pieces === cost);
  const groups = new Map<string, CostGroup>();
  const add = (key: string, model: string, change: CostChange) => {
    const product = data.models[key];
    const item = wholesaleFor(key);
    const group: CostGroup = groups.get(key) ?? {
      key,
      label: product?.label || item?.model || model,
      name: product?.name || item?.name || '',
      image: product?.image || catalogImage(key),
      usd: item?.usd ?? null,
      listed: item?.listed ?? true,
      changes: [],
    };
    group.changes.push(change);
    groups.set(key, group);
  };

  const wrong = new Map<string, CostChange>();
  for (const p of products) {
    const usd = wholesaleFor(p.key)?.usd;
    if (usd === undefined) continue;
    const next = Math.round(usd * rate);
    if (p.cost === next) continue;
    const change: CostChange = { id: `p:${p.key}`, now: p.cost, next };
    wrong.set(p.key, change);
    add(p.key, p.label, change);
  }

  for (const order of [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (!countsAsSale(order.status) || !isTracked(order, data) || isSparePart(order)) continue;
    const pieces = order.quantity || 1;
    const written = modelKey(order.itemModel);
    if (!written) continue;
    const own = ownCostOf(order, data);
    const change = (key: string, now: number | null, next: number) =>
      add(key, order.itemModel.trim(), { id: `o:${order.id}`, order, now, next });
    if (own !== undefined) {
      const item = wholesaleFor(written);
      if (!item || isCatalogues(own, item.usd, pieces)) continue;
      change(data.models[written] ? written : item.key, own, Math.round(item.usd * rate) * pieces);
      continue;
    }
    const product = data.models[written];
    if (product) {
      const line = wrong.get(written);
      if (!line) continue;
      if (product.cost === null) {
        // Without a cost yet, the product's line covers its orders.
        line.waiting = (line.waiting ?? 0) + 1;
        continue;
      }
      const usd = wholesaleFor(written)!.usd;
      if (!isCatalogues(product.cost, usd, 1)) change(written, product.cost * pieces, Math.round(usd * rate) * pieces);
      continue;
    }
    const sure = sureProduct(order.itemModel, products);
    if (!sure?.cost) continue;
    const usd = wholesaleFor(sure.key)?.usd;
    change(sure.key, null, (usd === undefined ? sure.cost : Math.round(usd * rate)) * pieces);
  }

  const size = (g: CostGroup) => Math.max(...g.changes.map((c) => Math.abs(c.next - (c.now ?? 0))));
  return [...groups.values()].sort((a, b) => size(b) - size(a));
}

/**
 * What to save for the changes the owner approved, by id: the products at the
 * catalogue's cost for new orders, and exactly the approved orders. Every
 * other order of a changed product keeps the cost it had, as its own.
 */
export function approvedChanges(
  ids: ReadonlySet<string>,
  groups: CostGroup[],
  orders: SalesOrder[],
  data: ProfitData,
  rate: number,
): { products: ModelCost[]; orderCosts: Record<string, number>; sold: number } {
  const products: ModelCost[] = [];
  const kept: Record<string, number> = {};
  const approved: Record<string, number> = {};
  for (const g of groups)
    for (const c of g.changes) {
      if (!ids.has(c.id)) continue;
      if (c.order) approved[c.order.id] = c.next;
      else {
        Object.assign(kept, costsToKeep(orders, data, g.key));
        products.push({ ...data.models[g.key], cost: c.next, usd: g.usd, rate });
      }
    }
  return { products, orderCosts: { ...kept, ...approved }, sold: Object.keys(approved).length };
}

/** The loaded data with those changes in it, once they are saved. */
export function withChanges(data: ProfitData, changes: { products: ModelCost[]; orderCosts: Record<string, number> }): ProfitData {
  const now = new Date().toISOString();
  return {
    ...data,
    models: { ...data.models, ...Object.fromEntries(changes.products.map((m) => [m.key, { ...m, updatedAt: now }])) },
    orderCosts: { ...data.orderCosts, ...changes.orderCosts },
  };
}

// ── Costs the owner looked at and keeps ──────────────────────────────────────

const KEPT = 'vio.costCheck.kept';

/** Change id → the cost it had when the owner chose to keep it; this browser only. */
export type KeptCosts = Record<string, number | null>;

export function readKept(): KeptCosts {
  try {
    return (JSON.parse(localStorage.getItem(KEPT) ?? '{}') ?? {}) as KeptCosts;
  } catch {
    return {};
  }
}

export function writeKept(kept: KeptCosts): void {
  try {
    localStorage.setItem(KEPT, JSON.stringify(kept));
  } catch {
    // Storage blocked: they are listed again next time.
  }
}

/** A kept cost stays out of the list while it is still the one that was kept. */
export const isKept = (change: CostChange, kept: KeptCosts): boolean => change.id in kept && kept[change.id] === change.now;
