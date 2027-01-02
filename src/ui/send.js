// The buttons that send a student's message. With a form, one press opens it with the message filled in.
// Without one, the message is copied or shared.

import { fillForm } from "../form.js";
import { h } from "./dom.js";

/**
 * @param {{ form: string, text: () => string, name: string, isOff: boolean, copy: (text: string) => void }} message
 */
export function sendRow({ form, text, name, isOff, copy }) {
  const send = () => window.open(fillForm(form, text()), "_blank", "noopener");
  return h(
    "div",
    { class: "actions" },
    form && h("button", { class: "main", id: `send-${name}`, disabled: isOff, onclick: send }, "Send"),
    h(
      "button",
      { class: form ? "" : "main", id: `copy-${name}`, disabled: isOff, onclick: () => copy(text()) },
      "Copy message",
    ),
    !form &&
      navigator.share &&
      h(
        "button",
        { id: `share-${name}`, disabled: isOff, onclick: () => navigator.share({ text: text() }).catch(() => {}) },
        "Share",
      ),
  );
}

export const howToSendTo = (/** @type {string} */ form) =>
  form
    ? "Send opens your school's form with your message filled in, so just press Submit there. The form may note your email address if your school set it to."
    : "Send this to whoever shared the calendar.";
