// @vitest-environment node
// The emoji rules, the relay and its two doors. No network: the stream is a
// real ReadableStream inside the test.
import { describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/emoji/[id]/route";
import {
  allowSend,
  BURST_SIZE,
  EMOJIS,
  isEmojiKey,
  isGameId,
  MAX_PER_SECOND,
  nearEnd,
} from "@/lib/cast/emoji";
import {
  MAX_PER_GAME_PER_SECOND,
  MAX_VIEWERS_PER_GAME,
  sendEmoji,
  subscribe,
  viewers,
} from "@/lib/cast/emoji-relay";

describe("emoji rules", () => {
  it("has exactly four emojis: fire, clap, scream and laugh", () => {
    expect(EMOJIS.map((e) => e.key)).toEqual([
      "fire",
      "clap",
      "scream",
      "laugh",
    ]);
    expect(isEmojiKey("fire")).toBe(true);
    expect(isEmojiKey("poop")).toBe(false);
    expect(isEmojiKey(undefined)).toBe(false);
  });

  it("lets one viewer send a few emojis a second, then waits", () => {
    let sent: number[] = [];
    for (let i = 0; i < MAX_PER_SECOND; i++) {
      const r = allowSend(sent, 1000 + i * 10);
      expect(r.ok).toBe(true);
      sent = r.sent;
    }
    expect(allowSend(sent, 1100).ok, "one too many in a second").toBe(false);
    expect(allowSend(sent, 2100).ok, "a second later it is fine again").toBe(
      true,
    );
  });

  it("calls the last tenth of the game 'near the end'", () => {
    expect(nearEnd(0, 1000)).toBe(false);
    expect(nearEnd(899, 1000)).toBe(false);
    expect(nearEnd(900, 1000)).toBe(true);
    expect(nearEnd(1000, 1000)).toBe(true);
    expect(nearEnd(5, 0), "no game length: never").toBe(false);
    expect(BURST_SIZE, "a burst is more than one emoji").toBeGreaterThan(1);
  });

  it("accepts only plain game ids", () => {
    expect(isGameId("r01-s23")).toBe(true);
    expect(isGameId("../secret")).toBe(false);
    expect(isGameId("a b")).toBe(false);
    expect(isGameId("")).toBe(false);
    expect(isGameId("x".repeat(65))).toBe(false);
  });
});

describe("the relay", () => {
  it("passes an emoji to everyone watching the same game, and to nobody else", () => {
    const a: unknown[] = [];
    const b: unknown[] = [];
    const other: unknown[] = [];
    const stopA = subscribe("relay-1", (m) => a.push(m))!;
    const stopB = subscribe("relay-1", (m) => b.push(m))!;
    const stopOther = subscribe("relay-2", (m) => other.push(m))!;

    const r = sendEmoji("relay-1", "me", { id: "m1", key: "fire" });
    expect(r).toEqual({ ok: true, delivered: 2 });
    expect(a).toEqual([{ id: "m1", key: "fire" }]);
    expect(b).toEqual([{ id: "m1", key: "fire" }]);
    expect(other, "another game hears nothing").toEqual([]);

    stopA();
    stopB();
    stopOther();
    expect(viewers("relay-1")).toBe(0);
  });

  it("sends nothing about who sent it", () => {
    const got: unknown[] = [];
    const stop = subscribe("relay-3", (m) => got.push(m))!;
    sendEmoji("relay-3", "1.2.3.4|secret-client", { id: "x", key: "clap" });
    expect(JSON.stringify(got)).not.toMatch(/1\.2\.3\.4|secret-client/);
    stop();
  });

  it("refuses an emoji that is not one of the four, or has no id", () => {
    expect(sendEmoji("relay-4", "me", { id: "x", key: "poop" })).toEqual({
      ok: false,
      reason: "bad",
    });
    expect(sendEmoji("relay-4", "me", { id: "", key: "fire" })).toEqual({
      ok: false,
      reason: "bad",
    });
    expect(sendEmoji("relay-4", "me", { id: 7, key: "fire" })).toEqual({
      ok: false,
      reason: "bad",
    });
  });

  it("caps each viewer per second, and a whole game per second", () => {
    const now = 5_000_000;
    for (let i = 0; i < MAX_PER_SECOND; i++)
      expect(
        sendEmoji("relay-5", "v1", { id: `a${i}`, key: "fire" }, now).ok,
      ).toBe(true);
    expect(sendEmoji("relay-5", "v1", { id: "a9", key: "fire" }, now)).toEqual({
      ok: false,
      reason: "too-fast",
    });
    // Another viewer is not slowed down by the first one.
    expect(sendEmoji("relay-5", "v2", { id: "b0", key: "fire" }, now).ok).toBe(
      true,
    );

    // Many viewers together hit the game's cap.
    let refused = 0;
    for (let i = 0; i < MAX_PER_GAME_PER_SECOND + 10; i++) {
      const r = sendEmoji(
        "relay-6",
        `crowd-${i}`,
        { id: `c${i}`, key: "laugh" },
        now,
      );
      if (!r.ok) refused++;
    }
    expect(refused).toBe(10);
  });

  it("keeps working when one stream breaks", () => {
    const good: unknown[] = [];
    const stopBad = subscribe("relay-7", () => {
      throw new Error("closed");
    })!;
    const stopGood = subscribe("relay-7", (m) => good.push(m))!;
    expect(sendEmoji("relay-7", "me", { id: "z", key: "scream" }).ok).toBe(
      true,
    );
    expect(good).toHaveLength(1);
    stopBad();
    stopGood();
  });

  it("limits how many viewers one game can have", () => {
    const stops: (() => void)[] = [];
    for (let i = 0; i < MAX_VIEWERS_PER_GAME; i++)
      stops.push(subscribe("relay-8", () => {})!);
    expect(subscribe("relay-8", () => {})).toBeNull();
    stops.forEach((s) => s());
  });
});

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (
  id: string,
  body: unknown,
  headers: Record<string, string> = {},
) =>
  POST(
    new Request(`http://localhost/api/emoji/${id}`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers,
    }),
    ctx(id),
  );

