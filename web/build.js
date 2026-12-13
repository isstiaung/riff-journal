const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, 'src');
const distDir = path.join(__dirname, 'dist');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// Clean dist
if (fs.existsSync(distDir)) {
  fs.rmSync(distDir, { recursive: true });
}

// Copy all src files to dist
copyDir(srcDir, distDir);

// Move pages/*.html to dist root for clean URLs
const pagesDir = path.join(distDir, 'pages');
if (fs.existsSync(pagesDir)) {
  for (const file of fs.readdirSync(pagesDir)) {
    fs.renameSync(path.join(pagesDir, file), path.join(distDir, file));
  }
  fs.rmdirSync(pagesDir);
}

// The streak, calendar and then-vs-now logic lives once in ../shared (TypeScript). Bundle it into
// one ES module the pages import as /js/shared.js.
require('esbuild').buildSync({
  stdin: {
    contents: [
      "export * from '../shared/streaks';",
      "export * from '../shared/calendar';",
      "export * from '../shared/compare';",
      "export * from '../shared/practicePlan';",
    ].join('\n'),
    resolveDir: __dirname,
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  target: 'es2019',
  outfile: path.join(distDir, 'js', 'shared.js'),
  logLevel: 'error',
});

console.log('Build complete → dist/');
