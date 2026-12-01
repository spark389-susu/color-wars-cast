import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BackgroundMusic,
  MUSIC_CREDIT_URL,
  MUSIC_SRC,
  MUSIC_VOLUME,
} from "@/components/background-music";

// jsdom cannot play sound, so the audio element's methods are faked.
const play = vi.fn();
const pause = vi.fn();
const canPlayType = vi.fn();

beforeEach(() => {
  play.mockReset().mockResolvedValue(undefined);
  pause.mockReset();
  canPlayType.mockReset().mockReturnValue("maybe");
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pause);
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockImplementation(
    canPlayType,
  );
});
afterEach(() => vi.restoreAllMocks());

const track = (container: HTMLElement) =>
  container.querySelector("audio") as HTMLAudioElement;
const button = () => screen.getByRole("button");

describe("BackgroundMusic", () => {
  it("loops the track, loads nothing until it is needed, and stays quiet under the commentator", () => {
    const { container } = render(<BackgroundMusic playing={false} />);
    const audio = track(container);
    expect(audio.getAttribute("src")).toBe(MUSIC_SRC);
    expect(audio.loop).toBe(true);
    expect(audio.getAttribute("preload")).toBe("none");
    expect(audio.volume).toBe(MUSIC_VOLUME);
    expect(
      MUSIC_VOLUME,
      "quiet enough to hear the commentator",
    ).toBeLessThanOrEqual(0.3);
  });

  it("starts when the game plays and stops when it pauses", () => {
    const { rerender } = render(<BackgroundMusic playing={false} />);
    expect(play).not.toHaveBeenCalled();

    rerender(<BackgroundMusic playing />);
    expect(play).toHaveBeenCalledTimes(1);

    rerender(<BackgroundMusic playing={false} />);
    expect(pause).toHaveBeenCalled();
  });

  it("has its own on/off button: off stops the music, on starts it again", () => {
    render(<BackgroundMusic playing />);
    expect(play).toHaveBeenCalledTimes(1);
    expect(button()).toHaveTextContent("Music on");

    fireEvent.click(button());
    expect(button()).toHaveTextContent("Music off");
    expect(pause).toHaveBeenCalled();

    fireEvent.click(button());
    expect(button()).toHaveTextContent("Music on");
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("stays quiet while the game is paused, even when the music is switched on", () => {
    render(<BackgroundMusic playing={false} />);
    fireEvent.click(button()); // off
    fireEvent.click(button()); // on
    expect(play).not.toHaveBeenCalled();
  });

  it("does not take the name of the player's controls (the page's tests look for those)", () => {
    render(<BackgroundMusic playing />);
    expect(button().textContent).not.toMatch(/play|pause|mute|turn|slow/i);
  });

  it("stays quiet and does not break when the browser cannot play mp3", () => {
    canPlayType.mockReturnValue("");
    const { rerender } = render(<BackgroundMusic playing />);
    rerender(<BackgroundMusic playing={false} />);
    expect(play).not.toHaveBeenCalled();
  });

  it("does not break when the browser refuses to start the sound", async () => {
    play.mockRejectedValue(new Error("NotAllowedError"));
    render(<BackgroundMusic playing />);
    await act(async () => {});
    expect(button()).toHaveTextContent("Music on");
  });

  it("credits the artist and Pixabay, with a link to the track", () => {
    render(<BackgroundMusic playing={false} />);
    expect(screen.getByText(/PaulYudin/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Pixabay" });
    expect(link).toHaveAttribute("href", MUSIC_CREDIT_URL);
    expect(link).toHaveAttribute("rel", expect.stringContaining("noreferrer"));
  });
});
