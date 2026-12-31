import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from './ui/Button';
import { AuthField, AuthShell, KeepSignedIn, PasswordField } from './auth/AuthShell';
import { LockdownGate } from './LockdownGate';
import { ArrowRight, Lock, Mail, Phone, Wallet } from './icons';
import { isOwnerUnlocked, unlockOwner, verifyOwner } from '@/services/auth/ownerGate';

/**
 * Asks for the owner's email and password before revealing its children. See
 * services/auth/ownerGate.ts for what this does and does not protect. One
 * unlock opens every owner page.
 */
export function OwnerGate({
  title = 'Shared phones',
  landOn,
  children,
}: {
  /** The page being unlocked, named above the form. */
  title?: string;
  /**
   * Where to go once unlocked, instead of this page. /rozhadmin is the owner's
   * way in, so it signs in for every owner page and lands on the dashboard.
   */
  landOn?: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const [unlocked, setUnlocked] = useState(isOwnerUnlocked);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [keep, setKeep] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  if (unlocked) return <LockdownGate>{children}</LockdownGate>;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setChecking(true);
    setError(null);
    try {
      if (await verifyOwner(email, password)) {
        unlockOwner(keep);
        if (landOn) navigate(landOn, { replace: true });
        else setUnlocked(true);
      } else {
        setError('Wrong email or password.');
        setPassword('');
      }
    } finally {
      setChecking(false);
    }
  }

  return (
    <LockdownGate>
    <AuthShell
      badgeIcon={<Lock width={20} height={20} />}
      badge={landOn ? 'Private owner area' : `Private owner area · ${title}`}
      title="Owner"
      accent="access"
      subtitle={
        landOn
          ? 'Sign in with the owner account to open the private pages.'
          : `${title} is private. Sign in with the owner account to open it.`
      }
      footnote="Press Lock on Home to close the private pages again."
      headline={['Private reports,', 'yours only']}
      tagline="Phones. Sales."
      description="See who shares a phone and what the social media team sells — none of it reaches a supervisor."
      features={[
        { icon: <Phone width={24} height={24} />, title: 'Shared phones', text: 'One phone, several names' },
        { icon: <Wallet width={24} height={24} />, title: 'Social media orders', text: 'Sales, sellers and exports' },
        { icon: <Lock width={24} height={24} />, title: 'One password', text: 'Opens every private page' },
      ]}
    >
      <form onSubmit={onSubmit} className="space-y-5">
        <AuthField
          label="Email"
          icon={<Mail width={18} height={18} />}
          type="email"
          required
          autoFocus
          autoComplete="username"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <PasswordField
          required
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <KeepSignedIn checked={keep} onChange={setKeep} />

        {error && <div className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={checking}
          disabled={!email.trim() || !password}
        >
          {landOn ? 'Sign in' : `Open ${title}`} <ArrowRight width={18} height={18} />
        </Button>
      </form>
    </AuthShell>
    </LockdownGate>
  );
}
