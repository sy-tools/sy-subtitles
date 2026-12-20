// Burned-in subtitle rendering: triggers burn-subtitles.yml, follows the run,
// and turns the resulting artifact into a plain .mp4 download.

var BURN_WORKFLOW = 'burn-subtitles.yml';

var _burnGeometry = (
  typeof require !== 'undefined' && typeof module !== 'undefined'
    ? require('./burn_geometry')
    : BURN_GEOMETRY
);

var _parseBurnFrame = (
  typeof require !== 'undefined' && typeof module !== 'undefined'
    ? require('./burn_below').parseBurnFrame
    : parseBurnFrame
);

// The branch whose burn-subtitles.yml runs. A dispatch runs the workflow file
// of the ref it names, so testing a workflow change from the UI would silently
// run the OLD file; `window.__SY_BURN_REF` lets a local stand point at the
// branch under test. Nothing in the shipped page sets it.
var BURN_DEFAULT_REF = 'main';

function burnRef(win) {
  var w = win || (typeof window !== 'undefined' ? window : null);
  var ref = w && w.__SY_BURN_REF;
  return (typeof ref === 'string' && ref) ? ref : BURN_DEFAULT_REF;
}

// Sizing travels as fractions of the video frame, never pixels: fullscreen
// draws the band on the displayed video's box, so the same fractions reproduce
// it on the real frame at any resolution.
var BURN_RATIO_KEYS = ['font_ratio', 'padtop_ratio', 'padbot_ratio'];

// workflow_dispatch does not return a run id, so an opaque token is stamped
// into the run name and searched for. Restricted alphabet: it must survive a
// run-name and a URL.
function makeRequestId(now, rand) {
  var stamp = Number(now).toString(36);
  var noise = Math.floor((rand ? rand() : Math.random()) * 0x10000).toString(36);
  return 'req-' + stamp + '-' + noise;
}

// The longest run name that still scans in the Actions list. Corpus titles
// alone run to 80 characters, so a talk + video pair needs cutting.
var RUN_LABEL_MAX = 120;

// Titles come from meta.yaml, so they are treated as text a person typed.
function burnRunLabel(talkTitle, videoTitle) {
  var parts = [talkTitle, videoTitle].map(function(part) {
    return String(part == null ? '' : part)
      // Whitespace first: a newline is itself a control character, so
      // stripping controls before collapsing would weld the words around
      // it together.
      .replace(/\s+/g, ' ')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim();
  }).filter(Boolean);
  var label = parts.join(' — ');
  if (label.length <= RUN_LABEL_MAX) return label;
  return label.slice(0, RUN_LABEL_MAX - 1) + '…';
}

// Mirrors `retention-days: 7` in burn-subtitles.yml. Past it a run still reads
// "success", but its file is gone.
var BURN_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

// Mirrors CLIP_MIN_MS in tools/burn_clip.py — change both or neither.
var BURN_CLIP_MIN_MS = 1000;

// Nine digits of milliseconds: where the workflow's clip grammar
// (tools/burn_clip.py) and BURN_RUN_CLIP_RE below both stop. A longer span would
// be refused after the wait, or rendered and then never listed.
var BURN_CLIP_MAX_MS = 999999999;

// U+00B7 MIDDLE DOT between spaces.
var BURN_TITLE_SEP = ' · ';

// The band of whole percents a run name can carry back (parseBurnRunTitle).
var BURN_SCALE_PCT_MIN = 10;
var BURN_SCALE_PCT_MAX = 1000;

