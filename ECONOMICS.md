# Color Wars Cast: economics

## 1. What one viewer costs

Where the numbers come from: Langfuse project `color-war-game`, session (broadcast) id `ff91cc8c-5041-49c7-90ed-f1a98a5ce542`.
Game: `r01-s113` (red `Bot 9` vs blue `Bot 3`). Voice: `Fenrir`. Persona: `Suuuuu`.

| Number                                      | Value   | Where I found it                                            |
| ------------------------------------------- | ------- | ----------------------------------------------------------- |
| Lines in the broadcast                      | 9       | Langfuse: generations in the trace                          |
| Cost per line (average)                     | $0.0086 | Langfuse: trace cost / lines ($0.0776 / 9)                  |
| Cost per game (one broadcast, 1.66 minutes) | $0.0776 | Langfuse: the trace's total cost                            |
| Latency (update to first audio, average)    | 914 ms  | Langfuse: the generations' latency (`latencyMs`)            |
| Audio seconds per game                      | 95.6 s  | Langfuse metadata `audioSeconds`, added up over 9 lines     |
| Cost per viewer-hour                        | $2.80   | Cost per game x (60 / game minutes) = $0.0776 x (60 / 1.66) |

The game lasted 99.8 seconds (1.66 minutes): from the start of the first line to the end of the last line.

Which part costs the most: text in, audio in, text out (thinking) or audio out?
Audio in costs the most, about 46% of the bill. The model hears its own past speech again on every line, so its audio input grows from 174 tokens on line 1 to 2,360 tokens on line 9. Audio out is second (about 38%), then text in (about 10%) and thinking (about 6%).

## 2. Two voices or two personas

I compared: the voices Fenrir and Puck, on the same game (`r01-s113`). Same persona, same 9 lines each.
Puck's session id is `de6ff33d-0691-4034-bb4e-fda2a0501317`.

|                               | Option A: Fenrir               | Option B: Puck                                 |
| ----------------------------- | ------------------------------ | ---------------------------------------------- |
| Cost per game                 | $0.0776                        | $0.0801                                        |
| Cost per line                 | $0.0086                        | $0.0089                                        |
| Audio seconds per game        | 95.6                           | 98.5                                           |
| Latency (average)             | 914 ms                         | 983 ms                                         |
| Which sounded better, and why | Fenrir: more upbeat and light. | Puck: stiff, it sounded like reading a script. |

Neither voice was as powerful as an esports caster. They did not scream, repeat a word several times or stretch words out the way I would like.

Which is cheaper? Which is better? Is the better one worth its cost?
Fenrir is cheaper by $0.0025 per game (about 3%) and it sounded better to me. I ran each voice only once, so a 3% gap is too small to say the voice caused it. The costs are about the same, and the better voice costs nothing extra, so I choose Fenrir.

## 3. My price

Model (pick one): subscription.

I chose a subscription because a viewer who pays per game thinks hard before each one and watches fewer games. With a subscription the viewer pays once and watches freely, so we can earn more.

|                                       | Value           |
| ------------------------------------- | --------------- |
| Price                                 | $3.99 per month |
| Cost to serve that unit               | $1.94           |
| Gross margin = (price - cost) / price | 51%             |

How I worked out the cost of one unit:
I assume a subscriber watches 25 games a month (we run about 50 games a month). A game with ads and a wrap-up is about 5 minutes, so that is about 2.1 hours. The AI commentator only speaks during the game, not during ads or the wrap-up, so those minutes cost nothing. The commentary for one game cost $0.0776 (measured in Langfuse), so 25 x $0.0776 = $1.94.
If I had counted all 5 minutes of every game as commentary at $2.80 per viewer-hour, the cost would be 2.08 hours x $2.80 = $5.83 and I would lose money (margin about -46%). I think that overstates it, because the ads have no AI cost.
Without a limit, a subscriber who watches all 50 games costs 50 x $0.0776 = $3.88, and the margin falls to about 3%. So the plan is capped at 30 games a month: the worst case is 30 x $0.0776 = $2.33, a margin of about 42%.
This counts only the AI commentator, not hosting (Vercel) or Langfuse.

Why a customer would pay this price:
For 25 games it is about $0.16 a game, or about $1.90 an hour, for live commentary with emoji reactions and music on every game. That is a small price for the fun.

What the viewer sees on the pricing page:

> Feel every bomb. For $3.99 a month, a live AI commentator calls every game out loud, so your eyes stay on the board. Watch up to 30 games a month, with emoji reactions and music.

## 4. One residual risk

A subscriber who watches a lot of games. At $3.99 a month, a subscriber who watches all 50 games would cost about $3.88 (50 x $0.0776), so the margin would fall from 51% to about 3%. A few heavy viewers could eat the profit from the typical ones.

What I do about it: the plan is capped at 30 games a month, and the pricing page says so. The worst case is 30 x $0.0776 = $2.33, a margin of about 42%. I would also sell a higher-priced plan to heavy viewers, and count how many games each subscriber really watches, and change the cap if my guess of 25 games is wrong.

A cap on games does not cap how long a game is. A longer game costs more than the $0.0776 I measured: one 2 minute 31 second broadcast cost about $0.157 in Langfuse. If most games are that long, the cost for 30 games would be higher than $2.33.
