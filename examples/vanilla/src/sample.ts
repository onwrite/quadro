import sample from './assets/coastal-study.jpg?inline';

/** An original demo photograph, bundled locally so opening a sample needs no fetch. */
export function sampleImage(): Blob {
  const bytes = atob(sample.slice(sample.indexOf(',') + 1));
  return new Blob([Uint8Array.from(bytes, character => character.charCodeAt(0))], { type: 'image/jpeg' });
}
