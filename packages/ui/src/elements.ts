/** Finds a required element of the editor's markup. */
export function findElement<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (found === null) throw new Error(`Missing editor element: ${selector}`);
  return found;
}

/** The elements used across tools. A tool's own controls are looked up in its module. */
export function findElements(root: ParentNode) {
  return {
    workbench: findElement(root, '.workbench'),
    stage: findElement(root, '[data-stage]'),
    canvas: findElement<HTMLCanvasElement>(root, '[data-preview]'),
    overflowCanvas: findElement<HTMLCanvasElement>(root, '[data-overflow-preview]'),
    selection: findElement<SVGSVGElement>(root, '[data-selection]'),
    cropOverlay: findElement<SVGSVGElement>(root, '[data-crop-overlay]'),
    cropCenter: findElement<HTMLButtonElement>(root, '[data-crop-center]'),
    resizeBadge: findElement(root, '[data-resize-badge]'),
    remove: findElement<HTMLButtonElement>(root, '[data-delete]'),
  };
}

export type EditorElements = ReturnType<typeof findElements>;

// Rewriting an unchanged label replaces its text node, and WebKit then drops a click whose press
// began on that node. Write only labels that change.
export function setText(node: Element, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** Whether typing in the target edits text or a number, so the editor's own shortcuts leave it alone. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLTextAreaElement || (target as HTMLElement).isContentEditable) return true;
  if (target instanceof HTMLInputElement) {
    return !['range', 'checkbox', 'radio', 'button', 'file'].includes(target.type);
  }
  return false;
}
