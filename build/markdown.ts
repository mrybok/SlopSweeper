// Turns a markdown file into the HTML the app shows, when the app is built.
// The text is written once, for GitHub, and the game shows the same file:
// `import html from '…/heuristics.md'` gives the HTML as a string. Nothing of
// this runs in the browser, so the app still has no runtime dependency.

import { readFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import { Marked } from 'marked';
import type { Tokens } from 'marked';
import type { Plugin } from 'vite';

export interface Size {
  width: number;
  height: number;
}

export interface RenderOptions {
  /**
   * The address of the directory the markdown file is in, where its links to
   * other files of the repository lead from. Ends with a slash.
   */
  linkBase: string;
  /** The size of a picture, by the path the text names it with. */
  sizeOf: (path: string) => Size;
  /** What to write as the address of a picture the text names. */
  urlOf: (path: string) => string;
  /**
   * The pictures the app draws itself, by name: the picture
   * `heuristics/trade-light.svg` is the figure `trade`. None unless given.
   */
  figures?: readonly string[];
}

/** The name of a picture, from the path of its light version. */
function figureName(light: string): string | null {
  return /([^/]+)-light\.[a-z]+$/.exec(light)?.[1] ?? null;
}

/**
 * The id GitHub gives a heading, so that a link written for GitHub
 * (`#-one-move-ahead`) finds the same heading here. Letters, digits, marks,
 * hyphens and underscores stay, a space becomes a hyphen and the rest goes:
 * an emoji in front leaves its space, hence the hyphen such ids begin with.
 */
export function slug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

/** The text of a piece of rendered HTML, without its tags. */
function plain(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * A picture as the text writes it, for GitHub: the dark version as a
 * `<source>` for dark devices, the light one as the `<img>`.
 */
const PICTURE =
  /<picture>\s*<source media="\(prefers-color-scheme: dark\)" srcset="([^"]+)">\s*<img src="([^"]+)"((?:\s+[a-z]+="[^"]*")*)\s*\/?>\s*<\/picture>/g;

/**
 * The HTML of a markdown text, as the app shows it. It differs from what
 * GitHub makes of the same text where the app needs it to:
 *
 * - A heading has GitHub's id, so links within the text work unchanged.
 * - A `<picture>` becomes two images, `.only-light` and `.only-dark`. Which
 *   one shows is then up to the styles, which know the theme the player
 *   chose; a `<picture>` knows only the device's. Each has its size written
 *   on it, so the text does not jump while the pictures load.
 * - A picture named in `figures` becomes an empty `.figure` with the name in
 *   `data-figure` and what the picture shows in `data-alt`: the app draws it
 *   there itself, and its two images are not asked for.
 * - A link to another file of the repository leads to that file on GitHub,
 *   and every link out of the app opens in a tab of its own: following one
 *   in the same tab would end the game in progress.
 * - A table is wrapped in a `.scroll`, to scroll sideways on a narrow screen.
 *
 * Throws on what it has no answer for (an image that is not such a
 * `<picture>`), so that it fails the build and not the page.
 */
export function renderMarkdown(source: string, options: RenderOptions): string {
  const seen = new Map<string, number>();
  const marked = new Marked({
    gfm: true,
    walkTokens(token) {
      if (token.type !== 'link') return;
      const link = token as Tokens.Link;
      if (!link.href.startsWith('#')) {
        link.href = new URL(link.href, options.linkBase).href;
      }
    },
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const base = slug(plain(html));
        const earlier = seen.get(base) ?? 0;
        seen.set(base, earlier + 1);
        const id = earlier === 0 ? base : `${base}-${earlier}`;
        return `<h${depth} id="${id}">${html}</h${depth}>\n`;
      },
    },
  });

  const themed = (light: string, dark: string, rest: string): string => {
    const shown = /\swidth="(\d+)"/.exec(rest);
    const alt = /\salt="([^"]*)"/.exec(rest);
    const other = rest
      .replace(/\swidth="\d+"/, '')
      .replace(/\salt="[^"]*"/, '')
      .trim();
    if (other !== '') {
      throw new Error(`a picture may have a width and an alt only: ${other}`);
    }
    const figure = figureName(light);
    if (figure !== null && options.figures?.includes(figure)) {
      return `<div class="figure" data-figure="${figure}" data-alt="${alt?.[1] ?? ''}"></div>`;
    }
    return (
      [
        ['only-light', light],
        ['only-dark', dark],
      ] as const
    )
      .map(([theme, path]) => {
        const size = options.sizeOf(path);
        const width = shown ? Number(shown[1]) : size.width;
        const height = Math.round((width * size.height) / size.width);
        return (
          `<img class="${theme}" src="${options.urlOf(path)}"` +
          ` width="${width}" height="${height}" alt="${alt?.[1] ?? ''}"` +
          ' loading="lazy" decoding="async">'
        );
      })
      .join('');
  };

  const html = marked
    .parse(source, { async: false })
    .replace(PICTURE, (_, dark: string, light: string, rest: string) =>
      themed(light, dark, rest),
    )
    .replace(/<a href="(?!#)/g, '<a target="_blank" rel="noopener" href="')
    // A block of code or a table scrolls sideways where the page is narrower
    // than it, which the keyboard can do only to something it can reach.
    .replace(/<pre>/g, '<pre tabindex="0">')
    .replace(/<table>/g, '<div class="scroll" tabindex="0"><table>')
    .replace(/<\/table>/g, '</table></div>');

  if (/<picture|<source|<img (?!class="only-)/.test(html)) {
    throw new Error(
      'an image has to be a <picture> with a dark <source> and a light <img>',
    );
  }
  return html;
}

/** The size a PNG or an SVG file says it has. */
export function imageSize(file: string): Size {
  const bytes = readFileSync(file);
  if (file.endsWith('.png')) {
    // The header chunk comes first: width and height, four bytes each.
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (file.endsWith('.svg')) {
    const tag = /<svg\b[^>]*>/.exec(bytes.toString('utf8'))?.[0] ?? '';
    const width = /\swidth="([\d.]+)"/.exec(tag);
    const height = /\sheight="([\d.]+)"/.exec(tag);
    if (width && height) {
      return { width: Number(width[1]), height: Number(height[1]) };
    }
  }
  throw new Error(`cannot tell the size of ${file}`);
}

/** Stands in the HTML where the address of picture `at` goes. */
function marker(at: number): string {
  return `__WEBSWEEPER_IMAGE_${at}__`;
}

export interface MarkdownOptions {
  /**
   * Where the files of the repository can be read, for the text's links to
   * them: the address of the repository's root there, ending with a slash.
   */
  files: string;
  /** The pictures the app draws itself, by name (`RenderOptions.figures`). */
  figures?: readonly string[];
}

/**
 * The Vite plugin: a `.md` file imported from the app is a module whose
 * default export is its HTML. The pictures it names are imported by that
 * module, so Vite puts them into the build as it does any other asset.
 */
export function markdown(options: MarkdownOptions): Plugin {
  let root = process.cwd();
  return {
    name: 'websweeper:markdown',
    configResolved(config) {
      root = config.root;
    },
    transform(source, id) {
      const file = id.split('?')[0]!;
      if (!file.endsWith('.md')) return null;
      const directory = dirname(file);
      const inRepository = relative(root, directory).split(sep).join('/');
      const images: string[] = [];
      const html = renderMarkdown(source, {
        linkBase: new URL(
          inRepository === '' ? './' : `${inRepository}/`,
          options.files,
        ).href,
        figures: options.figures,
        sizeOf: (path) => imageSize(resolve(directory, path)),
        urlOf: (path) => {
          if (!images.includes(path)) images.push(path);
          return marker(images.indexOf(path));
        },
      });
      // A picture's size is written into the HTML, so it is an input too.
      for (const path of images) this.addWatchFile(resolve(directory, path));
      // Never as a `data:` address: a small SVG written into an attribute
      // that way would have its `&amp;` read as HTML.
      const imports = images.map(
        (path, at) =>
          `import image${at} from ${JSON.stringify(`./${path}?no-inline`)};`,
      );
      const text = JSON.stringify(html).replace(
        /__WEBSWEEPER_IMAGE_(\d+)__/g,
        '" + image$1 + "',
      );
      return {
        code: `${imports.join('\n')}\nexport default ${text};\n`,
        map: null,
      };
    },
  };
}
