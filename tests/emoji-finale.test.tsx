import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmojiReactions } from "@/components/emoji-reactions";
import {
  type EmojiKey,
  finalePops,
  FINALE_MS,
  MAX_POP_STEP_MS,
  MAX_TALLY,
  popDelays,
  POP_MS,
  POPS_PER_EMOJI,
} from "@/lib/cast/emoji";

describe("the finale's rules", () => {
  it("spreads the pops over the finale, never slower than one every 120 ms", () => {
    expect(popDelays(0)).toEqual([]);
    expect(popDelays(3)).toEqual([0, 120, 240]);
    const many = popDelays(600);
    expect(many).toHaveLength(600);
    expect(many[0]).toBe(0);
    expect(many[599]).toBeLessThanOrEqual(FINALE_MS);
    expect(popDelays(2)[1] - popDelays(2)[0]).toBe(MAX_POP_STEP_MS);
  });

  it("pops every counted emoji several times, in a shuffled order", () => {
    const tally: EmojiKey[] = ["fire", "clap", "fire"];
    const pops = finalePops(tally);
    expect(pops).toHaveLength(tally.length * POPS_PER_EMOJI);
    expect(POPS_PER_EMOJI, "more than once each").toBeGreaterThan(1);
    expect(pops.filter((k) => k === "fire")).toHaveLength(2 * POPS_PER_EMOJI);
    expect(pops.filter((k) => k === "clap")).toHaveLength(POPS_PER_EMOJI);

    // With a fixed "random", the order is the same every time.
    expect(finalePops(tally, () => 0.5)).toEqual(finalePops(tally, () => 0.5));
    // A different "random" gives a different order.
    expect(finalePops(tally, () => 0)).not.toEqual(
      finalePops(tally, () => 0.99),
    );
  });

  it("counts no more than the cap", () => {
    const tally = Array.from(
      { length: MAX_TALLY + 50 },
      () => "laugh" as const,
    );
    expect(finalePops(tally)).toHaveLength(MAX_TALLY * POPS_PER_EMOJI);
  });
});

// A fake live stream, as in the other emoji tests.
class FakeEventSource {
  static all: FakeEventSource[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor(public url: string) {
    FakeEventSource.all.push(this);
  }
  close() {}
  push(data: unknown) {
    act(() => this.onmessage?.({ data: JSON.stringify(data) }));
  }
}

/** The board is outside the component, like on the real page. */
function Page({ ended = false, playing = false, turn = 100 }) {
  return (
    <>
      <div data-testid="board" />
      <EmojiReactions
        gameId="g1"
        turn={turn}
        lastTurn={1000}
        playing={playing}
        ended={ended}
      />
    </>
  );
}

const finale = () => screen.queryByTestId("emoji-finale");
const fire = () => screen.getByRole("button", { name: "Send fire" });
const receive = (n: number, prefix = "o") => {
  for (let i = 0; i < n; i++)
    FakeEventSource.all[0].push({ id: `${prefix}-${i}`, key: "scream" });
};

/** Moves the clock on and remembers every pop that was ever on screen. */
const seen = new Map<string, { key: string; left: string; top: string }>();
function run(ms: number) {
  for (let t = 0; t < ms; t += 100) {
    act(() => vi.advanceTimersByTime(100));
    document.querySelectorAll<HTMLElement>("[data-pop]").forEach((n) =>
      seen.set(n.getAttribute("data-pop-id")!, {
        key: n.getAttribute("data-pop")!,
        left: n.style.left,
        top: n.style.top,
      }),
    );
  }
}
const FULL = FINALE_MS + POP_MS + 500;

beforeEach(() => {
  vi.useFakeTimers();
  seen.clear();
  FakeEventSource.all = [];
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}")));
  vi.stubGlobal("EventSource", FakeEventSource);
  // jsdom has no layout: say where the board is.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const box =
        this.getAttribute("data-testid") === "board"
          ? { left: 10, top: 20, width: 300, height: 200 }
          : { left: 0, top: 0, width: 0, height: 0 };
      return {
        ...box,
        right: 0,
        bottom: 0,
        x: box.left,
        y: box.top,
        toJSON() {},
      };
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the finale over the board", () => {
  it("pops nothing when the game ends and no emoji came", () => {
    const { rerender } = render(<Page />);
    rerender(<Page ended />);
    run(FULL);
    expect(finale()).toBeNull();
    expect(seen.size).toBe(0);
  });

  it("does not start before the game ends", () => {
    render(<Page />);
    fireEvent.click(fire());
    receive(2);
    run(FULL);
    expect(finale()).toBeNull();
    expect(seen.size).toBe(0);
  });

  it("pops every emoji you pressed or got, several times each", () => {
    const { rerender } = render(<Page />);
    fireEvent.click(fire()); // yours
    receive(2); // two from other viewers
    rerender(<Page ended />);
    run(FULL);

    expect(seen.size).toBe(3 * POPS_PER_EMOJI);
    const keys = [...seen.values()].map((p) => p.key);
    expect(keys.filter((k) => k === "fire")).toHaveLength(POPS_PER_EMOJI);
    expect(keys.filter((k) => k === "scream")).toHaveLength(2 * POPS_PER_EMOJI);
  });

  it("pops over the board itself, and takes no clicks", () => {
    const { rerender, container } = render(<Page />);
    fireEvent.click(fire());
    rerender(<Page ended />);
    run(300);

    const layer = finale()!;
    expect(layer).not.toBeNull();
    expect(
      container.contains(layer),
      "drawn over the page, not inside the controls",
    ).toBe(false);
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer).toHaveClass("pointer-events-none");
    // The layer sits exactly on the board.
    expect(layer.style.left).toBe("10px");
    expect(layer.style.top).toBe("20px");
    expect(layer.style.width).toBe("300px");
    expect(layer.style.height).toBe("200px");
  });

