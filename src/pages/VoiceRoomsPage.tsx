import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { AdminLayout } from '@/components/AdminLayout';
import { QRPanel } from '@/components/QRPanel';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { ArrowLeft, ChevronRight, Lock, MessageSquare, Pencil, Plus, Trash } from '@/components/icons';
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
  question: 'چی لە کۆمپانیا باشە؟ چی کێشەیە؟ چی بگۆڕین باشتر دەبێت؟ هەموو خاڵەکانت بنووسە.',
  open: true,
};

const KINDS: { id: PointKind; label: string; many: string; tone: 'danger' | 'warning' | 'success' }[] = [
  { id: 'problem', label: 'Problem', many: 'Problems', tone: 'danger' },
  { id: 'idea', label: 'Suggestion', many: 'Suggestions', tone: 'warning' },
  { id: 'good', label: 'Good', many: 'Good things', tone: 'success' },
];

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
    <form onSubmit={onSubmit} className="space-y-4">
      <Input label="Name of the room" required dir="auto" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      <Textarea
        label="What you ask them"
        hint="The employees see this above the form."
        dir="auto"
        maxLength={1000}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
      />
      {error && <ErrorBox message={error} />}
      <div className="flex gap-2">
        <Button type="submit" loading={saving} disabled={!title.trim()}>
          {action}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel} type="button">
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
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="danger" loading={deleting} onClick={() => void remove()}>
          Delete the room
        </Button>
        <Button size="sm" variant="ghost" onClick={onKeep}>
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

  return (
    <>
      <h1 className="text-3xl font-bold">Employee voice</h1>
      <p className="mt-1 max-w-3xl text-ink-500">
        Make a room for a meeting and send its link. The employees write their points about the company with no name, and
        only this private page shows them.
      </p>
      {error && <ErrorBox message={error} />}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-bold">
            <Plus /> New room
          </h2>
          <RoomForm
            start={NEW_ROOM}
            action="Make the room"
            onSave={async (info) => {
              const id = uid();
              await getVoiceStore().saveRoom(id, info);
              navigate(paths.voiceReport(id));
            }}
          />
        </Card>

        <section>
          <h2 className="mb-3 text-lg font-bold">Your rooms</h2>
          {!rooms ? (
            !error && <p className="py-10 text-center text-ink-400">Loading…</p>
          ) : rooms.length === 0 ? (
            <Card className="p-8 text-center text-ink-500">No room yet. Make the first one and its link is ready to send.</Card>
          ) : (
            <ul className="space-y-3">
              {rooms.map((r) => {
                const fresh = Math.max(0, r.points - seenPoints(r.id).length);
                return (
                  <li key={r.id} className="rounded-2xl border border-slate-200/80 bg-card p-2 shadow-sm">
                    <div className="flex items-center gap-1">
                      <Link
                        to={paths.voiceReport(r.id)}
                        className="flex min-w-0 flex-1 items-center gap-4 rounded-xl p-2 transition hover:bg-slate-50"
                      >
                        <MessageSquare className="shrink-0 text-brand-600" />
                        <span className="min-w-0 flex-1">
                          <bdi className="block truncate font-bold">{r.title}</bdi>
                          <span className="text-sm text-ink-500">
                            {format(parseISO(r.createdAt), 'd MMMM yyyy')} · {count(r.points, 'point')}
                          </span>
                        </span>
                        {fresh > 0 && <Badge tone="info">{fresh} new</Badge>}
                        {!r.open && <Badge>Closed</Badge>}
                        <ChevronRight className="shrink-0 text-ink-300" />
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
          )}
        </section>
      </div>
    </>
  );
}

/** One point. Deleting asks here, on the point itself. */
function PointCard({ point, isNew, onDelete }: { point: VoicePoint; isNew: boolean; onDelete: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const kind = KINDS.find((k) => k.id === point.kind);
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex min-h-9 items-center gap-2">
        {kind && <Badge tone={kind.tone}>{kind.label}</Badge>}
        {isNew && <Badge tone="info">New</Badge>}
        <span className="text-sm text-ink-400">{format(parseISO(point.day), 'd MMM yyyy')}</span>
        <span className="ml-auto flex items-center gap-1">
          {asking ? (
            <>
              <Button size="sm" variant="danger" onClick={() => void onDelete()}>
                Delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
                Keep
              </Button>
            </>
          ) : (
            <button
              type="button"
              aria-label="Delete this point"
              title="Delete this point"
              onClick={() => setAsking(true)}
              className="grid size-9 place-items-center rounded-lg text-ink-400 hover:bg-slate-100 hover:text-rose-600"
            >
              <Trash width={17} height={17} />
            </button>
          )}
        </span>
      </div>
      <p dir="auto" className="mt-2 whitespace-pre-wrap break-words text-lg leading-relaxed">
        {point.body}
      </p>
    </Card>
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
  // On a phone: the link first in an empty room, the points first in one with
  // some. Settled when the page opens, so nothing moves under a finger.
  const [pointsFirst, setPointsFirst] = useState<boolean | null>(null);

  const load = useCallback(async () => {
    try {
      const store = getVoiceStore();
      const [rooms, list] = await Promise.all([store.listRooms(), store.listPoints(id)]);
      setRoom(rooms.find((r) => r.id === id) ?? null);
      setPoints(list);
      setPointsFirst((was) => was ?? list.length > 0);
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
    <Link to={paths.voiceRooms} className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-ink-900">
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

  const url = absoluteUrl(paths.voice(id));
  const message = `${room.title}\n\nبۆچوونی خۆت لەسەر کۆمپانیا بنووسە. ناوت دەرناکەوێت:\n${url}`;
  // New ones first, so they are not lost among the ones already read.
  const isNew = (p: VoicePoint) => !seenBefore.has(p.id);
  const shown = points
    .filter((p) => !filter || p.kind === filter)
    .sort((a, b) => Number(isNew(b)) - Number(isNew(a)));

  return (
    <>
      {back}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 break-words text-3xl font-bold">
          <bdi>{room.title}</bdi>
        </h1>
        {room.open ? <Badge tone="success">Open</Badge> : <Badge>Closed</Badge>}
      </div>
      {room.question && (
        <p className="mt-2 max-w-3xl whitespace-pre-wrap text-ink-500">
          <bdi>{room.question}</bdi>
        </p>
      )}
      {error && <ErrorBox message={error} />}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Card className={cn('p-5', pointsFirst && 'max-lg:order-last')}>
          {editing ? (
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
          ) : (
            <>
              {room.open ? (
                <>
                  <h2 className="mb-4 text-lg font-bold">Send this link</h2>
                  <QRPanel url={url} caption="Send the link, or let them scan the code in the meeting." />
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 flex h-11 w-full items-center justify-center rounded-xl bg-[#15803d] text-sm font-semibold text-white transition-colors hover:bg-[#166534]"
                  >
                    Send on WhatsApp
                  </a>
                </>
              ) : (
                <p className="flex gap-2 text-sm text-ink-500">
                  <Lock width={18} height={18} className="shrink-0" /> The room is closed: its link takes no more points. What was
                  written stays here.
                </p>
              )}
              <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void run(() =>
                      getVoiceStore().saveRoom(id, { title: room.title, question: room.question, open: !room.open }),
                    )
                  }
                >
                  {room.open ? 'Close the room' : 'Open it again'}
                </Button>
                <Button size="sm" variant="outline" leftIcon={<Pencil width={15} height={15} />} onClick={() => setEditing(true)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-rose-600"
                  leftIcon={<Trash width={15} height={15} />}
                  onClick={() => setAskDelete(true)}
                >
                  Delete room
                </Button>
              </div>
              {askDelete && (
                <DeleteRoom
                  room={{ ...room, points: points.length }}
                  onKeep={() => setAskDelete(false)}
                  onDeleted={() => navigate(paths.voiceRooms, { replace: true })}
                />
              )}
            </>
          )}
        </Card>

        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap gap-2">
            {[{ id: null, many: 'All' }, ...KINDS].map((k) => {
              const n = k.id ? points.filter((p) => p.kind === k.id).length : points.length;
              return (
                <button
                  key={k.many}
                  type="button"
                  aria-pressed={filter === k.id}
                  onClick={() => setFilter(k.id)}
                  className={cn(
                    'h-10 rounded-xl border px-4 text-sm font-semibold transition-colors',
                    filter === k.id
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-slate-200 bg-card text-ink-600 hover:bg-slate-50',
                  )}
                >
                  {k.many} {n}
                </button>
              );
            })}
          </div>
          {shown.length === 0 ? (
            <Card className="p-10 text-center text-ink-500">
              {points.length === 0 ? 'Nothing written yet. New points show up here by themselves.' : 'Nothing of this kind.'}
            </Card>
          ) : (
            <div className="space-y-3">
              {shown.map((p) => (
                <PointCard
                  key={p.id}
                  point={p}
                  isNew={isNew(p)}
                  onDelete={() => run(() => getVoiceStore().deletePoint(p.id))}
                />
              ))}
            </div>
          )}
        </section>
      </div>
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
