import reference from '@/services/catalog/reference.json';
import catalog2026Data from '@/services/catalog/catalog2026.json';
import wholesale2026Data from '@/services/catalog/wholesale2026.json';
import { DEFAULT_USD_RATE, atOldRate, modelKey, type ModelCost } from './profit';

/**
 * The Vio catalogue's products by model, for a photo and a name next to a
 * model on the products list and on the seller's model search. The photos ship
 * with the app (public/catalog-assets), so sellers see them without reading
 * the owner's catalog.
 */
export interface CatalogItem {
  key: string;
  /** The model as the catalogue writes it, e.g. V-400. */
  model: string;
  /** e.g. Air Fryer. */
  name: string;
  image: string;
  /** The catalogue's group, e.g. Air Fryer. */
  group: string;
  /** The item type in the words the order form uses, when it is clear. */
  typeKu: string;
}

/** Catalogue groups whose order-form type is plain; the rest keep the English name. */
const TYPE_KU: Record<string, string> = {
  'ref-air-fryer': 'ئایەرفرای',
  'ref-chopper': 'چوپەر',
  'ref-coffee-maker': 'جیهازی قاوە',
  'ref-heater': 'هیتەر',
  'ref-iron': 'ئوتوو',
  'ref-oven': 'فرن',
  'ref-stand-mixer': 'عەجانە',
  'ref-tea-maker': 'سەماوەر',
};

const data = reference as unknown as {
  categories: { id: string; name: string }[];
  products: { sku: string; name: string; categoryId: string; mainImage: string; status?: string }[];
};

let byKey: Map<string, CatalogItem> | null = null;

function index(): Map<string, CatalogItem> {
  if (byKey) return byKey;
  const groups = new Map(data.categories.map((c) => [c.id, c.name]));
  // An old blender is written V631 and the vacuum cleaner V-631: the model
  // spelt as the 2026 catalogue has it is the one meant.
  const current = new Set((catalog2026Data as { products: { model: string }[] }).products.map((p) => p.model));
  byKey = new Map();
  for (const p of data.products) {
    const key = modelKey(p.sku);
    if (!key || (byKey.has(key) && !current.has(p.sku))) continue;
    byKey.set(key, {
      key,
      model: p.sku,
      name: p.name,
      image: p.mainImage?.startsWith('/') ? p.mainImage : '',
      group: groups.get(p.categoryId) ?? '',
      typeKu: TYPE_KU[p.categoryId] ?? '',
    });
  }
  return byKey;
}

export function catalogItems(): CatalogItem[] {
  return [...index().values()];
}

export function catalogItem(keyOrModel: string): CatalogItem | undefined {
  return index().get(modelKey(keyOrModel));
}

/** One product of the 2026 catalogues: model, name and type, no price. */
export interface Catalog2026Item {
  key: string;
  model: string;
  name: string;
  type: string;
}

/** Every model of the 2026 catalogues (scripts/import-catalog-2026.py and import-wholesale-2026.py). */
export function catalog2026(): Catalog2026Item[] {
  return (catalog2026Data as { products: { model: string; name: string; type: string }[] }).products.map((p) => ({
    key: modelKey(p.model),
    model: p.model,
    name: p.name,
    type: p.type,
  }));
}

/** One product of the wholesale (jumla) price list, with its price in dollars. */
export interface Wholesale2026Item extends Catalog2026Item {
  /** The wholesale price of one piece, in US dollars. */
  usd: number;
  /**
   * False for a model only an older list had. Its last price still gives a
   * product already on the owner's list its cost, but it is not offered as new.
   */
  listed: boolean;
}

interface WholesaleRow {
  model: string;
  name: string;
  usd: number;
}

const wholesaleData = wholesale2026Data as { products: WholesaleRow[]; earlier: WholesaleRow[] };

let wholesaleItems: Wholesale2026Item[] | null = null;

/**
 * Every model of the newest wholesale price list (scripts/import-wholesale-2026.py),
 * named and typed as in the 2026 catalogue, in its page order; then the models
 * only older lists had.
 */
export function wholesale2026(): Wholesale2026Item[] {
  if (wholesaleItems) return wholesaleItems;
  const named = new Map(catalog2026().map((c) => [c.key, c]));
  const item = (p: WholesaleRow, listed: boolean): Wholesale2026Item => {
    const key = modelKey(p.model);
    const known = named.get(key);
    return { key, model: known?.model ?? p.model, name: known?.name ?? p.name, type: known?.type ?? '', usd: p.usd, listed };
  };
  wholesaleItems = [...wholesaleData.products.map((p) => item(p, true)), ...wholesaleData.earlier.map((p) => item(p, false))];
  return wholesaleItems;
}

/** Ways a colour is written at the end of a model, and the letter the catalogue has for it. */
const COLOURS: Record<string, string> = {
  BLACK: 'B', BACK: 'B', B: 'B', WHITE: 'W', W: 'W', GREY: 'G', GRAY: 'G', GREEN: 'G', G: 'G', DG: 'DG', LG: 'LG',
  SILVER: 'S', S: 'S', PURPLE: 'P', PINK: 'P', P: 'P', BEIGE: 'K', CREAM: 'K', K: 'K', RED: 'R', R: 'R', BLUE: 'BLUE',
};
const COLOUR_ADDED = new RegExp(`^(.*\\d.*?)(${Object.keys(COLOURS).sort((a, b) => b.length - a.length).join('|')})$`);