// `opts.sourceRef` (the ref holding the subtitles) is REQUIRED even though the
// workflow defaults it to main: a caller that forgot would render the
// published subtitles while showing the reviewer their edits, and the run
// would look like a success.
//
// `opts.subsScale` is REQUIRED too: the list of created videos reads the size
// back out of the run name, so a guessed default would mislabel the video for
// as long as it is listed.
//
// `opts.clip` is {startMs, endMs} for a fragment, or absent for the whole video.
//
// `opts.below` is {frame, theme} for a render with the subtitles below the
// picture, or absent for the overlay render — which then sends none of the
// three layout inputs, so a workflow ref from before they existed accepts it.
function buildBurnInputs(talkId, videoSlug, ratios, requestId, opts) {
  var sourceRef = opts && opts.sourceRef;
  if (typeof sourceRef !== 'string' || !sourceRef) {
    throw new Error('burn: missing source ref');
  }
  var subsScale = opts.subsScale;
  if (typeof subsScale !== 'number' || !isFinite(subsScale) || subsScale <= 0) {
    throw new Error('burn: missing or non-numeric subtitle scale');
  }
  var inputs = { talk_id: String(talkId), video_slug: String(videoSlug),
                 request_id: String(requestId), source_ref: sourceRef,
                 run_label: burnRunLabel(opts.talkTitle, opts.videoTitle),
                 subs_scale: String(clampNum(BURN_SCALE_PCT_MIN,
                                             Math.round(subsScale * 100),
                                             BURN_SCALE_PCT_MAX)),
                 clip: burnClipInput(opts.clip) };
  if (opts.below) {
    if (!_parseBurnFrame(opts.below.frame)) throw new Error('burn: invalid frame');
    if (BURN_THEMES.indexOf(opts.below.theme) < 0) throw new Error('burn: invalid theme');
    inputs.layout = 'below';
    inputs.frame = opts.below.frame;
    inputs.theme = opts.below.theme;
  }
  for (var i = 0; i < BURN_RATIO_KEYS.length; i++) {
    var key = BURN_RATIO_KEYS[i];
    var value = ratios ? ratios[key] : undefined;
    if (typeof value !== 'number' || !isFinite(value)) {
      throw new Error('burn: missing or non-numeric ratio ' + key);
    }
    // workflow_dispatch inputs are strings on the wire.
    inputs[key] = String(value);
  }
  return inputs;
}

// Mirrors BURN_THEMES in tools/workflow_validation.py.
var BURN_THEMES = ['light', 'dark'];

// '' (empty, not omitted) for the whole video. A span the render would refuse
// throws here, instead of dispatching a run that is refused after the wait.
function burnClipInput(clip) {
  if (clip == null) return '';
  var start = clip.startMs;
  var end = clip.endMs;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0
      || end - start < BURN_CLIP_MIN_MS || end > BURN_CLIP_MAX_MS) {
    throw new Error('burn: invalid clip');
  }
  return start + '-' + end;
}

// Match on a word boundary so 'req-A' never matches a run titled 'req-A-EXTRA'.
function matchRun(runs, requestId) {
  var list = runs || [];
  var pattern = new RegExp('(^|[^A-Za-z0-9-])'
    + String(requestId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    + '([^A-Za-z0-9-]|$)');
  for (var i = 0; i < list.length; i++) {
    var run = list[i];
    if (!run) continue;
    var title = String(run.display_title || run.name || '');
    if (pattern.test(title)) return run;
  }
  return null;
}

function burnStateKey(talkId, videoSlug) {
  return 'sy.burn.' + talkId + '.' + videoSlug;
}

// Talk and slug mirror TALK_ID_RE and VIDEO_SLUG_RE in
// tools/workflow_validation.py; the actor may carry an App's [bot] suffix. A
// clip span has no leading zeros, so one span has exactly one spelling.
var BURN_RUN_PLACE_RE = /^(\d{4}-\d{2}-\d{2}_[A-Za-z0-9_.-]{1,108})\/([A-Za-z0-9_][A-Za-z0-9_.-]{0,107})$/;
var BURN_RUN_ACTOR_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}(\[bot\])?$/;
var BURN_RUN_SCALE_RE = /^([1-9][0-9]{1,3})%$/;
var BURN_RUN_CLIP_RE = /^(0|[1-9][0-9]{0,8})-([1-9][0-9]{0,8})$/;
var BURN_RUN_REQUEST_RE = /^req-[a-z0-9]+-[a-z0-9]+$/;

// The frame mirrors _FRAME_RE in tools/burn_below.py; the themes, BURN_THEMES in
// tools/workflow_validation.py.
var BURN_RUN_BELOW_RE = /^below-([1-9][0-9]{0,4}:[1-9][0-9]{0,4})-(light|dark)$/;

