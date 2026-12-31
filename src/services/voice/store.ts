import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/supabase';

/**
 * Employee voice: the owner makes a room for a meeting and sends its link;
 * whoever has the link writes their points, with no sign-in and no name. In
 * Supabase it goes through the functions in supabase/voice.sql; with no
 * Supabase configured, the same rules run on this browser's storage.
 *
 * Nothing here may ever send who is writing — no name, code or device id. The
 * page promises the employees that.
 */

export type PointKind = 'problem' | 'idea' | 'good';

/** What the employee's page shows above the form. */
export interface RoomInfo {
  title: string;
  question: string;
  open: boolean;
}

export interface VoiceRoom extends RoomInfo {
  id: string;
  createdAt: string;
  /** How many points it holds. */
  points: number;
}

export interface NewPoint {
  /** Random, made by the page: sending again after a lost answer saves nothing twice. */
  id: string;
  /** '' when the employee did not say. */
  kind: PointKind | '';
  body: string;
}

export interface VoicePoint extends NewPoint {
  /** The day it was written (yyyy-MM-dd). The time is never kept. */
  day: string;
}

/** As in supabase/voice.sql. */
export const MAX_POINT_LENGTH = 2000;
export const MAX_POINTS_PER_SEND = 50;

export type VoiceErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_CLOSED'
  | 'ROOM_FULL'
  | 'NOT_ALLOWED'
  | 'NOT_SET_UP'
  | 'OFFLINE'
  | 'FAILED';

export class VoiceError extends Error {
  code: VoiceErrorCode;

  constructor(code: VoiceErrorCode, message: string = code) {
    super(message);
    this.name = 'VoiceError';
    this.code = code;
  }
}

export function voiceErrorCode(err: unknown): VoiceErrorCode {
  return err instanceof VoiceError ? err.code : 'FAILED';
}

/** What went wrong, for the owner's page. The employees' page has its own words. */
export function voiceErrorMessage(err: unknown): string {
  switch (voiceErrorCode(err)) {
    case 'NOT_SET_UP':
      return 'Employee voice is not set up in the database yet. Run supabase/voice.sql once in the Supabase SQL editor.';
    case 'NOT_ALLOWED':
      return 'This account cannot read the employees’ points. Sign out, and sign in again with your own account.';
    case 'OFFLINE':
      return 'No internet, or the server does not answer. Please try again.';
    default:
      return err instanceof Error && err.message !== 'FAILED' ? err.message : 'Something went wrong. Please try again.';
  }
}

export interface VoiceStore {
  /** null when there is no such room. */
  room(id: string): Promise<RoomInfo | null>;
  send(roomId: string, points: NewPoint[]): Promise<void>;

  listRooms(): Promise<VoiceRoom[]>;
  /** Makes the room, or changes the one with this id. */
  saveRoom(id: string, info: RoomInfo): Promise<void>;
  deleteRoom(id: string): Promise<void>;
  listPoints(roomId: string): Promise<VoicePoint[]>;
  deletePoint(id: string): Promise<void>;
}

let cached: VoiceStore | undefined;

export function getVoiceStore(): VoiceStore {
  if (!cached) {
    const client = getSupabaseClient();
    cached = client ? new SupabaseVoiceStore(client) : new LocalVoiceStore();
  }
  return cached;
}

// ── Supabase ─────────────────────────────────────────────────────────────────

const RAISED: VoiceErrorCode[] = ['ROOM_NOT_FOUND', 'ROOM_CLOSED', 'ROOM_FULL', 'NOT_ALLOWED'];

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