  it("pops at random places on the board", () => {
    const { rerender } = render(<Page />);
    for (let i = 0; i < 4; i++) {
      vi.setSystemTime(Date.now() + 1500); // Past the per-second cap, between presses.
      fireEvent.click(fire());
    }
    rerender(<Page ended />);
    run(FULL);

    const places = [...seen.values()];
    expect(places).toHaveLength(4 * POPS_PER_EMOJI);
    expect(
      new Set(places.map((p) => p.left)).size,
      "different places",
    ).toBeGreaterThan(6);
    for (const p of places) {
      expect(parseFloat(p.left)).toBeGreaterThanOrEqual(4);
      expect(parseFloat(p.left)).toBeLessThanOrEqual(96);
      expect(parseFloat(p.top)).toBeGreaterThanOrEqual(4);
      expect(parseFloat(p.top)).toBeLessThanOrEqual(96);
    }
  });

  it("clears away when it is done", () => {
    const { rerender } = render(<Page />);
    fireEvent.click(fire());
    rerender(<Page ended />);
    run(FULL);
    expect(document.querySelectorAll("[data-pop]")).toHaveLength(0);
    expect(finale()).toBeNull();
  });

  it("does not count the decorations that burst out near the end", () => {
    const { rerender } = render(<Page playing turn={950} />);
    run(2000); // Bursts come out in the lane.
    expect(document.querySelectorAll("[data-emoji]").length).toBeGreaterThan(0);
    rerender(<Page ended turn={1000} />);
    run(FULL);
    expect(seen.size).toBe(0);
  });

  it("starts once per ending, and counts again after a jump back", () => {
    const { rerender } = render(<Page />);
    fireEvent.click(fire());
    rerender(<Page ended />);
    run(FULL);
    expect(seen.size).toBe(POPS_PER_EMOJI);

    // Another render while still ended: no second finale.
    rerender(<Page ended turn={1000} />);
    run(FULL);
    expect(seen.size).toBe(POPS_PER_EMOJI);

    // The viewer jumps back, gets one emoji, and the game ends again.
    rerender(<Page turn={0} />);
    vi.setSystemTime(Date.now() + 5000);
    fireEvent.click(screen.getByRole("button", { name: "Send clap" }));
    rerender(<Page ended />);
    run(FULL);
    expect(seen.size).toBe(2 * POPS_PER_EMOJI);
    expect([...seen.values()].filter((p) => p.key === "clap")).toHaveLength(
      POPS_PER_EMOJI,
    );
  });

  it("stops at once when the viewer jumps back during the finale", () => {
    const { rerender } = render(<Page />);
    fireEvent.click(fire());
    rerender(<Page ended />);
    run(500);
    expect(finale()).not.toBeNull();
    rerender(<Page turn={0} />);
    expect(finale()).toBeNull();
    run(FULL);
    expect(document.querySelectorAll("[data-pop]")).toHaveLength(0);
  });

  it("counts no more than the cap, even in a crowd", () => {
    const { rerender } = render(<Page />);
    receive(MAX_TALLY + 40, "crowd");
    rerender(<Page ended />);
    run(FULL);
    expect(seen.size).toBe(MAX_TALLY * POPS_PER_EMOJI);
  });
});
