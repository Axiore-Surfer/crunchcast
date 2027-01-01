// Draws a link as a QR code, so a teacher can scan it from the screen.
// The hard part, turning text into squares, is done by a library in /vendor.

import qrcode from "../../vendor/qrcode.js";

const SQUARE = 4; // pixels for each square, before the page scales it
const MARGIN = 4; // squares of white around it, which scanners need

export function drawQr(/** @type {string} */ text, /** @type {string} */ label) {
  const code = qrcode(0, "L"); // 0 picks the smallest size that fits
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  const canvas = document.createElement("canvas");
  canvas.className = "qr";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  canvas.width = (count + 2 * MARGIN) * SQUARE;
  canvas.height = canvas.width;
  const pen = canvas.getContext("2d");
  if (!pen) return canvas;
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = "black";
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      if (code.isDark(row, column)) pen.fillRect((column + MARGIN) * SQUARE, (row + MARGIN) * SQUARE, SQUARE, SQUARE);
    }
  }
  return canvas;
}
