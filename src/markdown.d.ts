// A markdown file imported by the app is its HTML, made when the app is
// built (`build/markdown.ts`).
declare module '*.md' {
  const html: string;
  export default html;
}
