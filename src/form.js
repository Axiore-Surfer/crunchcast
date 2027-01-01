// One form for everybody's messages. The planner makes a Google or Microsoft form with one question
// and pastes its pre-filled link here. Students and teachers then press "Send", and every
// message lands in one list that can be pasted back in one go. CrunchCast still has no server.

export const PLACEHOLDER = "REQUEST"; // what the planner types as the answer while making the link
const HOSTS = ["docs.google.com", "forms.office.com", "forms.cloud.microsoft"];
const MOST_LETTERS = 400;

// A link can hold anything, so only real form sites are opened from it.
export function isFormLink(/** @type {unknown} */ text) {
  if (typeof text !== "string" || text.length > MOST_LETTERS) return false;
  try {
    const { protocol, hostname, pathname, search } = new URL(text);
    const isForm = HOSTS.includes(hostname) && (hostname !== "docs.google.com" || pathname.startsWith("/forms/"));
    return protocol === "https:" && isForm && search.includes(PLACEHOLDER);
  } catch {
    return false;
  }
}

// Why a typed link can't be used, in words, or "" if it can.
export function formProblem(/** @type {string} */ text) {
  if (isFormLink(text)) return "";
  if (HOSTS.some((host) => text.startsWith(`https://${host}/`)))
    return `This link doesn't fill in the answer. Use "Get pre-filled link", and type ${PLACEHOLDER} as the answer.`;
  return "This isn't a link to a Google or Microsoft form.";
}

// The form with this message already filled in.
export function fillForm(/** @type {string} */ link, /** @type {string} */ message) {
  const at = link.lastIndexOf(PLACEHOLDER);
  return link.slice(0, at) + encodeURIComponent(message) + link.slice(at + PLACEHOLDER.length);
}
