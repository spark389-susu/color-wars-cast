// @vitest-environment node
import { describe, expect, it } from "vitest";
import { describeUpdate } from "@/lib/cast/describe";
import {
  ENERGY_TAGS,
  postgameUpdate,
  pregameUpdate,
  stateAt,
  summarizeSince,
  type LiveState,
  type LiveUpdate,
} from "@/lib/cast/events";
import { listGames, loadGame } from "@/lib/cast/game";
import type { Game } from "@/lib/cast/types";
import { fakeGame } from "./helpers/game";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const body = (s: string) => s.replace(/^\[[^\]]*\]\s*/, "");
const opening = (s: string) => body(s).split(/\s+/).slice(0, 3).join(" ");
const SPOILERS =
  /\bwins?\b|\bwon\b|\bfinal\b|\bbeats?\b|winner|victory|champion/i;

type Call = [LiveUpdate, LiveState];

/** The calls the app makes for one broadcast, with the updates `steps` turns apart. */
function broadcast(game: Game, steps: number[]): Call[] {
  const last = game.turns.length - 1;
  let line = 1;
  const calls: Call[] = [[pregameUpdate(game), stateAt(game, 0)]];
  calls.push([summarizeSince(game, 0, 0, ++line), stateAt(game, 0)]);
  let from = 0;
  for (let s = 0; from < last; s++) {
    const to = Math.min(last, from + steps[s % steps.length]);
    calls.push([summarizeSince(game, from, to, ++line), stateAt(game, to)]);
    from = to;
  }
  calls.push([postgameUpdate(game, ++line), stateAt(game, last)]);
  return calls;
}

/** What every update must be, whatever the game. */
function expectGoodUpdate(update: LiveUpdate, state: LiveState, label: string) {
  const text = describeUpdate(update, state);
  expect(
    text.startsWith(ENERGY_TAGS[update.energy] + " "),
    `${label}: tag first`,
  ).toBe(true);
  expect(words(text), `${label}: at most 60 words`).toBeLessThanOrEqual(60);
  expect(body(text), `${label}: no other tags or JSON`).not.toMatch(/[{}[\]]/);
  expect(text, `${label}: names red`).toContain(state.red);
  expect(text, `${label}: names blue`).toContain(state.blue);
  if (update.showScore) {
    expect(text, `${label}: red score`).toContain(String(state.score.red));
    expect(text, `${label}: blue score`).toContain(String(state.score.blue));
  }
  if (update.swing)
    expect(text, `${label}: the swing`).toContain(String(update.swing.amount));
  if (update.kind !== "final" && update.kind !== "postgame")
    expect(text, `${label}: no spoiler`).not.toMatch(SPOILERS);
  return text;
}

