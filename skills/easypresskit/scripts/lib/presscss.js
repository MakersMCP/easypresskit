"use strict";

// The CSS of the press page and of the release's page: one look for every kit, whose colors
// and fonts are the brand's. No cards, no icons, no shadows, no round corners, no gradients.
// Three arrangements share it (arrange.js).
//
// Everything runs from a line's start to its end and never from left to right, so a page in
// Arabic mirrors by itself. The page allows no style of an element's own, so whatever hangs on
// one picture, as its shape, is a class here.
//
// 1rem is 17 px on the page. In a @media rule it is the browser's own 16.

const { arrange, isFlat, logoFor, shapeOf } = require("./arrange");
const { contrast } = require("./color");
const { facesCss, stackOf, withSigns } = require("./fonts");
const { plain } = require("./inline");
const { clusters } = require("./text");

// The languages whose letters stand higher or closer than Latin ones, so that lines need more
// room and no letter comes nearer to the next.
const TALL = new Set(["ar", "fa", "ur", "he", "ja", "zh", "ko"]);
const baseOf = (lang) => lang.split("-")[0].toLowerCase();
const isTall = (lang) => TALL.has(baseOf(lang));
const isJapanese = (lang) => baseOf(lang) === "ja";
const lineHeight = (lang) => ({ ar: 1.8, fa: 1.8, ur: 1.9, ja: 1.75, zh: 1.75 })[baseOf(lang)] || 1.58;

const REM = 17;
// The widest a page's words and pictures ever stand, in pixels.
const WIDEST = 84 * REM;

const once = (list) => [...new Set(list)];
const hundredth = (value) => Math.round(value * 100);

// ─── what every page has ──────────────────────────────────────────────────

// The families of `font`, a head or a body, on this page.
const familiesOf = (font, { lang, whole, shownSigns }) => withSigns(stackOf(font, lang, { whole }), shownSigns);

// A word wider than its place is broken there, and "anywhere" tells a grid so too: by
// "break-word" a column would grow with it and leave the page.
const plainCss = (k) => {
  const { theme, fonts, lang } = k;
  const [head, body] = [familiesOf(fonts.head, k), familiesOf(fonts.body, k)];
  const tall = isTall(lang);
  return `
:root{--ground:${theme.ground};--ink:${theme.ink};--soft:${theme.soft};--line:${theme.line};--mark:${theme.mark};
  color-scheme:${theme.dark ? "dark" : "light"}}
*{box-sizing:border-box}
html{font:400 1.0625rem/${lineHeight(lang)} ${body};
  color:var(--ink);background:var(--ground);-webkit-text-size-adjust:100%}
body{margin:0;overflow-wrap:anywhere${isJapanese(lang) ? ";word-break:auto-phrase;line-break:strict" : ""}}
h1,h2,h3,.said{font-family:${head};
  font-weight:${fonts.head ? fonts.head.weight : 600};line-height:${tall ? 1.4 : 1.16};margin:0;text-wrap:balance}
h4{font:inherit;font-weight:700;margin:1.5em 0 .35em}
p{margin:0 0 .85em;max-width:38em}
ul,ol{max-width:38em;margin:0 0 .85em;padding-inline-start:1.2em}
li{margin:.2em 0}
@media (min-width:48rem){p,td,figcaption{text-wrap:pretty}}
a{color:inherit;text-decoration-line:underline;text-decoration-thickness:1px;text-underline-offset:.22em}
a:hover{text-decoration-thickness:2px}
a:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
img,video{display:block;max-width:100%;height:auto}
figure{margin:0;min-width:0}
.soft,figcaption,.files{color:var(--soft)}
figcaption{padding-top:.55rem;font-size:.94rem;line-height:${tall ? 1.65 : 1.5};max-width:44em}
.files{list-style:none;margin:.15rem 0 0;padding:0;font-size:.94rem;display:flex;flex-wrap:wrap;align-items:baseline;
  gap:.1rem 1.1rem;max-width:none}
.files a{color:var(--ink)}
bdi{unicode-bidi:isolate}
.nb{white-space:nowrap}
.stamp .nb{white-space:normal;display:inline-block}
.flush{margin:0}
.tight{margin-bottom:.4rem}
.below{margin-bottom:1.2rem}
.above{margin-top:.9rem}
.paper{display:none}
.embargo{margin:0;padding:.8rem clamp(1.15rem,4vw,3.4rem);max-width:none;font-weight:700;background:var(--ink);color:var(--ground)}
.lost img{border:1px solid var(--line)}
.name{font-family:${head};font-weight:${fonts.head ? fonts.head.weight : 600}}
.h-small{font-size:1.02rem;margin:0 0 .5rem}
.h-word{font-size:clamp(1.7rem,3.4vw,2.6rem);line-height:${tall ? 1.4 : 1.16};margin:0}
.h-maker{font-size:1.35rem;line-height:${tall ? 1.4 : 1.2};margin:0}
.h-person{font-size:1.08rem;margin-bottom:.25rem}
.h-text{font-size:1.12rem;margin:0 0 .3rem}
nav a{text-decoration-line:none}
nav a:hover{text-decoration-line:underline}
nav ul{list-style:none;margin:0;padding:0;max-width:none}
nav li{margin:0}
.reach{border-top:3px solid var(--mark);padding-top:.9rem}
.contact p{margin:0 0 .15rem}
.contact .name{font-size:1.12rem}
.contact+.contact,.contact+.more{margin-top:1.1rem}
.more p:last-child{margin-bottom:0}
.zip{margin:1.1rem 0 0}
.zip:first-child{margin-top:0}
.zip a{font-weight:600}
.inside{margin:.1rem 0 0;font-size:.94rem;line-height:1.5}
.stamp{font-size:.94rem;margin:1.1rem 0 0}`;
};