/** Pictures of colours the catalogue shows on one card: the till has a photo of each. */
const COLOUR_PICTURES: Record<string, string> = {
  V302S: '/catalog-assets/v-302s-8f71b4245ffc.jpg',
  V655B: '/pos-items/v-655-v-655-black-640.webp',
  V656B: '/pos-items/v-656-v-656-black-640.webp',
  V657B: '/pos-items/v-657-v-657-black-640.webp',
  V1001B: '/pos-items/v-1001-b-640.webp',
  V1001G: '/pos-items/v-1001-g-640.webp',
  V1001R: '/pos-items/v-1001-r-640.webp',
  DGLUNGO: '/pos-items/dg-lungo-640.webp',
};

/** A model split from its colour: V-801 BLACK → V801, B. V-100 B PRO and V-100 10L LG PRO are both V100. */
function splitColour(key: string): { base: string; colour: string } {
  const plain = key.replace(/(\d.*)PRO$/, '$1');
  const m = COLOUR_ADDED.exec(plain);
  const base = m ? m[1] : plain;
  return { base: base.replace(/^(V\d{3})10L$/, '$1'), colour: m ? COLOURS[m[2]] : '' };
}

let families: Map<string, CatalogItem[]> | null = null;

/**
 * The catalogue's products a model stands for when it is not written as the
 * catalogue has it: without its colour (V-801 is V-801B, K and W), with one
 * the catalogue does not write (V-657W is V-657), or without its V (502). A
 * model the catalogue has is only ever itself: V-501S is not V-501. The one
 * of the same colour comes first.
 */
function sameModel(key: string): CatalogItem[] {
  const written = /^\d{3,4}[A-Z]*$/.test(key) ? `V${key}` : key;
  const exact = index().get(written);
  if (exact) return [exact];
  if (!/\d{2}/.test(written)) return [];
  if (!families) {
    families = new Map();
    for (const item of index().values()) {
      const { base } = splitColour(item.key);
      families.set(base, [...(families.get(base) ?? []), item]);
    }
  }
  const { base, colour } = splitColour(written);
  const root = families.has(written) ? written : base;
  // V-517 alone is a kettle (A) or a toaster (B): letters that are no colour are other products.
  const lettered = [...index().values()].filter((i) => i.key.startsWith(root) && /^[A-Z]+$/.test(i.key.slice(root.length)));
  const other = (i: CatalogItem) => {
    const rest = splitColour(i.key).base.slice(root.length);
    return rest !== '' && !(rest in COLOURS);
  };
  if (lettered.some(other)) return lettered.length === 1 ? lettered : [];
  const found = families.get(root) ?? [];
  const rank = (i: CatalogItem) => (splitColour(i.key).colour === colour ? 0 : i.key === base ? 1 : 2);
  return [...found].sort((a, b) => rank(a) - rank(b));
}

/** The catalogue's product for a model, however its colour is written. */
export function catalogMatch(keyOrModel: string): CatalogItem | undefined {
  const key = modelKey(keyOrModel);
  const item = sameModel(key)[0];
  // "Vio Novo Tea Maker · Grey" names a colour that may not be the one written.
  return item && item.key !== key ? { ...item, name: item.name.split(' · ')[0] } : item;
}

/** A model's place on the wholesale price list, however its colour is written: only when every colour costs the same. */
export function wholesaleFor(keyOrModel: string): Wholesale2026Item | undefined {
  const key = modelKey(keyOrModel);
  const exact = wholesale2026().find((w) => w.key === key);
  if (exact) return exact;
  const keys = new Set(sameModel(key).map((i) => i.key));
  const found = wholesale2026().filter((w) => keys.has(w.key));
  return found.every((w) => w.usd === found[0].usd) ? found[0] : undefined;
}

/** The catalogue's picture of a model, in its own colour where there is one; '' for none. */
export function catalogImage(keyOrModel: string): string {
  const key = modelKey(keyOrModel);
  const exact = index().get(key)?.image;
  if (exact) return exact;
  const { base, colour } = splitColour(key);
  return COLOUR_PICTURES[key] ?? COLOUR_PICTURES[base + colour] ?? catalogMatch(key)?.image ?? '';
}

/** A product's price in dollars and the IQD for one dollar its cost is at. */
export interface DollarPrice {
  usd: number;
  rate: number;
}

/** The value seen most often, or undefined for none. */
function mostCommon(values: number[]): number | undefined {
  const count = new Map<number, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  let best: number | undefined;
  let most = 0;
  for (const [v, n] of count)
    if (n > most) {
      best = v;
      most = n;
    }
  return best;
}

/**
 * Every product priced in dollars, and the dollar rate most of them are at.
 * A product's dollar price is the one saved with it; a product of the
 * wholesale list saved before dollar prices were kept counts too while its
 * cost is still its list price × the one rate the list's products share
 * (158,000 per 100 $ to start with) — a cost written by hand
 * almost never lands exactly on that.
 */
export function dollarPrices(models: Record<string, ModelCost>): { prices: Map<string, DollarPrice>; rate: number } {
  const listRate = mostCommon(
    Object.values(models).flatMap((m) => {
      const usd = wholesaleFor(m.key)?.usd;
      if (m.usd !== null || !usd || !m.cost) return [];
      const rate = m.cost / usd;
      return Number.isInteger(rate) ? [rate] : [];
    }),
  );
  const prices = new Map<string, DollarPrice>();
  for (const m of Object.values(models)) {
    if (m.usd !== null && m.rate) prices.set(m.key, { usd: m.usd, rate: m.rate });
    else {
      const usd = wholesaleFor(m.key)?.usd;
      if (usd && listRate && m.cost === Math.round(usd * listRate)) prices.set(m.key, { usd, rate: listRate });
    }
  }
  // A product still at the rate from before the change counts at the one it is moving to.
  const today = [...prices].map(([key, p]) => (atOldRate(models[key], p.rate) ? DEFAULT_USD_RATE : p.rate));
  return { prices, rate: mostCommon(today) ?? DEFAULT_USD_RATE };
}
