// The emoji relay's two doors, for one game (/api/emoji/<game id>):
//   GET  opens a live stream (Server-Sent Events): every emoji sent to this
//        game arrives on it as one line of text.
//   POST sends one emoji to everyone watching this game.
// Nothing is saved and nobody is named. See lib/cast/emoji-relay.ts.
import { isGameId } from "@/lib/cast/emoji";
import { sendEmoji, subscribe } from "@/lib/cast/emoji-relay";

type Context = { params: Promise<{ id: string }> };

/** A stream is closed after this long. The browser reconnects by itself. */
const STREAM_MS = 270_000;
/** A comment line now and then, so nothing on the way closes a quiet stream. */
const PING_MS = 20_000;

export const maxDuration = 300;

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isGameId(id)) return new Response("Bad game id", { status: 400 });

  const encoder = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop(); // The viewer is gone.
        }
      };
      const unsubscribe = subscribe(id, (message) =>
        write(`data: ${JSON.stringify(message)}\n\n`),
      );
      if (!unsubscribe) {
        controller.close();
        return;
      }
      const ping = setInterval(() => write(": ping\n\n"), PING_MS);
      const limit = setTimeout(() => stop(), STREAM_MS);
      stop = () => {
        clearInterval(ping);
        clearTimeout(limit);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      };
      request.signal.addEventListener("abort", () => stop());
      write("retry: 3000\n\n: connected\n\n");
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isGameId(id)) return new Response("Bad game id", { status: 400 });

  let body: { id?: unknown; key?: unknown; client?: unknown };
  try {
    body = await request.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  // The sender is told apart only for the per-second cap, and never shown.
  const address =
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const client =
    typeof body.client === "string" ? body.client.slice(0, 64) : "";
  const result = sendEmoji(id, `${address}|${client}`, body);

  if (result.ok) return Response.json({ delivered: result.delivered });
  return new Response(result.reason === "bad" ? "Bad emoji" : "Too fast", {
    status: result.reason === "bad" ? 400 : 429,
  });
}
