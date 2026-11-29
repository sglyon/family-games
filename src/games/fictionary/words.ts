// Fictionary's word box: real but little-known English words, each with its true meaning (short
// enough to read aloud) and three made-up meanings from the box. Box fakes pad a short ballot and
// are what a player who can't type yet can tap instead of writing.
//
// Meanings are kept plain so a 6-year-old can follow them when the TV reads them out.

export type Kind = "noun" | "verb" | "adjective" | "adverb" | "shout";

export interface Word {
  readonly word: string;
  readonly kind: Kind;
  /** The real meaning. */
  readonly real: string;
  /** A picture for the reveal (never shown before it, since it would give the meaning away). */
  readonly pic: string;
  /** Made-up meanings from the box. */
  readonly fakes: readonly [string, string, string];
}

export type Pack = "kids" | "mix" | "grown";

const w = (word: string, kind: Kind, real: string, pic: string, ...fakes: [string, string, string]): Word => ({ word, kind, real, pic, fakes });

export const KIDS: readonly Word[] = [
  w("snollygoster", "noun", "A sneaky person who tells fibs to get ahead", "🦹", "A ghost that only haunts snowmen", "A baby goose that can't swim yet", "A sticky candy from the seaside"),
  w("lollygag", "verb", "To dawdle and waste time instead of hurrying", "🐌", "To lick a lollipop until it's gone", "To tell a joke that isn't funny", "To hiccup and giggle at the same time"),
  w("bumfuzzle", "verb", "To confuse someone", "😵‍💫", "To brush the fluff off a bumblebee", "To fall asleep on the bus", "To bounce on a bed until it squeaks"),
  w("flibbertigibbet", "noun", "A silly person who chatters all the time", "🗣️", "A small fish that flips out of the water", "A wobbly jelly pudding", "A tiny bird that steals buttons"),
  w("cattywampus", "adjective", "Crooked, not lined up straight", "📐", "Covered in cat hair", "Very, very hungry", "Shaped like a pumpkin"),
  w("widdershins", "adverb", "Going round the opposite way to a clock's hands", "🔄", "Very quickly, on tiptoe", "Wearing socks that don't match", "In a whisper"),
  w("collywobbles", "noun", "A nervous, wobbly feeling in your tummy", "🦋", "Puppies that are learning to walk", "Jelly beans that taste like broccoli", "Puddles that freeze overnight"),
  w("gardyloo", "shout", "A warning shout before throwing dirty water out of a window", "🪣", "What you shout when you find treasure", "A cheer for the winner of a race", "A goodnight call to the chickens"),
  w("hornswoggle", "verb", "To trick someone", "🃏", "To blow a horn very badly", "To swing on a gate", "To shake a snow globe"),
  w("gongoozler", "noun", "Someone who likes to sit and watch boats on a canal", "🛶", "A giant gong in a castle", "A noodle that is too long to eat", "A drummer who plays too loudly"),
  w("lollop", "verb", "To move in big, floppy, bouncing steps", "🐰", "To spill your drink on purpose", "To lick an ice cream from the bottom", "To roll down a hill sideways"),
  w("ninnyhammer", "noun", "A silly, foolish person", "🤪", "A tiny hammer for cracking nuts", "A woodpecker's beak", "A shoe with a nail in it"),
  w("wabbit", "adjective", "Tired and worn out", "😴", "Too excited to sit still", "Full of carrots", "Scared of the dark"),
  w("lummox", "noun", "A big, clumsy person", "🐘", "A lemon that has gone mouldy", "A mitten with no thumb", "A small furry animal that lives in a log"),
  w("galumph", "verb", "To stomp about in a heavy, clumsy way", "🦣", "To swallow your food without chewing", "To win a game by cheating", "To gargle with orange juice"),
  w("absquatulate", "verb", "To leave in a hurry and run off", "🏃", "To sit down on a squishy cushion", "To do squats while brushing your teeth", "To fold paper into a square"),
  w("gubbins", "noun", "Odds and ends, bits and pieces", "⚙️", "The cheeks of a hamster", "A pudding made of crumbs", "A pair of muddy boots"),
  w("smellfungus", "noun", "Someone who grumbles about everything", "😤", "A mushroom that smells like socks", "A stinky cheese from the mountains", "The dust under a bed"),
  w("pandiculation", "noun", "A big stretch and yawn when you wake up", "🥱", "Feeding a panda its breakfast", "Making pancakes in a hurry", "A dance with lots of spinning"),
  w("borborygmus", "noun", "The rumbling noise a hungry tummy makes", "🫃", "A dinosaur with a very long tail", "A bubble that won't pop", "A sea monster in an old story"),
  w("sternutation", "noun", "A sneeze", "🤧", "Steering a boat backwards", "A very stern look from a teacher", "Counting the stars"),
  w("octothorpe", "noun", "The # sign", "#️⃣", "An octopus with only seven arms", "A pirate ship with eight sails", "A castle with eight towers"),
  w("aglet", "noun", "The little plastic tip on the end of a shoelace", "👟", "A baby eagle", "A small, sour apple", "A sparkly hair clip"),
  w("tittle", "noun", "The dot on top of a small i or j", "✏️", "A tiny tickle on your foot", "A baby bird's first chirp", "A crumb of cake"),
  w("purlicue", "noun", "The space between your thumb and your pointing finger", "🤏", "A purple snooker cue", "A cat's happy purr", "A queue for the swings"),
  w("philtrum", "noun", "The little groove between your nose and your top lip", "👃", "A drum filled with water", "A friendly ghost", "The last sip of a milkshake"),
  w("lunula", "noun", "The pale half-moon at the bottom of your fingernail", "💅", "A baby moon", "A lunchbox for space", "A night-time lullaby"),
  w("glabella", "noun", "The smooth spot between your eyebrows", "🤨", "A shiny glass marble", "A fancy umbrella", "A cake with glitter icing"),
  w("zarf", "noun", "A holder for a hot cup that has no handle", "☕", "A scarf for a giraffe", "A zigzag lightning bolt", "A sound a seal makes"),
  w("snood", "noun", "The floppy flap of skin on a turkey's beak", "🦃", "A sleepy noodle", "A snail's shell", "A sneeze that never comes out"),
  w("griffonage", "noun", "Messy, scribbly handwriting", "✍️", "A cage for a griffin", "A grumpy old castle", "Jam made from grapes"),
  w("quockerwodger", "noun", "A wooden puppet that dances on strings", "🎎", "A duck that can't quack", "A wobbly wooden chair", "A woodpecker's nest"),
  w("nudiustertian", "adjective", "About the day before yesterday", "📅", "About a newborn baby", "Very shiny and new", "About the middle of the night"),
  w("bumbershoot", "noun", "An umbrella", "☂️", "A bumblebee's nest", "A big bouncy boot", "A slide at a water park"),
  w("jentacular", "adjective", "Having to do with breakfast", "🥞", "Very gentle and kind", "Shaped like a jellyfish", "Sparkly like a jewel"),
  w("hullabaloo", "noun", "A lot of noise and fuss", "📣", "A hula hoop for a baby", "A bath full of bubbles", "A balloon shaped like a dog"),
];

