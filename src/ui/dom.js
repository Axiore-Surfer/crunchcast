// Small helpers for building the page.

// h("button", { class: "main", onclick: save }, "Save") makes that element.
// Text is always added as text, never as HTML, so imported files can't inject code.
export function h(tag, options = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(options)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith("on")) element.addEventListener(name.slice(2), value);
    else if (name === "value") element.value = value;
    else element.setAttribute(name, value === true ? "" : value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

export function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// "12 fewer crunch days", "3 more crunch days" or "no change"
export function describeChange(change) {
  if (change === 0) return "no change";
  return `${Math.abs(change)} ${change < 0 ? "fewer" : "more"} crunch day${Math.abs(change) === 1 ? "" : "s"}`;
}

export function pointDots(points) {
  return h("span", { class: "dots", "aria-hidden": "true" }, "●".repeat(Math.min(points, 6)));
}
