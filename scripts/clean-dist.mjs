import { rmSync } from 'node:fs';

// TypeScript overwrites current modules but does not remove renamed or deleted ones.
rmSync('dist', { recursive: true, force: true });
