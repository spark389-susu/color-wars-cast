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

// The finale: when the game ends, every emoji the viewer got (their own and
// other viewers') pops over the board, again and again, at random places.

/** The most emojis counted for the finale, so it cannot freeze the page. */
export const MAX_TALLY = 200;
/** Each counted emoji pops this many times, each time somewhere else. */
export const POPS_PER_EMOJI = 3;
/** The finale starts popping over about this long ... */
export const FINALE_MS = 6000;
/** ... never slower than one pop every this many milliseconds ... */
export const MAX_POP_STEP_MS = 120;
/** ... and each pop lasts this long. */
export const POP_MS = 1400;

/** When each of `count` pops starts, in milliseconds after the game ends. */
export function popDelays(count: number): number[] {
  if (count <= 0) return [];
  const step = Math.min(MAX_POP_STEP_MS, FINALE_MS / count);
  return Array.from({ length: count }, (_, i) => Math.round(i * step));
}

/**
 * The pops for a finale: every counted emoji, `POPS_PER_EMOJI` times, in a
 * shuffled order, so the same emoji does not pop three times in a row.
 */
export function finalePops(
  tally: readonly EmojiKey[],
  random: () => number = Math.random,
): EmojiKey[] {
  const pops = tally
    .slice(0, MAX_TALLY)
    .flatMap((key) => Array.from({ length: POPS_PER_EMOJI }, () => key));
  for (let i = pops.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pops[i], pops[j]] = [pops[j], pops[i]];
  }
  return pops;
}

/** A game id from the URL: letters, digits, dashes. Nothing else gets in. */
export function isGameId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,64}$/.test(value);
}