// Every run is named
//   {label} · {talk_id}/{video_slug} · {actor} · {subs_scale}% · {START-END or full} · {request_id}
// so the runs list alone describes every video. A render with the subtitles
// below the picture has one more field, before the request id:
//   … · {START-END or full} · below-{W:H}-{theme} · {request_id}
// A name that does not fit (an old two-segment "label · request_id" among
// them) yields null.
function parseBurnRunTitle(title) {
  if (typeof title !== 'string') return null;
  // Cut from the RIGHT, one separator at a time, rather than split: the
  // free-text label may contain the separator or end in half of one
  // ("Ganesha Puja ·"), and a split would read every field one place over. No
  // field may contain a space, so the cuts can only land between fields.
  var label = title;
  function cut() {
    var at = label.lastIndexOf(BURN_TITLE_SEP);
    if (at < 0) return null;
    var field = label.slice(at + BURN_TITLE_SEP.length);
    label = label.slice(0, at);
    return field;
  }
  var requestField = cut();
  var clipField = cut();
  // Only a well-formed field is the layout's; anything else in this place is
  // the clip, and a malformed one then fails as a clip instead of shifting
  // every field before it.
  var layout = clipField === null ? null : BURN_RUN_BELOW_RE.exec(clipField);
  if (layout) clipField = cut();
  var scaleField = cut();
  var actorField = cut();
  var placeField = cut();
  if (placeField === null) return null;
  var place = BURN_RUN_PLACE_RE.exec(placeField);
  var scale = BURN_RUN_SCALE_RE.exec(scaleField);
  if (!place || !BURN_RUN_ACTOR_RE.test(actorField) || !scale
      || !BURN_RUN_REQUEST_RE.test(requestField)) {
    return null;
  }
  var scalePct = Number(scale[1]);
  if (scalePct < BURN_SCALE_PCT_MIN || scalePct > BURN_SCALE_PCT_MAX) return null;
  var clip = null;
  if (clipField !== 'full') {
    var span = BURN_RUN_CLIP_RE.exec(clipField);
    if (!span || Number(span[1]) >= Number(span[2])) return null;
    clip = { startMs: Number(span[1]), endMs: Number(span[2]) };
  }
  return { label: label, talkId: place[1],
           videoSlug: place[2], actor: actorField, scalePct: scalePct, clip: clip,
           below: layout ? { frame: layout[1], theme: layout[2] } : null,
           requestId: requestField };
}

// Each rule stops one way of listing a video wrongly:
//   conclusion  the query asks for success, but a stale or odd payload must not
//               offer the file of a run that never uploaded one;
//   retention   past seven days a success has no file left to download;
//   run id      pages are fetched one after another, and a run finishing in
//               between shifts the list, so one run can arrive on two pages.
// GitHub logins are case-insensitive, and a viewer with no login owns nothing.
function burnHistoryEntries(runs, q) {
  var list = runs || [];
  var login = q.login ? String(q.login).toLowerCase() : '';
  var seen = {};
  var entries = [];
  for (var i = 0; i < list.length; i++) {
    var run = list[i];
    if (!run || run.conclusion !== 'success') continue;
    var parsed = parseBurnRunTitle(run.display_title || run.name);
    if (!parsed || parsed.talkId !== q.talkId || parsed.videoSlug !== q.videoSlug) continue;
    var createdMs = Date.parse(run.created_at);
    // A run the viewer's slow clock places in the future is kept: the check
    // bounds age, not time of day.
    if (!isFinite(createdMs) || !(q.nowMs - createdMs < BURN_RETENTION_MS)) continue;
    if (seen[run.id]) continue;
    seen[run.id] = true;
    entries.push({
      runId: run.id,
      // No run URL: nothing renders one, and carrying it would need the https
      // guard that keeps it safe in an href. Add both back together, or neither.
      createdMs: createdMs,
      actor: parsed.actor,
      mine: !!login && parsed.actor.toLowerCase() === login,
      scalePct: parsed.scalePct,
      clip: parsed.clip,
      below: parsed.below,
      requestId: parsed.requestId
    });
  }
  entries.sort(function(a, b) {
    return (b.createdMs - a.createdMs) || (b.runId - a.runId);
  });
  return entries;
}

// The `created` filter takes a full date-time. Dropping the milliseconds moves
// the bound earlier, never later: it can only fetch a run burnHistoryEntries
// then drops, never miss one it would list.
function burnHistorySince(nowMs) {
  return new Date(nowMs - BURN_RETENTION_MS).toISOString().slice(0, 19) + 'Z';
}

