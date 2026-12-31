import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/Button';
import { KINDS } from '@/components/voice/kinds';
import { CheckCircle, Lock, Plus, X } from '@/components/icons';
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

const TEXT = {
  ku: {
    noName: 'بێ ناو دەنێردرێت',
    privacy: 'ناو، ژمارەی مۆبایل و کاتی ناردن هەڵناگیرێن. ناوی خۆت مەنووسە.',
    optional: 'پێویست ناکات هەموویان پڕ بکەیتەوە.',
    kinds: {
      problem: { ask: 'چی کێشەیە؟', hint: 'کێشەیەک لێرە بنووسە…', more: 'کێشەیەکی تر' },
      idea: { ask: 'پێشنیارت چییە؟', hint: 'پێشنیارێک لێرە بنووسە…', more: 'پێشنیارێکی تر' },
      good: { ask: 'چی باشە؟', hint: 'شتێکی باش لێرە بنووسە…', more: 'شتێکی باشی تر' },
    },
    remove: 'سڕینەوەی ئەم خاڵە',
    send: (n: number) => (n > 1 ? `ناردنی ${n.toLocaleString('ar-IQ-u-nu-arab')} خاڵ` : 'ناردن'),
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
    noName: 'Sent with no name',
    privacy: 'Your name, phone number and the time are not saved. Do not write your name.',
    optional: 'You do not have to fill in all of them.',
    kinds: {
      problem: { ask: 'What is a problem?', hint: 'Write a problem here…', more: 'Another problem' },
      idea: { ask: 'What do you suggest?', hint: 'Write a suggestion here…', more: 'Another suggestion' },
      good: { ask: 'What is good?', hint: 'Write a good thing here…', more: 'Another good thing' },
    },
    remove: 'Remove this point',
    send: (n: number) => (n > 1 ? `Send ${n} points` : 'Send'),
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

const emptyPoint = (kind: PointKind): NewPoint => ({ id: uid(), kind, body: '' });
/** One empty box for each kind. */
const emptyForm = () => KINDS.map((k) => emptyPoint(k.id));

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
  const [points, setPoints] = useState<NewPoint[]>(emptyForm);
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

  const write = (id: string, body: string) => setPoints((all) => all.map((p) => (p.id === id ? { ...p, body } : p)));

  function addPoint(kind: PointKind) {
    const next = emptyPoint(kind);
    focusId.current = next.id;
    setPoints((all) => [...all, next]);
  }

  const written = points.filter((p) => p.body.trim());

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!written.length || sending) return;
    setSending(true);
    setError(null);
    try {
      await getVoiceStore().send(roomId, written.map((p) => ({ ...p, body: p.body.trim() })));
      setPoints(emptyForm());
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
        <h1 dir="auto" className="text-xl font-bold leading-snug [overflow-wrap:anywhere] sm:text-3xl">
          {room.title}
        </h1>
        {room.question && (
          <p dir="auto" className="mt-1 whitespace-pre-wrap leading-relaxed text-ink-600 max-sm:text-sm sm:mt-2">
            {room.question}
          </p>
        )}

        <div className="mt-3 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800 sm:mt-5 sm:px-4 sm:py-3">
          <Lock width={20} height={20} className="shrink-0" />
          <p className="text-xs leading-relaxed sm:text-sm">
            <strong className="block font-bold">{t.noName}</strong>
            {t.privacy}
          </p>
        </div>

        <p className="mt-3 text-xs text-ink-500 sm:mt-6 sm:text-sm">{t.optional}</p>
        <div className="mt-1.5 space-y-3 sm:mt-2 sm:space-y-4">
          {KINDS.map((k) => {
            const text = t.kinds[k.id];
            const own = points.filter((p) => p.kind === k.id);
            return (
              <section key={k.id} className="rounded-2xl border border-slate-200 bg-card p-3 shadow-sm sm:p-5">
                <h2 id={`ask-${k.id}`} className="flex items-center gap-2.5 font-bold sm:text-lg">
                  <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg sm:size-10 sm:rounded-xl', k.tint)}>
                    <k.icon className="size-4.5 sm:size-5" />
                  </span>
                  {text.ask}
                </h2>
                {own.map((p) => (
                  <div key={p.id} className="relative mt-2 sm:mt-3">
                    <textarea
                      ref={(el) => {
                        if (el && focusId.current === p.id) {
                          focusId.current = null;
                          el.focus();
                        }
                      }}
                      aria-labelledby={`ask-${k.id}`}
                      // Empty, the box follows the page, so the hint reads the right way round.
                      dir={p.body ? 'auto' : undefined}
                      rows={2}
                      maxLength={MAX_POINT_LENGTH}
                      autoComplete="off"
                      placeholder={text.hint}
                      value={p.body}
                      onChange={(e) => write(p.id, e.target.value)}
                      className={cn(
                        'block min-h-18 w-full resize-none rounded-xl border border-slate-300 bg-card px-3 py-2.5 text-base sm:min-h-24 sm:px-4 sm:py-3 leading-relaxed text-ink-900 [field-sizing:content] placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30',
                        own.length > 1 && (lang === 'ku' ? 'pl-12' : 'pr-12'),
                      )}
                    />
                    {own.length > 1 && (
                      <button
                        type="button"
                        aria-label={t.remove}
                        title={t.remove}
                        onClick={() => setPoints((all) => all.filter((x) => x.id !== p.id))}
                        className="absolute end-1.5 top-1.5 grid size-10 place-items-center rounded-lg text-ink-400 hover:bg-slate-100 hover:text-rose-600"
                      >
                        <X width={18} height={18} />
                      </button>
                    )}
                  </div>
                ))}
                {/* Once the last box is used, there is room for one more. */}
                {own[own.length - 1]?.body.trim() && points.length < MAX_POINTS_PER_SEND && (
                  <button
                    type="button"
                    onClick={() => addPoint(k.id)}
                    className="mt-2 inline-flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-brand-600 hover:bg-brand-50"
                  >
                    <Plus width={18} height={18} /> {text.more}
                  </button>
                )}
              </section>
            );
          })}
        </div>

        {/* Always in reach, however much is written. */}
        <div className="sticky bottom-0 -mx-4 mt-2 bg-surface/95 px-4 py-3 backdrop-blur sm:mt-4 sm:pb-6">
          {error && (
            <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
              {failedText(t, error)}
            </p>
          )}
          <Button type="submit" size="lg" fullWidth className="disabled:!bg-slate-200 disabled:!text-ink-500 disabled:!opacity-100 max-sm:h-12" loading={sending} disabled={!written.length}>
            {t.send(written.length)}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div dir={lang === 'ku' ? 'rtl' : 'ltr'} lang={lang === 'ku' ? 'ckb' : 'en'} className="min-h-full bg-surface text-ink-900">
      <header className="border-b border-slate-200 bg-card">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center justify-between px-4 sm:h-16">
          <Logo size={36} />
          <button
            type="button"
            onClick={() => setLang(lang === 'ku' ? 'en' : 'ku')}
            className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-ink-700 hover:bg-slate-50"
          >
            {lang === 'ku' ? 'English' : 'کوردی'}
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 pt-4 sm:pt-8">
        {body}
      </main>
    </div>
  );
}
