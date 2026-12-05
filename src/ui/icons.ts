// Icons are inlined as SVG markup at build time, so there is no icon font and
// nothing to fetch. Each is a build-time asset, safe to render with {@html}.
import clock from 'bootstrap-icons/icons/clock.svg?raw';
import sad from 'bootstrap-icons/icons/emoji-frown-fill.svg?raw';
import flag from 'bootstrap-icons/icons/flag-fill.svg?raw';
import lightbulb from 'bootstrap-icons/icons/lightbulb.svg?raw';
import question from 'bootstrap-icons/icons/question-lg.svg?raw';
import sliders from 'bootstrap-icons/icons/sliders.svg?raw';
import star from 'bootstrap-icons/icons/star.svg?raw';
import trophy from 'bootstrap-icons/icons/trophy-fill.svg?raw';
import mine from './bomb-solid.svg?raw';

export const clockIcon: string = clock;
export const flagIcon: string = flag;
export const helpIcon: string = question;
export const hintIcon: string = lightbulb;
export const mineIcon: string = mine;
export const sadIcon: string = sad;
export const slidersIcon: string = sliders;
export const starIcon: string = star;
export const trophyIcon: string = trophy;
