// Old drawings: the list of albums this device remembers (/drawings), and one album: its own page at
// /drawings/<id>, or a sheet over the room right after the game.
import type { Html, HtmlBuilder } from "foldkit/html";
import type { Album, AlbumBook, AlbumCard, Person } from "../../src/albums/protocol";
import { guessCard, reactionRow, sketchSvg, starterCard } from "./games/doodle/view";
import { Message, type Model } from "./main";
import { andList, backButton, btn, icon, plural } from "./ui";
import { isNative } from "./native";

type H = HtmlBuilder<Message>;

const dateOf = (at: number) => new Date(at).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const NOBODY: Person = { name: "Someone", avatar: "❔" };
const namesOf = (people: ReadonlyArray<Person>) =>
  people.length > 5 ? `${people.slice(0, 4).map((p) => p.name).join(", ")} and ${people.length - 4} more` : andList(people.map((p) => p.name));

const head = (h: H, small: string, title: string, close: Message | null): Html =>
  h.header([h.Class("rules-head")], [
    h.div([h.Class("rules-name")], [h.small([], [small]), h.h1([], [title])]),
    close ? h.button([h.Class("btn plain sm rules-x"), h.Type("button"), h.OnClick(close), h.AriaLabel("Close")], [icon(h, "x"), "Close"]) : null,
  ]);
const stripe = (h: H): Html => h.div([h.Class("rules-stripe"), h.AriaHidden(true)], []);
const note = (h: H, text: string, action: Html = null): Html => h.div([h.Class("alb-note")], [h.p([], [text]), action]);

// ---------- one album ----------

const page = (h: H, a: Album, p: AlbumBook["pages"][number]): Html => {
  const by = a.people[p.by] ?? NOBODY;
  return h.li([h.Class("alb-page")], [
    p.kind === "sketch"
      ? h.figure([], [h.figcaption([], [`${by.avatar} ${by.name} drew`]), sketchSvg(h, p.sketch, "alb-sketch")])
      : guessCard(h, by, p),
    reactionRow(h, p.reactions),
  ]);
};

const bookView = (h: H, a: Album, b: AlbumBook): Html => {
  const owner = a.people[b.owner] ?? NOBODY;
  return h.section([h.Class("alb-book")], [
    h.h2([h.Class("book-tag")], [h.span([h.Class("av")], [owner.avatar]), `${owner.name}'s sketchbook`]),
    h.ol([h.Class("alb-pages"), h.Tabindex(0), h.AriaLabel(`${owner.name}'s sketchbook, page by page`)], [
      h.li([h.Class("alb-page")], [h.p([h.Class("alb-from")], ["It started as"]), starterCard(h, b.starter)]),
      ...b.pages.map((p) => page(h, a, p)),
    ]),
  ]);
};

const albumSheet = (m: Model, h: H, close: Message | null): Html => {
  const open = m.album;
  if (!open || open.load !== "ready" || !open.album) {
    const load = open?.load ?? "loading";
    return h.div([h.Class("rules panel")], [
      head(h, "Doodle Relay", "Drawings", close),
      stripe(h),
      load === "gone"
        ? note(h, "These drawings were deleted.")
        : load === "failed"
          ? note(h, "Couldn't get the drawings.", btn(h, "plain sm", Message.OpenedAlbum({ id: open!.id }), "Try again", "undo"))
          : note(h, "Getting the drawings…"),
      close ? null : pageLinks(h, true),
    ]);
  }
  const a = open.album;
  const mine = m.kept.some((r) => r.id === a.id && r.key !== null);
  return h.article([h.Class("rules panel alb"), h.AriaLabel("Doodle Relay drawings")], [
    head(h, "Doodle Relay", "Drawings", close),
    stripe(h),
    h.div([h.Class("rules-lead")], [
      h.p([h.Class("rules-goal")], [h.b([], [`${dateOf(a.playedAt)} `]), namesOf(Object.values(a.people))]),
      btn(h, "go sm", Message.ClickedShareAlbum({ id: a.id }), "Share", "share"),
    ]),
    ...a.books.map((b) => bookView(h, a, b)),
    h.div([h.Class("alb-foot")], [
      h.p([], ["Anyone with the link can see these."]),
      // only phones that played hold the key
      mine
        ? btn(h, "stop sm", Message.ClickedDeleteAlbum({ id: a.id }), m.armed === `album:${a.id}` ? "Tap again to delete for everyone" : "Delete these drawings", "x")
        : null,
    ]),
    close ? null : pageLinks(h, true),
  ]);
};

const pageLinks = (h: H, toList: boolean): Html =>
  h.nav([h.Class("rules-nav")], [
    toList ? h.a([h.Class("btn plain sm"), h.Href("/drawings")], [icon(h, "book"), "Old drawings"]) : null,
    h.a([h.Class("btn ghost-ink sm"), h.Href("/")], [icon(h, "home"), "Game Night"]),
  ]);

// ---------- the list ----------

const card = (h: H, c: AlbumCard): Html =>
  h.a([h.Class("alb-card"), h.Href(`/drawings/${c.id}`)], [
    sketchSvg(h, c.cover, "alb-cover"),
    h.span([], [h.b([], [dateOf(c.playedAt)]), h.small([], [namesOf(c.people)]), h.small([], [plural(c.drawings, "drawing")])]),
  ]);

const listSheet = (m: Model, h: H): Html => {
  const cards = m.shelf.albums;
  return h.div([h.Class("rules panel")], [
    head(h, "Doodle Relay", "Old drawings", null),
    stripe(h),
    m.shelf.load === "loading"
      ? note(h, "Getting your drawings…")
      : m.shelf.load === "failed"
        ? note(h, "Couldn't get your drawings.", btn(h, "plain sm", Message.ClickedReloadShelf(), "Try again", "undo"))
        : cards.length
          ? h.div([h.Class("alb-list")], cards.map((c) => card(h, c)))
          : note(h, "No drawings here yet. Play Doodle Relay and they'll show up on every phone that played. Got a new phone? Ask someone to share the link."),
    pageLinks(h, false),
  ]);
};

/** The /drawings and /drawings/<id> pages. */
export const drawingsPage = (m: Model, h: H, id: string): Html =>
  h.div([h.Class(`rules-page${isNative() ? " has-back" : ""}`)], [
    isNative() ? backButton(h, id ? "Back to old drawings" : "Back to Game Night", { href: id ? "/drawings" : "/" }) : null,
    id ? albumSheet(m, h, null) : listSheet(m, h),
  ]);

/** The album over the room, on a phone. */
export const albumOverlay = (m: Model, h: H): Html =>
  m.album === null || m.route._tag !== "Player"
    ? null
    : h.div([h.Class("scrim rules-scrim")], [
        h.div([h.Class("scrim-bg"), h.OnClick(Message.ClosedAlbum())], []),
        h.div([h.Class("rules-scroll in"), h.Role("dialog"), h.AriaModal(true), h.AriaLabel("Drawings")], [albumSheet(m, h, Message.ClosedAlbum())]),
      ]);
