#!/usr/bin/env node
// node tools/shrink_site/shrink.js <site>
//
// Rewrites the site's own code in place without what only its readers need.
// For a copy that is published or thrown away, never for the site/ you work in.
const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');

function ownCode(site) {
  const inside = (folder, ending) => fs.readdirSync(path.join(site, folder))
    .filter((name) => name.endsWith(ending))
    .map((name) => `${folder}/${name}`);
  return [...inside('js', '.js'), ...inside('css', '.css'), 'sw.js'];
}

function shrunk(name, text) {
  // Not `minify`: it rewrites expressions too, at times in words an older browser
  // does not know, and saves less than one percent more.
  const { code, warnings } = esbuild.transformSync(text, {
    loader: path.extname(name).slice(1), minifyWhitespace: true, minifyIdentifiers: true, charset: 'utf8', sourcefile: name,
  });
  // For a stylesheet it only warns of what it could not read, and guesses.
  if (warnings.length) throw new Error(esbuild.formatMessagesSync(warnings, { kind: 'warning' }).join('\n'));
  return code;
}

const [site] = process.argv.slice(2);
for (const name of ownCode(site)) {
  const file = path.join(site, name);
  fs.writeFileSync(file, shrunk(name, fs.readFileSync(file, 'utf8')));
}
