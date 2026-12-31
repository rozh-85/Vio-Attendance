import { useState, type ReactElement, type SVGProps } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { AdminLayout } from '@/components/AdminLayout';
import { APPS, APP_GROUPS, HR_ROOM_ICONS, HR_SHORTCUTS, type AppTile } from '@/components/apps';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ArrowRight, Building, Lock } from '@/components/icons';
import { paths } from '@/routes';
import { useAuth } from '@/services/auth/context';
import { isOwnerUnlocked, lockOwner } from '@/services/auth/ownerGate';
import { hrTabLabel } from '@/services/hr/navigation';
import { cn } from '@/utils/cn';

interface Entry {
  key: string;
  to: string;
  label: string;
  about: string;
  icon: (p: SVGProps<SVGSVGElement>) => ReactElement;
  size: AppTile['size'];
  /** Switched off for now. */
  closed?: boolean;
}

/** One calm colour per group; white text sits on it in light and dark mode. */
const COLOR: Record<AppTile['group'], string> = {
  attendance: '#A5292B',
  people: '#2F4366',
  owner: '#245A4A',
};
const CLOSED_COLOR = '#64748B';

/** From a tablet up: small 1×1, wide 2×1, big 2×2. */
const SPAN: Record<AppTile['size'], string> = {
  small: 'sm:col-span-1',
  wide: 'sm:col-span-2',
  big: 'sm:col-span-2 sm:row-span-2',
};

/**
 * One square: a colour, its icon, its name. The whole square opens the page.
 * On a phone every square is the same size, two across; `phoneWide` lets the
 * first one of an odd group lie across both, so the rows come out even.
 */
function Tile({ entry, color, phoneWide }: { entry: Entry; color: string; phoneWide: boolean }) {
  const Icon = entry.icon;
  const big = entry.size === 'big';
  const box = cn(
    'group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl p-3 text-white shadow-sm sm:p-4 lg:max-xl:p-3',
    phoneWide ? 'col-span-2' : 'col-span-1',
    SPAN[entry.size],
  );
  const inside = (
    <>
      {/* The icon again, large and faint, in the corner. */}
      <Icon
        aria-hidden
        className="pointer-events-none absolute -bottom-[12%] -right-[10%] size-[62%] opacity-[0.13] transition duration-300 group-hover:opacity-20"
        strokeWidth={1.5}
      />
      <span className="relative flex items-start justify-between gap-2">
        <Icon className={cn('size-7 shrink-0', big && 'sm:size-10')} strokeWidth={1.8} />
        {entry.closed && <span className="rounded-lg bg-white/20 px-2 py-0.5 text-xs font-semibold lg:max-xl:px-1.5 lg:max-xl:text-[11px]">Closed</span>}
      </span>
      <span className="relative min-w-0">
        <span className={cn('block text-base font-semibold leading-tight', big ? 'sm:text-xl' : 'lg:max-xl:text-sm')}>{entry.label}</span>
        <span
          className={cn(
            'mt-1 line-clamp-2 text-xs leading-snug text-white/80 sm:text-sm',
            phoneWide ? 'block' : 'hidden',
            entry.size === 'small' ? 'sm:hidden' : 'sm:block',
          )}
        >
          {entry.about}
        </span>
      </span>
    </>
  );
  if (entry.closed) {
    return (
      <div className={box} style={{ background: CLOSED_COLOR }}>
        {inside}
      </div>
    );
  }
  return (
    <Link
      to={entry.to}
      className={cn(
        box,
        'outline-none transition duration-200 hover:brightness-110 focus-visible:ring-4 focus-visible:ring-brand-500/40 active:scale-[0.98]',
      )}
      style={{ background: color }}
    >
      {inside}
    </Link>
  );
}

/**
 * The squares of one group. The grid measures itself, so a square stays square
 * at any width: 2 across on a phone, 4 on a tablet, and 8 for the owner's group
 * on a computer, where it lies under the other two.
 */
function Squares({ entries, color, wide }: { entries: Entry[]; color: string; wide: boolean }) {
  return (
    <div className="@container">
      <div
        className={cn(
          'grid grid-flow-dense grid-cols-2 gap-3 [--cols:2] sm:grid-cols-4 sm:[--cols:4]',
          wide && 'lg:grid-cols-8 lg:[--cols:8]',
        )}
        style={{ gridAutoRows: 'calc((100cqw - (var(--cols) - 1) * 0.75rem) / var(--cols))' }}
      >
        {entries.map((e, i) => (
          <Tile key={e.key} entry={e} color={color} phoneWide={i === 0 && entries.length % 2 === 1} />
        ))}
      </div>
    </div>
  );
}

function greeting(hour: number): string {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Home: every page of the system as a square, in three groups — Attendance, People (the HR
 * building and its busiest rooms) and the owner's private area, which shows its
 * pages only once its password is in.
 */
export function HomePage() {
  const { user } = useAuth();
  const [owner, setOwner] = useState(isOwnerUnlocked);
  const now = new Date();
  const name = user?.email?.split('@')[0];

  const entries = (group: AppTile['group']): Entry[] => {
    const list: Entry[] = APPS.filter((a) => a.group === group).map((a) => ({ ...a, key: a.id }));
    if (group === 'people') {
      // The busiest HR rooms, straight from Home.
      for (const { tab, about, size } of HR_SHORTCUTS) {
        list.push({ key: `hr-${tab}`, to: paths.hrTab(tab), label: hrTabLabel(tab), about, size, icon: HR_ROOM_ICONS[tab] });
      }
    }
    return list;
  };

  return (
    <AdminLayout>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight text-ink-900">
            {greeting(now.getHours())}
            {name && `, ${name}`}
          </h1>
          <p className="mt-1 text-sm text-ink-500">{format(now, 'EEEE, d MMMM yyyy')}</p>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex">
          <Link
            to={paths.dashboard}
            className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700 max-[22rem]:px-2 sm:order-last"
          >
            Start attendance <ArrowRight width={16} height={16} className="max-[22rem]:hidden" />
          </Link>
          <Link
            to={paths.hr}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-card px-4 text-sm font-semibold text-ink-700 transition-colors hover:bg-slate-50"
          >
            <Building width={16} height={16} /> HR building
          </Link>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-7 sm:mt-8 sm:gap-y-9 lg:grid-cols-2">
        {APP_GROUPS.map((g) => (
          <section key={g.id} className={cn('min-w-0', g.id === 'owner' && 'lg:col-span-2')}>
            <div className="mb-3 flex min-h-9 items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-semibold text-ink-900">{g.label}</h2>
                <p className="truncate text-sm text-ink-500">{g.about}</p>
              </div>
              {g.id === 'owner' && owner && (
                <Button
                  size="sm"
                  variant="outline"
                  className="shrink-0 max-lg:h-11"
                  leftIcon={<Lock width={15} height={15} />}
                  onClick={() => {
                    lockOwner();
                    setOwner(false);
                  }}
                >
                  Lock
                </Button>
              )}
            </div>
            {g.id === 'owner' && !owner ? (
              <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-ink-500">
                    <Lock width={20} height={20} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink-900">Locked</p>
                    <p className="mt-0.5 text-sm text-ink-500">Enter the owner password once to open these pages on this device.</p>
                  </div>
                </div>
                <Link
                  to={paths.devices}
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
                >
                  Open owner area
                </Link>
              </Card>
            ) : (
              <Squares entries={entries(g.id)} color={COLOR[g.id]} wide={g.id === 'owner'} />
            )}
          </section>
        ))}
      </div>
    </AdminLayout>
  );
}
