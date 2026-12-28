// Players without a phone ("guests"). A phone can carry several players: the grown-up adds the
// kids by name, then the phone plays as whoever's turn it is. The room does the routing (each
// socket has a seat); this file is the phone's side of it: the seat bar, the nudge when a guest
// is up, and the "add someone" form. Games can also add a guest and act for them in one go with
// `addGuestThen` (Who Said It? does this so one form takes a name and an answer).
import type { Html, HtmlBuilder } from "foldkit/html";
import type * as P from "../../src/protocol";
import { Message, R, roomAct } from "./main";
import { icon, playerOf } from "./ui";

type H = HtmlBuilder<Message>;

export const GUEST_NAME = "guest:name";

/** The seats on this phone (owner first), as players. Empty when the phone carries nobody else. */
export const seatsOf = (s: P.State): P.PlayerView[] => {
  const d = s.device;
  if (!d || d.seats.length < 2) return [];
  return d.seats.flatMap((id) => playerOf(s.room, id) ?? []);
};

/** "Playing as" chips: tap one to play as them. A dot marks anyone the game is waiting on. */
export const seatBar = (h: H, s: P.State): Html => {
  const d = s.device;
  const seats = seatsOf(s);
  if (!d || !seats.length) return null;
  return h.div(
    [h.Class("seat-bar"), h.Role("radiogroup"), h.AriaLabel("Who's playing on this phone")],
    seats.map((p) => {
      const on = p.id === d.seat;
      const waiting = d.waiting.includes(p.id);
      return h.button(
        [
          h.Key(p.id), h.Type("button"), h.Class(`seat ${on ? "on" : ""} ${waiting ? "wait" : ""}`), h.Role("radio"), h.AriaChecked(on),
          h.AriaLabel(`Play as ${p.name}${waiting ? " (their turn)" : ""}`), h.OnClick(R({ a: "seat", pid: p.id })),
        ],
        [h.span([h.Class("av")], [p.avatar]), h.span([h.Class("nm")], [p.id === d.owner ? `${p.name} (me)` : p.name])],
      );
    }),
  );
};

/** When the game is waiting on someone else on this phone and not on the current seat: hand it over. */
export const seatNudge = (h: H, s: P.State): Html => {
  const d = s.device;
  if (!d || d.waiting.includes(d.seat)) return null;
  const next = d.waiting.find((id) => id !== d.seat);
  const p = next ? playerOf(s.room, next) : null;
  if (!p) return null;
  return h.button(
    [h.Class("seat-nudge in"), h.Type("button"), h.OnClick(R({ a: "seat", pid: p.id }))],
    [h.span([h.Class("av")], [p.avatar]), h.span([], [`${p.name}'s turn! Hand them the phone`]), icon(h, "play")],
  );
};

/** Add a player who has no phone, then (optionally) play a first move as them. */
export const addGuestThen = (name: string, then?: P.GameAct): P.ClientMsg =>
  roomAct(then ? { a: "addGuest", name: name.trim(), avatar: "", then } : { a: "addGuest", name: name.trim(), avatar: "" });

/** The lobby panel: list this phone's guests and add more. */
export const guestPanel = (m: { inputs: Readonly<Record<string, string>> }, h: H, s: P.State): Html => {
  const d = s.device;
  if (!d) return null;
  const name = m.inputs[GUEST_NAME] ?? "";
  const guests = d.seats.slice(1).flatMap((id) => playerOf(s.room, id) ?? []);
  return h.div(
    [h.Class("guest-panel panel")],
    [
      h.h3([], ["No phone? Play on this one"]),
      guests.length
        ? h.div(
            [h.Class("guest-list")],
            guests.map((p) =>
              h.span([h.Key(p.id), h.Class("guest")], [
                h.span([h.Class("av")], [p.avatar]),
                h.span([h.Class("nm")], [p.name]),
                h.button([h.Type("button"), h.Class("x edit"), h.AriaLabel(`Change ${p.name}'s name or animal`), h.OnClick(Message.OpenedEdit({ pid: p.id }))], [icon(h, "pencil")]),
                h.button([h.Type("button"), h.Class("x"), h.AriaLabel(`Remove ${p.name}`), h.OnClick(R({ a: "removeGuest", pid: p.id }))], [icon(h, "x")]),
              ]),
            ),
          )
        : null,
      h.form(
        [h.Class("guest-form"), h.OnSubmit(Message.SubmittedText({ key: GUEST_NAME, act: addGuestThen(name) }))],
        [
          h.input([
            h.Class("field"), h.Value(name), h.OnInput((value) => Message.ChangedText({ key: GUEST_NAME, value, max: 16 })),
            h.Placeholder("Their name"), h.Maxlength(16), h.Autocomplete("off"), h.EnterKeyHint("done"), h.AriaLabel("Name of a player without a phone"),
          ]),
          h.button([h.Class("btn go"), h.Type("submit"), h.Disabled(!name.trim())], [icon(h, "plus"), "Add"]),
        ],
      ),
    ],
  );
};
