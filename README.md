<img src=".github/assets/icon.svg" alt="" width="72" height="72">

# easypresskit

Make a press kit out of one text file, a few pictures and a logo: a folder to upload with a press page, a fact sheet, the press release as page and PDF, and one ZIP for writers. Or check a press page that is there.

```markdown
# Lanternfish One

A bicycle light that switches itself on at dusk and is charged by the wheel.

## Press contact

Marit de Wolde, founder, press@lanternfish.example, +31 30 123 45 67

## Facts

- Price: 89 euros
- Weight: 92 grams

## Pictures

![Lanternfish One on a handlebar at dusk](handlebar.jpg "Picture: Joost Hak")

## Logos

![Logo](logo.svg)
```

```bash
npx easypresskit@latest press.md --brand easybrandkit-lanternfish.example
```

![The top of a press page and a fact sheet side by side, made for Lanternfish, a bicycle light made up for this picture. The page has the name in large letters, one sentence, the press contact, a wide picture of the light, the facts in two columns and two smaller pictures with captions. The sheet is one A4 page with the same facts, a text and the contact.](.github/assets/kit.jpg)

A page and its fact sheet as the kit makes them, for a firm that does not exist. Its text file, its pictures and all the kit made of them are in [example](example/README.md).

The words stand on the page as you wrote them. easypresskit writes none and adds none, and it guesses nothing: what writers look for and you did not give stays off the page and is named in the answer.

## What you get

```
easypresskit-lanternfish-one/
  press/                              upload this folder as a whole
    index.html, press.css             the page, without a script and without anything from another address
    lanternfish-one-press-kit.zip     everything for a writer in one file
    lanternfish-one-fact-sheet.pdf    the facts and the contact on one page
    pictures/, logos/, film/, fonts/  pictures named after their captions, or numbered
                                      where these have no letters from a to z
  PRESSKIT.md                         what to look at, what is missing, what was taken out; keep it
  page.jpg, prints.jpg                the page and the PDFs, to look at first
  presskit.json                       the same for tools, and for the next run
```

With a release there are also its page and its PDF, and its text in the ZIP.

