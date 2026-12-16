// When the app runs as the desktop program, its own built-in browser does the
// rendering (PDF, page pictures, reading browser-built sites), so no separate
// Chrome or Edge is needed. In plain Node mode this stays empty.
let backend = null;
export const setBackend = b => { backend = b; };
export const getBackend = () => backend;
