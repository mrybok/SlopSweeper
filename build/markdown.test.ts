import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { imageSize, markdown, renderMarkdown, slug } from './markdown';
import type { RenderOptions } from './markdown';

const OPTIONS: RenderOptions = {
  linkBase: 'https://example.test/repo/blob/main/docs/',
  sizeOf: () => ({ width: 800, height: 400 }),
  urlOf: (path) => `/built/${path}`,
};

function render(source: string, options: Partial<RenderOptions> = {}): string {
  return renderMarkdown(source, { ...OPTIONS, ...options });
}

const PICTURE = [
  '<picture>',
  '  <source media="(prefers-color-scheme: dark)" srcset="figures/a-dark.svg">',
  '  <img src="figures/a-light.svg" alt="What it shows">',
  '</picture>',
].join('\n');

describe('slug', () => {
  it('gives a heading the id GitHub gives it', () => {
    expect(slug('Sources')).toBe('sources');
    expect(slug('🧠 How the solver guesses')).toBe('-how-the-solver-guesses');
    expect(slug('⭕ The chance of a zero: no gain')).toBe(
      '-the-chance-of-a-zero-no-gain',
    );
    expect(slug('Easy, 9×9 (10 mines) with snake_case')).toBe(
      'easy-99-10-mines-with-snake_case',
    );
  });

  it('leaves the selector of an emoji in, as GitHub does', () => {
    expect(slug('⚖️ Trading')).toBe('️-trading');
  });
});

describe('renderMarkdown', () => {
  it('gives headings their ids, and a repeated heading a number', () => {
    const html = render('# 🎯 One\n\n## Two `three`\n\n## Two `three`\n');
    expect(html).toContain('<h1 id="-one">🎯 One</h1>');
    expect(html).toContain('<h2 id="two-three">Two <code>three</code></h2>');
    expect(html).toContain('<h2 id="two-three-1">');
  });

  it('leaves a link within the text alone', () => {
    expect(render('[there](#-one)')).toContain('<a href="#-one">there</a>');
  });

  it('opens a link out of the app in a tab of its own', () => {
    expect(render('[paper](https://example.org/a.pdf)')).toContain(
      '<a target="_blank" rel="noopener" href="https://example.org/a.pdf">',
    );
  });

  it('leads a link to another file of the repository to where it can be read', () => {
    expect(render('[readme](../README.md#-benchmarks)')).toContain(
      'href="https://example.test/repo/blob/main/README.md#-benchmarks"',
    );
    expect(render('[notes](notes.md)')).toContain(
      'href="https://example.test/repo/blob/main/docs/notes.md"',
    );
  });

  it('makes a picture two images, one for each theme, with their size', () => {
    const html = render(`Before.\n\n${PICTURE}\n\nAfter.`);
    expect(html).toContain(
      '<img class="only-light" src="/built/figures/a-light.svg"' +
        ' width="800" height="400" alt="What it shows"' +
        ' loading="lazy" decoding="async">',
    );
    expect(html).toContain(
      '<img class="only-dark" src="/built/figures/a-dark.svg"',
    );
    expect(html).not.toContain('<picture');
    expect(html).not.toContain('<source');
    // One straight after the other, with nothing between.
    expect(html).toMatch(
      /<img class="only-light"[^>]*><img class="only-dark"[^>]*>/,
    );
  });

  it('gives a picture with no alt an empty one', () => {
    const html = render(PICTURE.replace(' alt="What it shows"', ''));
    expect(html.match(/ alt=""/g)).toHaveLength(2);
  });

  it('lets the keyboard reach a block of code, which may scroll', () => {
    expect(render('```\ncode\n```\n')).toContain('<pre tabindex="0"><code>');
  });

  it('keeps the width a picture is given, and its proportions', () => {
    const html = render(
      PICTURE.replace('<img src="figures/a-light.svg"', '$& width="380"'),
    );
    expect(html.match(/width="380" height="190"/g)).toHaveLength(2);
  });

  it('refuses an image that has only one version', () => {
    expect(() => render('![alt](figures/a.png)')).toThrow(/<picture>/);
    expect(() => render('<img src="figures/a.png" alt="">')).toThrow(
      /<picture>/,
    );
    expect(() => render(PICTURE.replace('alt=', 'title="x" alt='))).toThrow(
      /width and an alt/,
    );
  });

  it('leaves a picture the app draws itself empty, with its name', () => {
    const asked: string[] = [];
    const html = render(['Before.', PICTURE, 'After.'].join('\n\n'), {
      figures: ['b', 'a'],
      sizeOf: (path) => {
        asked.push(path);
        return { width: 1, height: 1 };
      },
      urlOf: (path) => {
        asked.push(path);
        return path;
      },
    });
    expect(html).toContain(
      '<div class="figure" data-figure="a" data-alt="What it shows"></div>',
    );
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<picture');
    // Its two images are never asked for, so the build leaves them out.
    expect(asked).toEqual([]);
  });

  it('goes by the name of the light version, whatever its kind and place', () => {
    const png = PICTURE.replaceAll(
      'figures/a-',
      'deep/er/app-view-',
    ).replaceAll('.svg', '.png');
    expect(render(png, { figures: ['app-view'] })).toContain(
      '<div class="figure" data-figure="app-view" data-alt="What it shows"></div>',
    );
    // A width is for the picture GitHub shows; the app sizes its own.
    const sized = PICTURE.replace('alt=', 'width="380" alt=');
    expect(render(sized, { figures: ['a'] })).toContain('data-figure="a"');
    // No alt, no words.
    expect(
      render(PICTURE.replace(' alt="What it shows"', ''), { figures: ['a'] }),
    ).toContain('data-figure="a" data-alt=""');
  });

  it('draws only the pictures it is told to', () => {
    // Another name, a name that only begins alike, and no names at all.
    for (const figures of [['b'], ['a-light'], ['figures/a'], []]) {
      const html = render(PICTURE, { figures });
      expect(html).not.toContain('data-figure');
      expect(html.match(/<img /g)).toHaveLength(2);
    }
    // A picture not named as a light version is none of them.
    const odd = PICTURE.replace('a-light.svg', 'a.svg');
    expect(render(odd, { figures: ['a'] })).not.toContain('data-figure');
  });

  it('holds a picture the app draws to the same form', () => {
    expect(() =>
      render(PICTURE.replace('alt=', 'title="x" alt='), { figures: ['a'] }),
    ).toThrow(/width and an alt/);
  });

  it('wraps a table, to scroll sideways', () => {
    const html = render('| A | B |\n| - | - |\n| 1 | 2 |\n');
    expect(html).toMatch(
      /<div class="scroll" tabindex="0"><table>[^]*<\/table><\/div>/,
    );
  });
});

