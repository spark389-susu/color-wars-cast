// Module 6, Step 2: what the live commentator is told. Each time it finishes
// a line, the app sums up what happened since (lib/cast/events.ts) and sends
// your text to the commentator, who answers it out loud.
//
// The text is built from plain rules, not AI:
//   [energy tag] + one or two facts + the score (when showScore) + the clock.
// Wording rotates with update.line so two lines in a row never open alike.
// Later in the game the clock part gets louder, so the voice gets more urgent.
import {
  ENERGY_TAGS,
  TREND_TURNS,
  type LiveState,
  type LiveUpdate,
} from "@/lib/cast/events";
import type { Side } from "@/lib/cast/types";

/** An update is at most 60 words. The tag counts, so the body gets less. */
const MAX_WORDS = 60;

const countWords = (text: string) =>
  text.trim().split(/\s+/).filter(Boolean).length;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Pick one of several wordings. Two lines in a row get different ones. */
const rotate = <T>(options: T[], n: number): T => options[n % options.length];

type Names = { red: string; blue: string };
const nameOf = (names: Names, side: Side) => names[side];
const otherOf = (names: Names, side: Side) =>
  names[side === "red" ? "blue" : "red"];

/** "Ada added 12 squares", "Bo lost 3 squares" or "Ada added nothing". */
function delta(name: string, change: number) {
  if (change > 0) return `${name} added ${plural(change, "square")}`;
  if (change < 0) return `${name} lost ${plural(-change, "square")}`;
  return `${name} added nothing`;
}

/** The gap as words: "level" or "Ada up by 12". */
function gapText(gap: number, names: Names) {
  if (gap === 0) return "level";
  return `${gap > 0 ? names.red : names.blue} up by ${Math.abs(gap)}`;
}

/** The two sides' total score: only on updates where showScore is true. */
function scoreSentence(state: LiveState, line: number) {
  const { red, blue } = state;
  const { red: r, blue: b } = state.score;
  return rotate(
    [
      `Score: ${red} ${r}, ${blue} ${b}.`,
      `It stands ${red} ${r}, ${blue} ${b}.`,
      `${red} has ${r}, ${blue} has ${b}.`,
    ],
    line,
  );
}

// ---------------------------------------------------------------------------
// The facts. Each returns one sentence, in a few wordings, for one thing that
// happened. The wordings start differently from each other, on purpose.
// ---------------------------------------------------------------------------

function comebackFact(update: LiveUpdate, state: LiveState) {
  const c = update.comeback;
  if (!c) return null;
  const S = nameOf(state, c.side);
  const O = otherOf(state, c.side);
  return rotate(
    [
      `${S} was ${c.behind} squares down and has stormed ahead of ${O}!`,
      `Comeback! ${S} erased a ${c.behind}-square gap and now leads ${O}.`,
      `From ${c.behind} squares down, ${S} flips the script on ${O}!`,
    ],
    update.line,
  );
}

function swingFact(update: LiveUpdate, state: LiveState) {
  const s = update.swing;
  if (!s) return null;
  const S = nameOf(state, s.side);
  const O = otherOf(state, s.side);
  return rotate(
    [
      `${S} rips ${s.amount} squares off the gap in a few turns, and ${O} is reeling!`,
      `Whoa, the gap just moved ${s.amount} squares toward ${S}, and ${O} must answer.`,
      `A ${s.amount}-square swing for ${S} against ${O}!`,
    ],
    update.line,
  );
}

function leadChangeFact(update: LiveUpdate, state: LiveState) {
  const last = update.leadChanges[update.leadChanges.length - 1];
  if (!last) return null;
  const S = nameOf(state, last.side);
  const O = otherOf(state, last.side);
  const times =
    update.leadChanges.length > 1
      ? `, ${update.leadChanges.length} times in a few turns`
      : "";
  return rotate(
    [
      `${S} grabs the lead from ${O}${times}!`,
      `The lead changes hands${times}: ${S} is in front of ${O} now.`,
      `Lead change! ${S} edges ahead of ${O}${times}.`,
    ],
    update.line,
  );
}

