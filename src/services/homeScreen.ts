import { useEffect } from 'react';

/**
 * Opened from an icon on the phone's Home Screen. Such an app has no address
 * bar, and on an iPhone it does not share Safari's sign-in.
 */
export function isHomeScreenApp(): boolean {
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}

/**
 * Makes the page one that adds the whole app to the Home Screen, opening on
 * Home. Only for the supervisor's pages, never in index.html: the manifest
 * always opens Home, so with it a seller who saves /orders, or an employee who
 * saves their own link, would get the supervisor's sign-in instead.
 */
export function useHomeScreenApp(on = true): void {
  useEffect(() => {
    if (!on) return;
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/app.webmanifest';
    document.head.append(link);
    return () => link.remove();
  }, [on]);
}
