// What the page shows goes by the part of its address after the `#`: the
// app is one static page, so there is no other address to go by. The game is
// the page with nothing there; the text on how the solver guesses is
// `#heuristics`, and `#heuristics/<id>` is one of its sections.

export type Route =
  { page: 'game' } | { page: 'heuristics'; section: string | null };

/** The address of the game, for a link back to it. */
export const GAME_HASH = '#';
export const HEURISTICS_HASH = '#heuristics';

/** The project on GitHub: the one address the app has outside itself. */
export const REPOSITORY = 'https://github.com/mrybok/SlopSweeper';

/** What `location.hash` asks for. Anything unknown is the game. */
export function routeOf(hash: string): Route {
  if (hash === HEURISTICS_HASH) return { page: 'heuristics', section: null };
  const prefix = `${HEURISTICS_HASH}/`;
  if (!hash.startsWith(prefix)) return { page: 'game' };
  let section = hash.slice(prefix.length);
  try {
    section = decodeURIComponent(section);
  } catch {
    // Not an encoding of anything: taken as it is written.
  }
  return { page: 'heuristics', section: section === '' ? null : section };
}

/**
 * The text's HTML with the links to its own headings (`#id`, as GitHub
 * wants them) turned into addresses of this app, where a bare `#id` would
 * be read as a page and lead back to the game.
 */
export function withSectionLinks(html: string): string {
  return html.replaceAll('href="#', `href="${HEURISTICS_HASH}/`);
}
