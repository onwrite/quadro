/** Read selection feedback and navigate with the same keys available to users. */
export function annotationState(root: ParentNode) {
  const canvas = root.querySelector<HTMLCanvasElement>('[data-preview]')!;
  const remove = root.querySelector<HTMLButtonElement>('[data-delete]')!;
  const count = () => Number(root.querySelector('[data-count]')!.textContent);
  const selectedId = () => remove.dataset.annotationId ?? '';
  function key(key: string): void {
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }
  return {
    get selectedId(): string { return selectedId(); },
    get count(): number { return count(); },
    first(): void { key('Home'); },
    select(id: string): void {
      for (let index = 0; index < count(); index++) {
        key('ArrowRight');
        if (selectedId() === id) return;
      }
      throw new Error(`Cannot select annotation: ${id}`);
    },
  };
}
