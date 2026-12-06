// Icons are inlined as SVG markup at build time, so there is no icon font and
// nothing to fetch. Each is a build-time asset, safe to render with {@html}.
import restart from 'bootstrap-icons/icons/arrow-clockwise.svg?raw';
import system from 'bootstrap-icons/icons/circle-half.svg?raw';
import clock from 'bootstrap-icons/icons/clock-fill.svg?raw';
import dice from 'bootstrap-icons/icons/dice-5-fill.svg?raw';
import sad from 'bootstrap-icons/icons/emoji-frown-fill.svg?raw';
import warning from 'bootstrap-icons/icons/exclamation-triangle-fill.svg?raw';
import eye from 'bootstrap-icons/icons/eye.svg?raw';
import flag from 'bootstrap-icons/icons/flag-fill.svg?raw';
import lightbulb from 'bootstrap-icons/icons/lightbulb.svg?raw';
import moon from 'bootstrap-icons/icons/moon.svg?raw';
import question from 'bootstrap-icons/icons/question-lg.svg?raw';
import sliders from 'bootstrap-icons/icons/sliders.svg?raw';
import star from 'bootstrap-icons/icons/star-fill.svg?raw';
import sun from 'bootstrap-icons/icons/sun.svg?raw';
import trophy from 'bootstrap-icons/icons/trophy-fill.svg?raw';
import close from 'bootstrap-icons/icons/x-lg.svg?raw';
import mine from './bomb-solid.svg?raw';

export const chanceIcon: string = dice;
export const clockIcon: string = clock;
export const closeIcon: string = close;
export const darkIcon: string = moon;
export const flagIcon: string = flag;
export const helpIcon: string = question;
export const hintIcon: string = lightbulb;
export const lightIcon: string = sun;
export const mineIcon: string = mine;
export const restartIcon: string = restart;
export const sadIcon: string = sad;
export const slidersIcon: string = sliders;
export const starIcon: string = star;
export const systemIcon: string = system;
export const trophyIcon: string = trophy;
export const viewIcon: string = eye;
export const warningIcon: string = warning;