// An i18n key, or '' when nothing is wrong. Only the first problem, in the
// order it has to be fixed.
//
// BURN_CLIP_MAX_MS is judged AFTER the video's own length, the closer bound
// and the more useful message wherever it is known. It is judged at all
// because the length often is NOT known (the player answers late, or not at
// all), and burnClipInput would otherwise throw an English exception the panel
// cannot show.
function burnClipProblem(startMs, endMs, durationMs) {
  if (typeof startMs !== 'number' || !isFinite(startMs)) return 'clip.bad_start';
  if (typeof endMs !== 'number' || !isFinite(endMs)) return 'clip.bad_end';
  if (startMs >= endMs) return 'clip.order';
  if (typeof durationMs === 'number' && isFinite(durationMs) && durationMs > 0
      && endMs > durationMs) {
    return 'clip.past_end';
  }
  if (startMs > BURN_CLIP_MAX_MS) return 'clip.bad_start';
  if (endMs > BURN_CLIP_MAX_MS) return 'clip.bad_end';
  if (endMs - startMs < BURN_CLIP_MIN_MS) return 'clip.too_short';
  return '';
}

var FS_FONT_WIDTH_RATIO = _burnGeometry.fontWidthRatio;
var FS_PADTOP_RATIO = _burnGeometry.padTopPx / _burnGeometry.refHeight;
var FS_PADBOT_RATIO = _burnGeometry.padBotPx / _burnGeometry.refHeight;

// The band the workflow's "Validate inputs" step accepts for font_ratio. An
// enlarged preview leaves it, so without a clamp here the run would die
// minutes later in validation. The clamp may be silent only because
// tools/burn_subtitles.py (css_font_px) clamps the same value the same way.
var FONT_RATIO_MIN = _burnGeometry.fontRatioMin;
var FONT_RATIO_MAX = _burnGeometry.fontRatioMax;

function clampNum(min, value, max) {
  return Math.max(min, Math.min(max, value));
}

// Nothing about the screen enters, so a phone and a desktop dispatch the same
// render.
function measureBurnRatios(geometry) {
  var g = geometry || {};
  var aspect = (g.videoWidth > 0 && g.videoHeight > 0) ? g.videoWidth / g.videoHeight : 16 / 9;
  var scale = (typeof g.subsScale === 'number' && isFinite(g.subsScale) && g.subsScale > 0)
    ? g.subsScale : 1;
  return {
    font_ratio: clampNum(FONT_RATIO_MIN, FS_FONT_WIDTH_RATIO * aspect * scale, FONT_RATIO_MAX),
    padtop_ratio: FS_PADTOP_RATIO,
    padbot_ratio: FS_PADBOT_RATIO,
  };
}

// The ratios of a render with the subtitles below the picture. `fontRatio` is
// of the output frame's height and is NOT held to the overlay band above: the
// frame's own cap limits it (tools/burn_below.py). The pads are unused by that
// layout but required inputs of the workflow.
function belowBurnRatios(fontRatio) {
  if (typeof fontRatio !== 'number' || !isFinite(fontRatio) || fontRatio <= 0) {
    throw new Error('burn: invalid font ratio');
  }
  return { font_ratio: fontRatio, padtop_ratio: FS_PADTOP_RATIO, padbot_ratio: FS_PADBOT_RATIO };
}

// The fullscreen band's CSS has no fallback for these properties on purpose: a
// page that never wrote them fails the boot smoke rather than drawing a band
// the burn does not reproduce. The side pad is the burner's wrap limit: its
// insets, then its wrapSafety headroom inside them.
function applyBurnGeometry(style) {
  var g = _burnGeometry;
  var props = {
    '--fs-font-w-ratio': g.fontWidthRatio,
    '--fs-font-min': g.fontRatioMin,
    '--fs-font-max': g.fontRatioMax,
    '--fs-padtop-ratio': FS_PADTOP_RATIO,
    '--fs-padbot-ratio': FS_PADBOT_RATIO,
    '--fs-side-pad-ratio': (1 - g.wrapSafety * (1 - 2 * g.sideInsetRatio)) / 2,
    '--fs-line-advance': g.lineAdvance,
  };
  Object.keys(props).forEach(function(name) { style.setProperty(name, String(props[name])); });
}