function boomFact(update: LiveUpdate, state: LiveState) {
  // A few flipped squares happen all the time. Say it only when it is a lot.
  if (update.bombs === 0 && update.flipped < 8) return null;
  const parts = [
    update.bombs > 0 ? `${plural(update.bombs, "bomb")} went off` : "",
    update.flipped > 0
      ? `${plural(update.flipped, "square")} changed color`
      : "",
  ].filter(Boolean);
  const what = parts.join(" and ");
  return rotate(
    [
      `Colors are flying: ${what}, as ${state.red} and ${state.blue} trade squares.`,
      `${what} between ${state.red} and ${state.blue}, and the board shakes!`,
    ],
    update.line,
  );
}

function gainedFact(update: LiveUpdate, state: LiveState) {
  const dR = delta(state.red, update.gained.red);
  const dB = delta(state.blue, update.gained.blue);
  const then = gapText(update.gapThen, state);
  const now = gapText(state.score.red - state.score.blue, state);
  const same = update.gapThen === state.score.red - state.score.blue;
  return rotate(
    [
      `${dR}, and ${dB}. ${same ? `The gap holds at ${now}.` : `The gap was ${then}, now ${now}.`}`,
      `Quick paint count: ${dR}, ${dB}. ${same ? `Still ${now}.` : `The gap went from ${then} to ${now}.`}`,
      `Look at the paint: ${dB}, ${dR}. ${same ? `The gap stays ${now}.` : `The gap is now ${now}, it was ${then}.`}`,
    ],
    Math.floor(update.line / 2),
  );
}

/** A story from the running stats, for when nothing new happened. */
function storyFact(update: LiveUpdate, state: LiveState) {
  const { red: R, blue: B } = state;
  const stories: string[][] = [];
  const pick = (options: string[]) => stories.push(options);

  if (state.stalled) {
    const S = nameOf(state, state.stalled.side);
    const O = otherOf(state, state.stalled.side);
    const n = plural(state.stalled.turns, "turn");
    pick([
      `Quiet stretch: ${S} has not added a square in ${n}, while ${O} keeps painting.`,
      `No new squares for ${S} in ${n}, and ${O} is still on the move.`,
    ]);
  }
  // "Nobody added anything" is not a story, so it is left out.
  if (state.momentum.red !== 0 || state.momentum.blue !== 0)
    pick([
      `Over the last ${TREND_TURNS} turns: ${delta(R, state.momentum.red)}, ${delta(B, state.momentum.blue)}.`,
      `Lately, ${delta(R, state.momentum.red)}, and ${delta(B, state.momentum.blue)}.`,
    ]);
  if (state.longestLead) {
    const S = nameOf(state, state.longestLead.side);
    const O = otherOf(state, state.longestLead.side);
    const n = plural(state.longestLead.turns, "turn");
    pick([
      `${S} has led for ${n}, the longest run so far, with ${O} chasing.`,
      `The longest lead so far is ${n}, held by ${S} against ${O}.`,
    ]);
  }
  if (state.biggestSwing) {
    const w = state.biggestSwing;
    const S = nameOf(state, w.side);
    const O = otherOf(state, w.side);
    pick([
      `The biggest swing so far: ${w.amount} squares for ${S} at turn ${w.turn}, with ${O} on the other end.`,
      `Back at turn ${w.turn}, ${S} moved the gap ${w.amount} squares against ${O}, still the biggest swing.`,
    ]);
  }
  if (state.leadChanges > 0) {
    pick([
      `The lead has changed hands ${plural(state.leadChanges, "time")} between ${R} and ${B}.`,
      `${plural(state.leadChanges, "lead change")} so far between ${R} and ${B}.`,
    ]);
  }
  pick([
    `${state.painted}% of the board is painted, and ${R} and ${B} still want the rest.`,
    `Painted so far: ${state.painted}% of the board, with ${R} and ${B} racing for the gaps.`,
  ]);

  // The story changes every two lines, the wording on every line: so two
  // story lines in a row open differently even about the same fact.
  const chosen = rotate(stories, Math.floor(update.line / 2));
  return rotate(chosen, update.line);
}

