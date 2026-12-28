// How-to-play sheets: a game-box rules leaflet. Shown as an overlay in the room (lobby, TV in game,
// phone in game) and as a page of its own at /rules and /rules/<id>.
import type { Html, HtmlBuilder } from "foldkit/html";
import { RULES, ruleIds, rulesFor } from "../../src/games/howto";
import { shotUrl, teachScript, type Rules } from "../../src/kit/howto";
import { uiForId } from "./games";
import { Message } from "./main";
import { backButton, btn, icon } from "./ui";
import { isNative, serverUrl } from "./native";

type H = HtmlBuilder<Message>;

const piece = (h: H, id: string, r: Rules, size: string): Html =>
  uiForId(id)?.piece(h, size) ?? h.span([h.Class("gem"), h.AriaHidden(true)], [r.emoji]);

/** On the ⭐ helper's phone: send a sheet's walkthrough, or the sheet itself, to the TV. */
export interface HelperTv { readonly teach: (id: string) => Message; readonly show: (id: string) => Message; readonly note: Html }

/** One game's sheet. `close` adds a close button (overlay); `standalone` adds links between sheets;
 *  `tv` (the helper's phone) puts "Play it on the TV" first. */
export const rulesSheet = (h: H, id: string, close: Message | null, standalone = false, tv: HelperTv | null = null): Html => {
  const r = rulesFor(id);
  if (!r) return h.div([h.Class("rules panel")], [h.h2([], ["No rules for that game yet."])]);
  return h.article(
    [h.Class("rules panel"), h.AriaLabel(`How to play ${r.title}`)],
    [
      h.header(
        [h.Class("rules-head")],
        [
          h.div([h.Class("rules-piece")], [piece(h, id, r, "84px")]),
          h.div([h.Class("rules-name")], [h.small([], ["How to play"]), h.h1([], [r.title]), h.span([h.Class("rules-who")], [icon(h, "person"), r.players])]),
          close ? h.button([h.Class("btn plain sm rules-x"), h.Type("button"), h.OnClick(close), h.AriaLabel("Close")], [icon(h, "x"), "Close"]) : null,
        ],
      ),
      h.div([h.Class("rules-stripe"), h.AriaHidden(true)], []),
      h.div([h.Class("rules-lead")], [
        h.p([h.Class("rules-goal")], [h.b([], ["Goal "]), r.goal]),
        ...(tv
          ? [
              h.div([h.Class("rules-tv")], [
                btn(h, "go sm rules-teach", tv.teach(id), "Play the walkthrough on the TV", "tv"),
                btn(h, "plain sm", tv.show(id), "Show this sheet on the TV", "book"),
                btn(h, "ghost-ink sm", Message.ClickedTeach({ id }), "Teach me on this phone", "play"),
                tv.note,
              ]),
            ]
          : [btn(h, "go sm rules-teach", Message.ClickedTeach({ id }), "Teach me to play", "play")]),
      ]),
      h.ol(
        [h.Class("rules-steps")],
        r.steps.map((s, i) =>
          h.li(
            [h.Class(`rules-step ${s.shot ? "has-shot" : ""}`)],
            [
              h.span([h.Class("rules-n"), h.AriaHidden(true)], [String(i + 1)]),
              h.p([h.Class("rules-text")], [s.text]),
              s.shot
                ? h.figure(
                    [h.Class("rules-shot")],
                    [h.img([h.Src(serverUrl(shotUrl(id, s.shot))), h.Alt(`A phone during step ${i + 1}`), h.Loading("lazy"), h.Width("390"), h.Height("844")])],
                  )
                : null,
            ],
          ),
        ),
      ),
      r.scoring.length
        ? h.section([h.Class("rules-box rules-score")], [h.h2([], ["Points"]), h.ul([], r.scoring.map((x) => h.li([], [x])))])
        : null,
      r.tips?.length ? h.section([h.Class("rules-box rules-tips")], [h.h2([], ["Tips"]), h.ul([], r.tips.map((x) => h.li([], [x])))]) : null,
      standalone
        ? h.nav([h.Class("rules-nav")], [h.a([h.Class("btn plain sm"), h.Href("/rules")], [icon(h, "box"), "All the games"]), h.a([h.Class("btn ghost-ink sm"), h.Href("/")], [icon(h, "home"), "Game Night"])])
        : null,
    ],
  );
};