// ─── the parts ────────────────────────────────────────────────────────────

// How wide a word is about, in em: capitals are wider, and an m, a w and their like in other
// writings, as every letter of Chinese and Japanese, are about as wide as they are high. One of more than MOST_LETTERS, as an
// address, is broken wherever its line ends, and a writing without spaces is never one word.
const MOST_LETTERS = 24;
const BETWEEN_WORDS = /[\s\p{Pd}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/u;
const WIDE = /^[mwæœωжмшщыюф@%]/iu;
const SQUARE = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\uff01-\uff5e]/u;
const widthOfLetter = (letter) =>
  (SQUARE.test(letter) ? 1 : WIDE.test(letter) ? 0.9 : 0.58) + (/^\p{Lu}/u.test(letter) ? (WIDE.test(letter) ? 0.1 : 0.2) : 0);
const widthOf = (word) => clusters(word).reduce((width, letter) => width + widthOfLetter(letter), 0);
const widest = (texts, most = Infinity) =>
  Math.max(0, ...texts.flatMap((text) => text.split(BETWEEN_WORDS)).map((word) => widthOf(clusters(word).slice(0, most).join(""))));

// The least width, in em, at which a label and its value stand side by side with no word broken.
const labelWidth = (facts) => widest(facts.map(({ label }) => label)) + 1.1;
const rowWidth = (facts) => labelWidth(facts) + widest(facts.map(({ value }) => plain(value)), MOST_LETTERS);

