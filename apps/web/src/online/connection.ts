import {
  acknowledgementSchema, commandSchemas, privateSnapshotSchema, roomClosedSchema,
} from '@impostor/shared';
import type { CommandName, CommandPayload, PrivateSnapshot } from '@impostor/shared';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

type EntryName = 'room:create' | 'room:join' | 'room:resume';
type Entry = { [Name in EntryName]: { event: Name; payload: CommandPayload<Name> } }[EntryName];
type ActionName = Exclude<CommandName, EntryName | 'room:sync'>;
type ActionFields<Name extends ActionName> = Omit<CommandPayload<Name>, 'expectedVersion' | 'requestId' | 'roundId'>;
type Receipt = { snapshot: PrivateSnapshot; receivedAt: number };
type Status = 'setup' | 'connecting' | 'reconnecting' | 'ready' | 'unavailable' | 'ended';

interface View {
  status: Status;
  current: Receipt | null;
  pending: boolean;
  error: string | null;
}

const SESSION_KEY = 'impostor-xi-room-session';
const ACK_TIMEOUT = 10_000;
const roundActions = new Set<ActionName>(['game:ready', 'game:clue', 'game:vote', 'game:guess', 'game:rematch']);

function backendOrigin() {
  const loopback = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const value = import.meta.env.VITE_SERVER_URL || (loopback ? `${window.location.protocol}//${window.location.hostname}:3001` : '');
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.origin !== url.href.slice(0, -1)) return null;
    if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return url.origin;
  } catch { /* An invalid deployment setting cannot be used as a socket address. */ }
  return null;
}

function storeSession(session: CommandPayload<'room:resume'> | null) {
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* Active play is still possible when per-tab storage is unavailable. */ }
}

function restoreSession(): CommandPayload<'room:resume'> | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = commandSchemas['room:resume'].safeParse(JSON.parse(raw) as unknown);
    if (parsed.success) return parsed.data;
  } catch { /* An absent or unreadable session is treated as expired. */ }
  return null;
}

async function send<Name extends CommandName>(socket: Socket, event: Name, payload: unknown) {
  const wire: unknown = await socket.timeout(ACK_TIMEOUT).emitWithAck(event, payload);
  return acknowledgementSchema(event).parse(wire);
}

export class RoomConnection {
  private view: View = { status: 'setup', current: null, pending: false, error: null };
  private readonly listeners = new Set<() => void>();
  private socket: Socket | null = null;
  private entry: Entry | null = null;
  private attempt = 0;
  private entering = false;
  private staged: Receipt | null = null;

  getView = () => this.view;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private patch(update: Partial<View>) {
    this.view = { ...this.view, ...update };
    for (const listener of this.listeners) listener();
  }

  dispose = () => {
    const socket = this.socket;
    this.socket = null;
    this.attempt++;
    this.entering = false;
    this.staged = null;
    socket?.disconnect();
  };

  networkLost = () => {
    if (!this.socket) return;
    if (this.entry?.event !== 'room:resume') {
      this.unavailable('Your device is offline. Once it reconnects, try again.');
      return;
    }
    this.dispose();
    this.patch({ status: 'reconnecting', current: null, pending: false, error: 'Your device is offline. Reconnecting when it comes back online.' });
  };

  networkRestored = () => {
    if (this.view.status === 'reconnecting' && !this.socket && this.entry?.event === 'room:resume') {
      this.open(this.entry);
    }
  };

  restore() {
    const stored = restoreSession();
    if (stored) this.open({ event: 'room:resume', payload: stored });
    else this.end('There is no active room in this tab. Create a room or follow a fresh invite.');
  }

  open(entry: Entry) {
    this.dispose();
    this.entry = entry;
    if (!navigator.onLine) {
      if (entry.event === 'room:resume') {
        this.patch({ status: 'reconnecting', current: null, pending: false, error: 'Your device is offline. Reconnecting when it comes back online.' });
      } else {
        this.unavailable('Your device is offline. Once it reconnects, try again.');
      }
      return;
    }
    const origin = backendOrigin();
    if (!origin) {
      this.patch({ status: 'unavailable', current: null, pending: false, error: 'Online play is unavailable at this address.' });
      return;
    }
    this.patch({ status: entry.event === 'room:resume' ? 'reconnecting' : 'connecting', current: null, pending: false, error: null });

    const socket = io(origin, {
      autoConnect: false, forceNew: true, timeout: 8_000,
      reconnectionAttempts: 8, reconnectionDelay: 900, reconnectionDelayMax: 10_000,
    });
    this.socket = socket;
    socket.on('connect', () => { void this.onConnect(socket); });
    socket.on('room:snapshot', (value: unknown) => this.onSnapshot(socket, value));
    socket.on('room:closed', (value: unknown) => {
      if (this.socket === socket && roomClosedSchema.safeParse(value).success) {
        this.end('This room expired. Create a new room or ask for another invite.');
      }
    });
    socket.on('disconnect', () => {
      if (this.socket !== socket) return;
      this.attempt++;
      this.staged = null;
      if (!socket.active) {
        this.end('This connection was closed. Create a room or ask for another invite.');
      } else if (this.entering && this.entry?.event !== 'room:resume') {
        this.unavailable('The connection dropped before the room confirmed. Try again when you are ready.');
      } else {
        this.entering = false;
        this.patch({ status: this.entry?.event === 'room:resume' ? 'reconnecting' : 'connecting', current: null, pending: false });
      }
    });
    socket.on('connect_error', () => {
      if (this.socket === socket && !socket.active) this.unavailable('Could not connect to the room server.');
    });
    socket.io.on('reconnect_failed', () => {
      if (this.socket === socket) this.unavailable('Could not reach the room server. Try again or play on one device.');
    });
    socket.connect();
  }

