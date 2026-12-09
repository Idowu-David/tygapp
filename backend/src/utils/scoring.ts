// Pure scoring rules for a weekly review (no database access), so they can
// be unit-tested on their own. Rules follow the technical spec, section 5.3.

export const TAKEAWAY_COUNT = 5;
export const MAX_TAKEAWAY_CHARS = 500;
export const MIN_APPLY_WORDS = 5;

// Similarity thresholds (Jaccard similarity on the sets of words).
const OWN_DUPLICATE_THRESHOLD = 0.8; // near-copy of your own earlier takeaway -> invalid
const PEER_COPY_THRESHOLD = 0.85; // near-copy of another member's -> flagged

const STOP_WORDS = new Set(
  (
    "a an and are as at be but by for from has have he her his i in is it its " +
    "me my of on or our she so that the their them they this to was we were " +
    "what when which who will with you your"
  ).split(" "),
);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function words(text: string): string[] {
  const n = normalize(text);
  return n ? n.split(" ") : [];
}

export function jaccard(a: string[], b: string[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  let shared = 0;
  for (const w of setA) if (setB.has(w)) shared++;
  return shared / (setA.size + setB.size - shared);
}

// "Low effort": mostly the same word repeated, nothing but stop words, or
// just the chapter title copied back.
export function lowEffortReason(
  ws: string[],
  chapterTitles: string[],
): string | null {
  if (ws.length === 0) return null; // already invalid for being too short
  const unique = new Set(ws);
  if (unique.size / ws.length < 0.4) return "Lots of repeated words";
  if (ws.every((w) => STOP_WORDS.has(w))) return "No real content";
  const text = ws.join(" ");
  if (chapterTitles.some((t) => normalize(t) === text))
    return "Copy of the chapter title";
  return null;
}

export interface ScoredTakeaway {
  text: string;
  valid: boolean;
  flagged: boolean;
  flagReason?: string;
}

export interface ScoreInput {
  takeaways: string[];
  applyText?: string;
  minWords: number;
  chapterTitles: string[];
  peerTakeaways: string[][]; // other members' takeaways this week, as word lists
}

export function scoreReview(input: ScoreInput): {
  takeaways: ScoredTakeaway[];
  applyValid: boolean;
} {
  const wordLists = input.takeaways.map(words);

  const takeaways = input.takeaways.map((raw, i): ScoredTakeaway => {
    const text = raw.trim();
    const ws = wordLists[i];

    // Only compare against EARLIER takeaways, so of two near-identical ones
    // the first still counts and only the repeat is invalid.
    const repeatsOwn = wordLists
      .slice(0, i)
      .some((other) => ws.length > 0 && jaccard(ws, other) >= OWN_DUPLICATE_THRESHOLD);

    const valid =
      ws.length >= input.minWords &&
      text.length <= MAX_TAKEAWAY_CHARS &&
      !repeatsOwn;

    // Flags never remove points on their own; they send the takeaway to a
    // leader, who decides.
    let flagReason: string | null = null;
    if (valid) {
      if (input.peerTakeaways.some((p) => jaccard(ws, p) >= PEER_COPY_THRESHOLD))
        flagReason = "Very similar to another member's takeaway";
      else flagReason = lowEffortReason(ws, input.chapterTitles);
    }

    return {
      text,
      valid,
      flagged: !!flagReason,
      ...(flagReason ? { flagReason } : {}),
    };
  });

  const applyValid = words(input.applyText ?? "").length >= MIN_APPLY_WORDS;

  return { takeaways, applyValid };
}
