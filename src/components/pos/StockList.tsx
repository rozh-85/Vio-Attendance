import { useMemo, useState } from 'react';
import { startOfDay } from 'date-fns';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { AlertTriangle, Box, Layers, Printer, Search, TrendingDown } from '@/components/icons';
import { latinDigits } from '@/services/repairs/logic';
import { posErrorMessage } from '@/services/pos/i18n';
import { CATEGORIES, categoryName, colorName, modelKey } from '@/services/pos/items';
import { num, showDay, showTime } from '@/services/pos/logic';
import { stockLines, type StockLine, type StockRow } from '@/services/pos/stock';
import { printStock } from '@/services/pos/stockPrint';
import type { PosStore } from '@/services/pos/store';
import type { PosItem, PosSettings } from '@/services/pos/types';
import { cn } from '@/utils/cn';
import { Notice, Photo, Segmented, SelectBox, SummaryCard, field } from './ui';

const th = 'whitespace-nowrap px-3 py-3 text-left text-[13px] font-semibold text-ink-500 first:pl-5 last:pr-5';
const td = 'px-3 py-3 align-middle first:pl-5 last:pr-5';

/** At or under this, an item is running low. */
const LOW = 2;

type Show = 'all' | 'in' | 'low' | 'out';
const SHOW: { id: Show; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'in', label: 'In stock' },
  { id: 'low', label: 'Running low' },
  { id: 'out', label: 'Out of stock' },
];

const showing: Record<Show, (l: StockLine) => boolean> = {
  all: () => true,
  in: (l) => l.left > 0,
  low: (l) => l.left > 0 && l.left <= LOW,
  out: (l) => l.left <= 0,
};

const lineName = (l: StockLine) => [l.name, l.color && colorName(l.color)].filter(Boolean).join(' · ');
const lineLabel = (l: StockLine) => [l.code, l.color && colorName(l.color)].filter(Boolean).join(' ');

/**
 * The owner's stock: every item and colour on the till, how many were counted,
 * sold and returned since, and how many are on the shelf now. A number changed
 * here is what is on the shelf from that moment.
 */
