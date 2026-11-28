// Doodle Relay's phone-side Submodel: the pad, the guess being typed, the starter being
// written. Its update is pure; anything for the server leaves as a Send OutMessage, which
// the root program puts on the socket.
import { Option, Schema } from "effect";
import { Update } from "foldkit";
import { defineMessageUnion } from "foldkit/message";
import { modifyFields } from "foldkit/struct";
import { DoodleAct, Words, type DoodleAct as Act } from "../../../../src/games/doodle/protocol";
import * as Pad from "./pad";

export const Model = Schema.Struct({
  pad: Pad.Model,
  guess: Schema.String,
  guessPic: Schema.NullOr(Words), // a picture card picked instead of typing
  picker: Schema.Boolean,
  starter: Schema.String,
  sent: Schema.String, // key of the last page handed in, so a deadline never sends twice
});
export type Model = typeof Model.Type;

export const init: Model = { pad: Pad.empty, guess: "", guessPic: null, picker: false, starter: "", sent: "" };

export const Message = defineMessageUnion({
  GotPadMessage: { message: Pad.Message },
  ChangedGuess: { value: Schema.String },
  ToggledPicker: {},
  PickedPicture: { words: Words },
  SubmittedGuess: { book: Schema.String, page: Schema.Number },
  ClickedSubmitSketch: { book: Schema.String, page: Schema.Number },
  /** The step's clock ran out: hand in whatever is on this phone. */
  ReachedDeadline: { book: Schema.String, page: Schema.Number, kind: Schema.Literals(["sketch", "guess"]) },
  ChangedStarter: { value: Schema.String },
  SubmittedStarter: {},
  ClickedAct: { act: DoodleAct },
});
export type Message = typeof Message.Type;

export const OutMessage = defineMessageUnion({ Send: { act: DoodleAct } });
export type OutMessage = typeof OutMessage.Type;

type Ret = Update.ReturnWithOutMessage<Model, Message, OutMessage>;

type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export const act = (x: DistOmit<Act, "t" | "scope" | "game">): Act => ({ t: "act", scope: "game", game: "doodle", ...x }) as Act;

const send = (model: Model, a: Act): Ret => ({ model, outMessage: OutMessage.Send({ act: a }) });
const keyOf = (book: string, page: number) => `${book}:${page}`;

const foldPad = Update.foldChild({
  update: Pad.update,
  read: (m: Model) => Option.some(m.pad),
  write: (m: Model, pad: Pad.Model) => modifyFields(m, { pad: () => pad }),
  toParentMessage: (message: Pad.Message) => Message.GotPadMessage({ message }),
});

const handInSketch = (m: Model, book: string, page: number): Ret => {
  const key = keyOf(book, page);
  if (m.sent === key) return { model: m };
  const sketch = Pad.toSketch(m.pad);
  return send(modifyFields(m, { pad: () => Pad.empty, sent: () => key }), act({ a: "submitSketch", book, page, sketch }));
};

const guessWords = (m: Model) => {
  const text = m.guess.trim();
  if (text) return { text };
  return m.guessPic;
};

const handInGuess = (m: Model, book: string, page: number, force: boolean): Ret => {
  const key = keyOf(book, page);
  if (m.sent === key) return { model: m };
  const words = guessWords(m) ?? (force ? { text: "???" } : null);
  if (!words) return { model: m };
  return send(
    modifyFields(m, { guess: () => "", guessPic: () => null, picker: () => false, sent: () => key }),
    act({ a: "submitGuess", book, page, words }),
  );
};

export const update = (m: Model, msg: Message): Ret =>
  Message.match<Ret>(msg, {
    GotPadMessage: ({ message }) => foldPad(m, message),
    ChangedGuess: ({ value }) => ({ model: modifyFields(m, { guess: () => value.slice(0, 40), guessPic: () => null }) }),
    ToggledPicker: () => ({ model: modifyFields(m, { picker: (p) => !p }) }),
    PickedPicture: ({ words }) => ({ model: modifyFields(m, { guessPic: () => words, guess: () => "", picker: () => false }) }),
    SubmittedGuess: ({ book, page }) => handInGuess(m, book, page, false),
    ClickedSubmitSketch: ({ book, page }) => handInSketch(m, book, page),
    ReachedDeadline: ({ book, page, kind }) => (kind === "sketch" ? handInSketch(m, book, page) : handInGuess(m, book, page, true)),
    ChangedStarter: ({ value }) => ({ model: modifyFields(m, { starter: () => value.slice(0, 40) }) }),
    SubmittedStarter: () => {
      const text = m.starter.trim();
      if (!text) return { model: m };
      return send(modifyFields(m, { starter: () => "" }), act({ a: "writeStarter", text }));
    },
    ClickedAct: ({ act: a }) => send(m, a),
  });
