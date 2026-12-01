// @vitest-environment node
// traceLine() with a fake Langfuse: no keys and no network. The fake records
// every observation instead of sending it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { traceLine } from "@/lib/cast/trace";
import type { TracedLine } from "@/lib/live/report";

type Body = Record<string, unknown> & {
  traceId?: string;
  trace?: Record<string, unknown>;
  endTime?: Date;
};
const lf = { generations: [] as Body[], other: [] as Body[] };

vi.mock("@langfuse/tracing", async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  const { createHash, randomUUID } = await import("node:crypto");
  const traceAttributes = new AsyncLocalStorage<Record<string, unknown>>();
  type Opts = {
    asType?: string;
    startTime?: Date;
    parentSpanContext?: { traceId?: string };
  };
  return {
    startObservation: (
      name: string,
      attributes: Record<string, unknown> = {},
      opts: Opts = {},
    ) => {
      const body: Body = {
        name,
        type: opts.asType ?? "span",
        ...attributes,
        startTime: opts.startTime,
        traceId:
          opts.parentSpanContext?.traceId ?? randomUUID().replaceAll("-", ""),
        trace: { ...traceAttributes.getStore() },
      };
      (body.type === "generation" ? lf.generations : lf.other).push(body);
      return { end: (endTime?: Date) => void (body.endTime = endTime) };
    },
    propagateAttributes: <T>(params: Record<string, unknown>, fn: () => T): T =>
      traceAttributes.run(params, fn),
    createTraceId: async (seed?: string) =>
      seed
        ? createHash("sha256").update(seed).digest("hex").slice(0, 32)
        : randomUUID().replaceAll("-", ""),
  };
});

/** One line as recordUsage() hands it over, with tokens and cost worked out. */
function tracedLine(broadcastId: string, line: number): TracedLine {
  return {
    broadcastId,
    gameId: "g1",
    line,
    kind: "play",
    energy: "HUGE",
    update: `[HUGE MOMENT, go wild] Ada and Bo, line ${line}.`,
    transcript: "What a swing!",
    usage: {},
    sentAt: "2026-12-01T10:00:00.000Z",
    firstAudioAt: "2026-12-01T10:00:00.850Z",
    endedAt: "2026-12-01T10:00:06.000Z",
    latencyMs: 850,
    audioSeconds: 6,
    model: "gemini-3.8-live",
    voice: "Fenrir",
    persona: "Suuuuu",
    tokens: {
      input: 553,
      output: 233,
      total: 786,
      input_text: 323,
      input_audio: 205,
      output_text: 0,
      output_audio: 151,
      thoughts: 82,
    },
    cost: { input: 0.00085725, output: 0.002181, total: 0.00303825 },
  };
}

const withKeys = () => {
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
};

beforeEach(() => {
  lf.generations = [];
  lf.other = [];
});
afterEach(() => vi.unstubAllEnvs());

describe("traceLine", () => {
  it("sends nothing without Langfuse keys", async () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "");
    await traceLine(tracedLine("b-1", 1));
    expect(lf.generations).toHaveLength(0);
    expect(lf.other).toHaveLength(0);
  });

  it("sends each line as a 'commentary-line' generation with what it said and was told", async () => {
    withKeys();
    await traceLine(tracedLine("b-1", 2));
    expect(lf.generations).toHaveLength(1);
    expect(lf.other, "only generations, nothing else").toHaveLength(0);
    expect(lf.generations[0]).toMatchObject({
      name: "commentary-line",
      model: "gemini-3.8-live",
      input: "[HUGE MOMENT, go wild] Ada and Bo, line 2.",
      output: "What a swing!",
    });
  });

  it("gives the tokens, the cost and the times", async () => {
    withKeys();
    const line = tracedLine("b-1", 2);
    await traceLine(line);
    const g = lf.generations[0];
    expect(g.usageDetails).toEqual(line.tokens);
    expect(g.costDetails).toEqual(line.cost);
    expect(g.startTime).toEqual(new Date(line.sentAt));
    expect(g.endTime).toEqual(new Date(line.endedAt));
    expect(g.completionStartTime).toEqual(new Date(line.firstAudioAt!));
    // Latency in Langfuse is startTime to completionStartTime: 850 ms.
    expect(
      (g.completionStartTime as Date).getTime() -
        (g.startTime as Date).getTime(),
    ).toBe(850);
  });

  it("adds the metadata: game, line, energy, persona, voice, latency and audio seconds", async () => {
    withKeys();
    await traceLine(tracedLine("b-1", 3));
    expect(lf.generations[0].metadata).toEqual({
      gameId: "g1",
      line: 3,
      energy: "HUGE",
      persona: "Suuuuu",
      voice: "Fenrir",
      latencyMs: 850,
      audioSeconds: 6,
    });
  });

  it("puts the lines of one broadcast in one trace and session, and a new broadcast in a new one", async () => {
    withKeys();
    await traceLine(tracedLine("b-1", 1));
    await traceLine(tracedLine("b-1", 2));
    await traceLine(tracedLine("b-2", 1));
    const [a, b, c] = lf.generations;
    expect(a.traceId).toBeTruthy();
    expect(b.traceId).toBe(a.traceId);
    expect(c.traceId).not.toBe(a.traceId);
    expect(a.trace).toMatchObject({ sessionId: "b-1", traceName: "broadcast" });
    expect(c.trace).toMatchObject({ sessionId: "b-2", traceName: "broadcast" });
  });

  it("still works when no audio came: no first-audio time, no latency", async () => {
    withKeys();
    const silent: TracedLine = {
      ...tracedLine("b-1", 4),
      firstAudioAt: null,
      latencyMs: null,
      audioSeconds: 0,
    };
    await traceLine(silent);
    const g = lf.generations[0];
    expect("completionStartTime" in g).toBe(false);
    expect(g.metadata).toMatchObject({ latencyMs: null, audioSeconds: 0 });
    expect(g.endTime).toEqual(new Date(silent.endedAt));
  });
});