  retry() {
    if (this.entry) this.open(this.entry);
  }

  cancelEntry() {
    this.dispose();
    this.entry = null;
    this.patch({ status: 'setup', error: null, pending: false, current: null });
  }

  private end(message: string) {
    this.dispose();
    this.entry = null;
    storeSession(null);
    window.history.replaceState(null, '', '/');
    this.patch({ status: 'ended', error: message, current: null, pending: false });
  }

  private unavailable(message: string) {
    this.dispose();
    this.patch({ status: 'unavailable', error: message, current: null, pending: false });
  }

  private matches(socket: Socket, attempt: number) {
    return this.socket === socket && this.attempt === attempt && socket.connected;
  }

  private onSnapshot(socket: Socket, value: unknown) {
    if (this.socket !== socket) return;
    const result = privateSnapshotSchema.safeParse(value);
    if (!result.success) return;
    const snapshot = result.data;
    const current = this.view.status === 'ready' ? this.view.current : this.staged;
    if (current) {
      const prior = current.snapshot;
      if (snapshot.code !== prior.code || snapshot.selfId !== prior.selfId || snapshot.version < prior.version
        || (snapshot.version === prior.version && snapshot.serverNow < prior.serverNow)) return;
    }
    const received = { snapshot, receivedAt: performance.now() };
    if (this.view.status === 'ready') {
      const stageChanged = current?.snapshot.phase !== snapshot.phase || current.snapshot.turnPlayerId !== snapshot.turnPlayerId;
      this.patch({ current: received, ...(stageChanged ? { error: null } : {}) });
    } else {
      this.staged = received;
    }
  }

  private async onConnect(socket: Socket) {
    const entry = this.entry;
    if (!entry || socket !== this.socket) return;
    const attempt = ++this.attempt;
    this.entering = true;
    let receipt: Receipt;
    let session: CommandPayload<'room:resume'>;
    try {
      if (entry.event === 'room:resume') {
        const response = await send(socket, entry.event, entry.payload);
        if (!this.matches(socket, attempt)) return;
        if (!response.ok) {
          if (response.error.code === 'SESSION_EXPIRED') this.end(response.error.message);
          else this.unavailable(response.error.message);
          return;
        }
        receipt = { snapshot: response.data, receivedAt: performance.now() };
        session = entry.payload;
      } else {
        const response = await send(socket, entry.event, entry.payload);
        if (!this.matches(socket, attempt)) return;
        if (!response.ok) {
          this.dispose();
          this.patch({ status: 'setup', error: response.error.message });
          return;
        }
        const { code, selfId, token, snapshot } = response.data;
        if (snapshot.selfId !== selfId || snapshot.code !== code) throw new Error('Invalid room identity');
        receipt = { snapshot, receivedAt: performance.now() };
        session = { code, token };
      }
      if (receipt.snapshot.code !== session.code) throw new Error('Invalid room code');
      const staged = this.staged;
      if (staged && staged.snapshot.code === session.code && staged.snapshot.selfId === receipt.snapshot.selfId
        && staged.snapshot.version >= receipt.snapshot.version) receipt = staged;

      this.entry = { event: 'room:resume', payload: session };
      storeSession(session);
      window.history.replaceState(null, '', '/room');
      this.staged = null;
      this.entering = false;
      this.patch({ status: 'ready', current: receipt, pending: false, error: null });
    } catch {
      if (this.matches(socket, attempt)) this.unavailable('The room did not confirm in time. Try again or choose Pass & Play.');
    }
  }

  async act<Name extends ActionName>(event: Name, fields: ActionFields<Name>) {
    const socket = this.socket;
    const view = this.view;
    if (!socket?.connected || view.status !== 'ready' || !view.current || view.pending) return;
    const attempt = this.attempt;
    const { snapshot } = view.current;
    const parsed = commandSchemas[event].safeParse({
      ...fields, requestId: crypto.randomUUID(), expectedVersion: snapshot.version,
      ...(roundActions.has(event) ? { roundId: snapshot.roundId } : {}),
    });
    if (!parsed.success) return;

    this.patch({ pending: true, error: null });
    try {
      const reply = await send<ActionName>(socket, event, parsed.data);
      if (!this.matches(socket, attempt)) return;
      if (!reply.ok) {
        if (reply.error.code === 'SESSION_EXPIRED') this.end(reply.error.message);
        else this.patch({ pending: false, error: event === 'game:clue' && reply.error.code === 'INVALID_INPUT'
          ? 'That clue isn’t allowed. Use a different clue or pass.' : reply.error.message });
        return;
      }
      if (event === 'room:leave') {
        this.dispose();
        storeSession(null);
        window.location.replace('/');
      } else if ((this.view.current?.snapshot.version ?? -1) < reply.data.version) {
        await this.sync(socket, attempt);
      } else {
        this.patch({ pending: false });
      }
    } catch {
      if (this.matches(socket, attempt)) await this.sync(socket, attempt, 'The action did not confirm. Check the refreshed room before trying again.');
    }
  }

  private async sync(socket: Socket, attempt: number, message: string | null = null) {
    try {
      const reply = await send(socket, 'room:sync', {});
      if (!this.matches(socket, attempt)) return;
      if (!reply.ok || (this.view.current?.snapshot.version ?? -1) < reply.data.version) throw new Error('Room not synced');
      this.patch({ pending: false, error: message });
    } catch {
      if (this.matches(socket, attempt)) this.unavailable('Could not refresh the room. Reconnect to check the last action.');
    }
  }
}
