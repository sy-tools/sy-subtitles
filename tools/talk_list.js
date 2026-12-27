// The talk list as the page builds it, by the page's own code: what GitHub would
// answer comes in on stdin, { sha, date, tree, metas }, and the list goes out.
// Run at deploy by tools/visitor_list.py.
const { manifestOf } = require('../site/js/manifest_build');
const { applyMetaText } = require('../site/js/meta_batch');
const yaml = require('../site/js/vendor/js-yaml.min.js');

function listOf(answer) {
  const list = manifestOf(answer);
  list.commitDate = answer.date;
  const deps = {
    parseYaml: yaml.load,
    // Published as they are, masked: the page decodes them (decodeSources).
    decodeVideoSource: (ref) => ref,
    warn: console.warn,
  };
  for (const talk of list.talks) applyMetaText(talk, answer.metas[talk._metaSha], deps);
  return list;
}

process.stdout.write(JSON.stringify(listOf(JSON.parse(require('fs').readFileSync(0, 'utf8')))));
