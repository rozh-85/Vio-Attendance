import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/Button';
import { RoomCard } from '@/components/voice/RoomCard';
import { CheckCircle, Lock } from '@/components/icons';
import {
  MAX_POINT_LENGTH,
  getVoiceStore,
  voiceErrorCode,
  type NewPoint,
  type RoomInfo,
  type VoiceErrorCode,
} from '@/services/voice/store';
import { uid } from '@/utils/id';

type Lang = 'ku' | 'en';

const TEXT = {
  ku: {
    noName: 'بێ ناو دەنێردرێت',
    noNameShort: 'بێ ناو',
    privacy: 'ناو، ژمارەی مۆبایل و کاتی ناردن هەڵناگیرێن. ناوی خۆت مەنووسە.',
    ask: 'بۆچوونت چییە؟',
    hint: 'هەرچی پێت باشە لێرە بینووسە: کێشەکان، پێشنیارەکانت، یان ئەو شتانەی باشن…',
    left: (n: number) => `${n.toLocaleString('ar-IQ-u-nu-arab')} پیتی تر دەتوانیت بنووسیت`,
    send: 'ناردن',
    sure: 'دەتەوێت بینێریت؟',
    sureText: 'دوای ناردن ناتوانیت بیگۆڕیت.',
    yes: 'بەڵێ، بینێرە',
    no: 'نا، گەڕانەوە',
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
    noNameShort: 'No name',
    privacy: 'Your name, phone number and the time are not saved. Do not write your name.',
    ask: 'What do you think?',
    hint: 'Write anything you want here: problems, your suggestions, or what is good…',
    left: (n: number) => `You can write ${n} more letters`,
    send: 'Send',
    sure: 'Do you want to send it?',
    sureText: 'You cannot change it after that.',
    yes: 'Yes, send it',
    no: 'No, go back',
    thanks: 'Thank you, it arrived!',
    thanksText: 'Your text was sent with no name.',
    more: 'Write something else',
    loading: 'Loading…',
    retry: 'Try again',
    closed: 'This room is closed',
    closedText: 'It takes no more texts.',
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

const emptyText = (): NewPoint => ({ id: uid(), kind: '', body: '' });
/** From this many letters before the end, the page says how many are left. */
const SAY_LEFT = 300;
/** "Yes" comes up where "Send" was: a double tap must not answer the question. */
const DOUBLE_TAP_MS = 500;

/** A page with nothing to fill in: closed, a broken link, sent. */
function Notice({ icon, title, text, children }: { icon?: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-card px-6 py-12 text-center shadow-sm">
      {icon && <div className="mb-4 flex justify-center">{icon}</div>}
      <h1 className="text-[1.75rem] font-bold leading-snug">{title}</h1>
      {text && <p className="mt-3 text-lg leading-loose text-ink-600">{text}</p>}
      {children && <div className="mt-7">{children}</div>}
    </div>
  );
}

/**
 * Where an employee writes what they think about the company, all in one box,
 * from the link the owner sent. No sign-in and no name. Nothing about the phone is read or sent
 * here, and what is being written is not kept on it either: a phone can be
 * shared.
 */
export function VoicePage() {
  const { roomId = '' } = useParams();
  const [lang, setLang] = useState<Lang>('ku');
  const t = TEXT[lang];
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [text, setText] = useState<NewPoint>(emptyText);
  /** When "Send" was pressed and the page asked; 0 while it does not ask. */
  const [askedAt, setAskedAt] = useState(0);
  const question = useRef<HTMLParagraphElement>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<VoiceErrorCode | null>(null);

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

  // Away from the box, so a phone puts its keyboard down and the question shows.
  useEffect(() => {
    if (askedAt) question.current?.focus();
  }, [askedAt]);

  const written = text.body.trim();
  const left = MAX_POINT_LENGTH - text.body.length;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!written || sending) return;
    setError(null);
    setAskedAt(Date.now());
  }

  async function send() {
    if (sending || Date.now() - askedAt < DOUBLE_TAP_MS) return;
    setSending(true);
    try {
      await getVoiceStore().send(roomId, [{ ...text, body: written }]);
      setText(emptyText());
      setSent(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(voiceErrorCode(err));
    } finally {
      setSending(false);
      setAskedAt(0);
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
        <RoomCard title={room.title} question={room.question} />

        <section className="mt-4 rounded-2xl border border-slate-200 bg-card p-4 shadow-sm sm:mt-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="voice-text" className="text-xl font-bold sm:text-2xl">
              {t.ask}
            </label>
            {/* Seen before writing, also where the note under the box is off the screen. */}
            <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-700">
              <Lock width={14} height={14} /> {t.noNameShort}
            </span>
          </div>
          <textarea
            id="voice-text"
            // Empty, the box follows the page, so the hint reads the right way round.
            dir={text.body ? 'auto' : undefined}
            maxLength={MAX_POINT_LENGTH}
            autoComplete="off"
            placeholder={t.hint}
            value={text.body}
            readOnly={sending}
            onChange={(e) => {
              setText({ ...text, body: e.target.value });
              setAskedAt(0);
            }}
            className="mt-3 block min-h-[max(12rem,34dvh)] w-full resize-none rounded-xl border border-slate-300 bg-card px-4 py-3 text-lg leading-loose text-ink-900 [field-sizing:content] placeholder:text-ink-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
          />
          <div className="mt-4 flex items-start gap-3 text-emerald-700">
            <Lock width={22} height={22} className="mt-1 shrink-0" />
            <p className="text-base leading-relaxed">
              <strong className="block font-bold">{t.noName}</strong>
              <span className="text-ink-600">{t.privacy}</span>
            </p>
          </div>
        </section>

        {/* Always in reach, however much is written. */}
        <div className="sticky bottom-0 -mx-4 mt-2 bg-surface/95 px-4 py-3 backdrop-blur sm:mt-4 sm:pb-6">
          {error && (
            <p role="alert" className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-base leading-relaxed text-rose-700">
              {failedText(t, error)}
            </p>
          )}
          {left <= SAY_LEFT && (
            <p role="status" className="mb-2 text-base text-amber-700">
              {t.left(left)}
            </p>
          )}
          {askedAt ? (
            <div
              role="group"
              aria-labelledby="voice-sure"
              className="rounded-2xl border-2 border-brand-600 bg-card p-4 text-center shadow-lg sm:p-5"
            >
              <p id="voice-sure" ref={question} tabIndex={-1} className="text-xl font-bold leading-snug outline-none sm:text-2xl">
                {t.sure}
              </p>
              <p className="mt-1 text-base leading-relaxed text-ink-600">{t.sureText}</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Button size="lg" fullWidth className="!h-14 !px-2 !text-lg" loading={sending} onClick={() => void send()}>
                  {t.yes}
                </Button>
                <Button size="lg" fullWidth variant="outline" className="!h-14 !px-2 !text-lg" disabled={sending} onClick={() => setAskedAt(0)}>
                  {t.no}
                </Button>
              </div>
            </div>
          ) : (
            <Button type="submit" size="lg" fullWidth className="disabled:!bg-slate-200 disabled:!text-ink-500 disabled:!opacity-100 !h-14 !text-lg" loading={sending} disabled={!written}>
              {t.send}
            </Button>
          )}
        </div>
      </form>
    );
  }

  return (
    // The Kurdish letters come in one weight, already strong: a browser's own
    // bold on top of it only blurs them.
    <div
      dir={lang === 'ku' ? 'rtl' : 'ltr'}
      lang={lang === 'ku' ? 'ckb' : 'en'}
      className="min-h-full bg-surface text-ink-900 [font-synthesis:none]"
    >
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