describe("describeUpdate", () => {
  it("writes good updates for a whole broadcast of every one of the 45 games", async () => {
    for (const summary of listGames()) {
      const game = await loadGame(summary.id);
      for (const steps of [[60], [30, 90, 45], [120, 15, 70, 200]]) {
        const texts: string[] = [];
        for (const [update, state] of broadcast(game, steps)) {
          texts.push(
            expectGoodUpdate(update, state, `${game.id} line ${update.line}`),
          );
        }
        // Two lines in a row never open the same way.
        for (let i = 1; i < texts.length; i++)
          expect(
            opening(texts[i]),
            `${game.id} lines ${i} and ${i + 1} (${steps})`,
          ).not.toBe(opening(texts[i - 1]));
      }
    }
  }, 60_000);

  it("shows both records before the game, and copes with a missing record", () => {
    const game: Game = {
      ...fakeGame([[5, 5]]),
      stakes: {
        red: { rank: 3, points: 21, w: 7, d: 0, l: 2 },
        blue: { rank: 6, points: 15, w: 5, d: 0, l: 4 },
      },
    };
    const text = describeUpdate(pregameUpdate(game), stateAt(game, 0));
    expect(text).toContain("7-0-2");
    expect(text).toContain("5-0-4");
    expect(text).toContain("21 points");
    expect(text).toMatch(/Ada/);
    expect(text).toMatch(/Bo/);

    const none = describeUpdate(
      pregameUpdate(fakeGame([[5, 5]])),
      stateAt(fakeGame([[5, 5]]), 0),
    );
    expect(none).toContain("Ada");
    expect(none).toContain("Bo");
  });

  it("says who won only in the final and the wrap-up", () => {
    const scores: [number, number][] = Array.from({ length: 100 }, (_, i) => [
      5 + i,
      5 + i * 2,
    ]);
    const game = fakeGame(scores, { winner: "blue", reason: "territory" });
    const final = describeUpdate(
      summarizeSince(game, 90, 99, 5),
      stateAt(game, 99),
    );
    expect(final).toMatch(/Bo/);
    expect(final).toMatch(/beats|over|game/i);
    const wrap = describeUpdate(postgameUpdate(game, 6), stateAt(game, 99));
    expect(wrap).toContain("Bo took it against Ada");
    const draw = fakeGame(scores, { winner: "draw" });
    expect(
      describeUpdate(summarizeSince(draw, 90, 99, 5), stateAt(draw, 99)),
    ).toMatch(/level|split/);
  });

  it("does not change when only the official result changes (no spoilers)", () => {
    const scores: [number, number][] = Array.from({ length: 300 }, (_, i) => [
      5 + i,
      5 + Math.round(i * 0.8),
    ]);
    const redWins = fakeGame(scores, { winner: "red" });
    const blueWins = fakeGame(scores, { winner: "blue" });
    for (const [from, to] of [
      [0, 0],
      [0, 80],
      [80, 160],
      [160, 230],
    ]) {
      expect(
        describeUpdate(
          summarizeSince(redWins, from, to, 4),
          stateAt(redWins, to),
        ),
      ).toBe(
        describeUpdate(
          summarizeSince(blueWins, from, to, 4),
          stateAt(blueWins, to),
        ),
      );
    }
  });

  it("finds a story, not 'added nothing', when nobody painted anything", () => {
    // Both sides stop at turn 60: a quiet game.
    const scores: [number, number][] = Array.from({ length: 300 }, (_, i) => [
      40 + Math.min(i, 60),
      20 + Math.min(i, 60),
    ]);
    const game = fakeGame(scores);
    const texts: string[] = [];
    for (let line = 4; line < 14; line++) {
      const update = summarizeSince(game, 150, 200, line);
      const text = expectGoodUpdate(update, stateAt(game, 200), `line ${line}`);
      expect(text, `line ${line}`).not.toMatch(/added nothing/);
      texts.push(text);
    }
    for (let i = 1; i < texts.length; i++)
      expect(opening(texts[i])).not.toBe(opening(texts[i - 1]));
  });

  it("gets more urgent as the game runs out of turns", () => {
    // Red leads by a few squares the whole way, so nothing else changes.
    const scores: [number, number][] = Array.from({ length: 400 }, (_, i) => [
      60 + i,
      40 + i,
    ]);
    const game = fakeGame(scores);
    const at = (to: number, line: number) =>
      describeUpdate(
        summarizeSince(game, to - 30, to, line),
        stateAt(game, to),
      );

    const early = at(100, 5);
    expect(early, "no clock in the first half").not.toMatch(
      /\bleft\b|to go|clock/i,
    );

    const middle = at(250, 5);
    expect(middle).toContain("149 turns");

    const late = at(340, 5);
    expect(late).toContain("59 turns");
    expect(late).toMatch(/left|clock/i);

    const last = at(385, 5);
    expect(last).toContain("14 turns");
    expect(last, "the last stretch is shouted").toContain("!");
    expect(last).toMatch(/matters|out of time|too close/i);

    // The clock never says who is ahead at the end, only how long is left.
    for (const text of [early, middle, late, last])
      expect(text).not.toMatch(SPOILERS);
  });

  it("calls a close game late 'too close to call', not a runaway", () => {
    const scores: [number, number][] = Array.from({ length: 200 }, (_, i) => [
      100 + i,
      100 + i,
    ]);
    const game = fakeGame(scores);
    const text = describeUpdate(
      summarizeSince(game, 150, 180, 4),
      stateAt(game, 180),
    );
    expect(text).toMatch(/neck and neck|too close to call/i);
  });

  it("stays under 60 words when everything happens at once, late, with long names", () => {
    const game = fakeGame(
      Array.from({ length: 200 }, (_, i) => [50 + i, 50 + i * 2]),
    );
    const base = summarizeSince(game, 150, 180, 5);
    const update: LiveUpdate = {
      ...base,
      energy: "HUGE",
      showScore: true,
      comeback: { side: "blue", behind: 21 },
      swing: { side: "blue", amount: 27 },
      leadChanges: [
        { turn: 160, side: "red" },
        { turn: 170, side: "blue" },
      ],
      flipped: 40,
      bombs: 3,
    };
    const state: LiveState = {
      ...stateAt(game, 180),
      red: "Bot 10",
      blue: "Bot 9",
    };
    const text = describeUpdate(update, state);
    expect(words(text)).toBeLessThanOrEqual(60);
    expect(text).toContain("27");
    expect(text).toContain("21");
    expect(text).toContain("Bot 10");
    expect(text).toContain("Bot 9");
    expect(text).toContain(String(state.score.red));
  });
});
