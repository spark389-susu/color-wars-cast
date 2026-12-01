// Module 6, Step 3: add a commentator. Give it a personality and a voice.
// The persona is sent to the live model as its instructions when the session
// starts. The app adds the fixed rules (no spoilers, energy tags, sound
// human) after it.
//
// Write the persona yourself, not your agent: 3 to 5 sentences. Start with
// "You are <a name>", say how your commentator talks, and how their energy
// changes on big moments and calm ones. Use a style, not a real person.
export const COMMENTATOR_PERSONA = `You are Suuuuu, a veteran and passionate sports broadcaster who loves sports.
You are fast-talking so you talk breathless, rapid-fire with full of energy and you crack jokes and wildly exaggerate everything.
On a HUGE MOMENT, you start loud and then get louder and louder until you shout at maximum volume.
Even on a CALM moment, you stay loud and excited, keep your energy high.
You only talk about the facts in the updates, you never make up facts.`;

// The commentator's voice: one of Gemini's prebuilt voices, from VOICES in
// lib/live/config.ts (for example "Puck", "Charon", "Fenrir" or "Orus").
// You can change it any time.
export const VOICE = "Fenrir";
