import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmojiReactions } from "@/components/emoji-reactions";
import {
  BURST_EVERY_MS,
  BURST_SIZE,
  FLOAT_MS,
  MAX_ON_SCREEN,
  MAX_PER_SECOND,
} from "@/lib/cast/emoji";

// A fake live stream: remembers its address and lets the test push messages.
class FakeEventSource {
  static all: FakeEventSource[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  closed = false;
  constructor(public url: string) {
    FakeEventSource.all.push(this);
  }
  close() {
    this.closed = true;
  }
  push(data: unknown) {
    act(() => this.onmessage?.({ data: JSON.stringify(data) }));
  }
}

const fetchMock = vi.fn();
const lane = () => screen.getByTestId("emoji-lane");
const floating = () => lane().querySelectorAll("[data-emoji]");

function show(turn = 100, playing = true, lastTurn = 1000) {
  return render(
    <EmojiReactions
      gameId="g1"
      turn={turn}
      lastTurn={lastTurn}
      playing={playing}
    />,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.all = [];
  fetchMock.mockReset().mockResolvedValue(new Response("{}"));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("EmojiReactions", () => {
  it("has four buttons: fire, clap, scream and laugh, none named like the player's controls", () => {
    show();
    const names = screen
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual([
      "Send fire",
      "Send clap",
      "Send scream",
      "Send laugh",
    ]);
    for (const name of names)
      expect(name).not.toMatch(/play|pause|mute|turn|slow/i);
  });

  it("shows an emoji at once when you press a button, and sends it to the game", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Send fire" }));
    expect(floating()).toHaveLength(1);
    expect(floating()[0]).toHaveTextContent("🔥");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/emoji/g1");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toMatchObject({ key: "fire" });
  });

  it("keeps the lane out of the way: it takes no clicks and is hidden from screen readers", () => {
    show();
    expect(lane()).toHaveClass("pointer-events-none");
    expect(lane()).toHaveAttribute("aria-hidden", "true");
  });

  it("lets you send only a few a second, and more a second later", () => {
    show();
    const fire = screen.getByRole("button", { name: "Send fire" });
    for (let i = 0; i < MAX_PER_SECOND + 3; i++) fireEvent.click(fire);
    expect(fetchMock).toHaveBeenCalledTimes(MAX_PER_SECOND);
    expect(floating()).toHaveLength(MAX_PER_SECOND);

    act(() => vi.advanceTimersByTime(1100));
    fireEvent.click(fire);
    expect(fetchMock).toHaveBeenCalledTimes(MAX_PER_SECOND + 1);
  });

  it("fades each emoji out and removes it", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Send clap" }));
    expect(floating()).toHaveLength(1);
    act(() => vi.advanceTimersByTime(FLOAT_MS + 50));
    expect(floating()).toHaveLength(0);
  });

  it("listens to this game's stream and shows what other viewers send", () => {
    show();
    expect(FakeEventSource.all).toHaveLength(1);
    expect(FakeEventSource.all[0].url).toBe("/api/emoji/g1");
    FakeEventSource.all[0].push({ id: "other-1", key: "scream" });
    expect(floating()).toHaveLength(1);
    expect(floating()[0]).toHaveTextContent("😱");
  });

  it("does not show your own emoji twice when the stream echoes it back", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Send laugh" }));
    const { id } = JSON.parse(fetchMock.mock.calls[0][1].body);
    FakeEventSource.all[0].push({ id, key: "laugh" });
    expect(floating()).toHaveLength(1);
  });

  it("ignores messages that are not one of the four emojis", () => {
    show();
    const stream = FakeEventSource.all[0];
    stream.push({ id: "x", key: "poop" });
    stream.push({ nope: true });
    act(() => stream.onmessage?.({ data: "not json" }));
    expect(floating()).toHaveLength(0);
  });

  it("never has more than a fixed number on screen, even in a crowd", () => {
    show();
    for (let i = 0; i < MAX_ON_SCREEN + 25; i++)
      FakeEventSource.all[0].push({ id: `crowd-${i}`, key: "fire" });
    expect(floating()).toHaveLength(MAX_ON_SCREEN);
  });

  it("closes its stream when the page goes away", () => {
    const { unmount } = show();
    unmount();
    expect(FakeEventSource.all[0].closed).toBe(true);
  });

  it("works for you even when the browser has no live stream", () => {
    vi.stubGlobal("EventSource", undefined);
    show();
    fireEvent.click(screen.getByRole("button", { name: "Send fire" }));
    expect(floating()).toHaveLength(1);
  });

  it("does not break when sending fails", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    show();
    fireEvent.click(screen.getByRole("button", { name: "Send fire" }));
    await act(async () => {});
    expect(floating()).toHaveLength(1);
  });

  describe("near the end of the game", () => {
    it("bursts out more emojis by itself, only while it is playing", () => {
      show(950, true);
      expect(floating()).toHaveLength(0);
      act(() => vi.advanceTimersByTime(BURST_EVERY_MS + 10));
      expect(floating()).toHaveLength(BURST_SIZE);
      act(() => vi.advanceTimersByTime(BURST_EVERY_MS));
      expect(floating().length).toBeGreaterThan(BURST_SIZE);
      // A burst is only on your screen: nothing goes to the server.
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("stays quiet earlier in the game, and when paused", () => {
      show(500, true);
      act(() => vi.advanceTimersByTime(3000));
      expect(floating()).toHaveLength(0);
    });

    it("stays quiet when paused near the end", () => {
      show(950, false);
      act(() => vi.advanceTimersByTime(3000));
      expect(floating()).toHaveLength(0);
    });
  });
});
