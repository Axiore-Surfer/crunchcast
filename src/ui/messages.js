// Short messages at the bottom of the page, and copying text.

import { h } from "./dom.js";

let timer;
export function tell(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(timer);
  timer = setTimeout(() => toast.classList.remove("show"), 5000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    tell("Copied. Paste it into a message.");
  } catch { // some browsers and embedded pages only allow the older way
    const box = h("textarea", { value: text });
    document.body.append(box);
    box.select();
    const worked = document.execCommand("copy");
    box.remove();
    tell(worked ? "Copied. Paste it into a message." : "This browser blocked copying.");
  }
}
