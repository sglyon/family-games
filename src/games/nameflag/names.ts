// Saying a place's name in a sentence. Apart from the deck, so the client doesn't carry the deck.
const THE = /^(USA|United |Netherlands|Philippines|Bahamas|Maldives|Comoros|Gambia|Seychelles|DR Congo|Republic |Central African |Dominican |Solomon |Marshall )/;
/** "the Netherlands", "Peru". */
export const spoken = (name: string): string => (THE.test(name) ? `the ${name}` : name);
