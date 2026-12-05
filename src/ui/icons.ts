// Icons are inlined as SVG markup at build time, so there is no icon font and
// nothing to fetch. Each is a build-time asset, safe to render with {@html}.
import flag from 'bootstrap-icons/icons/flag-fill.svg?raw';
import mine from './bomb-solid.svg?raw';

export const flagIcon: string = flag;
export const mineIcon: string = mine;
