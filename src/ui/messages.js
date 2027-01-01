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

export async function copyText(/** @type {string} */ text) {
  try {
    await navigator.clipboard.writeText(text);
    tell("Copied. Paste it into a message.");
  } catch {
    // some browsers and embedded pages only allow the older way
    const box = /** @type {HTMLTextAreaElement} */ (h("textarea", { value: text }));
    document.body.append(box);
    box.select();
    const worked = document.execCommand("copy");
    box.remove();
    tell(worked ? "Copied. Paste it into a message." : "This browser blocked copying.");
  }
}