describe('imageSize', () => {
  it('reads the size of an SVG and of a PNG', () => {
    expect(imageSize('docs/heuristics/ladder-light.svg')).toEqual({
      width: 760,
      height: 468,
    });
    const png = imageSize('docs/heuristics/app-chances-light.png');
    expect(png.width).toBeGreaterThan(100);
    expect(png.height).toBeGreaterThan(100);
  });

  it('says so when it cannot', () => {
    expect(() => imageSize('README.md')).toThrow(/size/);
  });
});

/** Runs the plugin's `transform` the way Vite would, from `root`. */
async function transform(
  source: string,
  id: string,
  root = process.cwd(),
  figures?: readonly string[],
) {
  const plugin = markdown({
    files: 'https://example.test/repo/blob/main/',
    figures,
  });
  const { configResolved, transform: hook } = plugin;
  if (typeof configResolved !== 'function' || typeof hook !== 'function') {
    throw new Error('the plugin has no such hook');
  }
  const watched: string[] = [];
  await configResolved.call(null as never, { root } as never);
  const result = await hook.call(
    { addWatchFile: (file: string) => watched.push(file) } as never,
    source,
    id,
    {} as never,
  );
  const code =
    typeof result === 'object' && result !== null ? String(result.code) : null;
  return { code, watched };
}

