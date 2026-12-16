// Preload for end-to-end tests: `node --import ./test/stub-books.mjs server/index.js`
import { bookFetch } from './fixtures.mjs';
globalThis.fetch = bookFetch(globalThis.fetch);
