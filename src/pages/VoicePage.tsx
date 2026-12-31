import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/Button';
import { CheckCircle, Lock, Plus, Trash } from '@/components/icons';
import {
  MAX_POINTS_PER_SEND,
  MAX_POINT_LENGTH,
  getVoiceStore,
  voiceErrorCode,
  type NewPoint,
  type PointKind,
  type RoomInfo,
  type VoiceErrorCode,
} from '@/services/voice/store';
import { cn } from '@/utils/cn';
import { uid } from '@/utils/id';

type Lang = 'ku' | 'en';

const KINDS: { id: PointKind; on: string }[] = [
  { id: 'problem', on: 'border-rose-400 bg-rose-50 text-rose-700' },
  { id: 'idea', on: 'border-amber-400 bg-amber-50 text-amber-800' },
  { id: 'good', on: 'border-emerald-400 bg-emerald-50 text-emerald-700' },
];

const TEXT = {
  ku: {
    noName: 'بێ ناو',
    privacy: 'ناوت، ژمارەی مۆبایلت و کاتی ناردن لەگەڵ نووسینەکەت هەڵناگیرێن، بۆیە لێرە دیار نییە کێ نووسیویەتی.',
    privacyTip: 'تکایە ناوی خۆت لە نووسینەکەدا مەنووسە.',
    point: (n: number) => `خاڵی ${n.toLocaleString('ar-IQ-u-nu-arab')}`,
    kinds: { problem: 'کێشە', idea: 'پێشنیار', good: 'شتی باش' },
    kindLabel: 'جۆری خاڵەکە (ئارەزوومەندانە)',
    placeholder: 'لێرە بینووسە…',
    add: 'خاڵێکی تر زیاد بکە',
    remove: 'سڕینەوە',
    send: 'ناردن',
    thanks: 'سوپاس، گەیشت!',
    thanksText: 'نووسینەکەت بێ ناو نێردرا.',
    more: 'شتێکی تریش بنووسە',
    loading: 'چاوەڕێ بە…',
    retry: 'دووبارە هەوڵ بدەرەوە',
    closed: 'ئەم ژوورە داخراوە',
    closedText: 'چیتر نووسین وەرناگیرێت.',
    missing: 'ئەم لینکە کار ناکات',
    missingText: 'لەوانەیە لینکەکە بە تەواوی کۆپی نەکرابێت. تکایە دووبارە داوای بکە.',
    failed: {
      ROOM_NOT_FOUND: 'ئەم ژوورە سڕاوەتەوە، بۆیە نەنێردرا.',
      ROOM_CLOSED: 'ژوورەکە داخراوە، بۆیە نەنێردرا.',
      ROOM_FULL: 'ژوورەکە پڕ بووە، بۆیە نەنێردرا.',
      OFFLINE: 'ئینتەرنێت نییە یان سێرڤەر وەڵام ناداتەوە. نووسینەکەت لێرە ماوە، دووبارە هەوڵ بدەرەوە.',
      OTHER: 'هەڵەیەک ڕوویدا. نووسینەکەت لێرە ماوە، دووبارە هەوڵ بدەرەوە.',
    },
    notLoaded: 'لاپەڕەکە نەکرایەوە',
    notLoadedText: 'ئینتەرنێتەکەت بپشکنە و دووبارە هەوڵ بدەرەوە.',
  },
  en: {
    noName: 'No name',
    privacy: 'Your name, your phone number and the time you send are not saved with what you write, so nothing here shows who wrote it.',
    privacyTip: 'Please do not write your own name in the text.',
    point: (n: number) => `Point ${n}`,
    kinds: { problem: 'Problem', idea: 'Suggestion', good: 'Good thing' },
    kindLabel: 'Kind of point (optional)',
    placeholder: 'Write it here…',
    add: 'Add another point',
    remove: 'Remove',
    send: 'Send',
    thanks: 'Thank you, it arrived!',
    thanksText: 'Your text was sent with no name.',
    more: 'Write something else',
    loading: 'Loading…',
    retry: 'Try again',
    closed: 'This room is closed',
    closedText: 'It takes no more points.',
    missing: 'This link does not work',
    missingText: 'It may not have been copied whole. Please ask for it again.',
    failed: {
      ROOM_NOT_FOUND: 'This room was deleted, so it was not sent.',
      ROOM_CLOSED: 'The room is closed, so it was not sent.',
      ROOM_FULL: 'The room is full, so it was not sent.',
      OFFLINE: 'No internet, or the server does not answer. Your text is still here, try again.',
      OTHER: 'Something went wrong. Your text is still here, try again.',
    },
    notLoaded: 'The page did not open',
    notLoadedText: 'Check your internet and try again.',
  },
};

