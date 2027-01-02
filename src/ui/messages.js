// Short messages at the bottom of the page, and copying text.

import { $, h } from "./dom.js";

/** @type {ReturnType<typeof setTimeout> | undefined} */
let timer;
export function tell(/** @type {string} */ message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(timer);
  timer = setTimeout(() => toast.classList.remove("show"), 5000);
}

// Shows a message for as long as something takes. Most things are done before anybody could read it.
/**
 * @template Result
 * @param {string} message
 * @param {Promise<Result>} work
 * @returns {Promise<Result>}
 */
export async function tellWhile(message, work) {
  const show = setTimeout(() => tell(message), 150);
  try {
    return await work;
  } finally {
    clearTimeout(show);
    if ($("#toast").textContent === message) $("#toast").classList.remove("show");
  }
}

export async function copyText(/** @type {string} */ text) {
  try {
    await navigator.clipboard.writeText(text);
    tell("Copied. Paste it into a message.");
  } catch {
    // some browsers and embedded pages only allow the older way
    const before = document.activeElement;
    const box = /** @type {HTMLTextAreaElement} */ (h("textarea", { value: text }));
    document.body.append(box);
    box.select();
    const worked = document.execCommand("copy");
    box.remove();
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    tell(worked ? "Copied. Paste it into a message." : "This browser blocked copying.");
  }
}
