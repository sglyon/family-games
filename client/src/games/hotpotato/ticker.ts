// Hot Potato's ticking: the one sound that has to keep going between server messages. The view
// marks the ticking element with data-hp-tick="<heat>" and data-hp-on="tv|phone"; this loop finds
// it, ticks faster as the heat climbs, and goes quiet the moment the element leaves the page
// (round over, game left, potato thrown). Both outlets honour the screen's sound switch:
// beep() through setEffectsMuted, the phone cue through setPhoneSound (its haptic always plays).
import { playPhoneCue } from "../../phone-sound";
import { beep } from "../../sound";

/** Ms between ticks by heat (index 0 = not burning). */
export const TICK_MS = [0, 700, 420, 220] as const;

let loop: ReturnType<typeof setInterval> | null = null;
let last = 0;
let tock = false;
let idle = 0;

const step = () => {
  const el = document.querySelector<HTMLElement>("[data-hp-tick]");
  const heat = el ? Number(el.dataset.hpTick) : 0;
  if (!el || !heat) {
    // Nothing burning: stop after a few quiet seconds, so a left game leaves no timer behind.
    if (++idle > 60 && loop) {
      clearInterval(loop);
      loop = null;
    }
    return;
  }
  idle = 0;
  const now = performance.now();
  if (now - last < TICK_MS[Math.min(3, heat)]) return;
  last = now;
  tock = !tock;
  if (el.dataset.hpOn === "tv") beep(tock ? 1250 : 950, 0.035, "square", heat === 3 ? 0.07 : 0.045);
  else playPhoneCue("tick");
};

/** Make sure the loop is running (cheap to call on every state). */
export const ensureTicker = () => {
  if (loop || typeof document === "undefined") return;
  idle = 0;
  loop = setInterval(step, 50);
};
