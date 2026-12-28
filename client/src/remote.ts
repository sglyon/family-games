// The Apple TV app (tvos/) shows this page in a web view that never gets the remote's input. The app
// hands each press to window.fgRemote instead, and this file moves a ring around the page's own
// buttons. Nothing here knows about games: whatever a screen lets you click, the remote can reach.

export type RemoteKey = "up" | "down" | "left" | "right" | "select" | "back" | "menu";
type Dir = "up" | "down" | "left" | "right";
/** "exit": nothing left to go back to, so the app may close. "text:<label>:<max>": ask for text on the TV's keyboard. */
export type RemoteAnswer = "ok" | "exit" | `text:${string}`;

export interface Box { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }

/** Index of the box to move to, or -1. Boxes in line with the current one win over nearer ones off to the side. */
export const nextBox = (from: Box, dir: Dir, boxes: ReadonlyArray<Box>): number => {
  // turn every direction into "down"
  const turn = (b: Box): Box =>
    dir === "down" ? b
    : dir === "up" ? { left: b.left, right: b.right, top: -b.bottom, bottom: -b.top }
    : dir === "right" ? { left: b.top, right: b.bottom, top: b.left, bottom: b.right }
    : { left: b.top, right: b.bottom, top: -b.right, bottom: -b.left };
  const a = turn(from);
  let best = -1, bestScore = Infinity;
  boxes.forEach((raw, i) => {
    const b = turn(raw);
    // ahead: starts past our middle, and ends past our end
    if (b.top < (a.top + a.bottom) / 2 || b.bottom <= a.bottom) return;
    const ahead = Math.max(0, b.top - a.bottom);
    const aside = Math.max(0, b.left - a.right, a.left - b.right);
    const score = ahead + aside * 3 + Math.abs(b.left + b.right - a.left - a.right) * 0.05;
    if (score < bestScore) (best = i), (bestScore = score);
  });
  return best;
};

export const isTvApp = (): boolean => typeof window !== "undefined" && (window as any).FG_TVAPP === true;

const PICKABLE = 'button:not(:disabled), a[href], summary, input:not([type="range"]):not([type="file"])';
const boxOf = (e: Element): Box => e.getBoundingClientRect();
const onScreen = (e: Element) => { const b = boxOf(e); return b.bottom > 0 && b.top < innerHeight; };

/** The dialog on top, or the whole page. */
const scope = (): Element => [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].at(-1) ?? document.body;
const pickable = (): HTMLElement[] =>
  [...scope().querySelectorAll<HTMLElement>(PICKABLE)].filter((e) => !e.closest("[inert]") && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden");

/** Where the ring starts: the big green button, else the picked game, else the first thing. */
const start = (all: ReadonlyArray<HTMLElement>) =>
  all.find((e) => e.matches(".btn.go")) ?? all.find((e) => e.matches('[role="radio"][aria-checked="true"]')) ?? all[0] ?? null;

/** What the ring's button is, ignoring whether it is switched on: the page may turn one button into another. */
const kind = (e: Element) => e.className.replace(/\b(on|off)\b/g, "").trim();

const scroller = (dy: number): Element | null => {
  const room = (e: Element) => (dy > 0 ? e.scrollTop + e.clientHeight < e.scrollHeight - 2 : e.scrollTop > 2);
  const inside = [...scope().querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 2);
  for (let e: Element | null = scope(); e && e !== document.body && e !== document.documentElement; e = e.parentElement) inside.push(e);
  const found = inside.find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && room(e));
  if (found) return found;
  const page = document.scrollingElement;
  return scope() === document.body && page && getComputedStyle(page).overflowY !== "hidden" && room(page) ? page : null;
};

