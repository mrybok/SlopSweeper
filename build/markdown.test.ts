import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { imageSize, renderMarkdown, slug } from './markdown';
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
