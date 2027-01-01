// Wording that many places share.

import { describeCount } from "./links.js";

export function plural(/** @type {number} */ count, /** @type {string} */ word) {
  const ending = count === 1 ? "" : /(s|x|ch|sh)$/.test(word) ? "es" : "s";
  return `${count} ${word}${ending}`;
}

// "12 fewer overloaded days", "3 more overloaded days" or "no change"
export function describeChange(/** @type {number} */ change) {
  if (change === 0) return "no change";
  return `${Math.abs(change)} ${change < 0 ? "fewer" : "more"} overloaded day${Math.abs(change) === 1 ? "" : "s"}`;
}

// What a move does, as { change, above, eased }. A day with three tests can get lighter
// before it is clear, so that counts as something too.
export function describeEffect(
  /** @type {{ change: number, above: number, eased: number }} */ { change, above, eased },
) {
  return change === 0 && above < 0 ? `a lighter day for ${plural(eased, "student")}` : describeChange(change);
}

// Who it helps, as { helped, hurt, shifted }.
export function whoIsAffected(
  /** @type {{ helped: number, hurt: number, shifted: number }} */ { helped, hurt, shifted },
) {
  const moved = shifted ? `. For ${plural(shifted, "student")}, the overloaded day only moves` : "";
  if (helped) return `Better for ${plural(helped, "student")}, worse for ${hurt || "nobody"}${moved}`;
  return `${hurt ? `Worse for ${plural(hurt, "student")}` : "Nobody gets more overloaded days"}${moved}`;
}

// What a question to a teacher must say about the change, good and bad. The message and the page that
// its link opens both use this, so neither can leave something out.
export function askEffect(
  /** @type {Pick<import("./types.js").Ask, "helped" | "hurt" | "shifted" | "together">} */ ask,
) {
  const { helped, hurt, shifted = 0, together } = ask;
  return [
    helped || hurt
      ? `Fewer overloaded days for ${describeCount(helped)}, and more for ${describeCount(hurt)}.`
      : "Students have too much on the old date. This makes that day lighter, without adding overloaded days.",
    shifted > 0 && `For ${describeCount(shifted)}, the overloaded day only moves to another date.`,
    together && "This counts on other tests moving too.",
  ].filter((text) => text !== false);
}

export const capital = (/** @type {string} */ text) => text.charAt(0).toUpperCase() + text.slice(1);

// Why students are against a change: "it would overload 9 of the students who wrote, and 7 have a
// game, show or trip then".
export function whyAgainst(/** @type {{ harms: number, busy: number }} */ { harms, busy }) {
  const reasons = [
    harms > 0 && `it would overload ${harms} of the students who wrote`,
    busy > 0 && `${plural(busy, "student")} ${busy === 1 ? "has" : "have"} a game, show or trip then`,
  ];
  return reasons.filter(Boolean).join(", and ");
}
