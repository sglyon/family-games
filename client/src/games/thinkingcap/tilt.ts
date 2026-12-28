// Reading the forehead tilt.
//
// With the phone on your forehead the screen faces out, standing up straight. Nod down and
// the screen turns to the floor (got it); tip your head back and it turns to the ceiling
// (pass). We only need one number for that: how much the screen faces up, the z part of
// "up" in the phone's own frame, from the W3C device orientation angles:
//   z = cos(beta) * cos(gamma)   (1 = face up, 0 = standing, -1 = face down)
// It doesn't care whether the phone is held portrait or landscape, which matters because
// people hold it both ways and many phones have rotation lock on.
import { Stream } from "effect";

export type Tilt = "down" | "up";

/** Gesture thresholds. Entering needs a clear tip; coming back to "standing" re-arms. */
export const TILT = { enter: 0.62, rearm: 0.38, samples: 3 } as const;

export interface Recognizer { readonly armed: boolean; readonly pending: Tilt | null; readonly count: number }
export const idle: Recognizer = { armed: false, pending: null, count: 0 };

export const faceUp = (beta: number, gamma: number): number =>
  Math.cos((beta * Math.PI) / 180) * Math.cos((gamma * Math.PI) / 180);

/** One orientation sample in, zero or one gestures out. Must pass through "standing"
 *  between gestures, so holding the phone down doesn't fire again and again. */
export const step = (r: Recognizer, z: number): readonly [Recognizer, ReadonlyArray<Tilt>] => {
  if (Math.abs(z) < TILT.rearm) return [{ armed: true, pending: null, count: 0 }, []];
  if (!r.armed) return [r, []];
  const dir: Tilt | null = z <= -TILT.enter ? "down" : z >= TILT.enter ? "up" : null;
  if (dir === null) return [{ ...r, pending: null, count: 0 }, []];
  const count = r.pending === dir ? r.count + 1 : 1;
  if (count >= TILT.samples) return [idle, [dir]];
  return [{ armed: true, pending: dir, count }, []];
};

/** Gestures from the phone's orientation sensor. */
export const tilts = (): Stream.Stream<Tilt> =>
  Stream.fromEventListener<DeviceOrientationEvent>(window, "deviceorientation").pipe(
    Stream.filter((e) => e.beta !== null && e.gamma !== null),
    Stream.map((e) => faceUp(e.beta!, e.gamma!)),
    Stream.mapAccum(() => idle, step),
  );

// ---------- permission ----------

export type Motion = "unknown" | "ask" | "granted" | "denied" | "none";

type IOSOrientation = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<"granted" | "denied"> };

/** What we know before asking. iOS needs a tap to ask; Android just sends events. */
export const motionAtStart = (): Motion => {
  if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) return "none";
  if (!window.isSecureContext) return "none";
  return typeof (DeviceOrientationEvent as IOSOrientation).requestPermission === "function" ? "ask" : "granted";
};

export const MOTION_EVENT = "fg:motion";
export const ASK_MOTION_ATTR = "data-ask-motion";

/** iOS only shows the motion prompt from inside a tap handler, and the app's update loop
 *  runs after the tap has finished. So taps on any element marked data-ask-motion ask
 *  right here, synchronously, and the answer comes back to the app as a window event. */
export const installMotionPermissionHook = () => {
  if (!("DeviceOrientationEvent" in window)) return; // Apple TV's WebKit has no such name
  const ask = (DeviceOrientationEvent as IOSOrientation).requestPermission;
  if (typeof ask !== "function") return;
  document.addEventListener(
    "click",
    (e) => {
      if (!(e.target instanceof Element) || !e.target.closest(`[${ASK_MOTION_ATTR}]`)) return;
      ask.call(DeviceOrientationEvent)
        .then((r) => window.dispatchEvent(new CustomEvent(MOTION_EVENT, { detail: r === "granted" ? "granted" : "denied" })))
        .catch(() => window.dispatchEvent(new CustomEvent(MOTION_EVENT, { detail: "denied" })));
    },
    { capture: true },
  );
};

export const motionAnswers = (): Stream.Stream<Motion> =>
  Stream.fromEventListener<CustomEvent<Motion>>(window, MOTION_EVENT).pipe(Stream.map((e) => e.detail));
