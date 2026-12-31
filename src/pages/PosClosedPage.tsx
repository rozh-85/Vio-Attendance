import { useEffect, useState } from 'react';
import { Lock } from '@/components/icons';
import { VioTile } from '@/components/pos/ui';
import { Screen } from '@/components/Screen';
import { Card } from '@/components/ui/Card';
import { TEXT } from '@/services/pos/i18n';
import { getPosStore } from '@/services/pos/store';

/**
 * What /pos shows while the till is closed (services/pos/open.ts). A sale made
 * with no internet before that is still on this device: it is sent from here,
 * so closing the till loses none.
 */
export function PosClosedPage() {
  const store = getPosStore();
  const [waiting, setWaiting] = useState(store.status().waiting);

  useEffect(() => {
    document.title = 'Vio POS';
    const send = () => void store.sync().finally(() => setWaiting(store.status().waiting));
    send();
    const timer = window.setInterval(send, 30_000);
    window.addEventListener('online', send);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', send);
    };
  }, [store]);

  return (
    <Screen width="sm">
      <Card className="p-8 text-center">
        <VioTile className="mx-auto size-12" />
        <h1 lang="ckb" dir="rtl" className="mt-5 text-2xl font-semibold text-ink-900">
          فرۆشتن بۆ ئێستا ڕاگیراوە
        </h1>
        <p className="mt-2 flex items-center justify-center gap-2 text-ink-500">
          <Lock width={16} height={16} /> The till is closed for now
        </p>
        {waiting > 0 && (
          <div role="status" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p lang="ckb" dir="rtl">
              {TEXT.ku.waiting(waiting)}
            </p>
            <p className="mt-1">{TEXT.en.waiting(waiting)}. Keep this page open with the internet on.</p>
          </div>
        )}
      </Card>
    </Screen>
  );
}
