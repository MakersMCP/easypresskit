# The press kit of Lanternfish One, an example

There is no Lanternfish: the light, the firm, its people, its site and the two reports under Coverage are made up, and the pictures are drawings.

What was given:

- [press.md](press.md), the words, with [release.md](release.md), the press release
- four pictures and [logo.svg](logo.svg)
- [brand](brand), as [easybrandkit](https://github.com/MakersMCP/easybrandkit) saves a site: its colors, its logo and the words of three pages

The call, in this folder:

```bash
npx easypresskit@latest press.md --release release.md --brand brand --page https://lanternfish.example/press --as-of 2026-11-03 --out kit
```

What came out is in [kit](kit):

- [kit/press](kit/press), the folder to upload. GitHub shows its `index.html` as text: download the repository and open the file in a browser, or look at the picture below.
- [kit/PRESSKIT.md](kit/PRESSKIT.md), the answer. The site gives another price and another year than `press.md`, on purpose: both stand beside each other in its first lines.

![The whole press page, and a column of it as a phone shows it](kit/page.jpg)

![The fact sheet and the press release, as they are printed](kit/prints.jpg)
