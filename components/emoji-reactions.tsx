"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  allowSend,
  BURST_EVERY_MS,
  BURST_SIZE,
  EMOJIS,
  emojiChar,
  type EmojiKey,
  FLOAT_MS,
  isEmojiKey,
  MAX_ON_SCREEN,
  nearEnd,
} from "@/lib/cast/emoji";

type Props = {
  gameId: string;
  /** The viewer's own playback: the turn now, the game's last turn, playing or not. */
  turn: number;
  lastTurn: number;
  playing: boolean;
};

type Floating = { id: string; key: EmojiKey; left: number };

const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** The time now, in milliseconds. Read only when a button is pressed. */
const clock = () => Date.now();

const randomKey = () => EMOJIS[Math.floor(Math.random() * EMOJIS.length)].key;

/**
 * Four emoji buttons, and a lane above them where emojis float up and fade.
 * What you press shows at once on your screen and goes to everyone watching
 * the same game. Near the end of your own playback, a burst of emojis comes
 * out on its own. The lane never covers the board and never takes a click.
 */
export function EmojiReactions({ gameId, turn, lastTurn, playing }: Props) {
  const [floating, setFloating] = useState<Floating[]>([]);
  const seen = useRef(new Set<string>());
  const sentAt = useRef<number[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  // Told apart from other viewers only for the server's per-second cap.
  const client = useRef(newId());

  const spawn = useCallback((id: string, key: EmojiKey) => {
    if (seen.current.has(id)) return; // Already on screen (our own, echoed back).
    seen.current.add(id);
    if (seen.current.size > 500) seen.current.clear();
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
          spawn(message.id, message.key);
      } catch {
        // Ignore anything that is not an emoji.
      }
    };
    return () => stream.close();
  }, [gameId, spawn]);

  // Near the end of your own playback, more emojis burst out. Only on your
  // screen: they are the crowd's cheer, not messages.
  const near = nearEnd(turn, lastTurn);
  useEffect(() => {
    if (!playing || !near) return;
    const burst = setInterval(() => {
      for (let i = 0; i < BURST_SIZE; i++) spawn(newId(), randomKey());
    }, BURST_EVERY_MS);
    return () => clearInterval(burst);
  }, [playing, near, spawn]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  function send(key: EmojiKey) {
    const result = allowSend(sentAt.current, clock());
    if (!result.ok) return; // Too many this second: wait a moment.
    sentAt.current = result.sent;
    const id = newId();
    spawn(id, key);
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
    </div>
  );
}
