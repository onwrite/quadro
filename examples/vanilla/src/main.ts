import { mountDemo } from './app.js';

const root = document.querySelector<HTMLElement>('#app');
if (root === null) throw new Error('Demo root is missing.');
const dispose = mountDemo(root);
const onPageHide = (event: PageTransitionEvent): void => {
  if (!event.persisted) dispose();
};
window.addEventListener('pagehide', onPageHide);
if (import.meta.hot) import.meta.hot.dispose(() => {
  window.removeEventListener('pagehide', onPageHide);
  dispose();
});