export const GROWN: readonly Word[] = [
  w("defenestration", "noun", "Throwing someone or something out of a window", "🪟", "Taking down a fence", "Removing the seeds from a fruit", "A ban on wearing hats indoors"),
  w("apricity", "noun", "The warmth of the sun on a winter's day", "☀️", "A fondness for apricots", "Being early to everything", "The quiet just before a storm"),
  w("crepuscular", "adjective", "Having to do with twilight; out and about at dusk", "🌆", "Wrinkled, like crepe paper", "Very easily frightened", "Covered in small bumps"),
  w("sesquipedalian", "adjective", "Fond of using very long words", "📚", "Having six feet", "Walking with a limp", "Lasting a year and a half"),
  w("ultracrepidarian", "noun", "Someone who gives opinions on things they know nothing about", "🤓", "A shoemaker who works at night", "A very old tortoise", "A person who never wears shoes"),
  w("quidnunc", "noun", "A person who always wants the latest gossip", "👂", "A coin that's worth nothing", "A monk who has taken a vow of silence", "A grumpy uncle"),
  w("mumpsimus", "noun", "Someone who sticks to a mistake even after being shown it's wrong", "🙉", "A mild childhood illness", "A fancy hat for a mayor", "A pudding served at Christmas"),
  w("groak", "verb", "To watch people eat, hoping they'll offer you some", "🍽️", "To croak like a frog with a cold", "To grow too fast", "To mumble while half asleep"),
  w("lethologica", "noun", "Not being able to remember the word you want", "🤔", "The study of rocks", "A fear of lettuce", "A deep, dreamless sleep"),
  w("pareidolia", "noun", "Seeing faces in things, like clouds or plug sockets", "🔌", "A love of pairs and matching things", "A fear of parades", "A disease of pear trees"),
  w("obelus", "noun", "The ÷ sign", "➗", "A tall stone monument", "A small round loaf", "An old coin from Greece"),
  w("cachinnate", "verb", "To laugh loudly", "😂", "To hide something in a cave", "To pay in cash", "To wrap in cloth"),
  w("susurrus", "noun", "A soft whispering or rustling sound", "🍃", "A sweet, sticky syrup", "A small red bird", "A sudden surprise"),
  w("deipnosophist", "noun", "Someone who is good at dinner-table conversation", "🍷", "A deep-sea diver", "An expert on dinosaurs", "A person who studies dreams"),
  w("zugzwang", "noun", "In chess, when every move you can make will hurt you", "♟️", "A train whistle in the Alps", "A long nap after lunch", "A dance from a mountain village"),
  w("fipple", "noun", "The mouthpiece plug of a recorder or tin whistle", "🪈", "The skin on top of hot milk", "A dimple in your chin", "A small wave on a pond"),
  w("ferrule", "noun", "The metal band that holds the rubber on a pencil", "✏️", "A young ferret", "A rule that nobody follows", "A ferry that crosses a river"),
  w("hypnopompic", "adjective", "About the moment of waking up from sleep", "😪", "Very grand and showy", "Easily hypnotised", "Shaped like a seahorse"),
  w("ambsace", "noun", "Two ones on a pair of dice; the worst throw, or bad luck", "🎲", "A soft yellow gemstone", "A walk taken after dinner", "A spice used in pickles"),
  w("kenspeckle", "adjective", "Easy to spot or recognise", "🔍", "Covered in freckles", "Clever and quick", "Slightly rusty"),
  w("yclept", "adjective", "Named; called by the name of", "🏷️", "Fast asleep", "Cut short", "Bent out of shape"),
  w("erinaceous", "adjective", "Like a hedgehog", "🦔", "Easily angered", "Smelling of roses", "Made of copper"),
  w("vespertine", "adjective", "Of the evening; blooming or out and about at night", "🌙", "Shaped like a wasp", "Fond of scooters", "Ready for church"),
  w("pogonotrophy", "noun", "Growing a beard", "🧔", "Winning a trophy at a pogo-stick contest", "Fear of penguins", "Training a parrot to talk"),
  w("humdudgeon", "noun", "An imaginary illness", "🤒", "A bee that won't stop buzzing", "A dungeon under a hill", "A low, grumbling song"),
  w("crwth", "noun", "An old Welsh musical instrument with strings", "🎻", "A crow's nest", "A crumb of bread crust", "A small Welsh pony"),
  w("nidificate", "verb", "To build a nest", "🪺", "To nod off in a chair", "To make something smaller", "To wipe your nose"),
  w("lucubration", "noun", "Studying late at night by lamplight", "🕯️", "Oiling a squeaky hinge", "A lucky guess", "A cheerful song"),
  w("floccinaucinihilipilification", "noun", "Deciding that something is worthless", "🗑️", "A sheep-shearing contest", "Fluffing up a pillow", "Counting snowflakes"),
  w("mallemaroking", "noun", "Sailors partying on a ship stuck in the ice", "🚢", "Making marshmallows by hand", "Walking along a shopping street", "Rowing a boat very slowly"),
  w("snickersnee", "noun", "A large knife", "🔪", "A giggle you try to hold in", "A sneaky snack at night", "A sneeze that sounds like a laugh"),
  w("brabble", "verb", "To squabble loudly over something small", "🗯️", "To babble like a stream", "To braid hair very tightly", "To boil vegetables"),
  w("cockalorum", "noun", "A self-important little man", "🐓", "A rooster's morning call", "A cocktail made with rum", "A spinning top"),
  w("bloviate", "verb", "To talk at length in a pompous, puffed-up way", "🎈", "To blow your nose loudly", "To turn bright blue", "To swell up after a bee sting"),
];

export const packOf = (p: Pack): readonly Word[] => (p === "kids" ? KIDS : p === "grown" ? GROWN : [...KIDS, ...GROWN]);