describe('the plugin', () => {
  it('leaves a file that is not markdown alone', async () => {
    const { code } = await transform('# Not this', resolve('src/main.ts'));
    expect(code).toBeNull();
  });

  it('makes a markdown file a module of its HTML, importing its pictures', async () => {
    const source = ['# Title', '', '[The notes](CLAUDE.md)', '', PICTURE]
      .join('\n')
      .replaceAll('figures/a-', 'heuristics/ladder-');
    const { code, watched } = await transform(
      source,
      `${resolve('docs/page.md')}?import`,
    );
    expect(code).toContain(
      'import image0 from "./heuristics/ladder-light.svg?no-inline";',
    );
    expect(code).toContain(
      'import image1 from "./heuristics/ladder-dark.svg?no-inline";',
    );
    // The addresses are the imports, joined into the text of the HTML.
    expect(code).toMatch(
      /export default ".*" \+ image0 \+ ".*" \+ image1 \+ "/,
    );
    expect(code).toContain('<h1 id=\\"title\\">Title</h1>');
    expect(code).toContain(
      'https://example.test/repo/blob/main/docs/CLAUDE.md',
    );
    expect(watched).toEqual([
      resolve('docs/heuristics/ladder-light.svg'),
      resolve('docs/heuristics/ladder-dark.svg'),
    ]);
  });

  it('imports a picture once, however often the text shows it', async () => {
    const twice = [PICTURE, 'Between.', PICTURE]
      .join('\n\n')
      .replaceAll('figures/a-', 'heuristics/ladder-');
    const { code, watched } = await transform(twice, resolve('docs/page.md'));
    expect(code!.match(/^import /gm)).toHaveLength(2);
    expect(code!.match(/" \+ image0 \+ "/g)).toHaveLength(2);
    expect(watched).toHaveLength(2);
  });

  it('imports nothing for a picture the app draws itself', async () => {
    const both = [PICTURE, PICTURE.replaceAll('figures/a-', 'figures/b-')]
      .join('\n\n')
      .replaceAll('figures/a-', 'heuristics/ladder-')
      .replaceAll('figures/b-', 'heuristics/trade-');
    const { code, watched } = await transform(
      both,
      resolve('docs/page.md'),
      process.cwd(),
      ['trade'],
    );
    expect(code!.match(/^import /gm)).toHaveLength(2);
    expect(code).not.toContain('trade-light');
    expect(code).toContain('data-figure=\\"trade\\"');
    expect(watched).toEqual([
      resolve('docs/heuristics/ladder-light.svg'),
      resolve('docs/heuristics/ladder-dark.svg'),
    ]);
  });

  it('knows where a file deeper in the repository is', async () => {
    const { code } = await transform(
      '[The notes](CLAUDE.md)',
      resolve('src/core/policy/page.md'),
    );
    expect(code).toContain(
      'https://example.test/repo/blob/main/src/core/policy/CLAUDE.md',
    );
  });

  it('puts an address on every picture of the real page', async () => {
    const id = resolve('docs/heuristics.md');
    const { code, watched } = await transform(readFileSync(id, 'utf8'), id);
    // More than ten of them, so their numbers run to two digits.
    expect(watched.length).toBeGreaterThan(10);
    expect(code).toContain(`" + image${watched.length - 1} + "`);
    expect(code).not.toContain('__WEBSWEEPER_IMAGE_');
  });

  it('reads a file at the root of the repository as being there', async () => {
    const { code } = await transform(
      '[The notes](CLAUDE.md)',
      resolve('docs/page.md'),
      resolve('docs'),
    );
    expect(code).toContain('https://example.test/repo/blob/main/CLAUDE.md');
  });
});

describe('the page on how the solver guesses', () => {
  const urls: string[] = [];
  const html = renderMarkdown(readFileSync('docs/heuristics.md', 'utf8'), {
    linkBase: OPTIONS.linkBase,
    sizeOf: (path) => imageSize(`docs/${path}`),
    urlOf: (path) => {
      urls.push(path);
      return path;
    },
  });

  it('has a heading for every link within it', () => {
    const ids = new Set(
      [...html.matchAll(/<h\d id="([^"]+)"/g)].map((match) => match[1]),
    );
    const links = [...html.matchAll(/href="#([^"]*)"/g)].map(
      (match) => match[1],
    );
    expect(links.length).toBeGreaterThan(10);
    for (const link of links) expect(ids, link).toContain(link);
  });

  it('has every picture in a light and a dark version', () => {
    expect(urls.length).toBeGreaterThan(0);
    const light = urls.filter((path) => /-light\.(svg|png)$/.test(path));
    const dark = urls.filter((path) => /-dark\.(svg|png)$/.test(path));
    expect(light.length + dark.length).toBe(urls.length);
    expect(dark).toEqual(light.map((path) => path.replace('-light', '-dark')));
  });

  it('links nowhere but to its own headings and out of the app', () => {
    for (const [, href] of html.matchAll(/href="([^"]*)"/g)) {
      expect(href).toMatch(/^(#|https:\/\/)/);
    }
  });
});
