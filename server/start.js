// Entry point. Checks the Node.js version first, because an old Node fails
// in confusing ways (lookups that silently find nothing, for one).
const major = Number(process.versions.node.split('.')[0]);
if (major < 20) {
  console.error(`\n  Flyer Builder needs Node.js 20 or newer. This computer has ${process.versions.node}.\n  Install the current LTS version from https://nodejs.org and start it again.\n`);
  process.exit(1);
}
await import('./index.js');
