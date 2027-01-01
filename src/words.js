// Wording that many places share.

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
