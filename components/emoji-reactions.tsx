"use client";

import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import {
  allowSend,
  BURST_EVERY_MS,
  BURST_SIZE,
  EMOJIS,
  emojiChar,
  type EmojiKey,
  finalePops,
  FLOAT_MS,
  isEmojiKey,
  MAX_ON_SCREEN,
  MAX_TALLY,
  nearEnd,
  POP_MS,
  popDelays,
} from "@/lib/cast/emoji";

type Props = {
  gameId: string;
  /** The viewer's own playback: the turn now, the game's last turn, playing or not. */
  turn: number;
  lastTurn: number;
  playing: boolean;
  /** True when playback reached the last turn by itself: the finale starts. */
  ended?: boolean;
};

type Floating = { id: string; key: EmojiKey; left: number };
/** One pop of the finale: where on the board (in percent), how big, how tilted. */
type Pop = {
  id: number;
  key: EmojiKey;
  x: number;
  y: number;
  size: number;
  rot: number;
};
/** The board's place on the page, in pixels. */
type Rect = { left: number; top: number; width: number; height: number };

const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** The time now, in milliseconds. Read only when a button is pressed. */
const clock = () => Date.now();

const randomKey = () => EMOJIS[Math.floor(Math.random() * EMOJIS.length)].key;
const between = (min: number, max: number) => min + Math.random() * (max - min);

/** Where the board is on the page (the finale pops over it), or null. */
function measureBoard(): Rect | null {
  const board = document.querySelector('[data-testid="board"]');
  if (!board) return null;
  const box = board.getBoundingClientRect();
  return {
    left: box.left + window.scrollX,
    top: box.top + window.scrollY,
    width: box.width,
    height: box.height,
  };
}

/**
 * Four emoji buttons, and a lane above them where emojis float up and fade.
 * What you press shows at once on your screen and goes to everyone watching
 * the same game. Near the end of your own playback, a burst of emojis comes
 * out on its own. The lane never covers the board and never takes a click.
 *
 * It also counts every emoji you got (yours and other viewers'). When the
 * game ends, all of them pop over the board, several times each, at random
 * places: the finale. It takes no clicks either.
 */