// Facts are a table, for a program that reads the page aloud too. It has two columns where both
// have room for the longest words of a label and of a value, else one, and where even that is too
// narrow a label stands above its value, where a label wider than a phone may break. Asked of
// the part itself, as its width hangs on the arrangement. Where the longest word of a label
// is wider than the share that labels have, all have its width, so that two tables that stand
// one above the other begin their values at one line.
const SHARE = 38;
const TWO = 30;
const PRINTED = 51; // the width of the type on A4, in rem of the paper
const isTwoWide = (facts, wide) => 2 * rowWidth(facts) + 3 <= wide;
const factsCss = (k) => {
  const { theme, fonts, lang, press: { facts } } = k;
  return `
.facts{container-type:inline-size}
.tables{display:grid;grid-template-columns:minmax(0,1fr);gap:0 clamp(1.6rem,3.4vw,3rem);align-items:start}
.few{max-width:${Math.max(40, rowWidth(facts)).toFixed(1)}em}
@container (min-width:${Math.max(TWO, 2 * rowWidth(facts) + 3).toFixed(1)}rem){
.tables:not(.few){grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
}
table{border-collapse:collapse;width:100%;font-variant-numeric:lining-nums}
th,td{text-align:start;vertical-align:baseline;padding:.52rem 0;border-top:1px solid var(--line);overflow-wrap:anywhere;hyphens:auto}
th{font-weight:400;color:var(--soft);width:${SHARE}%;padding-inline-end:1.1rem;overflow-wrap:break-word}
.few th{width:30%}
@container (max-width:${((labelWidth(facts) * 100) / SHARE).toFixed(1)}rem){
.tables:not(.few) th{width:${labelWidth(facts).toFixed(1)}em}
}
@container (max-width:${rowWidth(facts).toFixed(1)}rem){
.tables tr{display:block;border-top:1px solid var(--line);padding:.5rem 0}
.facts .tables th,.facts .tables td{display:block;width:auto;border:0;padding:0;overflow-wrap:anywhere}
}
.take{margin:0 0 1.6rem}
.take .all{user-select:all;-webkit-user-select:all}
.take .all>:last-child{margin-bottom:0}
.n{color:var(--soft);font-size:.94rem;margin-bottom:.2rem}
blockquote{margin:1.4em 0;padding:0}
blockquote p{font-family:${familiesOf(fonts.head, k)};font-size:1.22rem;line-height:${isTall(lang) ? 1.65 : 1.42};margin:0 0 .3em}
blockquote .by{font:inherit;font-size:.97rem}
#quotes blockquote:first-of-type{margin-top:0}
.people{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr));gap:1.8rem 2.4rem}
.person{display:grid;grid-template-columns:minmax(0,1fr);gap:.9rem 1.2rem}
.person.face{grid-template-columns:7.5rem minmax(0,1fr)}
.person p:last-child{margin-bottom:0}
.film video{width:100%;background:#000}
.cover li{margin:.45em 0}
.terms{margin-top:1.8rem}
.terms p:last-child{margin-bottom:0}
.wrap section#terms h2{font-size:1.02rem;margin-bottom:.4rem}
.plates{container-type:inline-size}
.swatches{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:1.6rem}
.swatches figure{grid-column:span 3}
.swatches figure:last-child:nth-child(odd){grid-column:span 6}
.swatch{display:grid;place-items:center;padding:2.4rem 1.6rem;border:1px solid var(--line);min-height:9.5rem;background:${theme.light}}
.swatch.d{background:${theme.deep}}
.swatch img{max-height:4.4rem;max-width:min(17rem,100%);width:auto}`;
};

// The plates of the logos fill their part to its end: three in a row, and what is left over
// two by two, or one with the width of both. Where a row of three would draw a logo that is
// wide enough for more under 11rem wide, there are two in a row; asked of the part itself, as
// its width hangs on the arrangement. A plate has 3.3rem beside its logo, and 1.6rem lie
// between two.
const LOGO = { most: 11, high: 4.4, beside: 3.3, between: 1.6 };
function logosCss({ logos }) {
  const grounds = logos.map(({ ground }, at) => (ground ? `\n.swatch.s${at}{background:${ground}}` : "")).join("");
  if (logos.length < 3 || logos.length === 4) return grounds;
  const widest = Math.max(...logos.map(shapeOf)) * LOGO.high;
  const room = 3 * (Math.min(widest, LOGO.most) + LOGO.beside) + 2 * LOGO.between;
  const pairs = (3 - (logos.length % 3)) % 3; // how many rows of two the last ones make
  const threes = logos.length - 2 * pairs;
  const span = (which, columns) => {
    const each = `.swatches figure:nth-child(${which})`;
    return `${each},${each}:last-child{grid-column:span ${columns}}`;
  };
  return `${grounds}
@container (min-width:${Math.max(26, room).toFixed(1)}rem){${span("n", 2)}${pairs ? span(`n+${threes + 1}`, 3) : ""}}`;
}

// The rows of the pictures: each as wide as its shape asks beside the others, so that all of a
// row are of one height, and none ever wider than its own pixels.
function picturesCss({ rows, hero }, { pictures, portraits }) {
  const shapes = once(pictures.map((one) => hundredth(shapeOf(one)))).map((shape) => `.r${shape}{flex:${shape / 100} 1 0}`);
  const own = once([...pictures, ...portraits].map(({ w }) => w)).filter((w) => w < WIDEST);
  const bounds = rows.map((row, at) => {
    const [wide, gaps] = [Math.round(row.sum * row.height), ((row.pictures.length - 1) * 1.6).toFixed(1)];
    const most = [...(row.capped ? [`${(row.sum * 33).toFixed(1)}rem`] : []), ...(wide < WIDEST ? [`calc(${wide}px + ${gaps}rem)`] : [])];
    return most.length ? `.row${at}{max-width:${most.length > 1 ? `min(${most.join(",")})` : most[0]}}` : "";
  });
  const ownCss = own.map((w) => `.w${w} img{max-width:min(100%,${w}px)}`);
  const firstCss = hero ? `\n.first{max-width:${(shapeOf(pictures[0]) * 42).toFixed(1)}rem}` : "";
  return `
.row{display:flex;gap:1.6rem;align-items:flex-start;margin-bottom:1.9rem}
.row:last-child{margin-bottom:0}
.row img{width:100%}
${[...shapes, ...bounds.filter(Boolean), ...ownCss].join("\n")}${firstCss}`;
}

