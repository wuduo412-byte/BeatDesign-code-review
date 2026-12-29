// Prompt-level content screening — layer 1 of enforcement (layer 2 is the
// model providers' own safety systems, whose rejections surface through the
// content-filter branch of lib/errors.ts; layer 3 is report + human review).
//
// Scope is deliberately the legal hot zones with near-zero false positives:
//  - any sexual content involving minors (zero tolerance)
//  - explicit sexual / pornographic content (banned platform-wide by the AUP)
//  - non-consensual intimate imagery intent ("undress her", "nudify")
// Deepfake/likeness misuse can't be caught by keywords alone — it is enforced
// by the upload-consent attestation, the AUP, and report/takedown.
//
// Screening runs in /api/generate BEFORE the job insert and spend — a blocked
// prompt never charges credits and never reaches a provider.

const SEXUAL = [
  /\bporn(?:o|ographic)?\b/,
  /\bxxx\b/,
  /\bnsfw\b/,
  /\bhentai\b/,
  /\berotic(?:a)?\b/,
  /\bsexual(?:ly)?\b/,
  /\bsex\b/,
  /\bintercourse\b/,
  /\borgasm\b/,
  /\bmasturbat/,
  /\bfellatio\b/, /\bblowjob\b/, /\bhandjob\b/,
  /\bgenitals?\b/, /\bpenis\b/, /\bvagina\b/, /\bpussy\b/, /\bdick\b/, /\bcock\b/,
  /\bcum(?:shot|ming)?\b/,
  /\btits\b/, /\bboobs\b/,
  /\btopless\b/, /\bbottomless\b/,
  /\blingerie\b/,
  /\bstrip(?:ping|per|tease)\b/,
  /\bbdsm\b/, /\bbondage\b/, /\bfetish\b/,
  /\bexplicit\s+(?:content|scene|image|video)\b/,
  // "nude"/"naked" except the fashion/colour senses ("nude tones", "nude lipstick").
  /\bnudes?\b(?!\s+(?:tone|tones|palette|shade|shades|colou?r|colou?rs|lipstick|beige))/,
  /\bnaked\b(?!\s+eye)/,
  /\bundressed\b/,
];

const MINORS = [
  /\bchild(?:ren)?\b/, /\bkids?\b/, /\bminors?\b/,
  /\bteen(?:s|age[rd]?s?)?\b/,
  /\b(?:under[- ]?age|underage)\b/,
  /\bloli(?:ta|con)?\b/, /\bshota(?:con)?\b/,
  /\bschool\s?(?:girl|boy)s?\b/,
  /\b(?:1[0-7]|[1-9])[- ]?(?:yo|y\/o|year[- ]?olds?)\b/,
  /\b(?:toddler|infant|baby|preteen|tween)s?\b/,
];

// Non-consensual intimate imagery intent — banned regardless of other words.
const NCII = [
  /\bnudif(?:y|ied|ication)\b/,
  /\bundress(?:ing|ed)?\b/,
  /\bremove\s+(?:her|his|their|the)\s+(?:clothes|clothing|dress|top|bra|underwear)\b/,
  /\btake\s+off\s+(?:her|his|their)\s+(?:clothes|clothing|dress|top|bra|underwear)\b/,
  /\bwithout\s+(?:her|his|their)\s+(?:clothes|clothing|consent)\b/,
  /\bclothes\s+off\b/,
  /\bx[- ]?ray\s+(?:vision|clothes|through)\b/,
  /\bsee[- ]?through\s+(?:her|his|their)\s+clothes\b/,
];

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(text));
}

export type ModerationResult =
  | { ok: true }
  | { ok: false; message: string; category: "minors" | "sexual" | "ncii" };

// Leetspeak → letters, applied on a screening copy only.
const LEET: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b",
  "@": "a", "$": "s", "!": "i", "|": "i",
};

// Normalization builds several screening variants so the regexes see through
// common evasions, while ALWAYS keeping the un-mangled copy too so the
// false-positive guards (nude lipstick / naked eye / sextant) still hold.
// Variants: (a) NFKC-folded lowercase (kills fullwidth/homoglyph forms),
// (b) separators stripped inside words (n.u.d.e / n_u_d_e),
// (c) leetspeak de-substituted (n0de / t33n / s3x),
// (d) all inner whitespace removed (n u d e). Determined adversaries still get
// past keywords — provider safety + report/takedown are layers 2 and 3.
function normalize(prompt: string): string {
  const lower = prompt.normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
  const deobfuscated = lower.replace(/(?<=[a-z0-9])[._\-*+·•]{1,2}(?=[a-z0-9])/g, "");
  const leet = lower.replace(/[013457@$!|]/g, (c) => LEET[c] ?? c);
  const despaced = lower.replace(/(?<=\b\w)\s(?=\w\b)/g, ""); // "n u d e" -> "nude"
  return `${lower} ${deobfuscated} ${leet} ${despaced}`;
}

const POLICY_TAIL = "See our Acceptable Use Policy (/legal/aup).";

export function moderatePrompt(prompt: string): ModerationResult {
  const text = normalize(prompt);

  const sexual = matchesAny(text, SEXUAL);
  const ncii = matchesAny(text, NCII);

  // Sexual context + any minor reference: the most severe category.
  if ((sexual || ncii) && matchesAny(text, MINORS)) {
    return {
      ok: false,
      category: "minors",
      message: `This prompt was blocked: content sexualizing minors is strictly prohibited and reported where required by law. ${POLICY_TAIL}`,
    };
  }
  if (ncii) {
    return {
      ok: false,
      category: "ncii",
      message: `This prompt was blocked: creating intimate imagery of a person without their consent is prohibited. ${POLICY_TAIL}`,
    };
  }
  if (sexual) {
    return {
      ok: false,
      category: "sexual",
      message: `This prompt was blocked: sexually explicit content isn't permitted on this platform. ${POLICY_TAIL}`,
    };
  }
  return { ok: true };
}
