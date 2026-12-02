import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { ArrowLeft, CheckCircle, ChevronDown, Phone, Plus, Printer, User, X } from '@/components/icons';
import { latinDigits, normalizePhone } from '@/services/repairs/logic';
import { MAX_OPEN, MIN_OPEN, changeLine, isEmpty, removeLine, type Cart, type Desk } from '@/services/pos/cart';
import type { PosLang, PosText } from '@/services/pos/i18n';
import { discountOf, lineTotal, num, phoneOk, piecesOf, saleLabel, subtotalOf, totalOf, usd } from '@/services/pos/logic';
import { lineStock, type Shelf } from '@/services/pos/stock';
import type { PaidIn, PosItem, Sale } from '@/services/pos/types';
import { cn } from '@/utils/cn';
import { LineEditor } from './Lines';
import { Labelled, Notice, PosDialog, Segmented, field, ltrText } from './ui';

/** Every open invoice, one quiet tab each: the customer, and the total once there is one. The open one has an × to remove it. */
export function CustomerTabs({ desk, saving, errors, onChoose, onAdd, onRemove, t }: {
  desk: Desk;
  saving: ReadonlySet<string>;
  errors: Record<string, string>;
  onChoose: (id: string) => void;
  onAdd: () => void;
  /** Takes the customer away; an empty place is kept when only two are left. */
  onRemove: (id: string) => void;
  t: PosText;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState<string | null>(null);
  // The open invoice stays in sight when there are more than fit.
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [desk.active, desk.carts.length]);
  return (
    <div className="flex shrink-0 items-center gap-2 px-3 py-2.5">
      <div ref={list} role="tablist" aria-label={t.invoice} className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {desk.carts.map((c) => {
          const on = c.id === desk.active;
          const busy = saving.has(c.id);
          const bad = !busy && !!errors[c.id];
          const name = c.customerName.trim() || t.customerNo(c.no);
          const total = c.lines.length ? num(totalOf(c.lines)) : '';
          const removable = on && !busy && (desk.carts.length > MIN_OPEN || !isEmpty(c));
          return (
            <div
              key={c.id}
              className={cn(
                'flex h-9 min-w-0 shrink-0 grow basis-auto items-center rounded-lg transition',
                on ? 'bg-raised shadow-sm ring-1 ring-slate-200/80' : 'hover:bg-white/50',
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={on}
                title={total ? `${name} · ${total} IQD` : name}
                onClick={() => onChoose(c.id)}
                className={cn(
                  'flex h-full min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap text-sm font-semibold',
                  removable ? 'ps-3 pe-1' : 'px-3',
                  on ? 'text-ink-900' : 'text-ink-500 hover:text-ink-900',
                )}
              >
                {(busy || bad) && (
                  <span className={cn('size-2 shrink-0 rounded-full', busy ? 'animate-pulse bg-amber-500' : 'bg-rose-500')}>
                    <span className="sr-only">{busy ? t.saving : t.notSaved}</span>
                  </span>
                )}
                <span dir="auto" className="max-w-36 truncate">
                  {name}
                </span>
                {total && <span className={cn('text-xs font-semibold tabular-nums', ltrText, on ? 'text-brand-600' : 'text-ink-400')}>{total}</span>}
              </button>
              {removable && (
                <button
                  type="button"
                  title={t.removeCustomer}
                  aria-label={`${t.removeCustomer}: ${name}`}
                  onClick={() => (isEmpty(c) ? onRemove(c.id) : setAsking(c.id))}
                  className="me-1 grid size-7 shrink-0 place-items-center rounded-md text-ink-400 transition hover:bg-brand-50 hover:text-brand-700"
                >
                  <X width={15} height={15} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {desk.carts.length < MAX_OPEN && (
        <button
          type="button"
          title={t.addCustomer}
          aria-label={t.addCustomer}
          onClick={onAdd}
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-ink-500 transition hover:bg-brand-50 hover:text-brand-700"
        >
          <Plus width={18} height={18} />
        </button>
      )}
      {asking && (
        <PosDialog
          title={t.removeTitle}
          hint={t.clearHint}
          onClose={() => setAsking(null)}
          actions={
            <>
              <Button variant="outline" onClick={() => setAsking(null)}>
                {t.cancel}
              </Button>
              <Button
                onClick={() => {
                  onRemove(asking);
                  setAsking(null);
                }}
              >
                {t.removeYes}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

/** The invoice beside the items: the customer, the lines, the total, and saving it. */
export function Bill({ cart, change, deskSize, rate, items, shelf, taken, last, saving, error, checked, onSave, onPrint, onClose, onBack, findCustomer, open, tabs, lang, t }: {
  cart: Cart;
  change: (fn: (cart: Cart) => Cart) => void;
  deskSize: number;
  rate: number;
  items: PosItem[];
  /** What the shelf holds; null when stock is not kept. */
  shelf: Shelf;
  /** What every open invoice holds, this one too. */
  taken: Map<string, number>;
  /** The sale just saved, for printing it again. */
  last: Sale | null;
  saving: boolean;
  error: string;
  /** Saving was tried, so what is missing is pointed out. */
  checked: boolean;
  onSave: (print: boolean) => void;
  onPrint: (sale: Sale) => void;
  /** Empties (or closes) this invoice. */
  onClose: () => void;
  /** Closes the invoice on a phone. */
  onBack: () => void;
  /** Who bought with this mobile before. */
  findCustomer: (phone: string) => Promise<{ name: string; address: string } | null>;
  open: boolean;
  tabs: ReactNode;
  lang: PosLang;
  t: PosText;
}) {
  const [asking, setAsking] = useState(false);
  const [more, setMore] = useState(false);
  const subtotal = subtotalOf(cart.lines);
  const discount = discountOf(cart.lines);
  const total = totalOf(cart.lines);
  const nameBad = checked && !cart.customerName.trim();
  const phoneBad = checked && !phoneOk(cart.customerPhone);
  const closable = !isEmpty(cart) || deskSize > MIN_OPEN;
  const setLines = (fn: (lines: Cart['lines']) => Cart['lines']) => change((c) => ({ ...c, lines: fn(c.lines) }));

  useEffect(() => setMore(false), [cart.id]);

  /** A whole mobile number fills in the name it bought with before. */
  async function phoneTyped(value: string) {
    change((c) => ({ ...c, customerPhone: value }));
    if (cart.customerName.trim() || !/^07\d{9}$/.test(normalizePhone(value))) return;
    const found = await findCustomer(normalizePhone(value));
    if (!found) return;
    change((c) =>
      c.customerName.trim() || normalizePhone(c.customerPhone) !== normalizePhone(value)
        ? c
        : { ...c, customerName: found.name, customerAddress: c.customerAddress || found.address },
    );
  }

  return (
    <section
      aria-label={t.invoice}
      className={cn(
        'min-h-0 min-w-0 flex-col bg-card md:flex md:rounded-2xl md:border md:border-slate-200/80 md:shadow-sm',
        open ? 'fixed inset-0 z-40 flex md:static md:z-auto' : 'hidden',
      )}
    >
      <button type="button" onClick={onBack} className="flex h-12 shrink-0 items-center gap-2 border-b border-slate-200 px-4 text-sm font-semibold text-ink-600 md:hidden">
        <ArrowLeft width={17} height={17} className="rtl:rotate-180" /> {t.backToItems}
      </button>
      <div className="border-b border-slate-200">{tabs}</div>

      {last && (
        <div role="status" className="flex shrink-0 items-center gap-2.5 border-b border-emerald-100 bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-800">
          <CheckCircle width={17} height={17} className="shrink-0" />
          <span className="min-w-0 flex-1">
            {t.saved(saleLabel(last))}
            {last.pending && <span className="ms-2 font-medium text-amber-700">{t.notSent}</span>}
          </span>
          <button type="button" onClick={() => onPrint(last)} className="shrink-0 rounded-lg px-2.5 py-1.5 transition hover:bg-emerald-100">
            {t.printAgain}
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin]">
        <div className="px-4 pb-4 pt-3.5">
          <div className="mb-2.5 flex min-h-8 items-center justify-between gap-3">
            <h2 className="text-[15px] font-bold text-ink-900">{t.customer}</h2>
            {closable && (
              <button type="button" disabled={saving} onClick={() => (isEmpty(cart) ? onClose() : setAsking(true))} className="-me-2 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-ink-500 transition hover:bg-brand-50 hover:text-brand-700 disabled:opacity-50">
                {isEmpty(cart) ? t.closeCustomer : t.clear}
              </button>
            )}
          </div>
          <div className="space-y-2.5">
            <IconField icon={User} error={nameBad ? t.nameNeeded : undefined}>
              <input id="pos-name" className={cn(field, 'ps-10', nameBad && 'border-rose-400')} dir="auto" autoComplete="off" placeholder={t.name} aria-label={t.name} aria-invalid={nameBad} disabled={saving} value={cart.customerName} onChange={(e) => change((c) => ({ ...c, customerName: e.target.value }))} />
            </IconField>
            <IconField icon={Phone} ltr error={phoneBad ? t.phoneNeeded : undefined}>
              <input id="pos-phone" className={cn(field, 'ps-10 tabular-nums', phoneBad && 'border-rose-400')} dir="ltr" inputMode="tel" autoComplete="off" placeholder="0750 000 0000" aria-label={t.phone} aria-invalid={phoneBad} disabled={saving} value={cart.customerPhone} onChange={(e) => void phoneTyped(latinDigits(e.target.value))} />
            </IconField>
          </div>
        </div>

        {cart.lines.length === 0 ? (
          <div className="border-t border-slate-100 px-4 py-14 text-center">
            <div className="font-semibold text-ink-900">{t.emptyBill}</div>
            <div className="mt-1 text-sm text-ink-500">{t.emptyBillHint}</div>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 border-y border-slate-100">
            {cart.lines.map((line) => (
              <LineEditor
                key={line.id}
                line={line}
                items={items}
                {...lineStock(line, items, shelf, taken)}
                disabled={saving}
                lang={lang}
                t={t}
                onChange={(c) => setLines((l) => changeLine(l, line.id, c))}
                onRemove={() => setLines((l) => removeLine(l, line.id))}
              />
            ))}
          </ul>
        )}

        {cart.lines.length > 0 && (
          <div className="px-4 py-3">
            <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className="flex w-full items-center justify-between gap-3 rounded-lg py-1.5 text-sm font-semibold text-ink-600 hover:text-ink-900">
              <span className="min-w-0 truncate">{t.moreDetails}: {t.address}, {t.note}</span>
              <ChevronDown width={17} height={17} className={cn('shrink-0 transition', more && 'rotate-180')} />
            </button>
            {more && (
              <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                <Labelled label={t.address} className="col-span-2">
                  <input className={field} dir="auto" autoComplete="off" value={cart.customerAddress} onChange={(e) => change((c) => ({ ...c, customerAddress: e.target.value }))} />
                </Labelled>
                <Labelled label={t.note} className="col-span-2">
                  <textarea className={cn(field, 'h-auto! min-h-18 resize-y py-2.5')} dir="auto" rows={2} value={cart.note} onChange={(e) => change((c) => ({ ...c, note: e.target.value }))} />
                </Labelled>
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="shrink-0 border-t border-slate-200 bg-slate-50/70 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3.5 md:rounded-b-2xl">
        <Totals subtotal={subtotal} discount={discount} total={total} rate={rate} pieces={piecesOf(cart.lines)} t={t} />
        {!saving && (
          <div className="mt-2.5 flex items-center justify-between gap-3">
            <span className="text-[13px] font-semibold text-ink-500">{t.paidIn}</span>
            <Segmented<PaidIn>
              small
              label={t.paidIn}
              value={cart.paidIn}
              options={[
                { id: 'iqd', label: `${t.paidInIqd} · IQD` },
                { id: 'usd', label: `${t.paidInUsd} · $` },
              ]}
              onChange={(paidIn) => change((c) => ({ ...c, paidIn }))}
            />
          </div>
        )}
        {!saving && <RoundDown lines={cart.lines} total={total} onCut={(id, cut) => setLines((l) => changeLine(l, id, { discount: (l.find((x) => x.id === id)?.discount ?? 0) + cut }))} t={t} />}
        {error && (
          <Notice tone="danger" className="mt-3">
            {error}
          </Notice>
        )}
        {saving ? (
          <p role="status" className="mt-3 flex items-center gap-3 py-2 text-sm text-ink-500">
            <span className="size-5 shrink-0 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
            <span>
              <b className="text-ink-900">{t.saving}</b> {t.savingOthers}
            </span>
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-[1.7fr_1fr] gap-2.5 md:max-lg:grid-cols-1 md:max-lg:gap-2">
            <Button size="lg" className="h-[3.25rem]! px-3! max-[22.5rem]:px-2! max-[22.5rem]:text-sm!" disabled={!cart.lines.length} leftIcon={<Printer width={18} height={18} />} onClick={() => onSave(true)}>
              {t.savePrint}
            </Button>
            <Button size="lg" variant="outline" className="h-[3.25rem]! px-2! max-[22.5rem]:text-sm!" disabled={!cart.lines.length} onClick={() => onSave(false)}>
              {t.saveOnly}
            </Button>
          </div>
        )}
      </footer>

      {asking && (
        <PosDialog
          title={t.clearTitle}
          hint={t.clearHint}
          onClose={() => setAsking(false)}
          actions={
            <>
              <Button variant="outline" onClick={() => setAsking(false)}>
                {t.cancel}
              </Button>
              <Button
                onClick={() => {
                  setAsking(false);
                  onClose();
                }}
              >
                {t.clearYes}
              </Button>
            </>
          }
        />
      )}
    </section>
  );
}

/** A box with its icon inside, and what is wrong under it. */
function IconField({ icon: I, ltr, error, children }: { icon: typeof User; ltr?: boolean; error?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      {/* A phone number reads left to right, so its icon stays on the left in Kurdish too. */}
      <div className="relative" dir={ltr ? 'ltr' : undefined}>
        <I width={17} height={17} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
        {children}
      </div>
      {error && <span className="mt-1.5 block text-[13px] font-medium text-rose-600">{error}</span>}
    </div>
  );
}

/**
 * The small change off the total when the customer has no coins for it:
 * 111,350 becomes 111,000. Over 500 it can also stop at the half: 111,750
 * becomes 111,500 or 111,000. It goes on as a discount on the biggest line.
 */
function RoundDown({ lines, total, onCut, t }: { lines: Cart['lines']; total: number; onCut: (lineId: string, cut: number) => void; t: PosText }) {
  const change = total % 1000;
  if (!lines.length || total <= 0 || change <= 0) return null;
  const cuts = change > 500 ? [change - 500, change] : [change];
  const biggest = [...lines].sort((a, b) => lineTotal(b) - lineTotal(a))[0];
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2">
      {/* With two choices on a phone the buttons say it all. */}
      <span className={cn('text-[13px] font-semibold text-ink-500', cuts.length > 1 && 'max-sm:hidden')}>{t.roundDown}</span>
      {cuts.map((cut) => (
        <button
          key={cut}
          type="button"
          disabled={lineTotal(biggest) < cut}
          onClick={() => onCut(biggest.id, cut)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-2.5 text-[13px] font-semibold text-brand-700 transition hover:bg-brand-100 disabled:opacity-50 sm:px-3"
        >
          <span className={cn('tabular-nums', ltrText)}>−{num(cut)}</span>
          <span className="text-brand-400">→</span>
          <span className={cn('tabular-nums', ltrText)}>{num(total - cut)}</span>
        </button>
      ))}
    </div>
  );
}

/** What an invoice adds up to. */
export function Totals({ subtotal, discount, refunded = 0, total, rate, pieces, t }: { subtotal: number; discount: number; refunded?: number; total: number; rate: number; pieces?: number; t: PosText }) {
  return (
    <div className="space-y-1.5">
      {(discount > 0 || refunded > 0) && (
        <div className="flex justify-between gap-3 text-sm text-ink-500">
          <span>{t.subtotal}</span>
          <span className={cn('tabular-nums', ltrText)}>{num(subtotal)}</span>
        </div>
      )}
      {discount > 0 && (
        <div className="flex justify-between gap-3 text-sm font-medium text-brand-700">
          <span>{t.discount}</span>
          <span className={cn('tabular-nums', ltrText)}>{num(-discount)}</span>
        </div>
      )}
      {refunded > 0 && (
        <div className="flex justify-between gap-3 text-sm font-medium text-brand-700">
          <span>{t.returned}</span>
          <span className={cn('tabular-nums', ltrText)}>{num(-refunded)}</span>
        </div>
      )}
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-bold text-ink-900">{t.total}</span>
          <span className={cn('whitespace-nowrap text-[28px] font-bold leading-none tabular-nums text-ink-900', ltrText)}>
            {num(total)} <span className="text-sm font-semibold text-ink-400">IQD</span>
          </span>
        </div>
        <div className="mt-1 flex items-baseline justify-between gap-3 text-[13px] text-ink-500">
          <span>{pieces !== undefined && t.pieces(pieces)}</span>
          <span className={cn('font-medium tabular-nums', ltrText)}>{usd(rate > 0 ? total / rate : 0)}</span>
        </div>
      </div>
    </div>
  );
}