export function EmojiReactions({
  gameId,
  turn,
  lastTurn,
  playing,
  ended = false,
}: Props) {
  const [floating, setFloating] = useState<Floating[]>([]);
  const [pops, setPops] = useState<Pop[]>([]);
  const [rect, setRect] = useState<Rect | null>(null);
  const seen = useRef(new Set<string>());
  const sentAt = useRef<number[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const finaleTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  /** Every emoji got during the game, for the finale. Not the decorations. */
  const tally = useRef<EmojiKey[]>([]);
  const popCount = useRef(0);
  // Told apart from other viewers only for the server's per-second cap.
  const client = useRef(newId());

  /** Shows an emoji in the lane. `counted`: it is a real one, kept for the finale. */
  const spawn = useCallback((id: string, key: EmojiKey, counted = false) => {
    if (seen.current.has(id)) return; // Already on screen (our own, echoed back).
    seen.current.add(id);
    if (seen.current.size > 500) seen.current.clear();
    if (counted && tally.current.length < MAX_TALLY) tally.current.push(key);
    const item: Floating = { id, key, left: Math.random() * 88 };
    setFloating((all) => [...all, item].slice(-MAX_ON_SCREEN));
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setFloating((all) => all.filter((e) => e.id !== id));
    }, FLOAT_MS);
    timers.current.add(timer);
  }, []);

  // Emojis from other viewers of this game. No stream (an old browser, a
  // test): the buttons still work for you.
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const stream = new EventSource(`/api/emoji/${encodeURIComponent(gameId)}`);
    stream.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data) as {
          id?: unknown;
          key?: unknown;
        };
        if (typeof message.id === "string" && isEmojiKey(message.key))
          spawn(message.id, message.key, true);
      } catch {
        // Ignore anything that is not an emoji.
      }
    };
    return () => stream.close();
  }, [gameId, spawn]);

  // Near the end of your own playback, more emojis burst out. Only on your
  // screen: they are the crowd's cheer, not messages, so they are not counted.
  const near = nearEnd(turn, lastTurn);
  useEffect(() => {
    if (!playing || !near) return;
    const burst = setInterval(() => {
      for (let i = 0; i < BURST_SIZE; i++) spawn(newId(), randomKey());
    }, BURST_EVERY_MS);
    return () => clearInterval(burst);
  }, [playing, near, spawn]);

  // The finale: the game ended, so everything counted pops over the board.
  useEffect(() => {
    if (!ended) return;
    const keys = finalePops(tally.current.splice(0)); // Takes them and empties the tally.
    if (keys.length === 0) return;
    const pending = finaleTimers.current;
    const later = (fn: () => void, ms: number) => {
      const timer = setTimeout(() => {
        pending.delete(timer);
        fn();
      }, ms);
      pending.add(timer);
    };
    const delays = popDelays(keys.length);
    later(() => setRect(measureBoard()), 0);
    keys.forEach((key, i) =>
      later(() => {
        const pop: Pop = {
          id: ++popCount.current,
          key,
          x: between(4, 96),
          y: between(4, 96),
          size: between(28, 68),
          rot: between(-40, 40),
        };
        setPops((all) => [...all, pop]);
        later(
          () => setPops((all) => all.filter((p) => p.id !== pop.id)),
          POP_MS,
        );
      }, delays[i]),
    );
    later(() => setRect(null), delays[delays.length - 1] + POP_MS + 100);
    return () => {
      // The viewer jumped back, or left: stop the finale.
      pending.forEach(clearTimeout);
      pending.clear();
      setPops([]);
      setRect(null);
    };
  }, [ended]);

  // While the finale shows, follow the board if the window changes size.
  const finaleOn = rect !== null;
  useEffect(() => {
    if (!finaleOn) return;
    const follow = () => setRect(measureBoard());
    window.addEventListener("resize", follow);
    return () => window.removeEventListener("resize", follow);
  }, [finaleOn]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  function send(key: EmojiKey) {
    const result = allowSend(sentAt.current, clock());
    if (!result.ok) return; // Too many this second: wait a moment.
    sentAt.current = result.sent;
    const id = newId();
    spawn(id, key, true);
    fetch(`/api/emoji/${encodeURIComponent(gameId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, key, client: client.current }),
    }).catch(() => {
      // Nobody else sees it, but you saw yours. Nothing to fix.
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div
        data-testid="emoji-lane"
        aria-hidden="true"
        className="pointer-events-none relative h-24 overflow-hidden"
      >
        {floating.map((e) => (
          <span
            key={e.id}
            data-emoji={e.key}
            className="absolute bottom-0 text-3xl select-none"
            style={{
              left: `${e.left}%`,
              animation: `emoji-float ${FLOAT_MS}ms ease-out forwards`,
            }}
          >
            {emojiChar(e.key)}
          </span>
        ))}
      </div>
      <div role="group" aria-label="Reactions" className="flex gap-2">
        {EMOJIS.map((e) => (
          <Button
            key={e.key}
            variant="secondary"
            size="lg"
            aria-label={`Send ${e.label.toLowerCase()}`}
            onClick={() => send(e.key)}
          >
            <span aria-hidden="true" className="text-xl">
              {e.char}
            </span>
          </Button>
        ))}
      </div>
      {rect &&
        createPortal(
          <div
            data-testid="emoji-finale"
            aria-hidden="true"
            className="pointer-events-none absolute z-50 overflow-hidden"
            style={{
              left: rect.left,
              top: rect.top,
              width: rect.width,
              height: rect.height,
            }}
          >
            {pops.map((p) => (
              <span
                key={p.id}
                data-pop={p.key}
                data-pop-id={p.id}
                className="absolute select-none"
                style={
                  {
                    left: `${p.x}%`,
                    top: `${p.y}%`,
                    fontSize: p.size,
                    translate: "-50% -50%",
                    "--rot": `${p.rot}deg`,
                    animation: `emoji-pop ${POP_MS}ms ease-out forwards`,
                  } as CSSProperties
                }
              >
                {emojiChar(p.key)}
              </span>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