// The words tools/burn_subtitles.py wraps (`text.split()`). A browser also
// breaks after a hyphen, a dash or a slash ("Нью-" / "Йорка"), which the
// burner never does, so fullscreen lays the text out from these words and
// breaks only where the burn can.
function burnWords(text) {
  return String(text == null ? '' : text).split(/\s+/).filter(Boolean);
}

// Each word in its own box, joined by plain spaces, so a line breaks only
// between words: the fullscreen band and the embedded block both draw it, and
// components.css says how each lays a word out. All in one wrapper: the band
// is a flex container, and loose words would each become a flex item that
// never wraps.
function fillFullscreenSubtitle(el, text) {
  var doc = el.ownerDocument;
  var words = burnWords(text);
  var line = doc.createElement('span');
  line.className = 'fs-text';
  for (var i = 0; i < words.length; i++) {
    if (i) line.appendChild(doc.createTextNode(' '));
    var span = doc.createElement('span');
    span.className = 'fs-word';
    span.textContent = words[i];
    line.appendChild(span);
  }
  el.textContent = '';
  el.appendChild(line);
}

// Names must match burn-subtitles.yml exactly.
//
// The "Render NN%" entries and "Finish render" are gate steps that block until
// the detached ffmpeg encode passes that percentage (tools/render_gate.py). A
// step COMPLETING is the only live, CORS-clean signal a browser has into a
// running job, so the render percentage is ffmpeg's own, not a guess.
//
// The grid is 5%, not 10%: the corpus's longest talk encodes in ~50 minutes,
// so ten gates would leave the bar motionless ~5.5 minutes per tick. A gate
// step costs about a second of runner overhead.
//
// Written out literally on purpose: a generated `Render NN%` loop would hide a
// typo'd name behind matching-but-wrong output.
var BURN_STEP_WEIGHTS = [
  { name: 'Install dependencies', weight: 0.05 },
  { name: 'Download video', weight: 0.15 },
  { name: 'Start render', weight: 0.05 },
  { name: 'Render 5%', weight: 0.0325 },
  { name: 'Render 10%', weight: 0.0325 },
  { name: 'Render 15%', weight: 0.0325 },
  { name: 'Render 20%', weight: 0.0325 },
  { name: 'Render 25%', weight: 0.0325 },
  { name: 'Render 30%', weight: 0.0325 },
  { name: 'Render 35%', weight: 0.0325 },
  { name: 'Render 40%', weight: 0.0325 },
  { name: 'Render 45%', weight: 0.0325 },
  { name: 'Render 50%', weight: 0.0325 },
  { name: 'Render 55%', weight: 0.0325 },
  { name: 'Render 60%', weight: 0.0325 },
  { name: 'Render 65%', weight: 0.0325 },
  { name: 'Render 70%', weight: 0.0325 },
  { name: 'Render 75%', weight: 0.0325 },
  { name: 'Render 80%', weight: 0.0325 },
  { name: 'Render 85%', weight: 0.0325 },
  { name: 'Render 90%', weight: 0.0325 },
  { name: 'Render 95%', weight: 0.0325 },
  { name: 'Finish render', weight: 0.0325 },
  { name: 'Upload result', weight: 0.10 }
];

// The contiguous run of steps that IS the encode. Exported so a caller drawing
// a segmented track does not re-derive these bounds and drift from the table.
var BURN_RENDER_BLOCK = {
  firstStep: 'Start render',
  lastStep: 'Finish render',
  weight: 0.70,
  offset: 0.20
};

function burnStepIndex(name) {
  for (var i = 0; i < BURN_STEP_WEIGHTS.length; i++) {
    if (BURN_STEP_WEIGHTS[i].name === name) return i;
  }
  return -1;
}

// The panel draws four phases, not one tick per step: uniform ticks say
// nothing true about a wait that is mostly one long encode, and the English
// Actions step names never reach the Ukrainian UI, because a phase has its own
// name.
var BURN_PHASE_PREPARE = 'Install dependencies';
var BURN_PHASE_FETCH = 'Download video';

// Named workflow steps that carry NO weight but still belong to a phase.
// Without 'Validate inputs' here, a rejection of bad user input would be the
// one failure the panel could not name. Deliberately NOT in BURN_STEP_WEIGHTS:
// tests/test_burn_workflow_steps.py lists it under UNWEIGHTED_STEPS.
var BURN_STEP_PHASE_ALIASES = [
  { name: 'Validate inputs', phase: 'prepare' }
];

