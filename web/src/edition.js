// Web search is only on where the server says so, which it does by marking the page. Without it, museums are the only source.
export const WEB_SEARCH = !globalThis.document || document.documentElement.dataset.webSearch === 'on';
