// Svelte actions (`use:name`) and small helpers that more than one component
// needs.

/**
 * Opens a native `<dialog>` as a modal as soon as it is on the page: it
 * holds the focus, closes on Escape and gives the focus back to what opened
 * it. `.dialog` in `app.css` is its frame.
 */
export function showModal(node: HTMLDialogElement): void {
  node.showModal();
}

/**
 * Whether a click on a dialog was a click on its backdrop: such a click
 * lands on the dialog element itself. The dialog's padding has to be on a
 * child for that, or a click beside the text would count as one too.
 */
export function onBackdrop(event: MouseEvent): boolean {
  return event.target === event.currentTarget;
}

/** Gives the element the focus as soon as it is on the page. */
export function focus(node: HTMLElement, options?: FocusOptions): void {
  node.focus(options);
}
