import { useState, type ReactElement, type SVGProps } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { AdminLayout } from '@/components/AdminLayout';
import { APPS, APP_GROUPS, HR_ROOM_ICONS, HR_SHORTCUTS, type AppTile } from '@/components/apps';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ArrowRight, Building, ChevronRight, Lock } from '@/components/icons';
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
  /** Switched off for now. */
  closed?: boolean;
}

const ROW = 'flex h-full items-center gap-3 px-4 py-3 sm:rounded-2xl sm:border sm:border-slate-200 sm:bg-card sm:p-4 sm:shadow-sm';

/** The pages of one group: one list on a phone, a card each from a tablet up. */
function Pages({ entries }: { entries: Entry[] }) {
  return (
    <ul
      className={cn(
        'max-sm:divide-y max-sm:divide-slate-200 max-sm:overflow-hidden max-sm:rounded-2xl max-sm:border max-sm:border-slate-200 max-sm:bg-card max-sm:shadow-sm sm:grid sm:grid-cols-2 sm:gap-3',
        // Rows come out full: nine pages stand three across, four stand four across.
        entries.length % 3 === 0 ? 'lg:grid-cols-3' : 'xl:grid-cols-4',
      )}
    >
      {entries.map((e) => (
        <li key={e.key} className="min-w-0 sm:max-lg:last:odd:col-span-2">
          {e.closed ? (
            <div className={ROW}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-ink-400">
                <e.icon width={20} height={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink-500">{e.label}</span>
                <span className="mt-0.5 block truncate text-xs text-ink-500">Nobody can sell there for now</span>
              </span>
              <Badge className="shrink-0">Closed</Badge>
            </div>
          ) : (
            <Link
              to={e.to}
              className={cn(
                ROW,
                'group outline-none transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500 sm:hover:border-slate-300',
              )}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                <e.icon width={20} height={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink-900">{e.label}</span>
                <span className="mt-0.5 block truncate text-xs text-ink-500 sm:line-clamp-2 sm:whitespace-normal">{e.about}</span>
              </span>
              <ChevronRight width={16} height={16} className="shrink-0 text-ink-300 transition-colors group-hover:text-ink-500" />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

function greeting(hour: number): string {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Home: every page of the system in three groups — Attendance, People (the HR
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
      for (const { tab, about } of HR_SHORTCUTS) {
        list.push({ key: `hr-${tab}`, to: paths.hrTab(tab), label: hrTabLabel(tab), about, icon: HR_ROOM_ICONS[tab] });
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

      <div className="mt-6 space-y-7 sm:mt-8 sm:space-y-9">
        {APP_GROUPS.map((g) => (
          <section key={g.id}>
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
              <Pages entries={entries(g.id)} />
            )}
          </section>
        ))}
      </div>
    </AdminLayout>
  );
}
