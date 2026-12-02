import type { PosItem, PosVariant, Sale, SaleLine } from './types';

/**
 * Stock (supabase/pos-stock.sql): each item and colour has one count, and
 * what is left is always worked out from it —
 *
 *   left = the count − pieces sold since the count + pieces returned since
 *
 * An item with no count has none left. When no item has a count at all, stock
 * is not kept and the till sells as before.
 */

/** One item and colour on the shelf, as pos_stock returns it. */
export interface StockRow {
  itemId: string;
  /** '' for an item with one colour. */
  color: string;
  counted: number;
  countedAt: string;
  sold: number;
  returned: number;
  left: number;
  /** Sold since the start of the day asked for. */
  soldToday: number;
  note: string;
}

/** A new count from the owner. */
export interface StockCount {
  itemId: string;
  color: string;
  qty: number;
}

/** One item and colour; the till keeps one line per code and colour, stock one per colour. */
export const stockKey = (itemId: string, color: string): string => `${itemId}|${color}`;

export const keyOf = (item: Pick<PosItem, 'id'>, variant?: Pick<PosVariant, 'color'>): string => stockKey(item.id, variant?.color ?? '');

/** Pieces left to sell of each item and colour; null when stock is not kept. */
export type Shelf = ReadonlyMap<string, number> | null;

export function toStockRows(raw: unknown): StockRow[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((r: Partial<StockRow>) => ({
    itemId: String(r.itemId ?? ''),
    color: String(r.color ?? ''),
    counted: Number(r.counted) || 0,
    countedAt: String(r.countedAt ?? ''),
    sold: Number(r.sold) || 0,
    returned: Number(r.returned) || 0,
    left: Number(r.left) || 0,
    soldToday: Number(r.soldToday) || 0,
    note: String(r.note ?? ''),
  }));
}

/** Pieces of each item and colour on these lines. */
export function piecesByKey(lines: Pick<SaleLine, 'itemId' | 'color' | 'qty'>[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const l of lines) {
    const key = stockKey(l.itemId, l.color);
    map.set(key, (map.get(key) ?? 0) + l.qty);
  }
  return map;
}

/** Pieces a sale still has out of the shop: sold less returned. */
function keptBy(sale: Sale): Map<string, number> {
  const map = new Map<string, number>();
  for (const l of sale.lines) {
    const back = sale.returns.reduce((sum, r) => sum + r.lines.filter((b) => b.id === l.id).reduce((s, b) => s + b.qty, 0), 0);
    const key = stockKey(l.itemId, l.color);
    map.set(key, (map.get(key) ?? 0) + l.qty - back);
  }
  return map;
}

/**
 * The shelf as the till sees it: what the server last said, less the sales
 * still waiting on this device (the server has not counted those yet).
 */
export function shelfOf(rows: StockRow[] | null, waiting: Sale[] = []): Shelf {
  if (!rows?.length) return null;
  const map = new Map(rows.map((r) => [stockKey(r.itemId, r.color), r.left]));
  for (const sale of waiting) {
    if (sale.deletedAt) continue;
    for (const [key, n] of keptBy(sale)) map.set(key, (map.get(key) ?? 0) - n);
  }
  return map;
}

/** Pieces on the shelf; Infinity when stock is not kept. */
export const onShelf = (shelf: Shelf, key: string): number => (shelf ? (shelf.get(key) ?? 0) : Infinity);

// ── Invoices: what can still go on them ─────────────────────────────────────

/** The shelf with more on it: the pieces a sale being changed holds already. */
export function plus(shelf: Shelf, extra: Map<string, number>): Shelf {
  if (!shelf) return null;
  const map = new Map(shelf);
  for (const [key, n] of extra) map.set(key, (map.get(key) ?? 0) + n);
  return map;
}

type Stocked = Pick<PosItem, 'id' | 'variants'>;

/**
 * Pieces of an item that can still go on an invoice, after what the invoices
 * hold (`taken`, from piecesByKey): of one colour, or with colour '' of any —
 * a line whose colour is chosen later takes one of the item's pieces, so a
 * colour never has more free than the item as a whole. Infinity when stock
 * is not kept.
 */
export function freeFor(shelf: Shelf, taken: Map<string, number>, item: Stocked, color: string): number {
  if (!shelf) return Infinity;
  const has = (c: string) => (shelf.get(stockKey(item.id, c)) ?? 0) - (taken.get(stockKey(item.id, c)) ?? 0);
  if (!item.variants?.length) return has('');
  const colours = [...new Set(item.variants.map((v) => v.color))];
  const total = colours.reduce((n, c) => n + has(c), 0) - (taken.get(stockKey(item.id, '')) ?? 0);
  return color ? Math.min(has(color), total) : total;
}

