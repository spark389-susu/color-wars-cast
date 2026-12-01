"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/** The track, in public/music/. "Intense" by PaulYudin, from Pixabay. */
export const MUSIC_SRC = "/music/intense-paulyudin.mp3";
export const MUSIC_CREDIT_URL =
  "https://pixabay.com/music/electronic-intense-intense-music-574004/";
/**
 * Quiet on purpose: the commentator must stay easy to hear. 0 is silent and
 * 1 is full volume.
 */
export const MUSIC_VOLUME = 0.15;

type Props = {
  /** True while the game is playing (not paused, not over). */
  playing: boolean;
};

/**
 * Background music for the watch page. It starts when the game plays, stops
 * when the game pauses or ends, and loops. Its on/off button is separate from
 * the commentator's Mute button.
 */
export function BackgroundMusic({ playing }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(true);

  useEffect(() => {
    const element = audio.current;
    if (!element) return;
    element.volume = MUSIC_VOLUME;
    // A browser that cannot play mp3 stays quiet. Nothing breaks.
    if (!element.canPlayType("audio/mpeg")) return;
    if (playing && on) {
      // The browser may refuse until the viewer has clicked: stay quiet then.
      element.play().catch(() => {});
    } else {
      element.pause();
    }
  }, [playing, on]);

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <audio ref={audio} src={MUSIC_SRC} loop preload="none" />
      <Button variant="secondary" size="sm" onClick={() => setOn((v) => !v)}>
        <span aria-hidden="true">🎵</span>
        {on ? "Music on" : "Music off"}
      </Button>
      <span>
        Music: “Intense” by PaulYudin (
        <a
          href={MUSIC_CREDIT_URL}
          target="_blank"
          rel="noreferrer"
          className="underline underline-offset-2"
        >
          Pixabay
        </a>
        )
      </span>
    </div>
  );
}