function failedText(t: (typeof TEXT)[Lang], code: VoiceErrorCode): string {
  return code in t.failed ? t.failed[code as keyof typeof t.failed] : t.failed.OTHER;
}

const emptyPoint = (): NewPoint => ({ id: uid(), kind: '', body: '' });

/** A page with nothing to fill in: closed, a broken link, sent. */
function Notice({ icon, title, text, children }: { icon?: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-card px-6 py-12 text-center shadow-sm">
      {icon && <div className="mb-4 flex justify-center">{icon}</div>}
      <h1 className="text-2xl font-bold">{title}</h1>
      {text && <p className="mt-2 text-ink-500">{text}</p>}
      {children && <div className="mt-7">{children}</div>}
    </div>
  );
}

/**
 * Where an employee writes their points about the company, from the link the
 * owner sent. No sign-in and no name. Nothing about the phone is read or sent
 * here, and what is being written is not kept on it either: a phone can be
 * shared.
 */
export function VoicePage() {
  const { roomId = '' } = useParams();
  const [lang, setLang] = useState<Lang>('ku');
  const t = TEXT[lang];
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [points, setPoints] = useState<NewPoint[]>(() => [emptyPoint()]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<VoiceErrorCode | null>(null);
  /** The box to put the cursor in, once it is on the page. */
  const focusId = useRef<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const found = await getVoiceStore().room(roomId);
      setRoom(found);
      setState(found ? 'ready' : 'missing');
    } catch {
      setState('failed');
    }
  }, [roomId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (room) document.title = room.title;
  }, [room]);

  const change = (id: string, values: Partial<NewPoint>) =>
    setPoints((all) => all.map((p) => (p.id === id ? { ...p, ...values } : p)));

  const written = points.filter((p) => p.body.trim());

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!written.length || sending) return;
    setSending(true);
    setError(null);
    try {
      await getVoiceStore().send(roomId, written.map((p) => ({ ...p, body: p.body.trim() })));
      setPoints([emptyPoint()]);
      setSent(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(voiceErrorCode(err));
    } finally {
      setSending(false);
    }
  }

  let body: ReactNode;
  if (state === 'loading') {
    body = <p className="py-20 text-center text-ink-400">{t.loading}</p>;
  } else if (state === 'failed') {
    body = (
      <Notice title={t.notLoaded} text={t.notLoadedText}>
        <Button onClick={() => void load()}>{t.retry}</Button>
      </Notice>
    );
  } else if (state === 'missing' || !room) {
    body = <Notice title={t.missing} text={t.missingText} />;
  } else if (sent) {
    body = (
      <Notice
        icon={<CheckCircle width={56} height={56} className="text-emerald-600" />}
        title={t.thanks}
        text={t.thanksText}
      >
        <Button variant="outline" onClick={() => setSent(false)}>
          {t.more}
        </Button>
      </Notice>
    );
  } else if (!room.open) {
    body = <Notice icon={<Lock width={44} height={44} className="text-ink-400" />} title={t.closed} text={t.closedText} />;
  } else {
    body = (
      <form onSubmit={onSubmit}>
        <h1 dir="auto" className="text-2xl font-bold leading-snug sm:text-3xl">
          {room.title}
        </h1>
        {room.question && (
          <p dir="auto" className="mt-2 whitespace-pre-wrap leading-relaxed text-ink-600">
            {room.question}
          </p>
        )}

        <div className="mt-5 flex gap-3 rounded-2xl bg-emerald-50 p-4 text-emerald-800">
          <Lock width={20} height={20} className="mt-0.5 shrink-0" />
          <p className="text-sm leading-relaxed">
            <strong className="font-bold">{t.noName}.</strong> {t.privacy} {t.privacyTip}
          </p>
        </div>

        <ol className="mt-5 space-y-4">
          {points.map((p, i) => (
            <li key={p.id} className="rounded-2xl border border-slate-200 bg-card p-4 shadow-sm">
              <div className="flex min-h-9 items-center justify-between gap-3">
                <label htmlFor={p.id} className="font-bold">
                  {t.point(i + 1)}
                </label>
                {points.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPoints((all) => all.filter((x) => x.id !== p.id))}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-ink-500 hover:bg-slate-100 hover:text-rose-600"
                  >
                    <Trash width={16} height={16} /> {t.remove}
                  </button>
                )}
              </div>
              <div role="group" aria-label={t.kindLabel} className="mt-2 grid grid-cols-3 gap-2">
                {KINDS.map((k) => {
                  const on = p.kind === k.id;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => change(p.id, { kind: on ? '' : k.id })}
                      className={cn(
                        'h-11 rounded-xl border text-sm font-semibold transition-colors',
                        on ? k.on : 'border-slate-200 text-ink-600 hover:bg-slate-50',
                      )}
                    >
                      {t.kinds[k.id]}
                    </button>
                  );
                })}
              </div>
              <textarea
                id={p.id}
                ref={(el) => {
                  if (el && focusId.current === p.id) {
                    focusId.current = null;
                    el.focus();
                  }
                }}
                // Empty, the box follows the page, so the hint reads the right way round.
                dir={p.body ? 'auto' : undefined}
                rows={4}
                maxLength={MAX_POINT_LENGTH}
                autoComplete="off"
                placeholder={t.placeholder}
                value={p.body}
                onChange={(e) => change(p.id, { body: e.target.value })}
                className="mt-3 block min-h-28 w-full resize-none rounded-xl border border-slate-200 bg-card px-4 py-3 text-base leading-relaxed text-ink-900 [field-sizing:content] placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/40"
              />
            </li>
          ))}
        </ol>

        {points.length < MAX_POINTS_PER_SEND && (
          <button
            type="button"
            onClick={() => {
              const next = emptyPoint();
              focusId.current = next.id;
              setPoints((all) => [...all, next]);
            }}
            className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 font-semibold text-ink-600 transition-colors hover:border-brand-400 hover:text-brand-600"
          >
            <Plus width={18} height={18} /> {t.add}
          </button>
        )}

        {error && (
          <p role="alert" className="mt-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {failedText(t, error)}
          </p>
        )}

        <Button type="submit" size="lg" fullWidth className="mt-5" loading={sending} disabled={!written.length}>
          {t.send}
        </Button>
      </form>
    );
  }

  return (
    <div dir={lang === 'ku' ? 'rtl' : 'ltr'} lang={lang === 'ku' ? 'ckb' : 'en'} className="min-h-full bg-surface text-ink-900">
      <div className="mx-auto w-full max-w-xl px-4 pb-16 pt-5 sm:pt-8">
        <header className="mb-6 flex items-center justify-between">
          <Logo size={44} />
          <button
            type="button"
            onClick={() => setLang(lang === 'ku' ? 'en' : 'ku')}
            className="h-11 rounded-xl px-3 text-sm font-semibold text-ink-600 hover:bg-slate-100 hover:text-ink-900"
          >
            {lang === 'ku' ? 'English' : 'کوردی'}
          </button>
        </header>
        {body}
      </div>
    </div>
  );
}
