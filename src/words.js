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

// Who it helps, as { helped, hurt }.
export function whoIsAffected(/** @type {{ helped: number, hurt: number }} */ { helped, hurt }) {
  if (helped) return `Better for ${plural(helped, "student")}, worse for ${hurt || "nobody"}`;
  return hurt ? `Worse for ${plural(hurt, "student")}` : "Nobody gets more overloaded days";
}