- **Eleven parts**: press contact, facts, pictures, logos, texts, people, quotes, film, coverage, terms and other languages. A part you do not write is not there. Headings may be in English, German, Turkish, French, Spanish, Portuguese, Italian, Dutch, Japanese or Arabic; the page's own words are there in the same ten, and other languages take theirs from `--labels`.
- **Clean files**: the place, the camera, its serial number and the hour are taken out of photos, hidden layers and remarks out of SVG logos, names and places out of films. The credit is written into each photo. What was taken out is said, without quoting it.
- **Facts held against your site**: with an [easybrandkit](https://github.com/MakersMCP/easybrandkit) folder whose pages were saved, the answer has beside each fact what the site has nearest to it. It judges none of them, and names the facts it found nothing near.
- **An embargo**: until the hour you give, there is no folder to upload, but one for people who agreed to wait, with the hour on every page and the day in the names of all files but `index.html` and `press.css`. A release, the sentence under the name, a text, the terms or a heading that speaks of an embargo is refused without one. After it, the same call makes the public one, with the last kit as `--before`. Until then a call that forgets the hour is refused where the kit given as `--before` still waits, or, without `--before`, where a kit of the same name in a folder beside the new one does. With `--before` such a kit is named in the answer, and so is one of nearly the same name, as "Lumen+" is of "Lumen". `--embargo lifted` makes the public one before the hour, where the embargo was lifted.
- **Changes**: give the folder of the last run as `--before`, under embargo or not. The files keep their names, also when the product gets a new one, and the answer says what is new, changed and gone, whether the colors, the fonts or the logo changed, and where an old price or a name that was taken out still stands.
- **Checked before you see it**: the finished page at three widths, its links, its contrast, both PDFs and the ZIP are read back, and a kit with a fault is not handed out.
- The same call on the same computer gives the same files.

## Check a press page

```bash
npx easypresskit@latest --check https://lanternfish.example/press
```

It says which files do not answer, which files are linked at an address nobody outside can open, which links hold a user name or a password, which photos say where they were taken, whether the page asks for a password and gives nothing else a writer looks for, which logos there are, and which of the things writers look for it did not find by its rules. Where the address leads on to another page, the first lines name both. The page's words are saved as `page.md`, without the user name and the password of an address that stands in them. It needs no browser and looks at no film. It ends with 1 where something is to be fixed, or where the page was read only in part.

It asks the site for the page you name, for the press page if that is a home page with a link to one, and for the first 64 KB of up to 60 files the page links to or shows, of a ZIP the last 64 KB too. Where the page has a field for a password it asks for up to 8 of its style sheets as well, as one of them may hide the field. It asks for six at once, for 90 seconds at most, and says how many files it did not get to, six of them by name. It calls itself easypresskit with its version and the address of this repository, and sends no cookie. It does not read robots.txt, as it reads one page a person asked for and follows no other link.

## Requirements

- Node.js 22 or newer.
- For a kit, Google Chrome 133 or newer, or a Chromium, Edge or Brave of the same age. It is looked for on your PATH and where macOS and Windows install it; `CHROME_PATH` names another one. A check needs none.
- No API key and no npm dependencies. Making a kit loads nothing from the network and sends nothing; a check loads the page you name, the press page a home page leads to, the first part of the files there and, of a page with a field for a password, its style sheets.

It is tested on Ubuntu 22.04, on Ubuntu 24.04 and on GitHub's ubuntu-latest runner, each with Google Chrome and with Node.js 22 and 24, on every push and before every release, and has run on Ubuntu 26.04 with Google Chrome 155. It is written for macOS and Windows as well: 0.1.0 made kits and read pages on macOS 15 and macOS 26 (arm64) and on Windows Server 2025, once each, on 2026-12-25. Chromium, Edge and Brave have not been tried.

## Use it with your agent

easypresskit ships as an [Agent Skill](https://agentskills.io). Install it once and your agent runs it by itself when you ask for a press kit:

```bash
npx skills add MakersMCP/easypresskit
```

That covers Claude Code, Codex, Cursor and the other agents the [`skills`](https://github.com/vercel-labs/skills) CLI supports. In Claude Code you can add it as a plugin instead:

```
/plugin marketplace add MakersMCP/easypresskit
/plugin install easypresskit@easypresskit
```

In Codex:

```bash
codex plugin marketplace add MakersMCP/easypresskit
codex plugin add easypresskit@easypresskit
```

In GitHub Copilot CLI:

```bash
copilot plugin marketplace add MakersMCP/easypresskit
copilot plugin install easypresskit@easypresskit
```

In Pi it is one package:

```bash
pi install npm:easypresskit
```

In DeepSeek Harness it is a plugin of a profile, here of `web`:

```bash
dsh plugin --profile web add easypresskit
```

Then ask as usual:

> Make a press kit for our launch, the photos are in this folder

> The price changed to 95 euros, and take Joost out of it

> Is our press page complete?

The agent asks for what it does not find, writes `press.md` and a file of parameters, and runs the kit with `--params-once`, so that no word of yours stands in a shell command.

## Use it from the command line

```
npx easypresskit@latest <press.md> [options]
npx easypresskit@latest --check <address or folder> [--out <dir>] [--json]
npx easypresskit@latest --params - | --params-once <file> | --params <file>

  --release <file>    the press release as a file of its own, or its text
  --embargo <when>    "2027-03-03 08:00 Europe/Istanbul": until then no folder
                      to upload is made, but one for people who agreed to
                      wait. "lifted" where it was lifted before that hour
  --brand <dir>       an easybrandkit folder: colors, logo, the site's pages
  --fonts <dir>       an easyfontkit folder: the font files. Not needed where
                      the site uses fonts every computer has
  --files <place>     where the files press.md names are, up to 60 times
                      (default: beside press.md)
  --page <address>    the web address the page will have
  --lang <tag>        the language of the words, like en, de or pt-BR
  --labels <words>    one of the page's own words, as "asOf: Stand: {date}"
  --paper <size>      a4 or letter (default: a4)
  --as-of <day>       the day of the facts, like 2027-02-01 (default: today)
  --before <dir>      the folder of the last run, under embargo or not: the
                      files keep their names, and what is new, changed and
                      gone is told; also for the first call after the hour
  --out <dir>         the folder to write (default: ./easypresskit-<name>)
  --page-zip          the folder to upload as one file, press-page.zip
  --check <place>     check a press page instead
  --json              print one JSON object instead of the answer
```

The same options go as one JSON object with `--params -` on stdin, `--params-once <file>`, which reads the file and removes it once the kit takes the parameters, or `--params <file>`, which keeps it:

```json
{"press": "press.md", "brand": "easybrandkit-lanternfish.example", "files": ["photos"], "page": "https://lanternfish.example/press"}
```

A run ends with 0 when all is done, with 2 when the call, the words or the files have to be put right, and with 1 for a failure or a check that found something to fix. All that has to change is told at once, each with its line, and then nothing is written.

## What other places take

A press kit's words and pictures go into other forms too. These are the limits their own pages named on 24 December 2026; look there before you count on one.

| place | letters | pictures in pixels |
| --- | --- | --- |
| [Product Hunt](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page) | name 40, tagline 60, description 500 | logo 240 x 240, gallery 1270 x 760 |
| [App Store](https://developer.apple.com/app-store/product-page/) | name 30, subtitle 30, promotional text 170 | up to 10 screenshots |
| [Google Play](https://support.google.com/googleplay/android-developer/answer/9866151) | name 30, short description 80, full description 4,000 | icon 512 x 512, feature graphic 1024 x 500 |
| [Chrome Web Store](https://developer.chrome.com/docs/webstore/images) | | icon 128 x 128, screenshots 1280 x 800 |
| [Shopify](https://shopify.dev/docs/apps/launch/app-requirements-checklist) | name 30, introduction 100, details 500 | icon 1200 x 1200, screenshots 1600 x 900 |

easypresskit does not make these; [easyscreenshotkit](https://github.com/MakersMCP/easyscreenshotkit) makes pictures for the stores.

## Limits

- It does not know whether your facts are true, whether you may use a picture or a font, or what the law asks. It says what the site has nearest, and leaves the rest to you.
- Days are found in the words only as whole days. "In March" and "next week" are not found, and neither is anything painted into a picture: a day, a name or an address in a screenshot stays there.
- HEIC photos are refused, as many browsers and writers cannot open them. The way to a JPEG is in the refusal; it was not tried on a phone.
- A film has to be MP4 or MOV of at most 200 MB that Chrome on your computer plays, which with HEVC not every one does. One written in pieces, as some recorders do, is refused; export it once more. The remark of the program that packed a film stays in it.
- The pictures, the logos and the film of a kit have 20 minutes together, and drawings 2 of them. A drawing that takes too long is named, and the run ends there: save it simpler, or give it as a PNG. One with dashes, a filter, a mask or more than 2,000 shapes stays an SVG on the page and goes into the PDFs as a PNG.
- A JPEG written in more than 99 passes is refused, as Chrome draws none.
- Words that somebody hides on purpose in the packed bytes of a picture can stay.
- A font goes onto the page as you give it. One from a shop can hold the buyer's name. Where the kit finds it, the answer says so; it does not look into every table of a font. In the PDFs a font has no such words.
- The mail address of the contact stands on the page as plain text, so that a writer can copy it, and gets spam.
- The facts are held against the saved pages of a brand folder. A site that is not online yet cannot be held against.
- The words have the brand's foreground color only where its contrast with the ground is 7:1 or more for a gray, and 10:1 or more for a color; else they are black or white.
- The page was looked at in Chrome alone, not in Safari or Firefox and not on a phone.
- The page's own words exist in ten languages. Nobody who speaks Arabic, Japanese, Korean or Russian natively has read what was written for them yet; of Korean and Russian that is only the words by which names and texts under embargo are found. A better word is welcome as an [issue](https://github.com/MakersMCP/easypresskit/issues).
- Words copied out of an Arabic PDF may come with letters changed about.
- The hour of an embargo is told by your computer's clock and what your Node knows of time zones. Nothing keeps a person from passing a file on.
- For an earlier kit under embargo it looks into the first 200 press kits in the folders beside the new one. Where there are more, the answer says so.
- It uploads nothing and sends nothing.

## See also

- [easybrandkit](https://github.com/MakersMCP/easybrandkit) saves a site's real logo files, colors, fonts and pages.
- [easyfontkit](https://github.com/MakersMCP/easyfontkit) saves the fonts a website really uses, with their licenses.
- [easyscreenshotkit](https://github.com/MakersMCP/easyscreenshotkit) takes the screenshots.
- [makersmcp](https://github.com/MakersMCP/makersmcp) brings the kits to your agent as one MCP server.

## License

MIT
