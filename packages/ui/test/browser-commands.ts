export { commands } from 'vitest/browser';

// Import this module wherever a test uses the command registered in vitest.config.ts.
declare module 'vitest/browser' {
  interface BrowserCommands {
    uiPointer(action: 'down' | 'move' | 'up' | 'release' | 'double', x?: number, y?: number): Promise<void>;
    uiTouch(points: readonly { x: number; y: number }[]): Promise<void>;
  }
}