function burnAliasPhase(stepName) {
  for (var i = 0; i < BURN_STEP_PHASE_ALIASES.length; i++) {
    if (BURN_STEP_PHASE_ALIASES[i].name === stepName) {
      return BURN_STEP_PHASE_ALIASES[i].phase;
    }
  }
  return null;
}

// Derived from BURN_STEP_WEIGHTS on every call, never hardcoded or cached, so
// the drawn widths cannot drift from the workflow.
function burnPhases() {
  var prepare = burnStepIndex(BURN_PHASE_PREPARE);
  var fetch = burnStepIndex(BURN_PHASE_FETCH);
  var first = burnStepIndex(BURN_RENDER_BLOCK.firstStep);
  var last = burnStepIndex(BURN_RENDER_BLOCK.lastStep);
  // Four confidently-drawn wrong widths would be worse than a crash: throw so
  // a future weight-table change is a loud failure, not a quiet lie.
  if (prepare !== 0 || fetch !== 1 || first !== 2 || last <= first
      || last >= BURN_STEP_WEIGHTS.length - 1) {
    throw new Error('burn: BURN_STEP_WEIGHTS no longer groups into four phases');
  }
  var groups = [
    { key: 'prepare', from: prepare, to: fetch },
    { key: 'fetch', from: fetch, to: first },
    { key: 'render', from: first, to: last + 1 },
    { key: 'upload', from: last + 1, to: BURN_STEP_WEIGHTS.length }
  ];
  var phases = [];
  var start = 0;
  for (var g = 0; g < groups.length; g++) {
    var steps = BURN_STEP_WEIGHTS.slice(groups[g].from, groups[g].to);
    var weight = 0;
    var names = [];
    for (var s = 0; s < steps.length; s++) {
      weight += steps[s].weight;
      names.push(steps[s].name);
    }
    phases.push({ key: groups[g].key, weight: weight, start: start,
                  stepNames: names });
    start += weight;
  }
  return phases;
}

// The runner brackets every job with its own steps ('Set up job', a 'Post
// <action>' per action that registered cleanup); they are never evidence that
// the workflow is not ours.
function isRunnerStep(stepName) {
  return stepName === 'Set up job'
    || stepName === 'Complete job'
    || /^Post /.test(stepName)
    // GitHub titles an UNNAMED step "Run <command>". The workflow's unnamed
    // steps are deliberate (nothing named between the weighted steps), so a
    // "Run ..." title is ours-but-uncredited. A version skew still shows up as
    // a NAMED step.
    || /^Run /.test(stepName);
}

// null for steps that are not ours, which stops the panel from claiming a
// phase is running when nothing of ours is.
function burnPhaseKey(stepName) {
  if (!stepName) return null;
  var phases = burnPhases();
  for (var i = 0; i < phases.length; i++) {
    if (phases[i].stepNames.indexOf(stepName) > -1) return phases[i].key;
  }
  return burnAliasPhase(stepName);
}

// 1-based, for the "step 3 of 4" status line.
function burnPhaseNumber(progress) {
  var key = burnPhaseKey(progress && progress.label);
  if (!key) return null;
  var phases = burnPhases();
  for (var i = 0; i < phases.length; i++) {
    if (phases[i].key === key) return i + 1;
  }
  return null;
}

// A phase fills only with weight credited to its OWN steps, so the render
// segment advances one gate at a time while the segments around it stay put.
// Exactly one phase can be 'active' and at most one 'failed'.
function burnSegments(progress) {
  var p = progress || {};
  var fraction = Number(p.fraction) || 0;
  var activeKey = (p.done || p.failed) ? null : burnPhaseKey(p.label);
  // An empty failedStep means the job died where no step can be named, so
  // nothing is marked.
  var failedKey = (p.failed && p.failedStep) ? burnPhaseKey(p.failedStep) : null;
  var segments = burnPhases().map(function(phase) {
    var full = phase.start + phase.weight;
    // The epsilon is float hygiene, not slack: the all-steps-complete sum is
    // 0.9999999999999997 while `label` is still 'Upload result', and without
    // it the last segment would stay 'active' over a visually full fill.
    var fill = (p.done || fraction >= full - 1e-9)
      ? 1
      : clampNum(0, (fraction - phase.start) / phase.weight, 1);
    var state = 'idle';
    if (phase.key === failedKey) state = 'failed';
    else if (fill >= 1) state = 'done';
    else if (phase.key === activeKey) state = 'active';
    return { key: phase.key, weight: phase.weight, start: phase.start,
             fill: fill, state: state };
  });
  // Dispatched, but the API names no step of ours yet (up to a minute). An
  // inert track reads as broken, so the phase about to run becomes active.
  // Terminal states are excluded: a failure that cannot be located must not
  // animate an arbitrary phase.
  var idle = !p.done && !p.failed && segments.every(function(s) {
    return s.state === 'idle';
  });
  if (idle) segments[0].state = 'active';
  return segments;
}

