import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Screen } from '@/components/Screen';
import { LockdownGate } from '@/components/LockdownGate';
import { useAuth } from '@/services/auth/context';
import { paths } from '@/routes';
import { isHomeScreenApp, useHomeScreenApp } from '@/services/homeScreen';
import { NotFoundPage } from '@/pages/NotFoundPage';

/**
 * Route guard for supervisor-only screens. When signed out it shows the neutral
 * employee page instead of redirecting to the login — this way an employee who
 * lands on an admin URL never learns the admin area or sign-in page exists.
 * The supervisor signs in by going directly to the /admin path; an app on the
 * Home Screen has no address bar, so there NotFoundPage leads to it. When no auth
 * backend is configured the guard is a no-op (see AuthContext.authRequired).
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { authRequired, user, loading } = useAuth();
  useHomeScreenApp(!authRequired || !!user);
  const location = useLocation();

  // The app on the Home Screen starts on Home, also from an icon saved on
  // another page. 'default' is the router's key for the page it was opened on,
  // so moving around and a reload stay where they are.
  if (location.key === 'default' && location.pathname !== paths.home && isHomeScreenApp()) {
    return <Navigate to={paths.home} replace />;
  }

  // The whole supervisor app is the "Vio admin" view, so it follows the
  // maintenance switch. Public employee pages (check-in / check-out / recover /
  // seller orders) live outside this guard and keep working the whole time.
  if (!authRequired) return <LockdownGate>{children}</LockdownGate>;

  if (loading) {
    return (
      <Screen width="sm">
        <div className="py-20 text-center text-ink-400">Loading…</div>
      </Screen>
    );
  }

  if (!user) {
    return <NotFoundPage />;
  }

  return <LockdownGate>{children}</LockdownGate>;
}