// ---------------------------------------------------------------------------
// The clock. The closer the game is to its last turn, the shorter and more
// urgent this part gets. It uses only the game's length (known before the
// game starts) and the turn now, so it spoils nothing.
// ---------------------------------------------------------------------------

function clockSentence(update: LiveUpdate, state: LiveState) {
  const progress = state.lastTurn > 0 ? state.turn / state.lastTurn : 0;
  const left = plural(Math.max(0, state.lastTurn - state.turn), "turn");
  const total = state.score.red + state.score.blue;
  const close = Math.abs(state.score.red - state.score.blue) <= total * 0.05;
  const n = update.line;
  if (progress < 0.5) return "";
  if (progress < 0.75)
    return rotate(
      [`${left} to go.`, `We are past halfway, with ${left} to go.`],
      n,
    );
  if (progress < 0.9)
    return close
      ? rotate(
          [
            `Neck and neck, and only ${left} left!`,
            `Too close to call, with ${left} left.`,
          ],
          n,
        )
      : rotate(
          [
            `Only ${left} left, and every square counts!`,
            `The clock is ticking: ${left} left.`,
          ],
          n,
        );
  return close
    ? rotate(
        [
          `Neck and neck, ${left} left, every square matters now!`,
          `Too close to call, just ${left} to go!`,
        ],
        n,
      )
    : rotate(
        [
          `${left} left! Every square matters now!`,
          `Almost out of time, just ${left} to go!`,
        ],
        n,
      );
}

/** How far into the game we are, from 0 to 1. */
const progressOf = (state: LiveState) =>
  state.lastTurn > 0 ? state.turn / state.lastTurn : 0;

// ---------------------------------------------------------------------------
// The result: only the "final" and "postgame" updates may say who won.
// ---------------------------------------------------------------------------

function finalFact(update: LiveUpdate, state: LiveState) {
  const w = state.result?.winner;
  if (w === "red" || w === "blue") {
    const W = nameOf(state, w);
    const L = otherOf(state, w);
    return rotate(
      [
        `That's the game! ${W} beats ${L} on territory!`,
        `It is over! ${W} takes the territory fight against ${L}!`,
      ],
      update.line,
    );
  }
  return rotate(
    [
      `That's the game! ${state.red} and ${state.blue} finish level!`,
      `It is over! ${state.red} and ${state.blue} cannot be split!`,
    ],
    update.line,
  );
}

function postgameFact(update: LiveUpdate, state: LiveState) {
  const w = state.result?.winner;
  const result =
    w === "red" || w === "blue"
      ? `${nameOf(state, w)} took it against ${otherOf(state, w)}.`
      : `${state.red} and ${state.blue} ended level.`;
  const lead = rotate(["Wrap-up time!", "And that is a wrap!"], update.line);

  const facts: string[] = [];
  if (state.biggestSwing)
    facts.push(
      `The biggest swing was ${state.biggestSwing.amount} squares for ${nameOf(state, state.biggestSwing.side)} at turn ${state.biggestSwing.turn}.`,
    );
  if (state.leadChanges > 0)
    facts.push(
      `The lead changed hands ${plural(state.leadChanges, "time")} along the way.`,
    );
  if (state.longestLead)
    facts.push(
      `${nameOf(state, state.longestLead.side)} held the lead longest, ${plural(state.longestLead.turns, "turn")}.`,
    );
  facts.push(`${state.painted}% of the board got painted.`);
  return `${lead} ${result} ${rotate(facts, update.line)}`;
}

