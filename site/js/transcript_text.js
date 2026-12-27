// A transcript file as the review page reads it and writes it back, and the
// compact timecode its paragraphs and rows are labelled with.

function parseTranscript(text) {
  // Never re-emitted: fetch().text() already strips a BOM, so this is only for
  // pasted input.
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  // The original line ending is kept so serializeTranscript writes it back.
  var lineEnding = /\r\n/.test(text) ? '\r\n' : '\n';
  if (lineEnding === '\r\n') text = text.replace(/\r\n/g, '\n');
  var lines = text.split('\n');
  var bodyStart = 0;
  var header = '';
  for (var i = 0; i < Math.min(lines.length, 10); i++) {
    if (/^(Talk Language:|Language:|Мова промови:|Мова:|भाषण भाषा:)/i.test(lines[i].trim())) {
      header = lines.slice(0, i + 1).join('\n');
      bodyStart = i + 1;
      // Leading blank lines would confuse separator detection.
      while (bodyStart < lines.length && lines[bodyStart].trim() === '') bodyStart++;
      break;
    }
  }
  var body = lines.slice(bodyStart).join('\n');
  var useDouble = /\n\s*\n/.test(body);
  var paras = useDouble ? body.split(/\n\s*\n/) : body.split('\n');
  paras = paras.map(function(p) { return p.trim(); }).filter(Boolean);
  return {
    header: header, separator: useDouble ? '\n\n' : '\n', paragraphs: paras,
    lineEnding: lineEnding
  };
}

// Back to a file-identical string. An emptied paragraph goes with its line: a blank one among single lines
// is read as the only break between paragraphs, and makes two of a whole talk.
function serializeTranscript(parsed, paragraphs) {
  var body = paragraphs.filter(function(p) { return p.trim(); }).join(parsed.separator);
  var text = parsed.header ? parsed.header + '\n\n' + body + '\n' : body + '\n';
  if (parsed.lineEnding === '\r\n') text = text.replace(/\n/g, '\r\n');
  return text;
}

function msToTC(ms) {
  var s = Math.floor(ms / 1000);
  var m = Math.floor(s / 60); s = s % 60;
  var h = Math.floor(m / 60); m = m % 60;
  return (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseTranscript: parseTranscript,
    serializeTranscript: serializeTranscript,
    msToTC: msToTC,
  };
}
