import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AdminLayout } from '@/components/AdminLayout';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { OrdersReport } from '@/components/orders/OrdersReport';
import { SellerAccounts } from '@/components/orders/SellerAccounts';
import { OrderImport } from '@/components/orders/OrderImport';
import { useDataService } from '@/services/data/context';
import { lockOwner } from '@/services/auth/ownerGate';
import { sellerColor } from '@/services/orders/options';
import { sellerList } from '@/services/orders/report';
import { OrdersError, getOrdersStore, ordersErrorMessage } from '@/services/orders/store';
import type { SalesOrder, SocialAccount } from '@/services/orders/types';
import { saveApprovedCost } from '@/services/orders/approvedCost';
import { profitOf, type ProfitData } from '@/services/orders/profit';
import { getProfitStore } from '@/services/orders/profitStore';
import { TrendingUp } from '@/components/icons';
import { paths } from '@/routes';
import type { Employee } from '@/types';
import { cn } from '@/utils/cn';

const TABS = [
  { id: 'report', label: 'Report' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'import', label: 'Import' },
] as const;
type Tab = (typeof TABS)[number]['id'];

/** New orders show up without a reload while the report is open. */
const REFRESH_MS = 30_000;

/**
 * Owner page: every order the social media sellers logged, with totals,
 * filters by seller and everything else, and PDF / Excel. It sits behind the
 * owner password with the other /rozhadmin reports; sellers never reach it.
 */
export function SocialOrdersPage() {
  const data = useDataService();
  // In the address (?tab=accounts), so a refresh stays on the same tab.
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.some((t) => t.id === params.get('tab')) ? (params.get('tab') as Tab) : 'report';
  const setTab = (next: Tab) => setParams(next === 'report' ? {} : { tab: next }, { replace: true });
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ setup: boolean; message: string } | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  // Model costs, for the profit under each price. The orders work without
  // them (before supabase/social-profit.sql has been run, say).
  const [profit, setProfit] = useState<ProfitData | null>(null);

  const reloadProfit = useCallback(async () => {
    try {
      const loaded = await getProfitStore().load();
      setProfit(loaded);
      return loaded;
    } catch {
      setProfit(null);
      return null;
    }
  }, []);

  const reload = useCallback(async () => {
    const loadingProfit = reloadProfit();
    const store = getOrdersStore();
    try {
      const [nextOrders, nextAccounts] = await Promise.all([store.listOrders(), store.listAccounts()]);
      setOrders(nextOrders);
      setAccounts(nextAccounts);
      setError(null);
      setUpdatedAt(new Date());
      void loadingProfit.then(async (loaded) => {
        if (loaded) setProfit(await saveApprovedCost(nextOrders, loaded));
      });
    } catch (err) {
      setError({
        setup: err instanceof OrdersError && err.code === 'NOT_SET_UP',
        message: ordersErrorMessage(err),
      });
    } finally {
      setLoading(false);
    }
  }, [reloadProfit]);

  useEffect(() => {
    void reload();
    data
      .listEmployees()
      .then(setEmployees)
      .catch(() => setEmployees([]));
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void reload();
    }, REFRESH_MS);
    const onFocus = () => void reload();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [data, reload]);

  // Accounts first, in the order they were made, then any other name from the
  // old sheet by how many orders it has — so each seller keeps one colour.
  const sellers = useMemo(() => sellerList(orders, accounts.map((a) => a.displayName)), [orders, accounts]);

  // Profit under each order's price, once at least one cost has been set.
  const orderProfit = useMemo(() => {
    if (!profit || (!Object.keys(profit.models).length && !Object.keys(profit.orderCosts).length)) return undefined;
    return (order: SalesOrder) => profitOf(order, profit);
  }, [profit]);

  const colorOf = useCallback(
    (seller: string) => {
      const index = sellers.indexOf(seller);
      return sellerColor(index < 0 ? sellers.length : index);
    },
    [sellers],
  );

  return (
    <AdminLayout>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink-900">Social media orders</h1>
          <p className="mt-1 max-w-3xl text-ink-500 text-sm">
            Every order the sellers saved on their order page, with the money it brought in. Only this private report
            shows them.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {updatedAt && (
            <span className="hidden items-center gap-2 text-sm text-ink-400 sm:inline-flex">
              <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
              Live
            </span>
          )}
          <Link
            to={paths.profit}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-card px-4 text-sm font-semibold text-ink-700 transition hover:bg-slate-50"
          >
            <TrendingUp width={16} height={16} /> Profit
          </Link>
          <Button
            variant="outline"
            onClick={() => {
              lockOwner();
              window.location.reload();
            }}
          >
            Lock
          </Button>
        </div>
      </div>

      <div className="mt-6 flex gap-1 overflow-x-auto rounded-2xl bg-slate-100 p-1 sm:inline-flex">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              'whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition',
              tab === t.id ? 'bg-raised text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-900',
            )}
          >
            {t.label}
            {t.id === 'accounts' && accounts.length > 0 && (
              <span className="ml-1.5 text-ink-400">{accounts.length}</span>
            )}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {error ? (
          <Card className="border-amber-200 bg-amber-50/60 p-6 text-amber-900">
            <h2 className="text-lg font-bold">{error.setup ? 'One step left' : 'Could not load the orders'}</h2>
            <p className="mt-1">{error.message}</p>
            {error.setup && (
              <p className="mt-2 text-sm">
                Open Supabase → SQL editor, paste the file <code className="font-mono">supabase/social-orders.sql</code>,
                press Run, then come back here.
              </p>
            )}
            <Button className="mt-4" variant="outline" onClick={() => void reload()}>
              Try again
            </Button>
          </Card>
        ) : loading ? (
          <p className="py-10 text-center text-ink-400">Loading…</p>
        ) : tab === 'report' ? (
          <OrdersReport
            orders={orders}
            sellers={sellers}
            colorOf={colorOf}
            profitOf={orderProfit}
            onChanged={() => void reload()}
          />
        ) : tab === 'accounts' ? (
          <SellerAccounts
            accounts={accounts}
            employees={employees}
            orders={orders}
            colorOf={colorOf}
            onChanged={() => void reload()}
          />
        ) : (
          <OrderImport accounts={accounts} onImported={() => void reload()} />
        )}
      </div>
    </AdminLayout>
  );
}