// ---------------------------------------------------------------------------
// Putting it together
// ---------------------------------------------------------------------------

type Part = { text: string; required: boolean };

/** Join the parts, dropping optional ones from the end until it fits. */
function fit(tag: string, parts: Part[]) {
  const kept = parts.filter((p) => p.text);
  const text = () => [tag, ...kept.map((p) => p.text)].join(" ");
  while (countWords(text()) > MAX_WORDS) {
    const i = kept.map((p) => p.required).lastIndexOf(false);
    if (i === -1) break;
    kept.splice(i, 1);
  }
  return text();
}

/**
 * One short update about `update`, in plain English, starting with its
 * energy tag. Uses only `update` and `state` (what has happened so far).
 */
export function describeUpdate(update: LiveUpdate, state: LiveState): string {
  const tag = ENERGY_TAGS[update.energy];

  if (update.kind === "pregame") {
    const seat = (side: Side) => {
      const s = state.stakes[side];
      const name = nameOf(state, side);
      return s
        ? `Seed ${s.rank} ${name} (${s.w}-${s.d}-${s.l}, ${plural(s.points, "point")}) takes ${side}.`
        : `${name} takes ${side}.`;
    };
    const both = state.stakes.red && state.stakes.blue;
    return fit(tag, [
      { text: "Welcome to the arena!", required: false },
      { text: seat("red"), required: true },
      { text: seat("blue"), required: true },
      {
        text: both ? "Every point counts in the standings." : "",
        required: false,
      },
    ]);
  }

  if (update.kind === "final") {
    return fit(tag, [
      { text: finalFact(update, state), required: true },
      // A last-second swing is still worth its number.
      { text: swingFact(update, state) ?? "", required: true },
      { text: scoreSentence(state, update.line), required: true },
    ]);
  }

  if (update.kind === "postgame") {
    return fit(tag, [
      { text: postgameFact(update, state), required: true },
      { text: scoreSentence(state, update.line), required: true },
    ]);
  }

  // The game itself ("start" and "play"). Facts, best first. The swing number
  // must always be said, so the swing is never dropped.
  const required: string[] = [];
  const optional: string[] = [];
  const comeback = comebackFact(update, state);
  const swing = swingFact(update, state);
  const leadChange = leadChangeFact(update, state);
  const boom = boomFact(update, state);
  if (comeback) required.push(comeback);
  if (swing) required.push(swing);
  if (required.length === 0) {
    if (leadChange) required.push(leadChange);
    else if (boom) required.push(boom);
    else if (update.kind === "start" && update.fromTurn === update.turn)
      required.push(
        `The game is on! ${state.red} is red, ${state.blue} is blue, and the whole board is open.`,
      );
    // Nothing new: the paint count on even lines (if anyone painted), a
    // story from the running stats on the others.
    else if (
      update.line % 2 === 0 &&
      (update.gained.red !== 0 || update.gained.blue !== 0)
    )
      required.push(gainedFact(update, state));
    else required.push(storyFact(update, state));
  } else {
    if (leadChange && !comeback) optional.push(leadChange);
    if (boom) optional.push(boom);
  }

  // Late in the game: no extra facts, only the main one, and a louder clock.
  const late = progressOf(state) >= 0.75;
  const parts: Part[] = [
    ...required.map((text) => ({ text, required: true })),
    ...(late
      ? []
      : optional.slice(0, 1).map((text) => ({ text, required: false }))),
    {
      text: update.showScore ? scoreSentence(state, update.line) : "",
      required: true,
    },
    { text: clockSentence(update, state), required: false },
  ];

  let text = fit(tag, parts);
  // Every update names both players, even a story that talked about one.
  if (!text.includes(state.red) || !text.includes(state.blue))
    text = `${text} ${state.red} against ${state.blue}.`;
  return text;
}