// The logo of the head stands with its drawing at the edge of the words, as the empty border
// inside its file would else move it in. So does one with a ground of its own, where nobody can
// tell that from the page's.
function logoMove(logo, { rtl, ground }) {
  if (!logo || Math.max(logo.left, logo.right) <= 0.004) return "";
  if (logo.ground && contrast(logo.ground, ground) > 1.01) return "";
  return `transform:translateX(${(rtl ? logo.right * 100 : -logo.left * 100).toFixed(2)}%)`;
}
function logoCss({ rtl, theme }, header) {
  const move = logoMove(header, { rtl, ground: theme.ground });
  return move ? `\n.logo:not(.paper) img{${move}}` : "";
}

// ─── narrower screens ─────────────────────────────────────────────────────

const NARROWER = `
@media (max-width:64rem){.people{grid-template-columns:repeat(auto-fill,minmax(min(100%,16rem),1fr))}}
@media (max-width:52rem){
.tables th{width:40%;padding-inline-end:.9rem}
}
@media screen and (min-width:36.01rem) and (max-width:58rem){
.pairs.tallest{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1.8rem 1.4rem}
.pairs.tallest .row{display:contents}
.pairs.tallest figure{flex:none}
}
@media (max-width:36rem){
.row{flex-wrap:wrap;margin-bottom:1.5rem;gap:1.5rem .9rem;max-width:none!important}
.row figure{flex:1 1 100%}
.row .up{flex:0 1 calc(50% - .45rem)}
.pairs{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:1.4rem .9rem;align-items:start}
.pairs .row{margin-bottom:0;display:contents}
.pairs.odd .row:first-child figure:first-child{grid-column:span 2}
.contact a,nav a,.files a,.zip a{display:inline-block;padding:.32rem 0}
.person.face{grid-template-columns:5.6rem minmax(0,1fr)}
.swatches figure:nth-child(n){grid-column:span 6}
}`;

// ─── the three arrangements ───────────────────────────────────────────────

