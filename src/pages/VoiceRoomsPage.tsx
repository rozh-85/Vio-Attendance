import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { format, parseISO } from 'date-fns';
import { AdminLayout } from '@/components/AdminLayout';
import { KINDS } from '@/components/voice/kinds';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { ArrowLeft, Check, ChevronRight, Copy, Lock, MessageSquare, Pencil, Plus, QrIcon, Trash } from '@/components/icons';
import { useCopy } from '@/hooks/useCopy';
import { paths } from '@/routes';
import {
  getVoiceStore,
  saveSeenPoints,
  seenPoints,
  voiceErrorMessage,
  type PointKind,
  type RoomInfo,
  type VoicePoint,
  type VoiceRoom,
} from '@/services/voice/store';
import { cn } from '@/utils/cn';
import { uid } from '@/utils/id';
import { absoluteUrl } from '@/utils/url';

/** New points show up by themselves while the page is open. */
const REFRESH_MS = 10_000;

const NEW_ROOM: RoomInfo = {
  title: 'کۆبوونەوەی کارمەندان',
  question: 'بۆچوونی خۆت لەسەر کۆمپانیا بنووسە، بۆ ئەوەی پێکەوە باشتری بکەین.',
  open: true,
};

/** A finger needs more room than a mouse: 44px up to a tablet, 36px from a laptop. */
const TOUCH = 'max-lg:h-11';

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function ErrorBox({ message }: { message: string }) {
  return (
    <p role="alert" className="mt-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {message}
    </p>
  );
}

