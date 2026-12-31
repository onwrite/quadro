import type { EditorElements } from './elements.js';
import type { ImageEditorLabels } from './labels.js';
import type { Session } from './session.js';

/** What the editor's modules share. `mountEditor` creates one for each editor. */
export interface EditorContext {
  readonly root: ShadowRoot;
  readonly elements: EditorElements;
  readonly t: ImageEditorLabels;
  readonly cropOnly: boolean;
  /** Options for listeners that last as long as the editor. */
  readonly listen: { readonly signal: AbortSignal };
  /** The open image, or `null` before the first one. */
  session: Session | null;
  /** The active tool, as its button's `data-tool`. */
  tool: string;
  disposed: boolean;
  /** Shows a message in the status line. */
  readonly status: (text: string, error?: boolean) => void;
  readonly report: (error: unknown) => void;
  /** Ends any interaction in progress, then runs an edit on the open image, reporting what it throws. */
  readonly command: (action: (session: Session) => void) => void;
  /** Brings every control in line with the document and the active tool. */
  readonly sync: () => void;
}