const RELEASE = "letter-spacing:-.015em;margin:.1em 0 .4em;max-width:18em";
const ARRANGEMENTS = {
  // The name large beside the contact, the first picture below over the whole width.
  band: `
.wrap{max-width:82rem;margin:0 auto;padding:0 clamp(1.15rem,4vw,3.4rem)}
header.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.8rem 2rem;padding-block:1.5rem}
.logo img{height:2.1rem;width:auto;max-width:16rem;object-fit:contain;object-position:left}
[dir=rtl] .logo img{object-position:right}
nav ul{display:flex;flex-wrap:wrap;gap:.2rem 1.4rem;font-size:.97rem}
.hero{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,4fr);gap:2rem clamp(2rem,6vw,6rem);align-items:start;
  padding-block:clamp(1.4rem,4vw,3.2rem) clamp(1.8rem,4vw,3rem)}
h1{font-size:clamp(2.3rem,5.6vw,4.4rem);letter-spacing:-.025em;margin:-.12em 0 .35em;line-height:1.08}
.lead{font-size:clamp(1.18rem,1.9vw,1.5rem);line-height:1.42;max-width:27em;margin-bottom:.8em}
.said{font-size:clamp(1.75rem,3.45vw,2.85rem);line-height:1.17;letter-spacing:-.02em;margin:-.1em 0 .5em;max-width:19em}
.wide{margin-bottom:clamp(2.6rem,6vw,5rem)}
.wide img{width:100%}
main>section{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,9fr);gap:1rem 2rem;margin-bottom:clamp(2.8rem,6vw,5.2rem)}
h2{font-size:1.35rem}
.release h3{font-size:clamp(1.5rem,2.6vw,2.1rem);${RELEASE}}
@media (max-width:52rem){
.hero,main>section{grid-template-columns:minmax(0,1fr)}
.wide{margin-inline:calc(-1*clamp(1.15rem,4vw,3.4rem))}
.wide figcaption,.wide .files{padding-inline:clamp(1.15rem,4vw,3.4rem)}
}`,
  // A column that stays in sight with the logo, the contact and the parts, all else beside it.
  side: `
.wrap{max-width:78rem;margin:0 auto;padding:0 clamp(1.15rem,4vw,3rem);display:grid;grid-template-columns:16.5rem minmax(0,1fr);
  grid-template-rows:auto 1fr auto;gap:0 clamp(2.4rem,6vw,5.5rem);align-items:start}
.wrap main{display:contents}
header.top{grid-column:1;grid-row:1;padding-block:2.6rem 1.9rem}
aside{grid-column:1;grid-row:2/span 2;position:sticky;top:2.2rem;display:grid;gap:1.9rem;padding-bottom:2rem}
.rest{grid-column:2;grid-row:3;padding-bottom:4rem;min-width:0}
.logo img{max-width:13.5rem;max-height:6rem;width:auto;height:auto}
.logo.flat img{width:13.5rem}
.logo+.h-word{margin-top:1.1rem}
.side-name{font-size:1.7rem}
.tongues{margin-bottom:1.1rem;font-size:.97rem}
nav ul{display:grid;gap:.18rem}
.tongues ul{display:flex;flex-wrap:wrap;gap:0 1.2rem}
.said{grid-column:2;grid-row:1/span 2;font-size:clamp(1.75rem,3.5vw,2.75rem);line-height:1.2;margin:2.9rem 0 .8em;max-width:none;
  font-weight:500}
h2{font-size:1.75rem;margin-bottom:1rem}
.rest>section{margin-bottom:clamp(2.6rem,5vw,4.4rem)}
.rest>section:last-child{margin-bottom:0}
.first{margin:0 0 clamp(2.4rem,5vw,3.6rem)}
.first img{width:100%}
.release h3{font-size:clamp(1.6rem,3vw,2.2rem);${RELEASE}}
@media (max-width:58rem){
.wrap,.wrap main{display:block}
header.top{padding-block:1.5rem 0}
.said{margin:1.6rem 0 1.1em}
aside{position:static;gap:1.1rem;padding-bottom:1.8rem}
nav ul{display:flex;flex-wrap:wrap;gap:0 1.2rem}
}
@media (max-width:36rem){h2{font-size:1.5rem}}`,
  // Facts beside the texts, then a wall of pictures.
  screens: `
.wrap{max-width:84rem;margin:0 auto;padding:0 clamp(1.15rem,4vw,3rem)}
header.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:1rem 2.4rem;padding-block:1.7rem}
.logo img{max-width:clamp(13rem,24vw,20rem);max-height:5rem;width:auto;height:auto}
.logo.flat img{width:clamp(13rem,24vw,20rem)}
nav ul{display:flex;flex-wrap:wrap;gap:.2rem 1.5rem}
.open{margin-top:clamp(.6rem,2.4vw,1.8rem)}
.open .h-word{margin-bottom:.5rem}
.lead{font-size:clamp(1.35rem,2.7vw,2.1rem);line-height:1.36;max-width:24em;margin:0;text-wrap:balance;font-weight:500}
.two{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:2.6rem clamp(2rem,6vw,5.5rem);
  margin-bottom:clamp(2.6rem,6vw,5rem);align-items:start}
.open{grid-template-columns:minmax(0,7fr) minmax(0,4fr)}
.key{margin-bottom:clamp(2.6rem,6vw,5rem)}
.key img{width:100%}
h2{font-size:1.45rem;margin:0 0 .9rem}
main>section{margin-bottom:clamp(2.6rem,6vw,5rem)}
.two .tables:not(.few){grid-template-columns:minmax(0,1fr)}
.two .take h2{margin-bottom:.5rem}
.two .take+.take{margin-top:2.1rem}
.two .take ul{list-style:none;padding:0}
.two .take li{padding:.42rem 0;margin:0;border-top:1px solid var(--line)}
.row{gap:1.1rem}
.wrap .end{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr));gap:2.4rem 3rem}
.wrap .end .people{grid-template-columns:minmax(0,1fr);gap:1.2rem}
.release h3{font-size:clamp(1.5rem,2.6vw,2.1rem);${RELEASE}}
@media (max-width:52rem){.two,.open{grid-template-columns:minmax(0,1fr)}}`,
};