export const installRemote = () => {
  document.documentElement.dataset.tvapp = "";
  const ring = document.createElement("div");
  ring.className = "remote-ring";
  ring.hidden = true;
  document.body.append(ring);

  let at: HTMLElement | null = null;
  let atKind = "";
  let moved = false; // the person put the ring here, so it stays while its button does
  const before = new Map<Element, HTMLElement>(); // where the ring was under an open dialog
  let lastScope: Element = document.body;

  const put = (e: HTMLElement | null, byHand: boolean) => {
    at = e;
    atKind = e ? kind(e) : "";
    moved = byHand;
    draw();
  };
  const draw = () => {
    ring.hidden = !at;
    if (!at) return;
    const b = boxOf(at), pad = 9;
    ring.style.left = `${b.left - pad}px`;
    ring.style.top = `${b.top - pad}px`;
    ring.style.width = `${b.right - b.left + pad * 2}px`;
    ring.style.height = `${b.bottom - b.top + pad * 2}px`;
  };
  /** Keep the ring on something real as the page changes under it. */
  const settle = () => {
    const now = scope(), all = pickable();
    if (now !== lastScope) {
      if (at) before.set(lastScope, at);
      lastScope = now;
      const back = before.get(now);
      for (const k of before.keys()) if (!k.isConnected) before.delete(k);
      const known = back && all.includes(back) ? back : null;
      return put(known ?? start(all), known !== null);
    }
    if (at && all.includes(at) && moved && kind(at) === atKind) return draw();
    const next = start(all);
    if (next !== at || !at) put(next, false);
    else draw();
  };

  const move = (dir: Dir) => {
    settle();
    const all = pickable();
    if (!at) return;
    const vertical = dir === "up" || dir === "down";
    const others = all.filter((e) => e !== at);
    // scrolled away from the ring while reading: it comes back on something in view
    const inView = onScreen(at);
    const list = inView || !vertical ? others : all.filter(onScreen);
    const from = inView || !vertical ? boxOf(at) : { left: 0, right: innerWidth, top: dir === "down" ? -1 : innerHeight, bottom: dir === "down" ? 0 : innerHeight + 1 };
    const i = nextBox(from, dir, list.map(boxOf));
    const to = i < 0 ? null : list[i];
    const dy = dir === "down" ? 1 : -1;
    const far = to ? (dir === "down" ? boxOf(to).top - innerHeight : -boxOf(to).bottom) > innerHeight * 0.3 : true;
    const pane = vertical && far ? scroller(dy) : null;
    if (pane) return pane.scrollBy({ top: dy * innerHeight * 0.6 }), draw();
    if (!to) return;
    to.scrollIntoView({ block: "nearest", inline: "nearest" });
    put(to, true);
  };

  const select = (): RemoteAnswer => {
    settle();
    if (!at) return "ok";
    if (at instanceof HTMLInputElement) return `text:${at.getAttribute("aria-label") ?? at.placeholder}:${at.maxLength}`;
    at.click();
    return "ok";
  };

  const menu = (): RemoteAnswer => (document.querySelector<HTMLElement>(".tv-screen .tv-people")?.click(), "ok");

  const back = (): RemoteAnswer => {
    const top = scope();
    if (top !== document.body) {
      (top.closest(".scrim")?.querySelector<HTMLElement>(".scrim-bg") ?? top.querySelector<HTMLElement>(".teach-top .btn"))?.click();
      return "ok";
    }
    if (document.querySelector(".tv-screen .tv-people")) return menu();
    const path = location.pathname.replace(/\/+$/, "");
    if (path === "") return "exit";
    location.assign(/^\/(rules|drawings)\/./.test(path) ? path.slice(0, path.lastIndexOf("/")) : "/");
    return "ok";
  };

  const press = (k: RemoteKey): RemoteAnswer => {
    if (k === "select") return select();
    if (k === "back") return back();
    if (k === "menu") return scope() === document.body ? menu() : back();
    move(k);
    return "ok";
  };
  /** The TV keyboard's answer for the field the ring is on. */
  const text = (value: string) => {
    if (!(at instanceof HTMLInputElement)) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(at, value);
    at.dispatchEvent(new Event("input", { bubbles: true }));
    move("down");
  };
  Object.assign(window, { fgRemote: press, fgRemoteText: text });

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; settle(); });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "class", "inert"] });
  // panels slide in and fonts load late: keep the ring on its button
  setInterval(draw, 150);
  addEventListener("scroll", draw, { capture: true, passive: true });
};
