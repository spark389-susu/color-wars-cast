// The emoji relay (server only): who is watching which game, and passing an
// emoji from one viewer to everyone watching the same game.
//
// It lives in the server's memory, so it needs no database and no new service.
// The catch: on a host that runs several server copies, viewers connected to
// different copies do not see each other's emojis. Nothing is saved: a viewer
// only gets what is sent while they watch.
import {
  allowSend,
  isEmojiKey,
  type EmojiKey,
  type EmojiMessage,
  MAX_PER_SECOND,
} from "@/lib/cast/emoji";

type Listener = (message: EmojiMessage) => void;

type Hub = {
  /** Game id -> the open streams of its viewers. */
  listeners: Map<string, Set<Listener>>;
  /** Viewer key -> when their recent emojis were sent (for the per-second cap). */
  sent: Map<string, number[]>;
  /** Game id -> when its recent emojis were sent (a cap for a whole game). */
  gameSent: Map<string, number[]>;
};

// Next.js can load this file more than once (dev reloads, each route), so the
// hub is kept on globalThis, like the Langfuse processor.
const store = globalThis as typeof globalThis & { __emojiHub?: Hub };
const hub: Hub = (store.__emojiHub ??= {
  listeners: new Map(),
  sent: new Map(),
  gameSent: new Map(),
});

/** At most this many viewers per game, so one game cannot eat the server. */
export const MAX_VIEWERS_PER_GAME = 200;
/** All viewers of one game together can send this many emojis a second. */
export const MAX_PER_GAME_PER_SECOND = 40;
/** A client id is a random string the browser makes: short and plain. */
const MAX_CLIENT_ID = 64;

/** Starts listening to a game. Returns how to stop, or null when it is full. */
export function subscribe(
  gameId: string,
  listener: Listener,
): (() => void) | null {
  let set = hub.listeners.get(gameId);
  if (!set) hub.listeners.set(gameId, (set = new Set()));
  if (set.size >= MAX_VIEWERS_PER_GAME) return null;
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0) hub.listeners.delete(gameId);
  };
}

/** How many viewers a game has right now. */
export function viewers(gameId: string): number {
  return hub.listeners.get(gameId)?.size ?? 0;
}

export type SendResult =
  { ok: true; delivered: number } | { ok: false; reason: "bad" | "too-fast" };

/**
 * One viewer sends an emoji to a game. `who` tells the senders apart for the
 * per-second cap (the network address plus a random id from their browser).
 * Wrong input or too many in a second are refused, never passed on.
 */
export function sendEmoji(
  gameId: string,
  who: string,
  message: { id?: unknown; key?: unknown },
  now = Date.now(),
): SendResult {
  if (
    !isEmojiKey(message.key) ||
    typeof message.id !== "string" ||
    message.id.length === 0 ||
    message.id.length > MAX_CLIENT_ID ||
    who.length > 2 * MAX_CLIENT_ID + 64
  )
    return { ok: false, reason: "bad" };

  const mine = allowSend(hub.sent.get(who) ?? [], now, MAX_PER_SECOND);
  const game = allowSend(
    hub.gameSent.get(gameId) ?? [],
    now,
    MAX_PER_GAME_PER_SECOND,
  );
  if (!mine.ok || !game.ok) return { ok: false, reason: "too-fast" };
  hub.sent.set(who, mine.sent);
  hub.gameSent.set(gameId, game.sent);
  prune(now);

  const out: EmojiMessage = { id: message.id, key: message.key as EmojiKey };
  const set = hub.listeners.get(gameId);
  for (const listener of set ?? []) {
    try {
      listener(out);
    } catch {
      // One broken stream must not stop the others.
    }
  }
  return { ok: true, delivered: set?.size ?? 0 };
}

/** Forgets senders who have been quiet for a while, so the maps stay small. */
function prune(now: number) {
  if (hub.sent.size < 500) return;
  for (const [who, times] of hub.sent)
    if (times.every((t) => now - t >= 1000)) hub.sent.delete(who);
  for (const [game, times] of hub.gameSent)
    if (times.every((t) => now - t >= 1000)) hub.gameSent.delete(game);
}
