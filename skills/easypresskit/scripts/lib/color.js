"use strict";

// The arithmetic of colors that the logos, the brand and the look share. Every
// color past parse() is "#rrggbb" in small letters.

// "#1a6b45" of a color a brand folder gives, as #rgb or #rrggbb, also
// without the #, or null.
function parse(value) {
  const digits = (/^\s*#?([0-9a-f]{3}|[0-9a-f]{6})\s*$/i.exec(String(value)) || [])[1];
  if (!digits) return null;
  return `#${(digits.length === 3 ? digits.replace(/./g, "$&$&") : digits).toLowerCase()}`;
}

const rgb = (color) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
const hex = (values) => `#${values.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;

// WCAG 2's relative luminance, 0 to 1, and the contrast of two colors, 1 to 21.
function luminance(color) {
  const [r, g, b] = rgb(color).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

// `share` of `b` laid over `a`, 0 to 1, in sRGB as CSS lays one over another.
const mix = (a, b, share) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * share));

// A contrast as a message says it, "4.4:1": cut and never rounded up, so that no
// pair is refused at the very number that is asked for.
const ratio = (value) => `${Math.floor(value * 10 + 1e-9) / 10}:1`;

// The least contrast of words that are not large.
const READS = 4.5;

module.exports = { parse, rgb, hex, luminance, contrast, mix, ratio, READS };