class SupabaseVoiceStore implements VoiceStore {
  private readonly client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  private async rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error, status } = await this.client.rpc(name, args);
    if (error) {
      const raised = RAISED.find((code) => error.message === code);
      if (raised) throw new VoiceError(raised);
      if (error.code === 'PGRST202' || error.code === '42883' || error.code === '42P01') throw new VoiceError('NOT_SET_UP');
      if (error.code === '42501') throw new VoiceError('NOT_ALLOWED');
      // supabase-js answers a failed fetch as an error with no HTTP status.
      if (!status) throw new VoiceError('OFFLINE');
      throw new VoiceError('FAILED', error.message);
    }
    return data as T;
  }

  async room(id: string): Promise<RoomInfo | null> {
    // A link cut short in a message is not an error of the database.
    if (!UUID.test(id)) return null;
    return this.rpc<RoomInfo | null>('voice_room', { p_room: id });
  }

  send(roomId: string, points: NewPoint[]): Promise<void> {
    return this.rpc('voice_send', { p_room: roomId, p_points: points });
  }

  listRooms(): Promise<VoiceRoom[]> {
    return this.rpc('voice_rooms_list');
  }

  saveRoom(id: string, info: RoomInfo): Promise<void> {
    return this.rpc('voice_save_room', {
      p_id: id,
      p_title: info.title,
      p_question: info.question,
      p_open: info.open,
    });
  }

  deleteRoom(id: string): Promise<void> {
    return this.rpc('voice_delete_room', { p_id: id });
  }

  async listPoints(roomId: string): Promise<VoicePoint[]> {
    if (!UUID.test(roomId)) return [];
    return this.rpc('voice_points_list', { p_room: roomId });
  }

  deletePoint(id: string): Promise<void> {
    return this.rpc('voice_delete_point', { p_id: id });
  }
}

// ── This browser only (no Supabase configured) ───────────────────────────────

const LOCAL_KEY = 'vio.voice';

interface LocalData {
  rooms: Omit<VoiceRoom, 'points'>[];
  points: (VoicePoint & { roomId: string })[];
}

class LocalVoiceStore implements VoiceStore {
  private read(): LocalData {
    return (JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null') as LocalData | null) ?? { rooms: [], points: [] };
  }

  private write(data: LocalData): void {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(data));
  }

  async room(id: string): Promise<RoomInfo | null> {
    const room = this.read().rooms.find((r) => r.id === id);
    return room ? { title: room.title, question: room.question, open: room.open } : null;
  }

  async send(roomId: string, points: NewPoint[]): Promise<void> {
    const data = this.read();
    const room = data.rooms.find((r) => r.id === roomId);
    if (!room) throw new VoiceError('ROOM_NOT_FOUND');
    if (!room.open) throw new VoiceError('ROOM_CLOSED');
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date());
    for (const p of points) {
      if (p.body.trim() && !data.points.some((have) => have.id === p.id)) {
        data.points.push({ ...p, body: p.body.trim(), day, roomId });
      }
    }
    this.write(data);
  }

  async listRooms(): Promise<VoiceRoom[]> {
    const data = this.read();
    return data.rooms
      .map((r) => ({ ...r, points: data.points.filter((p) => p.roomId === r.id).length }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async saveRoom(id: string, info: RoomInfo): Promise<void> {
    const data = this.read();
    const have = data.rooms.find((r) => r.id === id);
    if (have) Object.assign(have, info);
    else data.rooms.push({ id, ...info, createdAt: new Date().toISOString() });
    this.write(data);
  }

  async deleteRoom(id: string): Promise<void> {
    const data = this.read();
    this.write({ rooms: data.rooms.filter((r) => r.id !== id), points: data.points.filter((p) => p.roomId !== id) });
  }

  async listPoints(roomId: string): Promise<VoicePoint[]> {
    return this.read()
      .points.filter((p) => p.roomId === roomId)
      .sort((a, b) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id))
      .map(({ id, kind, body, day }) => ({ id, kind, body, day }));
  }

  async deletePoint(id: string): Promise<void> {
    const data = this.read();
    this.write({ ...data, points: data.points.filter((p) => p.id !== id) });
  }
}

// ── Which points the owner has already seen, on this device ─────────────────

const SEEN_KEY = 'vio.voice.seen';

function readSeen(): Record<string, string[]> {
  try {
    return (JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null') as Record<string, string[]> | null) ?? {};
  } catch {
    return {};
  }
}

export function seenPoints(roomId: string): string[] {
  return readSeen()[roomId] ?? [];
}

/** An empty list forgets the room. */
export function saveSeenPoints(roomId: string, ids: string[]): void {
  const seen = readSeen();
  if (ids.length) seen[roomId] = ids;
  else delete seen[roomId];
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Storage blocked: everything simply shows as new next time.
  }
}
