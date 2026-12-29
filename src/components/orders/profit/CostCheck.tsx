import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Check, Tag } from '@/components/icons';
import { impliedRate, type CostChange, type CostGroup } from '@/services/orders/costCheck';
import { cn } from '@/utils/cn';
import { Photo, iqd, signTone, signedIqd } from './parts';

/** Orders of one model shown before "Show all". */
const SHOWN = 5;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Money({ now, next }: { now: number | null; next: number }) {
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className="text-ink-500">{now === null ? 'none' : iqd(now)}</span> <span className="text-ink-400">→</span>{' '}
      <b className="text-ink-900">{iqd(next)}</b>
    </span>
  );
}

function Line({ change, usd, ticked, onTick }: { change: CostChange; usd: number | null; ticked: boolean; onTick: () => void }) {
  const o = change.order;
  const pieces = o?.quantity || 1;
  const oldRate = change.now && usd ? impliedRate(change.now / pieces, usd) : null;
  return (
    <li>
      <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-slate-50 sm:px-5">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-brand-600" checked={ticked} onChange={onTick} />
        <span className="grid min-w-0 flex-1 gap-x-4 gap-y-0.5 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
          <span className="min-w-0 text-ink-700">
            {o ? (
              <>
                <b className="text-ink-900">Order #{o.orderNo}</b> · {format(new Date(o.createdAt), 'd MMM')} · <bdi>{o.sellerName || 'Seller'}</bdi>
                {pieces > 1 && ` · ${pieces} pieces`} · sold for <b className="tabular-nums text-ink-900">{iqd(o.totalPrice)}</b>
              </>
            ) : (
              <>
                <b className="text-ink-900">The product</b> — for new orders
                {!!change.waiting && `, and ${plural(change.waiting, 'sold order', 'sold orders')} still without a cost`}
              </>
            )}
          </span>
          <span className="sm:text-right">
            <span className="text-ink-500">Cost </span>
            <Money now={change.now} next={change.next} />
          </span>
          {oldRate !== null && <span className="text-xs text-ink-500">The cost now is the catalogue’s at 100 $ = {iqd(oldRate)} IQD.</span>}
          {o && (
            <span className="sm:col-start-2 sm:text-right">
              <span className="text-ink-500">Profit </span>
              <span className="whitespace-nowrap tabular-nums">
                {change.now === null ? (
                  <span className="text-ink-500">not counted</span>
                ) : (
                  <span className={signTone(o.totalPrice - change.now)}>{signedIqd(o.totalPrice - change.now)}</span>
                )}{' '}
                <span className="text-ink-400">→</span>{' '}
                <b className={signTone(o.totalPrice - change.next)}>{signedIqd(o.totalPrice - change.next)}</b>
              </span>
            </span>
          )}
        </span>
      </label>
    </li>
  );
}

/**
 * Every cost that is not the catalogue's, for the owner to approve: ticked
 * lines change when Approve is pressed, and nothing before that.
 */