// ─── the release's own page ───────────────────────────────────────────────

const letterCss = ({ lang, fonts }) => `
.letter{max-width:44rem;margin:0 auto;padding:clamp(1.6rem,5vw,4rem) clamp(1.15rem,4vw,2rem)}
.letter h1{font-size:clamp(1.8rem,5vw,2.7rem);letter-spacing:-.015em;line-height:${isTall(lang) ? 1.4 : 1.16};margin:.2em 0 .5em;
  font-weight:${fonts.head ? fonts.head.weight : 600}}
.letter .logo img{height:2.1rem;width:auto;max-width:100%;margin-bottom:2.4rem}
.letter .sub{font-size:1.18rem;line-height:1.45;font-weight:600}
.letter .end{margin-top:2.6rem;padding-top:1.2rem;border-top:1px solid var(--line)}`;

// ─── on paper ─────────────────────────────────────────────────────────────

// For whoever prints the page. What is a link to a file is of no use there, and the release has
// a PDF of its own.
const paperCss = ({ theme, paper, press: { facts } }) => `
@media print{
@page{size:${paper === "letter" ? "letter" : "A4"};margin:16mm 15mm}
:root{--ground:#fff;--ink:${theme.paper.ink};--soft:${theme.paper.soft};--line:${theme.paper.line};--mark:${theme.paper.mark};
  color-scheme:light}
html{font-size:10pt;line-height:1.45}
nav,.zip,.inside,.files,.film,#film,#logos,.screen,.release>:not(h3,.paper){display:none!important}
.paper{display:block}
.embargo{padding:0 0 3mm;background:none;color:var(--ink)}
main,.wrap,.rest,.hero,.two,main>section,.rest>section{display:block!important;padding:0!important;max-width:none!important}
header.top{position:static!important;padding:0 0 6mm!important}
main>section,.rest>section,.hero,.two>*{margin:0 0 7mm!important}
aside{position:static!important;margin:0 0 6mm!important;padding:0!important}
.facts{container-type:normal}
figure,tr,.facts,.take,blockquote,.person,.row,.release{break-inside:avoid}
.release h3{font-size:12pt!important;margin:0 0 1mm!important}
h2,h3,h4,.below,.n{break-after:avoid}
.below{margin-bottom:2mm!important}
.wrap .end{display:block!important}
.end>div+div,.terms{margin-top:7mm!important}
.logo img{transform:none!important}
.lost img{border:0}
.lostp img{border:.25mm solid var(--line)}
.reach{border-top-width:.7mm;padding-top:2.5mm!important;margin-top:5mm!important}
.tables:not(.few){grid-template-columns:${isTwoWide(facts, PRINTED) ? "minmax(0,1fr) minmax(0,1fr)" : "minmax(0,1fr)"}!important}
.people{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important}
.wide{margin:0 0 7mm!important}
.wide figcaption{padding-inline:0!important}
.wide img,.key img,.first img{width:auto!important;max-height:85mm}
.row,.pairs .row{display:flex!important;gap:5mm;margin-bottom:5mm}
.row figure{flex-basis:0!important}
.row img{max-height:62mm;width:auto}
.row figcaption{font-size:8.5pt}
h1:not(.flush),.said{font-size:24pt!important;margin:0 0 5mm!important}
h2{font-size:13pt!important;margin:0 0 2mm!important}
.lead{font-size:13pt!important}
}`;

// press.css of the page `k` (contract 7). `k.whole` and `k.shownSigns` are for page.jpg alone (packkit.js).
function cssOf(k) {
  const arranged = arrange(k.pictures);
  const parts = [
    plainCss(k), factsCss(k), logosCss(k), picturesCss(arranged, k), logoCss(k, logoFor(k.logos, k.theme.ground)), NARROWER,
    ARRANGEMENTS[arranged.layout], isTall(k.lang) ? "\nh1,.said,.release h3{letter-spacing:0;line-height:1.4}" : "",
    letterCss(k), paperCss(k),
  ];
  const signs = k.shownSigns ? `\n${k.shownSigns.css}` : "";
  return `${facesCss(k.fonts, "fonts/")}${signs}${parts.join("")}\n`.trimStart();
}

module.exports = { cssOf, rowWidth, logoMove, baseOf, isTall, isJapanese, isFlat, widthOfLetter };
