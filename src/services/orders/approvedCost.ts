import { approvedChanges, checkCosts, withChanges } from './costCheck';
import { dollarPrices, wholesaleFor } from './products';
import type { ProfitData } from './profit';
import { getProfitStore } from './profitStore';
import type { SalesOrder } from './types';

/**
 * One correction the owner approved outside the app, on 29 December 2026: the
 * V-521 had 166,000 IQD typed as its cost, so the one sold for 160,000 showed
 * a loss of 6,000. Its catalogue cost is $85 = 134,300 IQD. Only that product
 * cost and that sale change, once; any other cost waits under Check costs.
 */
const APPROVED = { model: 'V521', was: 166_000, now: 134_300, soldFor: 160_000, at: '2026-12-29T09:15:00.000Z' };

/** Saves the approved correction where it is still due, and answers the data with it. */
export async function saveApprovedCost(orders: SalesOrder[], data: ProfitData): Promise<ProfitData> {
  const { rate } = dollarPrices(data.models);
  const before = (time: string) => Date.parse(time) < Date.parse(APPROVED.at);
  const groups = checkCosts(orders, data, rate).filter((g) => wholesaleFor(g.key)?.key.startsWith(APPROVED.model));
  const ids = new Set(
    groups.flatMap((g) =>
      g.changes
        .filter((c) => c.now === APPROVED.was && c.next === APPROVED.now)
        .filter((c) => (c.order ? c.order.totalPrice === APPROVED.soldFor && before(c.order.createdAt) : before(data.models[g.key].updatedAt)))
        .map((c) => c.id),
    ),
  );
  if (!ids.size) return data;
  const changes = approvedChanges(ids, groups, orders, data, rate);
  try {
    const store = getProfitStore();
    await store.setOrderCosts(changes.orderCosts);
    await store.saveModels(changes.products);
    return withChanges(data, changes);
  } catch {
    // Not saved, so not shown as if it were: it is tried again on the next load.
    return data;
  }
}
