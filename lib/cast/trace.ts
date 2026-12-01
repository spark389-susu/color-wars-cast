// Module 6, Step 4: send each commentator line to Langfuse, so you can see
// what the commentator costs. The app calls traceLine() on the server after
// every line, with its tokens, cost and timing in `line`, and sends (flushes)
// to Langfuse after it.
//
// The rules are in specs/module-6/spec.md, section 3:
//   - one TRACE per broadcast (all lines of one live session),
//   - one GENERATION per line, named "commentary-line",
//   - one SESSION per broadcast, so Langfuse groups it.
import { propagateAttributes, startObservation } from "@langfuse/tracing";
import { isLangfuseConfigured, traceParent } from "@/lib/ai/langfuse";
import type { TracedLine } from "@/lib/live/report";

export async function traceLine(line: TracedLine): Promise<void> {
  // No Langfuse keys: send nothing. The app still works without them.
  if (!isLangfuseConfigured()) return;

  // The same id always gives the same trace, so every line of one broadcast
  // lands in one trace, even when the lines arrive in different requests.
  const parentSpanContext = await traceParent(line.broadcastId);

  // The trace's session id and name. Langfuse groups traces by session.
  propagateAttributes(
    { sessionId: line.broadcastId, traceName: "broadcast" },
    () => {
      const generation = startObservation(
        "commentary-line",
        {
          model: line.model,
          // What the commentator was told, and what it said.
          input: line.update,
          output: line.transcript,
          // The first audio: Langfuse shows startTime to this as the latency.
          ...(line.firstAudioAt !== null
            ? { completionStartTime: new Date(line.firstAudioAt) }
            : {}),
          // Tokens and cost, already split by the app (text and audio).
          usageDetails: line.tokens,
          costDetails: line.cost,
          metadata: {
            gameId: line.gameId,
            line: line.line,
            energy: line.energy,
            persona: line.persona,
            voice: line.voice,
            latencyMs: line.latencyMs,
            audioSeconds: line.audioSeconds,
          },
        },
        {
          asType: "generation",
          startTime: new Date(line.sentAt),
          parentSpanContext,
        },
      );
      generation.end(new Date(line.endedAt));
    },
  );
}
