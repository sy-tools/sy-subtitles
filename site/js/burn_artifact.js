// Extracts the mp4 from a GitHub Actions artifact ZIP in the browser, so the
// user never sees a ZIP. upload-artifact writes a STREAMING archive whose
// local headers may carry zero sizes (the real ones are in a trailing data
// descriptor), so sizes and offsets always come from the central directory.
//
// ZIP64 is deliberately unsupported (single videos, well under 4 GiB); its
// sentinels throw instead of being misread as real values.

function zipView(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

var EOCD_SIGNATURE = 0x06054b50;
var CDH_SIGNATURE = 0x02014b50;
var LFH_SIGNATURE = 0x04034b50;

// After a range request `bytes` is a WINDOW starting at absolute `baseOffset`.
// ZIP offsets are absolute, so each is translated, and a structure outside the
// window must throw: reading whatever sits there yields a plausible entry list
// and a corrupt mp4. needsLargerWindow lets the caller retry once with more
// bytes instead of retrying through a real failure (ZIP64).
function windowIndex(bytes, baseOffset, absolute, length, label) {
  var base = baseOffset || 0;
  var at = absolute - base;
  if (at < 0 || at + length > bytes.byteLength) {
    var err = new Error(
      'burn_artifact: ' + label + ' at offset ' + absolute + ' lies outside ' +
      'the fetched window (' + base + '..' + (base + bytes.byteLength) + ')',
    );
    err.needsLargerWindow = true;
    throw err;
  }
  return at;
}

function findEocd(bytes) {
  var view = zipView(bytes);
  // The EOCD sits at the very end, followed by a comment of up to 65535 bytes.
  var earliest = Math.max(0, bytes.byteLength - 22 - 0xFFFF);
  for (var at = bytes.byteLength - 22; at >= earliest; at--) {
    if (view.getUint32(at, true) === EOCD_SIGNATURE) return at;
  }
  return -1;
}

// ZIP64 puts 0xFFFF/0xFFFFFFFF in these fields to point at its extra record,
// which is not parsed here; read literally they give a bogus entry list.
function assertNotZip64Sentinel(value, label) {
  if (value === 0xFFFF || value === 0xFFFFFFFF) {
    throw new Error(
      'burn_artifact: ZIP64 archive detected (' + label + ' is a ZIP64 ' +
      'sentinel); ZIP64 is not supported',
    );
  }
  return value;
}

// `eocdOffset` indexes into `bytes` (findEocd's result); `baseOffset` is the
// absolute offset `bytes` starts at, omitted for the whole ZIP.
function readCentralDirectory(bytes, eocdOffset, baseOffset) {
  if (eocdOffset < 0) return [];
  var view = zipView(bytes);
  var count = assertNotZip64Sentinel(
    view.getUint16(eocdOffset + 10, true), 'central directory entry count',
  );
  var absolute = assertNotZip64Sentinel(
    view.getUint32(eocdOffset + 16, true), 'central directory offset',
  );
  var entries = [];
  for (var i = 0; i < count; i++) {
    // 46 bytes is the fixed part of a central-directory header; the name,
    // extra and comment that follow are checked once their lengths are known.
    var label = 'central directory entry ' + (i + 1);
    var at = windowIndex(bytes, baseOffset, absolute, 46, label);
    if (view.getUint32(at, true) !== CDH_SIGNATURE) break;
    var nameLen = view.getUint16(at + 28, true);
    var extraLen = view.getUint16(at + 30, true);
    var commentLen = view.getUint16(at + 32, true);
    windowIndex(bytes, baseOffset, absolute,
                46 + nameLen + extraLen + commentLen, label + ' name');
    var nameBytes = bytes.slice(at + 46, at + 46 + nameLen);
    entries.push({
      // TextDecoder, not decodeURIComponent(escape()): it never throws on
      // malformed bytes.
      name: new TextDecoder('utf-8').decode(nameBytes),
      method: view.getUint16(at + 10, true),
      compressedSize: assertNotZip64Sentinel(
        view.getUint32(at + 20, true), 'entry compressed size',
      ),
      uncompressedSize: assertNotZip64Sentinel(
        view.getUint32(at + 24, true), 'entry uncompressed size',
      ),
      localHeaderOffset: assertNotZip64Sentinel(
        view.getUint32(at + 42, true), 'entry local header offset',
      ),
    });
    absolute += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function pickMp4Entry(entries) {
  var list = entries || [];
  for (var i = 0; i < list.length; i++) {
    if (list[i] && /\.mp4$/i.test(String(list[i].name))) return list[i];
  }
  return null;
}

// The ABSOLUTE data offset. Name and extra lengths come from the local header:
// they may differ from the central directory's copy.
function localDataOffset(bytes, localHeaderOffset, baseOffset) {
  var at = windowIndex(bytes, baseOffset, localHeaderOffset, 30,
                       'local file header');
  var view = zipView(bytes);
  // Without the signature check, arbitrary bytes read as lengths would shift
  // the data range plausibly and write a corrupt file.
  if (view.getUint32(at, true) !== LFH_SIGNATURE) {
    throw new Error(
      'burn_artifact: no local file header at offset ' + localHeaderOffset,
    );
  }
  var nameLen = view.getUint16(at + 26, true);
  var extraLen = view.getUint16(at + 28, true);
  return localHeaderOffset + 30 + nameLen + extraLen;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    EOCD_SIGNATURE: EOCD_SIGNATURE,
    CDH_SIGNATURE: CDH_SIGNATURE,
    LFH_SIGNATURE: LFH_SIGNATURE,
    findEocd: findEocd,
    readCentralDirectory: readCentralDirectory,
    pickMp4Entry: pickMp4Entry,
    localDataOffset: localDataOffset,
  };
}