export function StockList({ store, items, rows, settings, onSaved }: {
  store: PosStore;
  items: PosItem[];
  rows: StockRow[];
  settings: PosSettings;
  onSaved: (rows: StockRow[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState('');

  const lines = useMemo(() => stockLines(items, rows), [items, rows]);
  const list = useMemo(() => {
    const text = query.trim().toLowerCase();
    const key = modelKey(query);
    return lines.filter(
      (l) =>
        showing[show](l) &&
        (!category || l.category === category) &&
        (!text ||
          (key && modelKey(l.code).includes(key)) ||
          l.name.toLowerCase().includes(text) ||
          l.color.toLowerCase().includes(text) ||
          colorName(l.color, true).includes(query.trim())),
    );
  }, [lines, query, category, show]);

  const onTill = lines.filter((l) => !l.hidden);
  const figures = {
    pieces: lines.reduce((n, l) => n + Math.max(0, l.left), 0),
    kinds: lines.filter((l) => l.left > 0).length,
    today: rows.reduce((n, r) => n + r.soldToday, 0),
    low: onTill.filter(showing.low).length,
    out: onTill.filter(showing.out).length,
  };
  const subtitle = [show !== 'all' && SHOW.find((s) => s.id === show)?.label, category && categoryName(category), query.trim() && `“${query.trim()}”`].filter(Boolean).join(' · ');

  async function save(line: StockLine, qty: number) {
    setBusy(line.key);
    try {
      onSaved(await store.setStock([{ itemId: line.itemId, color: line.color, qty }], startOfDay(new Date())));
      setNote({ bad: false, text: `${lineLabel(line)}: ${num(qty)} on the shelf from now.` });
    } catch (err) {
      setNote({ bad: true, text: posErrorMessage(err) });
    } finally {
      setBusy('');
    }
  }

  const status = (l: StockLine) => (
    <>
      {l.hidden && <Badge className="whitespace-nowrap">Not on the till</Badge>}
      {l.left <= 0 ? (
        <Badge tone="danger" className="whitespace-nowrap">{l.left < 0 ? `${num(-l.left)} sold over the count` : 'Out of stock'}</Badge>
      ) : l.left <= LOW ? (
        <Badge tone="warning" className="whitespace-nowrap">Running low</Badge>
      ) : null}
    </>
  );
  const counted = (l: StockLine) =>
    l.row ? (
      <>
        <div className="font-semibold tabular-nums text-ink-900">{num(l.row.counted)}</div>
        <div className="whitespace-nowrap text-[13px] tabular-nums text-ink-500">{showDay(l.row.countedAt)} {showTime(l.row.countedAt)}</div>
      </>
    ) : (
      <span className="text-sm text-ink-400">Not counted</span>
    );
  const input = (l: StockLine) => <CountInput value={l.left} label={`${lineLabel(l)} on the shelf`} busy={busy === l.key} onSave={(n) => void save(l, n)} />;
  const dash = (n: number | undefined, tone = 'text-ink-900') => (n ? <span className={cn('font-semibold tabular-nums', tone)}>{num(n)}</span> : <span className="text-ink-400">—</span>);

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4 xl:gap-3.5">
        <SummaryCard label="On the shelf" icon={Box} accent value={num(figures.pieces)} unit="pieces" note={`${num(figures.kinds)} items and colours`} />
        <SummaryCard label="Sold today" icon={Layers} value={num(figures.today)} unit="pieces" note="taken off by the till" />
        <SummaryCard label="Running low" icon={TrendingDown} value={num(figures.low)} note={`${LOW} or fewer left`} />
        <SummaryCard label="Out of stock" icon={AlertTriangle} value={num(figures.out)} note="none on the shelf" />
      </div>

      {note && <Notice tone={note.bad ? 'danger' : 'success'}>{note.text}</Notice>}

      <Card className="overflow-hidden">
        <div className="space-y-3 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-bold text-ink-900">Stock</h3>
              <p className="max-w-3xl text-sm text-ink-500">
                Each number is what is on the shelf now. A sale takes pieces off and a return puts them back by themselves. After you count the shelf, write the number you counted; it counts from that moment.
              </p>
            </div>
            <Button variant="outline" disabled={!list.length} leftIcon={<Printer width={16} height={16} />} onClick={() => void printStock(list, subtitle, settings)}>
              Print A4
            </Button>
          </div>
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
            <Segmented<Show> phone={2} label="Show" value={show} options={SHOW} onChange={setShow} className="xl:w-max" />
            <label className="relative block min-w-0 flex-1">
              <Search width={17} height={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <input className={cn(field, 'ps-10')} value={query} placeholder="Search a model, a name or a colour" aria-label="Search" onChange={(e) => setQuery(e.target.value)} />
            </label>
            <SelectBox className="w-full xl:w-56" value={category} aria-label="Category" onChange={(e) => setCategory(e.target.value)}>
              <option value="">All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectBox>
          </div>
        </div>

        <table className="hidden w-full border-t border-slate-100 lg:table">
          <thead className="border-b border-slate-200 bg-slate-50/70">
            <tr>
              <th className={th}>Item</th>
              <th className={cn(th, 'hidden xl:table-cell')}>Category</th>
              <th className={th}>Counted</th>
              <th className={cn(th, 'text-right!')}>Sold since</th>
              <th className={cn(th, 'text-right!')}>Returned</th>
              <th className={cn(th, 'text-right!')}>Sold today</th>
              <th className={cn(th, 'text-right!')}>On the shelf</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {list.map((l) => (
              <tr key={l.key} className={cn(l.left <= 0 && 'bg-slate-50/60')}>
                <td className={td}>
                  <div className="flex items-center gap-3">
                    <Photo image={l.image} sizes="48px" className={cn('size-12 rounded-xl', l.left <= 0 && 'opacity-50')} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-semibold text-ink-900">{l.code}</span>
                        {status(l)}
                      </div>
                      <div className="text-[13px] text-ink-500">{lineName(l) || 'Not on the price list'}</div>
                      {l.row?.note && <div className="text-[13px] text-ink-400">{l.row.note}</div>}
                    </div>
                  </div>
                </td>
                <td className={cn(td, 'hidden text-sm text-ink-600 xl:table-cell')}>{l.category ? categoryName(l.category) : '—'}</td>
                <td className={td}>{counted(l)}</td>
                <td className={cn(td, 'text-right')}>{dash(l.row?.sold)}</td>
                <td className={cn(td, 'text-right')}>{dash(l.row?.returned, 'text-amber-700')}</td>
                <td className={cn(td, 'text-right')}>{dash(l.row?.soldToday)}</td>
                <td className={cn(td, 'w-32')}>
                  <div className="flex justify-end">{input(l)}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <ul className="divide-y divide-slate-100 border-t border-slate-100 lg:hidden">
          {list.map((l) => (
            <li key={l.key} className={cn('px-4 py-4', l.left <= 0 && 'bg-slate-50/60')}>
              <div className="flex items-center gap-3">
                <Photo image={l.image} sizes="52px" className={cn('size-13 rounded-xl', l.left <= 0 && 'opacity-50')} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold text-ink-900">{l.code}</div>
                  <div className="truncate text-[13px] text-ink-500">{lineName(l) || 'Not on the price list'}</div>
                </div>
                {input(l)}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-ink-500">
                {status(l)}
                <span className="tabular-nums">{l.row ? `Counted ${num(l.row.counted)} · ${showDay(l.row.countedAt)} ${showTime(l.row.countedAt)}` : 'Not counted'}</span>
                {l.row && (
                  <span className="tabular-nums">
                    {num(l.row.sold)} sold{l.row.returned ? ` · ${num(l.row.returned)} back` : ''} · {num(l.row.soldToday)} today
                  </span>
                )}
              </div>
              {l.row?.note && <div className="mt-1 text-[13px] text-ink-400">{l.row.note}</div>}
            </li>
          ))}
        </ul>
        {!list.length && <p className="border-t border-slate-100 px-5 py-14 text-center text-ink-500">No item matches.</p>}
      </Card>
    </div>
  );
}

/** The pieces on the shelf, saved on leaving the box or with Enter. */
function CountInput({ value, label, busy, onSave }: { value: number; label: string; busy: boolean; onSave: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  function leave() {
    if (text === null) return;
    setText(null);
    if (text === '') return;
    const n = Math.min(100_000, Number(text));
    if (n !== value) onSave(n);
  }
  return (
    <input
      className={cn(field, 'h-10! w-24! shrink-0 text-right font-bold tabular-nums', value <= 0 ? 'text-rose-600' : value <= LOW && 'text-amber-700')}
      aria-label={label}
      title="Write what is on the shelf"
      inputMode="numeric"
      autoComplete="off"
      disabled={busy}
      value={text ?? num(value)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setText(latinDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
      onBlur={leave}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}
