// Basic profanity filter for chat (spec 15.2). Matches whole words, case
// insensitive, and replaces them with asterisks instead of rejecting the
// message. This is a starting list — extend BLOCKED_WORDS as leaders see fit.
// It won't catch everything (creative spellings get through), which is why
// every message can also be reported to a leader.

const BLOCKED_WORDS = [
  "fuck",
  "fucking",
  "fucker",
  "shit",
  "shitty",
  "bitch",
  "bastard",
  "asshole",
  "dick",
  "pussy",
  "cunt",
  "slut",
  "whore",
  "damn",
  "crap",
  "wanker",
  "bollocks",
  "motherfucker",
];

const pattern = new RegExp(`\\b(${BLOCKED_WORDS.join("|")})\\b`, "gi");

export function censor(text: string): string {
  return text.replace(pattern, (word) => "*".repeat(word.length));
}