/** Every game, each a button (overlay) or a link (page). */
export const rulesIndex = (h: H, close: Message | null): Html =>
  h.div(
    [h.Class("rules panel")],
    [
      h.header(
        [h.Class("rules-head")],
        [
          h.div([h.Class("rules-name")], [h.small([], ["Game Night"]), h.h1([], ["How to play"])]),
          close ? h.button([h.Class("btn plain sm rules-x"), h.Type("button"), h.OnClick(close), h.AriaLabel("Close")], [icon(h, "x"), "Close"]) : null,
        ],
      ),
      h.div([h.Class("rules-stripe"), h.AriaHidden(true)], []),
      h.div(
        [h.Class("rules-list")],
        ruleIds.map((id) => {
          const r = RULES[id];
          const body = [piece(h, id, r, "46px"), h.span([], [h.b([], [r.title]), h.small([], [r.goal])])];
          return close
            ? h.button([h.Type("button"), h.Class("rules-pick"), h.OnClick(Message.OpenedRules({ id }))], body)
            : h.a([h.Class("rules-pick"), h.Href(`/rules/${id}`)], body);
        }),
      ),
      close ? null : h.nav([h.Class("rules-nav")], [h.a([h.Class("btn ghost-ink sm"), h.Href("/")], [icon(h, "home"), "Game Night"])]),
    ],
  );

/** "Teach me to play": one step at a time, big, while the narrator reads it. */
export const teachView = (h: H, teach: { id: string; line: number }): Html => {
  const r = rulesFor(teach.id);
  if (!r) return null;
  const script = teachScript(r);
  const l = script[teach.line];
  if (!l) return null;
  const show = l.show;
  const step = show.kind === "step" ? r.steps[show.index] : null;
  const card: Html =
    show.kind === "intro"
      ? h.div([h.Class("teach-card teach-intro")], [
          h.div([h.Class("rules-piece")], [piece(h, teach.id, r, "160px")]),
          h.h1([], [r.title]),
          h.span([h.Class("rules-who")], [icon(h, "person"), r.players]),
          h.p([h.Class("teach-goal")], [h.b([], ["Goal "]), r.goal]),
        ])
      : step && show.kind === "step"
        ? h.div([h.Class(`teach-card teach-step ${step.shot ? "has-shot" : ""}`)], [
            h.div([h.Class("teach-words")], [h.span([h.Class("rules-n")], [String(show.index + 1)]), h.p([], [step.text])]),
            step.shot ? h.figure([h.Key(`${teach.id}-${step.shot}`), h.Class("rules-shot teach-shot in")], [h.img([h.Src(serverUrl(shotUrl(teach.id, step.shot))), h.Alt("What your phone shows")])]) : null,
          ])
        : h.div([h.Class(`teach-card teach-list rules-box ${show.kind === "points" ? "rules-score" : "rules-tips"}`)], [
            h.h2([], [show.kind === "points" ? "Points" : "Tips"]),
            h.ul([], (show.kind === "points" ? r.scoring : (r.tips ?? [])).map((x) => h.li([], [x]))),
          ]);
  const last = teach.line === script.length - 1;
  return h.div(
    [h.Class("teach"), h.Role("dialog"), h.AriaModal(true), h.AriaLabel(`Learning ${r.title}`)],
    [
      h.div([h.Class("teach-top")], [
        h.span([h.Class("teach-title")], [r.emoji, " ", r.title]),
        h.div([h.Class("teach-pips"), h.AriaLabel(`Part ${teach.line + 1} of ${script.length}`)],
          script.map((_, i) => h.i([h.Class(i < teach.line ? "done" : i === teach.line ? "on" : "")], []))),
        btn(h, "plain sm", Message.StoppedTeach(), "Stop", "x"),
      ]),
      h.div([h.Key(`teach-${teach.line}`), h.Class("teach-main in")], [card]),
      h.div([h.Class("teach-foot")], [
        btn(h, "plain", Message.ClickedTeachLine({ line: teach.line - 1 }), "Back", "undo", teach.line === 0),
        btn(h, "go", Message.ClickedTeachLine({ line: teach.line + 1 }), last ? "Done" : "Next", last ? "check" : "skip"),
      ]),
    ],
  );
};

/** The overlay in a room: "*" is the list of games. */
export const rulesOverlay = (h: H, open: string | null, tv: HelperTv | null = null): Html =>
  open === null
    ? null
    : h.div(
        [h.Class("scrim rules-scrim")],
        [
          h.div([h.Class("scrim-bg"), h.OnClick(Message.ClosedRules())], []),
          h.div(
            [h.Class("rules-scroll in"), h.Role("dialog"), h.AriaModal(true), h.AriaLabel("How to play")],
            [open === "*" ? rulesIndex(h, Message.ClosedRules()) : rulesSheet(h, open, Message.ClosedRules(), false, tv)],
          ),
        ],
      );

/** The /rules and /rules/<id> pages. */
export const rulesPage = (h: H, id: string): Html =>
  h.div([h.Class(`rules-page${isNative() ? " has-back" : ""}`)], [
    isNative() ? backButton(h, id ? "Back to all games" : "Back to Game Night", { href: id ? "/rules" : "/" }) : null,
    id ? rulesSheet(h, id, null, true) : rulesIndex(h, null),
  ]);


/** A small "How to play" button. */
export const rulesBtn = (h: H, id: string, cls = "plain sm", label = "How to play"): Html =>
  btn(h, `${cls} rules-open`, Message.OpenedRules({ id }), label, "book");