// Extrapolated from the MEASURED rate, so a slow runner or a 4K source simply
// shows up as a slower rate. null before the first gate (no rate) and at or
// past 1 (no remainder).
function renderEtaSeconds(renderFraction, elapsedSeconds) {
  var f = Number(renderFraction);
  if (!f || !isFinite(f) || f >= 1) return null;
  return elapsedSeconds * (1 - f) / f;
}

// The fraction is a fact, not an estimate: a weight is credited only when its
// step actually completed.
//
// Steps are looked up BY NAME and every other step is ignored: actions append
// "Post ..." steps AFTER "Upload result", so "last step in the list means
// finished" would never report done. Terminal state comes only from
// job.status/job.conclusion, never from step position.
function computeProgress(job, nowMs) {
  var result = { fraction: 0, label: '', done: false, failed: false,
                 failedStep: '', renderFraction: null, renderStartedMs: null,
                 startedMs: null, finishedMs: null, unknownStep: '' };
  var steps = (job && job.steps) || [];
  var byName = {};
  for (var i = 0; i < steps.length; i++) {
    if (steps[i] && steps[i].name) byName[steps[i].name] = steps[i];
  }

  // From the API, not from when this tab dispatched, which a reload or a
  // second device would get wrong. Runner overhead ('Set up job') is excluded.
  for (var b = 0; b < BURN_STEP_WEIGHTS.length; b++) {
    var began = byName[BURN_STEP_WEIGHTS[b].name];
    var beganMs = began ? (Date.parse(began.started_at || '') || null) : null;
    if (beganMs !== null && (result.startedMs === null || beganMs < result.startedMs)) {
      result.startedMs = beganMs;
    }
  }

  var firstRender = burnStepIndex(BURN_RENDER_BLOCK.firstStep);
  var lastRender = burnStepIndex(BURN_RENDER_BLOCK.lastStep);
  var startStep = byName[BURN_RENDER_BLOCK.firstStep];
  if (startStep) {
    // Date.parse('') is NaN, which || turns into null: an unstarted step must
    // not read as "started at the epoch".
    result.renderStartedMs = Date.parse(startStep.started_at || '') || null;
  }

  var fraction = 0;
  var renderCredited = 0;
  for (var w = 0; w < BURN_STEP_WEIGHTS.length; w++) {
    var spec = BURN_STEP_WEIGHTS[w];
    var step = byName[spec.name];
    if (!step) continue;
    if (step.conclusion === 'failure' || step.conclusion === 'cancelled') {
      result.failed = true;
      result.failedStep = spec.name;
      result.label = spec.name;
      break;
    }
    if (step.status === 'completed') {
      fraction += spec.weight;
      if (w >= firstRender && w <= lastRender) renderCredited += spec.weight;
      result.label = spec.name;
      continue;
    }
    if (step.status === 'in_progress') {
      result.label = spec.name;
      break;
    }
    // Any other status (e.g. 'queued') falls through without a break on
    // purpose: GitHub runs steps in declared order, so a later step is never
    // in_progress/completed while an earlier one is still queued.
  }

  // When no step of OURS is running, `label` is left on the last COMPLETED
  // step, which would falsely read as "that phase is running". It happens
  // whenever the dispatched workflow is not the one this table describes (a
  // rename, a version skew). Report the unknown step instead: silence beats a
  // confident wrong phase.
  if (!result.failed) {
    var named = byName[result.label];
    if (!named || named.status !== 'in_progress') {
      var running = null;
      for (var r = 0; r < steps.length; r++) {
        if (steps[r] && steps[r].status === 'in_progress') { running = steps[r]; break; }
      }
      if (running && !isRunnerStep(running.name) && !burnPhaseKey(running.name)) {
        result.label = '';
        result.unknownStep = running.name;
      }
    }
  }

  // The weighted loop cannot see a weightless step, so a run rejected in
  // 'Validate inputs' would arrive as "failed, cannot say where".
  if (!result.failed) {
    for (var a = 0; a < BURN_STEP_PHASE_ALIASES.length; a++) {
      var alias = byName[BURN_STEP_PHASE_ALIASES[a].name];
      if (alias && (alias.conclusion === 'failure' || alias.conclusion === 'cancelled')) {
        result.failed = true;
        result.failedStep = BURN_STEP_PHASE_ALIASES[a].name;
        break;
      }
    }
  }

  if (result.renderStartedMs !== null || renderCredited > 0) {
    result.renderFraction = renderCredited / BURN_RENDER_BLOCK.weight;
  }

  // A finished run is measured to when it ENDED; against Date.now() the
  // "done in N min" would keep growing for as long as the tab stays open.
  if (job && job.completed_at) {
    result.finishedMs = Date.parse(job.completed_at) || null;
  }

  if (job && job.status === 'completed') {
    // status: 'completed' alone is not success: GitHub sets it the same way on
    // a job that failed, was cancelled, or died in "Set up job". Only
    // conclusion: 'success' means the artifact exists.
    //
    // A named step that already reported failure outranks a job-level success:
    // the two can disagree (a continue-on-error step, or a payload read
    // mid-transition), and done would show a download for an artifact that was
    // never produced.
    if (job.conclusion === 'success' && !result.failed) {
      result.done = true;
      result.fraction = 1;
      return result;
    }
    if (!result.failed) {
      result.failed = true;
    }
  }
  // Clamped only against floating-point drift; `done`, not the fraction, gates
  // the download.
  result.fraction = Math.min(fraction, 1);
  return result;
}