export function CostCheck({
  groups,
  kept,
  rate,
  busy,
  onApprove,
  onKeep,
  onShowKept,
}: {
  groups: CostGroup[];
  /** How many costs the owner chose to keep, and so are not listed. */
  kept: number;
  rate: number;
  busy: boolean;
  onApprove: (ids: Set<string>) => void;
  onKeep: (changes: CostChange[]) => void;
  onShowKept: () => void;
}) {
  const [open, setOpen] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  // Opened from the bottom of a phone's screen, the list comes up into sight.
  useEffect(() => {
    if (open) top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [open]);
  const [ticks, setTicks] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState<ReadonlySet<string>>(new Set());
  const changes = useMemo(() => groups.flatMap((g) => g.changes), [groups]);
  // Only what is still listed counts: an approved line is gone from the list.
  const ticked = changes.filter((c) => ticks.has(c.id));
  const difference = ticked.reduce((sum, c) => (c.order && c.now !== null ? sum + c.now - c.next : sum), 0);
  const uncounted = ticked.reduce((sum, c) => (c.order && c.now === null ? sum + c.order.totalPrice - c.next : sum), 0);

  const tick = (ids: string[], on: boolean) =>
    setTicks((t) => {
      const next = new Set(t);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  if (!changes.length) {
    if (!kept) return null;
    return (
      <p className="px-1 text-sm text-ink-500">
        {plural(kept, 'cost is', 'costs are')} not the catalogue’s, and you chose to keep {kept === 1 ? 'it' : 'them'}.{' '}
        <button type="button" onClick={onShowKept} className="font-semibold text-brand-700 hover:underline">
          Show again
        </button>
      </p>
    );
  }

  const products = changes.filter((c) => !c.order).length;
  const orders = changes.length - products;
  return (
    <Card>
      <div ref={top} className="flex scroll-mt-16 flex-wrap items-start gap-3 p-4 sm:p-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700">
          <Tag width={20} height={20} />
        </span>
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-base font-semibold text-ink-900">Check costs</h2>
          <p className="mt-0.5 text-sm text-ink-600">
            {[products ? plural(products, 'product', 'products') : '', orders ? plural(orders, 'sold order', 'sold orders') : ''].filter(Boolean).join(' and ')}{' '}
            {changes.length === 1 ? 'has' : 'have'} a cost that is not the catalogue’s at 100 $ = {iqd(rate * 100)} IQD.{' '}
            <b className="text-ink-900">Nothing changes until you approve it.</b>
          </p>
        </div>
        <Button variant={open ? 'ghost' : 'primary'} className="h-10" onClick={() => setOpen((v) => !v)}>
          {open ? 'Close' : `Check ${changes.length}`}
        </Button>
      </div>

      {open && (
        <>
          <ul className="border-t border-slate-100">
            {groups.map((g) => {
              const ids = g.changes.map((c) => c.id);
              const on = ids.filter((id) => ticks.has(id)).length;
              const shown = all.has(g.key) ? g.changes : g.changes.slice(0, SHOWN);
              return (
                <li key={g.key} className="border-b border-slate-100 pb-1.5">
                  <label className="flex cursor-pointer items-center gap-3 bg-slate-50/60 px-4 py-2.5 sm:px-5">
                    <input
                      type="checkbox"
                      aria-label={`Tick everything of ${g.label}`}
                      className="size-5 shrink-0 accent-brand-600"
                      ref={(el) => {
                        if (el) el.indeterminate = on > 0 && on < ids.length;
                      }}
                      checked={on === ids.length}
                      onChange={() => tick(ids, on < ids.length)}
                    />
                    <Photo model={g.key} image={g.image} className="size-10" />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-mono text-sm font-bold text-ink-900">{g.label}</span>
                      <span className="block text-xs text-ink-500">
                        {g.name && `${g.name} · `}
                        {g.usd === null
                          ? 'your product’s cost'
                          : `${g.listed ? 'catalogue' : 'older price list'} $${g.usd} = ${iqd(g.usd * rate)} IQD`}
                      </span>
                    </span>
                  </label>
                  <ul>
                    {shown.map((c) => (
                      <Line key={c.id} change={c} usd={g.usd} ticked={ticks.has(c.id)} onTick={() => tick([c.id], !ticks.has(c.id))} />
                    ))}
                  </ul>
                  {g.changes.length > shown.length && (
                    <button
                      type="button"
                      onClick={() => setAll((s) => new Set(s).add(g.key))}
                      className="px-4 py-1.5 text-sm font-semibold text-brand-700 hover:underline sm:px-5"
                    >
                      Show all {g.changes.length} of {g.label}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {/* Stays in sight under a long list. */}
          <div className="sticky bottom-0 z-10 rounded-b-2xl border-t border-slate-100 bg-card/95 px-4 py-3 backdrop-blur sm:px-5">
            {ticked.length > 0 && (difference !== 0 || uncounted !== 0) && (
              <p className="mb-2 text-sm text-ink-600">
                Profit of the ticked orders changes by{' '}
                <b className={cn('tabular-nums', signTone(difference + uncounted))}>{signedIqd(difference + uncounted)} IQD</b>.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button className="h-10" disabled={busy || !ticked.length} loading={busy} leftIcon={<Check width={16} height={16} />} onClick={() => onApprove(new Set(ticked.map((c) => c.id)))}>
                {ticked.length ? `Approve ${plural(ticked.length, 'change', 'changes')}` : 'Approve'}
              </Button>
              <Button className="h-10" variant="outline" disabled={busy || !ticked.length} onClick={() => onKeep(ticked)}>
                Keep as {ticked.length === 1 ? 'it is' : 'they are'}
              </Button>
              <button
                type="button"
                className="ml-auto px-2 py-2 text-sm font-semibold text-brand-700 hover:underline"
                onClick={() => tick(changes.map((c) => c.id), ticked.length < changes.length)}
              >
                {ticked.length < changes.length ? `Tick all ${changes.length}` : 'Untick all'}
              </button>
            </div>
            {kept > 0 && (
              <button type="button" onClick={onShowKept} className="mt-2 text-xs font-semibold text-ink-500 hover:underline">
                {plural(kept, 'cost', 'costs')} you keep {kept === 1 ? 'is' : 'are'} hidden — show again
              </button>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
