// Albums: a finished drawing game, kept after its room is gone. Shared by the worker and the client.
//
//   Album     one finished game's sketchbooks, with everyone's names. Its id is the only way in, and
//             is unguessable: whoever has the link can look.
//   Key       the album's second secret, held by the phones that played: whoever has it can delete.
//   Shelf     the albums one phone (or TV) remembers: a list of AlbumRefs, kept on that device.
import { Schema } from "effect";
import { PageView, Sketch, Words } from "../games/doodle/protocol";

const Secret = Schema.String.check(Schema.isPattern(/^[0-9a-f]{32}$/));

export const AlbumRef = Schema.Struct({ id: Secret, key: Schema.NullOr(Secret) });
export type AlbumRef = typeof AlbumRef.Type;

export const Person = Schema.Struct({ name: Schema.String, avatar: Schema.String });
export type Person = typeof Person.Type;

export const AlbumBook = Schema.Struct({ owner: Schema.String, starter: Words, pages: Schema.Array(PageView) });
export type AlbumBook = typeof AlbumBook.Type;

/** What a game hands over to be kept. People are looked up by the player ids in the books. */
export const AlbumContent = Schema.Struct({
  game: Schema.Literal("doodle"),
  people: Schema.Record(Schema.String, Person),
  books: Schema.Array(AlbumBook),
});
export type AlbumContent = typeof AlbumContent.Type;

export const Album = Schema.Struct({ id: Schema.String, playedAt: Schema.Number, ...AlbumContent.fields });
export type Album = typeof Album.Type;

/** An album on the "Old drawings" list. `key` comes back only if the asker's was right. */
export const AlbumCard = Schema.Struct({
  id: Schema.String,
  key: Schema.NullOr(Schema.String),
  playedAt: Schema.Number,
  people: Schema.Array(Person),
  drawings: Schema.Number,
  cover: Schema.NullOr(Sketch),
});
export type AlbumCard = typeof AlbumCard.Type;

/** `refs` is what the device should remember from now on (deleted albums dropped). It can name an
 *  album missing from `albums`: one that couldn't be read just now. */
export const Shelf = Schema.Struct({ albums: Schema.Array(AlbumCard), refs: Schema.Array(AlbumRef) });
export type Shelf = typeof Shelf.Type;

/** An album in the room's state messages: ready to open, for the phones that were there. */
export const RoomAlbum = Schema.Struct({
  ...AlbumRef.fields,
  /** It is the game on screen now (its show, or its end), not one from earlier tonight. */
  current: Schema.Boolean,
});
export type RoomAlbum = typeof RoomAlbum.Type;
