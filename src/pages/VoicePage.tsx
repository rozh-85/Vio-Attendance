import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/Button';
import { RoomCard } from '@/components/voice/RoomCard';
import { SendDialog } from '@/components/voice/SendDialog';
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
    noName: 'بەبێ ناو دەنێردرێت',
    noNameShort: 'بەبێ ناو',
    privacy: 'ناو و ژمارەکەت تۆمار ناکرێن، ئازادانە بنووسە.',
    leaveOut: 'تکایە ناوی خۆت مەنووسە.',
    ask: 'بۆچوونت چییە؟',
    hint: 'هەرچی پێت باشە لێرە بینووسە: کێشەکان، پێشنیارەکانت، یان ئەو شتانەی باشن…',
    left: (n: number) => `${n.toLocaleString('ar-IQ-u-nu-arab')} پیتی تر دەتوانیت بنووسیت`,
    send: 'ناردن',
    sure: 'دەتەوێت بینێریت؟',
    sureText: 'دوای ناردن ناتوانیت بیگۆڕیت.',
    yes: 'بەڵێ، بینێرە',
    no: 'نا، گەڕانەوە',
    thanks: 'سوپاس، گەیشت!',
    thanksText: 'نووسینەکەت بەبێ ناو نێردرا.',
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
    noName: 'Sent without your name',
    noNameShort: 'No name',
    privacy: 'Your name and number are not saved.',
    leaveOut: 'Please do not write your own name.',
    ask: 'What do you think?',
    hint: 'Write anything you want here: problems, your suggestions, or what is good…',
    left: (n: number) => `You can write ${n} more letters`,
    send: 'Send',
    sure: 'Do you want to send it?',
    sureText: 'You cannot change it after that.',
    yes: 'Yes, send it',
    no: 'No, go back',
    thanks: 'Thank you, it arrived!',
    thanksText: 'Your text was sent without your name.',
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

/** A page with nothing to fill in: closed, a broken link, sent. */
function Notice({ icon, title, text, children }: { icon?: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="grid min-h-[calc(100dvh-9rem)] items-center">
      <div className="rounded-2xl border border-slate-200 bg-card px-6 py-12 text-center shadow-sm">
        {icon && <div className="mb-4 flex justify-center">{icon}</div>}
        <h1 className="text-[1.75rem] font-bold leading-snug">{title}</h1>
        {text && <p className="mt-3 text-lg leading-loose text-ink-600">{text}</p>}
        {children && <div className="mt-7">{children}</div>}
      </div>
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
  const [asking, setAsking] = useState(false);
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

  const written = text.body.trim();
  const left = MAX_POINT_LENGTH - text.body.length;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!written || sending) return;
    setError(null);
    setAsking(true);
  }

  async function send() {
    if (sending) return;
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
      setAsking(false);
    }
  }

  let body: ReactNode;
  if (state === 'loading') {
    body = <p className="py-20 text-center text-ink-400">{t.loading}</p>;
  } else if (state === 'failed') {
    body = (
      <Notice title={t.notLoaded} text={t.notLoadedText}>
        <Button size="lg" onClick={() => void load()}>{t.retry}</Button>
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
        <Button size="lg" variant="outline" onClick={() => setSent(false)}>
          {t.more}
        </Button>
      </Notice>
    );
  } else if (!room.open) {
    body = <Notice icon={<Lock width={44} height={44} className="text-ink-400" />} title={t.closed} text={t.closedText} />;
  } else {
    body = (
      <>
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
              onChange={(e) => setText({ ...text, body: e.target.value })}
              // As high as the screen leaves room for, so the note under it shows too.
              className="mt-3 block min-h-[max(11rem,calc(100dvh-var(--rest)))] w-full [--rest:33rem] sm:[--rest:37.75rem] resize-none rounded-xl border border-slate-300 bg-card px-4 py-3 text-lg leading-loose text-ink-900 [field-sizing:content] placeholder:text-ink-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
            <div className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-base leading-relaxed text-ink-700">
              <p className="flex items-center gap-2 text-lg font-semibold text-emerald-700">
                <Lock width={20} height={20} className="shrink-0" /> {t.noName}
              </p>
              <p>{t.privacy}</p>
              <p>{t.leaveOut}</p>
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
            <Button type="submit" size="lg" fullWidth className="disabled:!bg-slate-200 disabled:!text-ink-500 disabled:!opacity-100 !h-14 !text-lg" loading={sending} disabled={!written}>
              {t.send}
            </Button>
          </div>
        </form>
        {asking && (
          <SendDialog
            title={t.sure}
            note={t.sureText}
            yes={t.yes}
            no={t.no}
            text={written}
            sending={sending}
            onYes={() => void send()}
            onNo={() => setAsking(false)}
          />
        )}
      </>
    );
  }

  return (
    <div
      dir={lang === 'ku' ? 'rtl' : 'ltr'}
      lang={lang === 'ku' ? 'ckb' : 'en'}
      className="min-h-full bg-surface font-rabar text-ink-900"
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