// As soon as this module loads, before any view renders, with nothing in the
// way that could throw first.
if (typeof document !== 'undefined' && document.documentElement) {
  applyBurnGeometry(document.documentElement.style);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    BURN_WORKFLOW: BURN_WORKFLOW,
    BURN_DEFAULT_REF: BURN_DEFAULT_REF,
    burnRef: burnRef,
    BURN_RATIO_KEYS: BURN_RATIO_KEYS,
    makeRequestId: makeRequestId,
    buildBurnInputs: buildBurnInputs,
    burnRunLabel: burnRunLabel,
    RUN_LABEL_MAX: RUN_LABEL_MAX,
    matchRun: matchRun,
    burnStateKey: burnStateKey,
    BURN_RETENTION_MS: BURN_RETENTION_MS,
    BURN_CLIP_MIN_MS: BURN_CLIP_MIN_MS,
    BURN_CLIP_MAX_MS: BURN_CLIP_MAX_MS,
    BURN_TITLE_SEP: BURN_TITLE_SEP,
    parseBurnRunTitle: parseBurnRunTitle,
    burnHistoryEntries: burnHistoryEntries,
    burnHistorySince: burnHistorySince,
    burnClipProblem: burnClipProblem,
    FONT_RATIO_MIN: FONT_RATIO_MIN,
    FONT_RATIO_MAX: FONT_RATIO_MAX,
    FS_FONT_WIDTH_RATIO: FS_FONT_WIDTH_RATIO,
    FS_PADTOP_RATIO: FS_PADTOP_RATIO,
    FS_PADBOT_RATIO: FS_PADBOT_RATIO,
    measureBurnRatios: measureBurnRatios,
    belowBurnRatios: belowBurnRatios,
    BURN_THEMES: BURN_THEMES,
    applyBurnGeometry: applyBurnGeometry,
    burnWords: burnWords,
    fillFullscreenSubtitle: fillFullscreenSubtitle,
    BURN_STEP_WEIGHTS: BURN_STEP_WEIGHTS,
    BURN_RENDER_BLOCK: BURN_RENDER_BLOCK,
    burnPhases: burnPhases,
    burnPhaseKey: burnPhaseKey,
    burnPhaseNumber: burnPhaseNumber,
    burnSegments: burnSegments,
    renderEtaSeconds: renderEtaSeconds,
    computeProgress: computeProgress,
  };
}
