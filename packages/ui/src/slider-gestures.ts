import type { ImageDocument } from '@onwrite/quadro-core';
import type { EditorController } from '@onwrite/quadro-browser';
import type { EditorContext } from './context.js';
import { format } from './labels.js';
import { handleKey, keyHandled } from './keys.js';

/** A slider that edits the document in one undoable gesture: an adjustment, filter strength, or a background setting. */
export interface SliderGesture {
  readonly label: string;
  readonly tool: string;
  readonly slider: HTMLInputElement;
  readonly read: (document: ImageDocument) => number;
  readonly write: (editor: EditorController, value: number) => void;
}

export interface SliderGestureHooks {
  readonly isCropping: () => boolean;
  readonly onStart: (gesture: SliderGesture) => void;
  readonly onCancel: (gesture: SliderGesture) => void;
}

/** Pointer drags and held keys each become one undo step; Escape cancels the gesture. */
export function bindSliderGestures(context: EditorContext, hooks: SliderGestureHooks) {
  const { root, t, listen, status, report, sync } = context;
  let adjusting: SliderGesture | null = null;
  let pointer: { id: number; slider: HTMLInputElement } | null = null;
  const keys = new Set<string>();
  let ignoreInput = false;
  let canceledPointer: number | null = null;
  const canceledKeys = new Set<string>();

  function finish(commit: boolean): void {
    const interacting = !!adjusting || !!pointer || keys.size > 0;
    if (!commit && interacting) {
      canceledPointer = pointer?.id ?? null;
      for (const key of keys) canceledKeys.add(key);
    }
    pointer = null;
    keys.clear();
    if (interacting) ignoreInput = !commit;
    const active = context.session;
    if (!adjusting || !active) return;
    const gesture = adjusting;
    adjusting = null;
    try {
      if (commit) active.editor.commitTransaction();
      else active.editor.cancelTransaction();
      if (!context.disposed) {
        status(format(commit ? t.adjustmentApplied : t.adjustmentCanceled, { name: gesture.label }));
        if (!commit) hooks.onCancel(gesture);
      }
    } catch (error) { report(error); }
  }

  function update(gesture: SliderGesture, value: number): void {
    const active = context.session;
    if (!active || context.disposed) return;
    // Cropping and canceled gestures ignore slider input; show the document's value again.
    if (hooks.isCropping() || ignoreInput) { sync(); return; }
    if (adjusting && adjusting !== gesture) finish(true);
    if (adjusting === null) {
      if (gesture.read(active.editor.state.document) === value) return;
      active.pointers?.cancel();
      active.handles?.cancel();
      adjusting = gesture;
      hooks.onStart(gesture);
      context.tool = gesture.tool;
      // The controller publishes synchronously. Mark ownership first so that
      // notification cannot briefly disable the range and release its pointer.
      try { active.editor.beginTransaction(); }
      catch (error) { adjusting = null; sync(); report(error); return; }
      sync();
    }
    try { gesture.write(active.editor, value); }
    catch (error) { report(error); }
  }

  window.addEventListener('pointerup', event => {
    if (pointer?.id === event.pointerId) finish(true);
    if (canceledPointer === event.pointerId) {
      // Firefox can emit one last range input after pointerup. Keep a canceled
      // drag suppressed through that native event turn, including its change.
      const id = event.pointerId;
      window.setTimeout(() => {
        if (context.disposed || canceledPointer !== id) return;
        canceledPointer = null;
        if (canceledKeys.size === 0) ignoreInput = false;
      }, 0);
    } else if (event.isPrimary && event.button === 0 && canceledKeys.size === 0) ignoreInput = false;
  }, listen);
  const cancelPointer = (event: PointerEvent): void => {
    if (pointer?.id === event.pointerId) finish(false);
  };
  window.addEventListener('pointercancel', cancelPointer, listen);
  root.addEventListener('lostpointercapture', event => cancelPointer(event as PointerEvent), listen);
  window.addEventListener('keyup', event => {
    canceledKeys.delete(event.key);
    if (!keys.delete(event.key)) {
      if (canceledPointer === null && canceledKeys.size === 0) ignoreInput = false;
      return;
    }
    if (keys.size === 0) finish(true);
  }, listen);
  // macOS WebKit can leave a dragged native range unfocused. Route Escape only
  // to the editor that owns the pointer, even when key focus remains in the host.
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && pointer && !keyHandled(event)) {
      handleKey(event);
      finish(false);
    }
  }, listen);

  return {
    /** Whether a slider has an open transaction. */
    get active(): boolean { return adjusting !== null; },
    /** Whether a pointer holds a slider, even before it changes the value. */
    get dragging(): boolean { return pointer !== null; },
    finish,
    bind(gesture: SliderGesture): void {
      const { slider } = gesture;
      slider.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        ignoreInput = false;
        canceledPointer = null;
        canceledKeys.clear();
        pointer = { id: event.pointerId, slider };
      }, listen);
      slider.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) return;
        if (!event.repeat && keys.size === 0) {
          ignoreInput = false;
          canceledPointer = null;
          canceledKeys.clear();
        }
        keys.add(event.key);
      }, listen);
      slider.addEventListener('input', () => update(gesture, slider.valueAsNumber / 100), listen);
      slider.addEventListener('change', () => {
        if (!pointer && keys.size === 0) finish(true);
      }, listen);
      slider.addEventListener('blur', () => {
        if (pointer?.slider !== slider) finish(true);
      }, listen);
    },
  };
}