/** The room's name and what the employees are asked, for a new room or a change. */
function RoomForm({
  start,
  action,
  onSave,
  onCancel,
}: {
  start: RoomInfo;
  action: string;
  onSave: (info: RoomInfo) => Promise<void>;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(start.title);
  const [question, setQuestion] = useState(start.question);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({ ...start, title: title.trim(), question: question.trim() });
    } catch (err) {
      setError(voiceErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="@container">
      <div className="grid gap-4 @2xl:grid-cols-2">
        <Input
          label="Name of the meeting"
          required
          dir="auto"
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Textarea
          label="Message to the employees"
          hint="They see it at the top of the page."
          dir="auto"
          maxLength={1000}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
      </div>
      {error && <ErrorBox message={error} />}
      <div className={cn('mt-5 grid gap-2 sm:flex', onCancel && 'grid-cols-2')}>
        <Button type="submit" loading={saving} disabled={!title.trim()}>
          {action}
        </Button>
        {onCancel && (
          <Button variant="outline" onClick={onCancel} type="button">
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

/** Asks before a room goes for good, on the page itself, then deletes it. */
function DeleteRoom({
  room,
  onDeleted,
  onKeep,
}: {
  room: VoiceRoom;
  onDeleted: () => void;
  onKeep: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setDeleting(true);
    setError(null);
    try {
      await getVoiceStore().deleteRoom(room.id);
      saveSeenPoints(room.id, []);
      onDeleted();
    } catch (err) {
      setError(voiceErrorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <div className="mt-3 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
      <p>
        Delete this room{room.points > 0 && ` and its ${count(room.points, 'point')}`}? Its link stops working. This cannot be
        undone.
      </p>
      {error && <p role="alert" className="mt-2 font-semibold">{error}</p>}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
        <Button size="sm" variant="danger" className={TOUCH} loading={deleting} onClick={() => void remove()}>
          Yes, delete
        </Button>
        <Button size="sm" variant="outline" className={TOUCH} onClick={onKeep}>
          Keep it
        </Button>
      </div>
    </div>
  );
}

/** Every room, and the form for a new one. */
function RoomList() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<VoiceRoom[] | null>(null);
  const [creating, setCreating] = useState(false);
  /** The room whose bin was pressed. */
  const [askDelete, setAskDelete] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRooms(await getVoiceStore().listRooms());
      setError(null);
    } catch (err) {
      setError(voiceErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const empty = rooms?.length === 0;

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold sm:text-3xl">Employee voice</h1>
          <p className="mt-1 text-ink-500">What the employees think about the company, with no name.</p>
        </div>
        {!!rooms?.length && !creating && (
          <Button className="shrink-0" leftIcon={<Plus width={18} height={18} />} onClick={() => setCreating(true)}>
            New room
          </Button>
        )}
      </div>
      {error && <ErrorBox message={error} />}

      <div className="mt-5 grid gap-5 sm:mt-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-5">
          {(creating || empty) && (
            <Card className="p-4 sm:p-6">
              <h2 className="mb-4 text-lg font-bold">New room</h2>
              <RoomForm
                start={NEW_ROOM}
                action="Make the room"
                onCancel={empty ? undefined : () => setCreating(false)}
                onSave={async (info) => {
                  const id = uid();
                  await getVoiceStore().saveRoom(id, info);
                  navigate(paths.voiceReport(id));
                }}
              />
            </Card>
          )}

          {!rooms && !error && <p className="py-16 text-center text-ink-400">Loading…</p>}
          {!!rooms?.length && (
            <Card className="overflow-hidden">
              <ul className="divide-y divide-slate-200">
                {rooms.map((r) => {
                  const fresh = Math.max(0, r.points - seenPoints(r.id).length);
                  return (
                    <li key={r.id} className="p-2 sm:p-3">
                      <div className="flex items-center gap-1">
                        <Link
                          to={paths.voiceReport(r.id)}
                          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 transition hover:bg-slate-50 sm:gap-4"
                        >
                          <span
                            className={cn(
                              'relative grid size-11 shrink-0 place-items-center rounded-xl',
                              r.open ? 'bg-brand-50 text-brand-600' : 'bg-slate-100 text-ink-400',
                            )}
                          >
                            {r.open ? <MessageSquare /> : <Lock />}
                            {/* On a phone the number sits on the icon, so the name keeps the width. */}
                            {fresh > 0 && (
                              <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand-600 px-1 text-xs font-bold text-white sm:hidden">
                                {fresh}
                                <span className="sr-only"> new</span>
                              </span>
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            {/* dir: a long Kurdish name is cut at its end, not at its beginning. */}
                            <span
                              dir="auto"
                              className="line-clamp-2 text-left text-base font-bold leading-snug [overflow-wrap:anywhere] sm:line-clamp-1"
                            >
                              {r.title}
                            </span>
                            <span className="mt-0.5 block truncate text-sm text-ink-500">
                              {count(r.points, 'point')} · {format(parseISO(r.createdAt), 'd MMM yyyy')}
                            </span>
                          </span>
                          {fresh > 0 && <Badge tone="info" className="shrink-0 max-sm:hidden">{fresh} new</Badge>}
                          {!r.open && <Badge className="shrink-0 max-sm:hidden">Closed</Badge>}
                          <ChevronRight className="shrink-0 text-ink-300 max-sm:hidden" />
                        </Link>
                        <button
                          type="button"
                          aria-label={`Delete the room ${r.title}`}
                          title="Delete the room"
                          onClick={() => setAskDelete(askDelete === r.id ? null : r.id)}
                          className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash width={18} height={18} />
                        </button>
                      </div>
                      {askDelete === r.id && (
                        <DeleteRoom
                          room={r}
                          onKeep={() => setAskDelete(null)}
                          onDeleted={() => {
                            setRooms((all) => all && all.filter((x) => x.id !== r.id));
                            setAskDelete(null);
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>

        {/* Beside the list on a computer; on a phone only while there is no room yet. */}
        <Card className={cn('p-4 sm:p-6', empty ? 'max-lg:order-first' : 'max-lg:hidden')}>
          <h2 className="font-bold max-lg:sr-only">How it works</h2>
          <ol className="grid gap-3 max-lg:grid-cols-3 lg:mt-4 lg:gap-4">
            {['Make a room', 'Send the link', 'Read the points'].map((step, i) => (
              <li
                key={step}
                className="flex items-center gap-2 text-sm font-semibold text-ink-700 max-lg:flex-col max-lg:text-center lg:gap-3"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 font-bold text-brand-600">
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
}

/** The link in one bar: copy it, send it on WhatsApp, or show its code to the room. */
function ShareBar({ title, url }: { title: string; url: string }) {
  const { state, copy, inputRef } = useCopy(url);
  const [showCode, setShowCode] = useState(false);
  const message = `${title}\n\nبۆچوونی خۆت لەسەر کۆمپانیا بنووسە. ناوت دەرناکەوێت:\n${url}`;

  return (
    <Card className="mt-4 p-4 sm:mt-6 sm:p-5">
      <h2 className="mb-2 text-sm font-bold">Link for the employees</h2>
      <div className="flex flex-col gap-2 md:flex-row">
        <div className="flex min-w-0 flex-1 gap-2">
          <input
            ref={inputRef}
            readOnly
            value={url}
            aria-label="Link"
            dir="ltr"
            onFocus={(e) => e.target.select()}
            // 16px on a phone: smaller, and iPhone zooms the page in on a tap.
            className="h-11 w-full min-w-0 truncate rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-ink-600 focus:outline-none focus:ring-2 focus:ring-brand-500/40 lg:text-sm"
          />
          <Button
            className="w-32 shrink-0 !px-2"
            leftIcon={state === 'copied' ? <Check width={18} height={18} /> : <Copy width={18} height={18} />}
            onClick={() => void copy()}
          >
            {state === 'copied' ? 'Copied' : 'Copy link'}
          </Button>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#15803d] px-3 text-sm font-semibold text-white transition-colors hover:bg-[#166534]"
          >
            <MessageSquare width={18} height={18} /> WhatsApp
          </a>
          <Button
            variant="outline"
            className="!px-3"
            aria-expanded={showCode}
            leftIcon={<QrIcon width={18} height={18} />}
            onClick={() => setShowCode(!showCode)}
          >
            {showCode ? 'Hide code' : 'QR code'}
          </Button>
        </div>
      </div>
      {state === 'failed' && (
        <p role="alert" className="mt-2 text-sm text-amber-700">
          Could not copy automatically. The link is selected, copy it by hand.
        </p>
      )}
      {showCode && (
        <div className="mt-4 flex flex-col items-center border-t border-slate-200 pt-5 text-center">
          <div className="w-full max-w-72 rounded-2xl border border-slate-200 bg-white p-3">
            <QRCodeSVG value={url} level="M" marginSize={2} className="h-auto w-full" />
          </div>
          <p className="mt-3 text-sm text-ink-500">Let them scan it with the phone camera.</p>
        </div>
      )}
    </Card>
  );
}

/** One point. Deleting asks here, on the point itself. */
function PointCard({ point, isNew, onDelete }: { point: VoicePoint; isNew: boolean; onDelete: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  return (
    <li className="flex min-w-0 flex-col rounded-2xl border border-slate-200/80 bg-card shadow-sm">
      <p dir="auto" className="flex-1 whitespace-pre-wrap px-4 pt-4 text-base leading-relaxed [overflow-wrap:anywhere]">
        {point.body}
      </p>
      {asking ? (
        <div className="grid grid-cols-2 gap-2 p-3">
          <Button size="sm" variant="danger" className={TOUCH} onClick={() => void onDelete()}>
            Delete
          </Button>
          <Button size="sm" variant="outline" className={TOUCH} onClick={() => setAsking(false)}>
            Keep
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2 py-1 pl-4 pr-1">
          <span className="text-xs text-ink-500">{format(parseISO(point.day), 'd MMM yyyy')}</span>
          {isNew && <Badge tone="info">New</Badge>}
          <button
            type="button"
            aria-label="Delete this point"
            title="Delete this point"
            onClick={() => setAsking(true)}
            className="ml-auto grid size-11 place-items-center rounded-xl text-ink-400 hover:bg-slate-100 hover:text-rose-600 lg:size-9"
          >
            <Trash width={16} height={16} />
          </button>
        </div>
      )}
    </li>
  );
}

/** One room: its link to send, and every point written in it. */
function Room({ id }: { id: string }) {
  const navigate = useNavigate();
  const [room, setRoom] = useState<VoiceRoom | null | undefined>(undefined);
  const [points, setPoints] = useState<VoicePoint[]>([]);
  const [filter, setFilter] = useState<PointKind | null>(null);
  const [editing, setEditing] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What had been read before this visit: the rest is marked New until it ends.
  const [seenBefore] = useState(() => new Set(seenPoints(id)));

  const load = useCallback(async () => {
    try {
      const store = getVoiceStore();
      const [rooms, list] = await Promise.all([store.listRooms(), store.listPoints(id)]);
      setRoom(rooms.find((r) => r.id === id) ?? null);
      setPoints(list);
      saveSeenPoints(id, list.map((p) => p.id));
      setError(null);
    } catch (err) {
      setError(voiceErrorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  /** Does it, then reads the room again; says so when it did not work. */
  async function run(action: () => Promise<void>) {
    try {
      await action();
      await load();
    } catch (err) {
      setError(voiceErrorMessage(err));
    }
  }

  const back = (
    <Link
      to={paths.voiceRooms}
      className="-my-2 inline-flex h-10 items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-ink-900"
    >
      <ArrowLeft width={16} height={16} /> All rooms
    </Link>
  );

  if (!room) {
    return (
      <>
        {back}
        {error ? (
          <ErrorBox message={error} />
        ) : (
          <p className="py-16 text-center text-ink-400">{room === null ? 'This room was deleted.' : 'Loading…'}</p>
        )}
      </>
    );
  }

  const isNew = (p: VoicePoint) => !seenBefore.has(p.id);
  // New ones first, so they are not lost among the ones already read.
  const ofKind = (kind: VoicePoint['kind']) =>
    points.filter((p) => p.kind === kind).sort((a, b) => Number(isNew(b)) - Number(isNew(a)));
  // Points sent before the page had a box for each kind may have none.
  const columns: { id: VoicePoint['kind']; label: string; icon: ReactNode; tint: string; points: VoicePoint[] }[] = [
    ...KINDS.map((k) => ({ ...k, icon: <k.icon width={18} height={18} />, points: ofKind(k.id) })),
    { id: '' as const, label: 'Other', icon: <MessageSquare width={18} height={18} />, tint: 'bg-slate-100 text-ink-500', points: ofKind('') },
  ].filter((c) => c.id !== '' || c.points.length > 0);

  return (
    <>
      {back}
      <div className="mt-2 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-bold leading-snug sm:text-3xl">
            <bdi className="min-w-0 [overflow-wrap:anywhere]">{room.title}</bdi>
            {room.open ? <Badge tone="success">Open</Badge> : <Badge>Closed</Badge>}
          </h1>
          {room.question && (
            <p className="mt-1 max-w-3xl whitespace-pre-wrap text-ink-500 max-sm:text-sm">
              <bdi>{room.question}</bdi>
            </p>
          )}
        </div>
        {/* Three even buttons on a phone, beside the name from a tablet up. */}
        <div className="grid shrink-0 grid-cols-3 gap-2">
          <Button
            size="sm"
            variant="outline"
            className={TOUCH}
            leftIcon={<Pencil width={15} height={15} />}
            aria-expanded={editing}
            onClick={() => setEditing(!editing)}
          >
            Edit
          </Button>
          <Button
            size="sm"
            variant="outline"
            className={TOUCH}
            leftIcon={<Lock width={15} height={15} />}
            title={room.open ? 'Stop the link; the points stay' : 'Let the link take points again'}
            onClick={() =>
              void run(() => getVoiceStore().saveRoom(id, { title: room.title, question: room.question, open: !room.open }))
            }
          >
            {room.open ? 'Close' : 'Reopen'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className={cn(TOUCH, 'text-rose-600')}
            leftIcon={<Trash width={15} height={15} />}
            aria-expanded={askDelete}
            onClick={() => setAskDelete(!askDelete)}
          >
            Delete
          </Button>
        </div>
      </div>
      {askDelete && (
        <DeleteRoom
          room={{ ...room, points: points.length }}
          onKeep={() => setAskDelete(false)}
          onDeleted={() => navigate(paths.voiceRooms, { replace: true })}
        />
      )}
      {error && <ErrorBox message={error} />}

      {editing && (
        <Card className="mt-4 p-4 sm:mt-6 sm:p-6">
          <RoomForm
            start={{ title: room.title, question: room.question, open: room.open }}
            action="Save"
            onCancel={() => setEditing(false)}
            onSave={async (info) => {
              await getVoiceStore().saveRoom(id, info);
              await load();
              setEditing(false);
            }}
          />
        </Card>
      )}

      {room.open ? (
        <ShareBar title={room.title} url={absoluteUrl(paths.voice(id))} />
      ) : (
        <Card className="mt-4 flex items-center gap-3 p-4 text-sm text-ink-600 sm:mt-6">
          <Lock width={18} height={18} className="shrink-0" />
          The room is closed. Nobody can write any more, and every point stays here.
        </Card>
      )}

      {points.length === 0 ? (
        <Card className="mt-4 px-6 py-12 text-center sm:mt-6 sm:py-16">
          <MessageSquare width={36} height={36} className="mx-auto text-ink-300" />
          <p className="mt-3 text-lg font-bold">Nothing written yet</p>
          <p className="mt-1 text-ink-500">
            {room.open ? 'Send the link. New points show up here by themselves.' : 'Reopen the room to send its link.'}
          </p>
        </Card>
      ) : (
        <>
          {/* Up to a tablet the columns lie under each other: four even tabs,
              always in reach, pick one. A computer shows all three at once. */}
          <div className="sticky top-14 z-20 -mx-4 mt-2 bg-surface/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:mt-4 sm:px-6 lg:hidden [@media(max-height:480px)]:static">
            <div className="grid grid-cols-4 gap-1 rounded-2xl border border-slate-200 bg-card p-1 shadow-sm">
              {[{ id: null, label: 'All' }, ...KINDS].map((k) => (
                <button
                  key={k.label}
                  type="button"
                  aria-pressed={filter === k.id}
                  onClick={() => setFilter(k.id)}
                  className={cn(
                    'flex h-13 min-w-0 flex-col items-center justify-center rounded-xl transition-colors',
                    filter === k.id ? 'bg-brand-600 text-white' : 'text-ink-600 hover:bg-slate-50',
                  )}
                >
                  <span className="text-base font-bold leading-tight">
                    {k.id ? points.filter((p) => p.kind === k.id).length : points.length}
                  </span>
                  <span className="whitespace-nowrap text-xs font-semibold leading-tight">{k.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2 grid gap-6 lg:mt-6 lg:grid-cols-3 lg:gap-4 xl:gap-5">
            {columns.map((c) => (
              <section
                key={c.label}
                className={cn(
                  'min-w-0 lg:rounded-2xl lg:bg-slate-100 lg:p-3 dark:lg:bg-card/50',
                  c.id === '' && 'lg:col-span-3',
                  (filter === null ? c.points.length === 0 : filter !== c.id) && 'max-lg:hidden',
                )}
              >
                <h2 className={cn('mb-3 flex items-center gap-2.5 font-bold', filter !== null && 'max-lg:hidden')}>
                  <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', c.tint)}>{c.icon}</span>
                  {c.label}
                  <span className="ml-auto pr-1 text-sm font-semibold text-ink-500">{c.points.length}</span>
                </h2>
                {c.points.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-ink-500">None yet</p>
                ) : (
                  <ul className="grid gap-3 sm:max-lg:grid-cols-2">
                    {c.points.map((p) => (
                      <PointCard
                        key={p.id}
                        point={p}
                        isNew={isNew(p)}
                        onDelete={() => run(() => getVoiceStore().deletePoint(p.id))}
                      />
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/**
 * Owner page: the rooms made for meetings, each with a link the employees
 * write through with no name, and what they wrote. It sits behind the owner
 * password with the other /rozhadmin pages.
 */
export function VoiceRoomsPage() {
  const { roomId } = useParams();
  return <AdminLayout>{roomId ? <Room key={roomId} id={roomId} /> : <RoomList />}</AdminLayout>;
}