/** The pieces a line holds, taken back off the invoices. */
function without(taken: Map<string, number>, line: Pick<SaleLine, 'itemId' | 'color' | 'qty'>): Map<string, number> {
  const key = stockKey(line.itemId, line.color);
  return new Map(taken).set(key, (taken.get(key) ?? 0) - line.qty);
}

export interface LineStock {
  /** The most pieces the line may have. */
  max: number;
  /** Fewer are free than the line asks for: how many it may have. */
  short: number | null;
  /** How many the line may have in each colour, for choosing one. */
  colorLeft?: (color: string) => number;
}

/** What a line may have, with `taken` holding every invoice's pieces, this line's too. */
export function lineStock(line: SaleLine, items: PosItem[], shelf: Shelf, taken: Map<string, number>): LineStock {
  const item = items.find((i) => i.id === line.itemId);
  if (!shelf || !item) return { max: 999, short: null };
  const free = freeFor(shelf, taken, item, line.color);
  const others = without(taken, line);
  return {
    max: line.qty + free,
    short: free < 0 ? Math.max(0, line.qty + free) : null,
    colorLeft: item.variants?.length ? (color) => freeFor(shelf, others, item, color) : undefined,
  };
}

/** The lines that ask for more than is free, one for each item and colour, with what they may have. */
export function shortLines(lines: SaleLine[], items: PosItem[], shelf: Shelf, taken: Map<string, number>): { line: SaleLine; left: number }[] {
  if (!shelf) return [];
  const seen = new Set<string>();
  const short: { line: SaleLine; left: number }[] = [];
  for (const line of lines) {
    const key = stockKey(line.itemId, line.color);
    if (seen.has(key)) continue;
    seen.add(key);
    const { short: left } = lineStock(line, items, shelf, taken);
    if (left !== null) short.push({ line, left });
  }
  return short;
}

/** "V-400 (2), V-233B (0)": what is short, for a message. */
export const shortText = (short: { line: SaleLine; left: number }[]): string => short.map((s) => `${s.line.code} (${s.left})`).join(', ');

// ── With no server: the same sums as pos_stock_tally ─────────────────────────

export interface StoredCount {
  itemId: string;
  color: string;
  counted: number;
  countedAt: string;
  note: string;
}

export function tallyStock(counts: StoredCount[], sales: Sale[], day?: Date): StockRow[] {
  const live = sales.filter((s) => !s.deletedAt);
  const at = (iso: string) => new Date(iso).getTime();
  return counts
    .map((c) => {
      const key = stockKey(c.itemId, c.color);
      const from = at(c.countedAt);
      let sold = 0;
      let returned = 0;
      let soldToday = 0;
      for (const s of live) {
        for (const l of s.lines) {
          if (stockKey(l.itemId, l.color) !== key) continue;
          if (at(s.soldAt) >= from) sold += l.qty;
          if (day && at(s.soldAt) >= day.getTime()) soldToday += l.qty;
          for (const r of s.returns) if (at(r.at) >= from) returned += r.lines.filter((b) => b.id === l.id).reduce((n, b) => n + b.qty, 0);
        }
      }
      return { ...c, sold, returned, left: c.counted - sold + returned, soldToday };
    })
    .sort((a, b) => a.itemId.localeCompare(b.itemId) || a.color.localeCompare(b.color));
}

// ── The owner's stock page ───────────────────────────────────────────────────

/** One item and colour on the stock page. */
export interface StockLine {
  key: string;
  itemId: string;
  color: string;
  code: string;
  name: string;
  category: string;
  image: string;
  /** Hidden on the till. */
  hidden: boolean;
  /** Its count; null when it was never counted. */
  row: StockRow | null;
  left: number;
}

/**
 * Every item and colour on the till, in price-list order, with its count;
 * a hidden item only when it has one, and counts of items no longer on the
 * price list at the end.
 */
export function stockLines(items: PosItem[], rows: StockRow[]): StockLine[] {
  const byKey = new Map(rows.map((r) => [stockKey(r.itemId, r.color), r]));
  const used = new Set<string>();
  const lines: StockLine[] = [];
  for (const item of items) {
    for (const v of item.variants ?? [undefined]) {
      const key = keyOf(item, v);
      const row = byKey.get(key) ?? null;
      if ((item.hidden && !row) || used.has(key)) continue;
      used.add(key);
      lines.push({
        key,
        itemId: item.id,
        color: v?.color ?? '',
        code: v?.code ?? item.model,
        name: item.name,
        category: item.category,
        image: v?.image ?? item.image,
        hidden: !!item.hidden,
        row,
        left: row?.left ?? 0,
      });
    }
  }
  for (const [key, row] of byKey) {
    if (used.has(key)) continue;
    lines.push({ key, itemId: row.itemId, color: row.color, code: row.itemId.toUpperCase(), name: '', category: '', image: '', hidden: true, row, left: row.left });
  }
  return lines;
}
