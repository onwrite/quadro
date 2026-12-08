// Escape belongs to the editor while something in it is under way, even when the page has already
// prevented its default: dialog libraries do that to stay open, and Radix does it in the capture phase on
// document, before the editor sees the key. So for Escape, the editor's handlers skip only a key another
// of its handlers acted on, marked here. @onwrite/quadro-browser's pointer binding reads the same mark.
const handled = Symbol.for('@onwrite/quadro.handledKey');

/** Whether another of the editor's handlers already acted on this key. */
export function keyHandled(event: KeyboardEvent): boolean {
  return event.key === 'Escape' ? handled in event : event.defaultPrevented;
}

/** Acts on a key: prevents its default and marks it for the editor's other handlers. */
export function handleKey(event: KeyboardEvent): void {
  event.preventDefault();
  if (!(handled in event)) Object.defineProperty(event, handled, { value: true });
}
