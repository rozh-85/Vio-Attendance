import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Eye, EyeOff, Lock } from '@/components/icons';
import { APP_NAME, BRAND_NAME } from '@/brand';
import { cn } from '@/utils/cn';

export interface AuthFeature {
  icon: ReactNode;
  title: string;
  text: string;
}

/**
 * Every sign-in screen in the app — supervisors, the owner's private pages
 * and the social media sellers — shares this frame: the form, and on a laptop
 * a red side with the headline and three reasons to be here.
 */
export function AuthShell({
  badgeIcon,
  badge,
  title,
  accent,
  subtitle,
  children,
  footnote,
  headline,
  tagline,
  description,
  features,
}: {
  badgeIcon: ReactNode;
  /** e.g. "Sign in to your account". */
  badge: ReactNode;
  /** The heading, in two parts: "Welcome" + "back". */
  title: string;
  accent: string;
  subtitle: ReactNode;
  /** The form. */
  children: ReactNode;
  footnote?: ReactNode;
  /** The red side's headline, in two parts: ["Attendance,", "handled"]. */
  headline: [string, string];
  tagline: string;
  description: string;
  features: AuthFeature[];
}) {
  return (
    <div className="grid min-h-screen bg-card lg:grid-cols-2">
      <div className="flex flex-col px-5 py-5 sm:px-10 lg:px-14">
        <div className="flex items-center gap-2.5">
          <Logo size={34} className="rounded-lg" />
          <span className="flex-1 font-semibold text-ink-900">{APP_NAME}</span>
          <ThemeToggle variant="icon" />
        </div>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <div className="flex items-center gap-2 text-sm font-medium text-ink-500">
            <span className="text-brand-600 [&_svg]:size-4">{badgeIcon}</span>
            {badge}
          </div>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-ink-900">
            {title} {accent}
          </h1>
          <p className="mt-2 text-sm text-ink-500">{subtitle}</p>
          <div className="mt-7">{children}</div>
          {footnote && <p className="mt-6 text-center text-sm text-ink-500">{footnote}</p>}
        </div>
        <p className="text-center text-xs text-ink-400">
          © {new Date().getFullYear()} {BRAND_NAME}. All rights reserved.
        </p>
      </div>

      {/* #841f21 is brand-700, which dark mode turns into a light text colour. */}
      <div className="hidden flex-col justify-center bg-[#841f21] px-14 py-14 text-white lg:flex xl:px-20">
        <div className="max-w-lg">
          <p className="text-sm font-medium text-white/70">{tagline}</p>
          <h2 className="mt-3 text-4xl font-semibold leading-tight tracking-tight">
            {headline[0]} {headline[1]}
          </h2>
          <p className="mt-4 leading-relaxed text-white/75">{description}</p>
          <ul className="mt-10 divide-y divide-white/15 border-y border-white/15">
            {features.map((f) => (
              <li key={f.title} className="flex items-center gap-4 py-4">
                <span className="shrink-0 text-white/80 [&_svg]:size-5">{f.icon}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{f.title}</span>
                  <span className="block text-sm text-white/70">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** A filled field with an icon in front, as on the sign-in screens. */
export function AuthField({
  label,
  icon,
  className,
  trailing,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  icon: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-ink-900">{label}</span>
      <span className="relative block">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400">{icon}</span>
        <input
          className={cn(
            'h-12 w-full rounded-xl border border-slate-300 bg-card pl-11 text-ink-900 placeholder:text-ink-400 transition-colors focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30',
            trailing ? 'pr-12' : 'pr-4',
            className,
          )}
          {...props}
        />
        {trailing && <span className="absolute right-2 top-1/2 -translate-y-1/2">{trailing}</span>}
      </span>
    </label>
  );
}

/** The tick that saves a sign-in on this device. */
export function KeepSignedIn({
  label = 'Keep me signed in on this device',
  checked,
  onChange,
}: {
  label?: string;
  checked: boolean;
  onChange: (keep: boolean) => void;
}) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-ink-700">
      <input
        type="checkbox"
        className="size-[18px] cursor-pointer rounded accent-brand-600"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

/** Password with an eye to show or hide what was typed. */
export function PasswordField(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [shown, setShown] = useState(false);
  return (
    <AuthField
      label="Password"
      icon={<Lock width={18} height={18} />}
      type={shown ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? 'Hide password' : 'Show password'}
          className="grid size-9 place-items-center rounded-lg text-ink-400 transition hover:bg-slate-100 hover:text-ink-700"
        >
          {shown ? <EyeOff width={18} height={18} /> : <Eye width={18} height={18} />}
        </button>
      }
      {...props}
    />
  );
}
