// Emoji reactions: the plain rules, with no network and no React. The browser
// and the server both use them, so they agree on what is allowed.
//
// Viewers press an emoji while they watch. It floats up and fades out on the
// screens of everyone who has the same game open (components/emoji-reactions.tsx,
// app/api/emoji/[id]/route.ts). There are no names, no login and no history.

/** The only four emojis. The key is what travels; the character is what shows. */
export const EMOJIS = [
  { key: "fire", char: "🔥", label: "Fire" },
  { key: "clap", char: "👏", label: "Clap" },
  { key: "scream", char: "😱", label: "Scream" },
  { key: "laugh", char: "😂", label: "Laugh" },
] as const;

export type EmojiKey = (typeof EMOJIS)[number]["key"];

/** What the server sends to every viewer: a made-up id and the emoji. No sender. */
export type EmojiMessage = { id: string; key: EmojiKey };

export function isEmojiKey(value: unknown): value is EmojiKey {
  return EMOJIS.some((e) => e.key === value);
}

export function emojiChar(key: EmojiKey): string {
  return EMOJIS.find((e) => e.key === key)!.char;
}

/** One viewer can send this many emojis in any one second. */
export const MAX_PER_SECOND = 3;
const WINDOW_MS = 1000;

/**
 * A sliding one-second window. `sent` holds when this viewer's recent emojis
 * were sent. Returns whether one more is allowed now, and the new list.
 */
export function allowSend(
  sent: number[],
  now: number,
  max = MAX_PER_SECOND,
): { ok: boolean; sent: number[] } {
  const recent = sent.filter((t) => now - t < WINDOW_MS);
  if (recent.length >= max) return { ok: false, sent: recent };
  return { ok: true, sent: [...recent, now] };
}

/** "Near the end": the last stretch of the viewer's own playback. */
export const NEAR_END = 0.9;

export function nearEnd(turn: number, lastTurn: number): boolean {
  return lastTurn > 0 && turn / lastTurn >= NEAR_END;
}

/** Near the end, a burst of this many emojis comes out each time ... */
export const BURST_SIZE = 3;
/** ... every this many milliseconds. */
export const BURST_EVERY_MS = 400;
/** The most emojis on one screen at once, so a crowd cannot freeze the page. */
export const MAX_ON_SCREEN = 40;
/** How long one emoji floats before it is gone. */
export const FLOAT_MS = 2400;

/** A game id from the URL: letters, digits, dashes. Nothing else gets in. */
export function isGameId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,64}$/.test(value);
}