describe("the emoji doors", () => {
  it("GET opens a live stream, POST sends an emoji into it, and closing the stream stops it", async () => {
    const abort = new AbortController();
    const response = await GET(
      new Request("http://localhost/api/emoji/door-1", {
        signal: abort.signal,
      }),
      ctx("door-1"),
    );
    expect(response.headers.get("Content-Type")).toContain("text/event-stream");
    expect(viewers("door-1")).toBe(1);

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    const first = decoder.decode((await reader.read()).value);
    expect(first).toContain("connected");

    const sent = await post("door-1", { id: "m1", key: "fire", client: "c1" });
    expect(sent.status).toBe(200);
    expect(await sent.json()).toEqual({ delivered: 1 });
    const next = decoder.decode((await reader.read()).value);
    expect(next).toBe('data: {"id":"m1","key":"fire"}\n\n');

    abort.abort();
    expect(viewers("door-1"), "the viewer is gone").toBe(0);
  });

  it("POST refuses a wrong emoji, a wrong game id and a bad body", async () => {
    expect((await post("door-2", { id: "m1", key: "poop" })).status).toBe(400);
    expect((await post("../x", { id: "m1", key: "fire" })).status).toBe(400);
    expect((await post("door-2", "not json")).status).toBe(400);
  });

  it("POST says 'too fast' with a 429, and GET refuses a wrong game id", async () => {
    const headers = { "x-forwarded-for": "9.9.9.9" };
    let last = 200;
    for (let i = 0; i <= MAX_PER_SECOND; i++)
      last = (
        await post(
          "door-3",
          { id: `m${i}`, key: "clap", client: "same" },
          headers,
        )
      ).status;
    expect(last).toBe(429);
    expect(
      (await GET(new Request("http://localhost/api/emoji/a%20b"), ctx("a b")))
        .status,
    ).toBe(400);
  });
});
