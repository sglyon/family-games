// How-to-play sheets. Each game writes one in src/games/<id>/howto.ts and registers it in
// src/games/howto.ts; the client shows it from the lobby, in game, and at /rules/<id>.
// Write for a 7-year-old reading aloud: short sentences, the words on the buttons, no sales pitch.

/** One step of play, optionally with a screenshot of what a player's phone shows then. */
export interface RuleStep {
  /** One or two short sentences. */
  readonly text: string;
  /** What "Teach me to play" says for this step, when it differs from `text`. */
  readonly say?: string;
  /** Screenshot name: public/rules/<id>/<shot>.jpg, made by `npm run shots`. */
  readonly shot?: string;
}

export interface Rules {
  /** Same as the GameModule's title and emoji (a test checks). */
  readonly title: string;
  readonly emoji: string;
  /** Who can play, e.g. "3 to 30 players" or "2 or more teams". */
  readonly players: string;
  /** How you win, in one sentence. */
  readonly goal: string;
  readonly steps: ReadonlyArray<RuleStep>;
  /** How points work, one line each. Empty for games with no points. */
  readonly scoring: ReadonlyArray<string>;
  /** Little-ones help, house rules, the helper's buttons. */
  readonly tips?: ReadonlyArray<string>;
}

/** Identity, for type-checked literals: `export const rules = defineRules({ ... })`. */
export const defineRules = (r: Rules): Rules => r;

/** The screenshots a sheet uses, in order. */
export const shotsOf = (r: Rules): string[] => r.steps.flatMap((s) => (s.shot ? [s.shot] : []));

/** Where a shot is served from (Workers static assets, public/). */
export const shotUrl = (id: string, shot: string) => `/rules/${id}/${shot}.jpg`;

/** One spoken line of "Teach me to play" and what the TV shows while it's spoken. */
export type TeachCard =
  | { readonly kind: "intro" }
  | { readonly kind: "step"; readonly index: number }
  | { readonly kind: "points" }
  | { readonly kind: "tips" };
export interface TeachLine { readonly key: string; readonly say: string; readonly show: TeachCard }

/** The narrated walkthrough of a sheet, in order. `key` is stable (intro, step-1, …, points, tips),
 *  so pre-recorded audio can live at public/rules/<id>/voice/<key>.mp3 later. */
export const teachScript = (r: Rules): TeachLine[] => [
  { key: "intro", say: `Let's learn ${r.title}! ${r.players}. ${r.goal}`, show: { kind: "intro" } },
  ...r.steps.map((s, index): TeachLine => ({ key: `step-${index + 1}`, say: s.say ?? s.text, show: { kind: "step", index } })),
  ...(r.scoring.length ? [{ key: "points", say: `Points. ${r.scoring.join(" ")}`, show: { kind: "points" } } as const] : []),
  ...(r.tips?.length ? [{ key: "tips", say: `Tips. ${r.tips.join(" ")}`, show: { kind: "tips" } } as const] : []),
];

/** Recorded narration lives at /rules/<id>/voice/<key>-<hash of the words>.mp3, so editing a step
 *  makes its old recording miss (and the browser voice reads the new words) until `npm run voices`. */
export const voiceUrl = (id: string, line: TeachLine) => `/rules/${id}/voice/${voiceFile(line)}`;
export const voiceFile = (line: TeachLine) => `${line.key}-${fnv(line.say)}.mp3`;

const fnv = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};

/** The TV voice (picked Nov 2026): OpenAI gpt-4o-mini-tts, "echo", as a game-show host. */
export const TV_VOICE = {
  model: "gpt-4o-mini-tts",
  voice: "echo",
  instructions: [
    "Voice: a big, bubbly TV game-show host on family game night, talking to excited kids and their grandparents.",
    "Tone: thrilled and theatrical. Every question is a fun mystery; every reveal is a big moment.",
    "Delivery: lots of pitch movement. Lean into questions with rising curiosity. On exclamation marks, burst with energy and surprise. Pause for suspense before an answer is revealed, then announce it like a prize. Slow down a little so a six-year-old can follow.",
    "Never flat or monotone.",
  ].join("\n"),
} as const;

/** Moonlight Village's narrator: spooky, but a 6-year-old still sleeps tonight. */
export const MOONLIGHT_VOICE = {
  model: "gpt-4o-mini-tts",
  voice: "onyx",
  instructions: [
    "Voice: a hushed campfire storyteller telling a spooky story to children.",
    "Tone: mysterious and a little eerie, but warm and safe, never scary.",
    "Delivery: low and slow, close to a whisper on the quiet parts, long suspenseful pauses, then a relieved, cozy lift on good news.",
  ].join("\n"),
} as const;

/** Every voice the TV can speak in. "host" is the default for everything. */
export const VOICES = { host: TV_VOICE, moonlight: MOONLIGHT_VOICE } as const;
export type VoiceId = keyof typeof VOICES;
export const isVoiceId = (x: unknown): x is VoiceId => typeof x === "string" && Object.hasOwn(VOICES, x);

/** Short tag for a voice's settings: a URL made for other settings is refused. */
export const voiceTagOf = (v: VoiceId) => fnv(JSON.stringify(VOICES[v]));
export const voiceTag = voiceTagOf("host");

/** Where the TV voice says `text` live (spoken once, then cached by the Worker). Outside a room
 *  (the /rules pages) only "Teach me to play" lines are spoken. */
export const liveVoiceUrl = (room: string | null, text: string, voice: VoiceId = "host") =>
  `/api/voice${room ? `/${room}` : ""}?${voice === "host" ? "" : `p=${voice}&`}v=${voiceTagOf(voice)}&t=${encodeURIComponent(text.replace(/\s+/g, " ").trim())}`;
