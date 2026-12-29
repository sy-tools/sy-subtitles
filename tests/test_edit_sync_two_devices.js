/**
 * The edit sync (site/js/edit_sync.js) between two devices of one reviewer, against a GitHub that keeps its
 * locks: a file is written only over the version its writer has seen, or where there is none any more. A request
 * can wait, be lost on its way or lose its answer, and a page can be left or closed at any moment.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert');
const { createSyncEngine, syncFilePath } = require('../site/js/edit_sync');

const TALK = '2001-01-01_Talk';
const STATE = syncFilePath(TALK);
const FILE = 'talks/' + TALK + '/transcript_uk.txt';
const EDITS = 'review_' + TALK;

const correctedFile = (edits) => JSON.stringify(Object.keys(edits).sort().filter((i) => edits[i] !== undefined).map((i) => [i, edits[i]]));
const textsOf = (file) => Object.fromEntries(JSON.parse(file));
const mergedByHand = (...versions) => {
  const [before, made, after] = versions.map(textsOf);
  Object.keys({ ...before, ...after }).forEach((i) => { if (made[i] === before[i]) made[i] = after[i]; });
  return correctedFile(made);
};
const refusal = (status, message) => Object.assign(new Error(message), { status });
const settle = () => new Promise((settled) => { setImmediate(settled); });

function memStorage() {
  const m = new Map();
  return {
    tabs: [],
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

function github() {
  const ofMain = { [FILE]: { content: correctedFile({}), sha: 'blob of ' + correctedFile({}) } };
  const hub = { files: null, versions: {}, commits: [], prs: [], waiting: [], replaced: [], clock: 1770000000000,
    isHeld: () => false, lose: () => null, main: [{ sha: 'built', parent: null, message: 'Build', files: ofMain }] };
  const branch = () => { if (!hub.files) throw refusal(404, 'Branch sync/tester not found'); return hub.files; };
  const openPr = () => hub.prs.find((pr) => pr.state === 'open') || null;
  const prOf = (nodeId) => {
    const pr = hub.prs.find((p) => p.node_id === nodeId && p.state === 'open');
    if (!pr) throw new Error('The PR is closed');
    return pr;
  };

  // A commit is there to be read when its branch is not any more.
  const logs = new Map([['built', hub.main]]);
  const committed = (made, ...before) => { logs.set(made.sha, [made, ...before.flat()]); return logs.get(made.sha); };
  const commit = (message, path = null) => {
    hub.commits.push(path);
    const parent = hub.log[0].sha;
    hub.log = committed({ sha: 'commit' + hub.commits.length, parent, message, files: { ...hub.files } }, hub.log);
    return { sha: hub.log[0].sha, parents: [{ sha: parent }] };
  };
  // As git names a file: one put back to what it was has the sha it had.
  const write = (path, content) => { hub.files[path] = { content, sha: 'blob of ' + content }; };
  const logOf = (ref) => (ref === 'main' ? hub.main : ref !== 'sync/tester' ? logs.get(ref) : hub.files ? hub.log : []);
  const filesAt = (ref) => (ref === 'sync/tester' ? hub.files : logOf(ref)[0].files);
  // As git lists the changes of one file: a merge that took it as one side had it leads on to that side alone.
  const changesOf = (path, log) => {
    const shaIn = ([at]) => at && at.files[path] && at.files[path].sha;
    const sides = log.slice(0, 1).flatMap((at) => [at.parent, at.mergedHead].filter(Boolean)).map((sha) => logs.get(sha));
    if (!sides.length) return shaIn(log) ? log : [];
    const same = sides.find((side) => shaIn(side) === shaIn(log));
    if (same) return changesOf(path, same);
    const changes = sides.flatMap((side) => changesOf(path, side));
    return log.filter((at) => at === log[0] || changes.includes(at));
  };

  const requests = {
    getFileContent: (api, token, path, ref) => (filesAt(ref) || {})[path] || null,
    getFileCommits: (api, token, path, ref) => changesOf(path, logOf(ref))
      .map(({ sha, parent, message }) => ({ sha, parent, message })),
    getFileVersions: (api, token, path, ref, count) => changesOf(path, logOf(ref)).slice(0, count)
      .map(({ sha }) => filesAt(sha)[path] || null),
    getMergeBase: (api, token, base, ref) => logOf(ref).find((c) => hub.main.includes(c)).sha,
    getBranchHeadSha(api, token, name) { if (name !== 'main') branch(); return 'head'; },
    createRef() {
      if (hub.files) throw refusal(422, 'Reference already exists');
      hub.files = { ...hub.main[0].files };
      hub.log = [...hub.main];
    },
    putFile(api, token, { path, content, sha, message }) {
      const there = branch()[path];
      if (there && !sha) throw refusal(422, "sha wasn't supplied");
      if (there && there.sha !== sha) throw refusal(409, 'does not match ' + sha);
      const isSame = !!there && there.content === content;
      if (path === FILE) hub.replaced.push([there.content, content].map((file) => Object.fromEntries(Object.entries(textsOf(file)).filter(([i]) => i > 5))));
      if (!isSame) write(path, content);
      return { isNew: !there, commit: commit(message, isSame ? null : path), content: { sha: hub.files[path].sha } };
    },
    deleteFile(api, token, { path, sha, message }) {
      if (!branch()[path] || hub.files[path].sha !== sha) throw refusal(409, 'does not match ' + sha);
      delete hub.files[path];
      commit(message);
    },
    createPull() {
      branch();
      if (openPr()) throw refusal(422, 'A pull request already exists');
      hub.prs.unshift({ number: 70 + hub.prs.length, html_url: 'u', node_id: 'pr' + hub.prs.length, draft: true,
        state: 'open', merged: false });
      return { ...hub.prs[0] };
    },
    findOpenPrByHead: () => openPr() && { ...openPr() },
    listPrsByHead: () => hub.prs.map((pr) => ({ ...pr })),
    markPullReady(token, nodeId) { prOf(nodeId).draft = false; },
    convertPullToDraft(token, nodeId) { prOf(nodeId).draft = true; },
    closePull(api, token, number) { hub.prs.find((pr) => pr.number === number).state = 'closed'; },
    deleteRef() { hub.files = null; hub.prs.forEach((pr) => { pr.state = 'closed'; }); },
  };

  hub.file = () => hub.files[FILE].content;
  // Somebody changes the corrected file on the branch by a commit of their own.
  hub.repair = (changes) => {
    write(FILE, correctedFile({ ...textsOf(hub.file()), ...changes }));
    commit('Repair', FILE);
  };
  const without = (log, other) => log.filter((c) => !other.includes(c));
  // The version of the file the branch began with, or has taken in from main since.
  hub.ofMain = () => hub.log.find((c) => hub.main.includes(c)).files[FILE];
  const merged = (ours, theirs) => {
    const base = hub.ofMain();
    if (ours === base) return theirs;
    const content = mergedByHand(base.content, ours.content, theirs.content);
    return content === ours.content ? ours : { content, sha: 'blob of ' + content };
  };
  // The PR merges by one commit, or with all it has, and its branch is deleted.
  hub.merge = ({ isSquashed = true } = {}) => {
    const pr = openPr(), made = { sha: 'merge' + pr.number, parent: hub.main[0].sha, message: 'Edits (#' + pr.number + ')',
      files: { [FILE]: merged(hub.main[0].files[FILE], hub.files[FILE]) } };
    hub.main = isSquashed ? committed(made, hub.main)
      : committed({ ...made, mergedHead: hub.log[0].sha }, without(hub.log, hub.main), hub.main);
    Object.assign(pr, { state: 'closed', merged: true, mergeCommitSha: made.sha, headSha: hub.log[0].sha });
    hub.files = null;
  };
  // Somebody else's change to the file is merged.
  hub.changeOnMain = (changes) => {
    const content = correctedFile({ ...textsOf(hub.main[0].files[FILE].content), ...changes });
    hub.main = committed({ sha: 'main' + hub.main.length + content, parent: hub.main[0].sha, message: 'Another PR',
      files: { [FILE]: { content, sha: 'blob of ' + content } } }, hub.main);
  };
  hub.updateBranch = () => {
    const file = merged(hub.files[FILE], hub.main[0].files[FILE]);
    if (file !== hub.files[FILE]) write(FILE, file.content);
    if (hub.files[FILE].content === hub.main[0].files[FILE].content) hub.files[FILE] = hub.main[0].files[FILE];
    hub.commits.push(FILE);
    hub.log = committed({ sha: 'commit' + hub.commits.length, parent: hub.log[0].sha, mergedHead: hub.main[0].sha, message: "Merge branch 'main'",
      files: { ...hub.files } }, without(hub.main, hub.log), hub.log);
  };
  hub.state = () => { const file = hub.files[STATE]; return file ? JSON.parse(file.content).entries[EDITS].edits : null; };

  const wait = (what) => new Promise((go) => { hub.waiting.push({ what, go }); });
  hub.clientOf = (page) => Object.fromEntries(Object.entries(requests).map(([name, take]) => [name, async (...args) => {
    const what = [page.owner, name, { [STATE]: 'state', [FILE]: 'file' }[args[2] && (args[2].path || args[2])]].join(' ').trim();
    await wait(what);
    const lost = hub.lose(what);
    let result, error = null;
    if (lost !== 'on its way') try { result = take(...args); } catch (e) { error = e; }
    await wait(what + ' answered');
    if (page.isClosed) return new Promise(() => {});
    if (lost) throw new Error('fetch failed');
    if (error) throw error;
    return result;
  }]));

  hub.deliverAllButTheHeld = async () => {
    await settle();
    for (let next = 0, delivered = 0; next !== -1; delivered++) {
      assert.ok(delivered < 1000, 'requests without end');
      next = hub.waiting.findIndex((request) => !hub.isHeld(request.what, request));
      if (next !== -1) hub.waiting.splice(next, 1)[0].go();
      await settle();
    }
  };
  return hub;
}

// Given the storage of another, it is a second tab of the same browser.
function device(hub, name, shared = memStorage()) {
  const dev = { storage: shared, timers: new Map(), page: { isClosed: true } };
  let armed = 0;
  // As the page does: a tab takes in what another has written (`storage` in app.js).
  shared.tabs.push(dev);
  const tellTheOthers = (key) => {
    if (key === EDITS) shared.tabs.forEach((tab) => { if (tab !== dev) tab.view = tab.edits(); });
  };
  const storage = Object.assign(Object.create(shared), {
    setItem(key, value) { shared.setItem(key, value); tellTheOthers(key); },
    removeItem(key) { shared.removeItem(key); tellTheOthers(key); },
  });
  dev.edits = () => (JSON.parse(storage.getItem(EDITS)) || { edits: {} }).edits;
  dev.status = () => dev.engine.getInfo().status;

  dev.open = ({ hasRows = true } = {}) => {
    // A page keeps the file as it has read it, whatever happens to it on main.
    if (dev.page.isClosed) Object.assign(dev, { page: { owner: name, isClosed: false }, read: hub.main[0].files[FILE] });
    dev.timers.clear();
    dev.view = dev.edits();
    dev.hasRows = hasRows;
    const engine = createSyncEngine({
      api: 'A', owner: 'o', token: 't', login: 'tester', talkId: TALK, base: 'main', branch: 'sync/tester',
      storage, gh: hub.clientOf(dev.page), now: () => hub.clock,
      setTimeoutFn: (fn) => { armed += 1; dev.timers.set(armed, fn); return armed; },
      clearTimeoutFn: (id) => dev.timers.delete(id),
      isOffline: (e) => /fetch failed/.test(e.message),
      onRemoteApplied: () => { dev.view = dev.edits(); },
      filePath: FILE, editsKey: EDITS, parseFile: textsOf, mergeFile: mergedByHand,
      buildFiles: () => (dev.engine === engine && dev.hasRows ? [{ path: FILE, sha: dev.read.sha,
        ...Object.fromEntries(Object.entries({ content: dev.view, asRead: engine.typedOver() })
          .map(([of, edits]) => [of, correctedFile({ ...textsOf(dev.read.content), ...edits })])) }] : []),
    });
    dev.engine = engine;
    engine.attach();
  };
  dev.type = (i, text) => {
    if (text === null) delete dev.view[i]; else dev.view[i] = text;
    if (Object.keys(dev.view).length) storage.setItem(EDITS, JSON.stringify({ marks: {}, edits: dev.view }));
    else storage.removeItem(EDITS);
    dev.engine.notifyEdit();
  };
  dev.fireTimer = (id) => { const fire = dev.timers.get(id); dev.timers.delete(id); fire(); };
  dev.look = () => { hub.clock += 61000; dev.engine.pull(); };
  dev.leave = () => { dev.engine.destroy(); };
  dev.close = async () => { dev.engine.flush({ keepalive: true }); await settle(); dev.page.isClosed = true; };
  dev.open();
  return dev;
}

async function lookUntilNothingIsDue(hub, devices) {
  await hub.deliverAllButTheHeld();
  for (let round = 0; round < 6; round++) {
    for (const dev of devices) {
      dev.look();
      await hub.deliverAllButTheHeld();
      for (let fired = 0; dev.timers.size; fired++) {
        assert.ok(fired < 20, 'pushes without end');
        dev.fireTimer([...dev.timers.keys()][0]);
        await hub.deliverAllButTheHeld();
      }
    }
  }
}

describe('two devices, one corrected file', () => {
  async function both({ isFirstPush = false } = {}) {
    const hub = github();
    const phone = device(hub, 'phone'), laptop = device(hub, 'laptop');
    const arrive = () => hub.deliverAllButTheHeld();
    const look = async (dev) => { dev.look(); await arrive(); };
    const send = async (dev, i, text) => { dev.type(i, text); dev.engine.flush(); await arrive(); };
    await arrive();
    if (!isFirstPush) {
      await send(phone, '1', 'p0');
      await look(laptop);
      await send(laptop, '2', 'l0');
      await look(phone);
    }
    const submit = async (dev) => { const submitted = dev.engine.finalize(); await arrive(); await submitted; };
    return { hub, phone, laptop, arrive, look, send, submit };
  }

  async function closeThePhoneBeforeItsFileIsSent({ hub, phone, send, arrive }, i, text) {
    hub.isHeld = (what) => what === 'phone putFile state answered';
    await send(phone, i, text);
    await phone.close();
    hub.isHeld = () => false;
    await arrive();
  }

  for (const isFirstPush of [false, true]) {
    it((isFirstPush ? 'the first file' : 'a file') + ' that goes out late does not take back what another device has sent since', async () => {
      const { hub, phone, laptop, arrive, look, send } = await both({ isFirstPush });
      hub.isHeld = (what) => what === 'phone putFile file';
      await send(phone, '1', 'p1');
      await look(laptop);
      await send(laptop, '2', 'l1');
      hub.isHeld = () => false;
      await arrive();
      assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l1' }));
      assert.deepStrictEqual(phone.edits(), { 1: 'p1', 2: 'l1' });
      assert.deepStrictEqual([phone.status(), laptop.status()], ['synced', 'synced']);
    });
  }

  it('nor does one sent again after the connection was lost', async () => {
    const { hub, phone, laptop, look, send, arrive } = await both();
    hub.lose = (what) => (what === 'phone putFile file' ? 'on its way' : null);
    await send(phone, '1', 'p1');
    hub.lose = () => null;
    assert.strictEqual(phone.status(), 'pending');
    await look(laptop);
    await send(laptop, '2', 'l1');
    phone.engine.flush();
    await arrive();
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l1' }));
    assert.strictEqual(phone.status(), 'synced');
  });

  it('a file the page was closed before is sent at the next visit of the same device, and of no other', async () => {
    const all = await both();
    const { hub, phone, laptop, look } = all;
    await closeThePhoneBeforeItsFileIsSent(all, '1', 'p1');
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p0', 2: 'l0' }));
    await look(laptop);
    assert.deepStrictEqual([laptop.edits(), laptop.status(), laptop.timers.size], [{ 1: 'p1', 2: 'l0' }, 'synced', 0]);
    phone.open();
    await lookUntilNothingIsDue(hub, [phone]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l0' }));
    assert.strictEqual(phone.status(), 'synced');
  });

  it('it is not sent once another device has sent a newer one', async () => {
    const all = await both();
    const { hub, phone, laptop, look, send } = all;
    await closeThePhoneBeforeItsFileIsSent(all, '1', 'p1');
    await look(laptop);
    await send(laptop, '2', 'l1');
    const { sha } = hub.files[FILE];
    phone.open();
    await lookUntilNothingIsDue(hub, [phone]);
    assert.deepStrictEqual([hub.files[FILE].sha, phone.status()], [sha, 'synced']);
  });

  it('a PR submitted from another device takes along the correction whose file was never sent', async () => {
    const all = await both();
    const { hub, laptop, look, arrive } = all;
    await closeThePhoneBeforeItsFileIsSent(all, '1', 'p1');
    await look(laptop);
    const submitted = laptop.engine.finalize();
    await arrive();
    await submitted;
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l0' }));
    assert.deepStrictEqual([hub.files[STATE], hub.prs[0].draft], [undefined, false]);
  });

  it('a correction typed as another goes out, and taken back, is never in the file', async () => {
    const { hub, phone, send, arrive } = await both({ isFirstPush: true });
    hub.isHeld = (what) => what === 'phone putFile state answered';
    await send(phone, '1', 'p1');
    phone.type('1', 'p2');
    hub.isHeld = (what) => what === 'phone putFile file answered';
    await arrive();
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1' }));
    phone.type('1', 'p1');
    hub.isHeld = () => false;
    await lookUntilNothingIsDue(hub, [phone]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1' }));
  });

  it('a correction taken back while its push went unanswered does not return', async () => {
    const { hub, phone, laptop, send } = await both();
    hub.lose = (what) => (what === 'phone putFile state' ? 'on its way back' : null);
    await send(phone, '3', 'p1');
    hub.lose = () => null;
    phone.type('3', null);
    await lookUntilNothingIsDue(hub, [phone, laptop]);
    assert.deepStrictEqual([phone.edits(), laptop.edits()], [{ 1: 'p0', 2: 'l0' }, { 1: 'p0', 2: 'l0' }]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p0', 2: 'l0' }));
  });

  it('every correction taken back before a PR could be opened leaves no branch behind', async () => {
    const { hub, phone, send } = await both({ isFirstPush: true });
    hub.lose = (what) => (what === 'phone createPull' ? 'on its way' : null);
    await send(phone, '1', 'p1');
    assert.deepStrictEqual([hub.file(), hub.prs.length], [correctedFile({ 1: 'p1' }), 0]);
    hub.lose = () => null;
    phone.type('1', null);
    await lookUntilNothingIsDue(hub, [phone]);
    assert.deepStrictEqual([hub.files, hub.prs.length, phone.status()], [null, 0, 'idle']);
  });

  it('a push of another device that bears the number of one lost on its way is not taken for it', async () => {
    const { hub, phone, laptop, send } = await both();
    hub.lose = (what) => (what === 'phone putFile state' ? 'on its way' : null);
    await send(phone, '3', 'p1');
    hub.lose = () => null;
    await send(laptop, '4', 'l1');
    await lookUntilNothingIsDue(hub, [phone, laptop]);
    const all = { 1: 'p0', 2: 'l0', 3: 'p1', 4: 'l1' };
    assert.deepStrictEqual([phone.edits(), laptop.edits(), hub.file()], [all, all, correctedFile(all)]);
  });

  it('a second tab of the same browser has nothing to send once the first has', async () => {
    const hub = github(), storage = memStorage();
    const first = device(hub, 'first tab', storage), second = device(hub, 'second tab', storage);
    await hub.deliverAllButTheHeld();
    first.type('1', 'x');
    first.engine.flush();
    await hub.deliverAllButTheHeld();
    second.look();
    await hub.deliverAllButTheHeld();
    assert.deepStrictEqual([second.status(), second.timers.size], ['synced', 0]);
  });

  // The second tab has sent its state file before the first one's is answered, and is closed without its file.
  async function closedWithoutItsFile({ isFirstPush = true } = {}) {
    const hub = github(), storage = memStorage();
    const first = device(hub, 'first tab', storage), second = device(hub, 'second tab', storage);
    await hub.deliverAllButTheHeld();
    if (!isFirstPush) {
      first.type('2', 'before');
      first.engine.flush();
      await hub.deliverAllButTheHeld();
    }
    hub.isHeld = (what) => ['first tab putFile state answered', 'second tab putFile file'].includes(what);
    first.type('1', 'x');
    first.engine.flush();
    await hub.deliverAllButTheHeld();
    second.type('3', 'y');
    second.engine.flush();
    await hub.deliverAllButTheHeld();
    await second.close();
    const answered = async () => {
      hub.isHeld = (what) => what === 'second tab putFile file';
      await hub.deliverAllButTheHeld();
    };
    const wait = async () => {
      for (const id of [...first.timers.keys()]) first.fireTimer(id);
      await hub.deliverAllButTheHeld();
    };
    return { hub, first, answered, wait };
  }

  for (const isFirstPush of [true, false]) {
    it('what another tab has sent before the answer to a push goes out in the file, if that tab closes without it'
      + (isFirstPush ? ': the first push of all' : ''), async () => {
      const { hub, first, answered, wait } = await closedWithoutItsFile({ isFirstPush });
      await answered();
      assert.deepStrictEqual([first.status(), first.timers.size], ['pending', 1]);
      await wait();
      assert.deepStrictEqual([first.status(), first.timers.size], ['synced', 0]);
      assert.strictEqual(hub.file(), correctedFile({ 1: 'x', 3: 'y', ...(!isFirstPush && { 2: 'before' }) }));
    });
  }

  it('and is not tried over and over where the file cannot be made', async () => {
    const { first, answered, wait } = await closedWithoutItsFile();
    first.hasRows = false;
    await answered();
    await wait();
    assert.deepStrictEqual([first.status(), first.timers.size], ['pending', 0]);
  });

  it('a view that was left does not put back what it knew of the branch', async () => {
    const { hub, phone, laptop, arrive, look, send } = await both({ isFirstPush: true });
    hub.isHeld = (what) => what === 'phone createPull answered';
    await send(phone, '1', 'p1');
    await look(laptop);
    await send(laptop, '2', 'l1');
    phone.leave();
    phone.open();
    await arrive();
    hub.isHeld = () => false;
    await arrive();
    await phone.close();
    await send(laptop, '2', 'l2');
    phone.open();
    await lookUntilNothingIsDue(hub, [phone, laptop]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l2' }));
  });

  it('a push answered after a look that has seen a newer one does not put the older back', async () => {
    const { hub, phone, laptop, arrive, look, send } = await both();
    await send(phone, '1', 'p1');
    hub.isHeld = (what) => ['phone putFile state answered', 'laptop putFile file'].includes(what);
    await send(phone, '1', 'p2');
    await look(laptop);
    await send(laptop, '2', 'l1');
    await look(phone);
    hub.isHeld = (what) => what === 'laptop putFile file';
    await arrive();
    hub.isHeld = () => false;
    await arrive();
    await send(laptop, '2', 'l2');
    await lookUntilNothingIsDue(hub, [phone, laptop]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p2', 2: 'l2' }));
  });

  it('nor does a read answered after a newer one', async () => {
    const { hub, phone, laptop, look, send } = await both({ isFirstPush: true });
    await send(laptop, '2', 'l1');
    hub.isHeld = (what) => what === 'phone getFileContent state answered';
    await send(phone, '1', 'p1');
    const [older] = hub.waiting;
    hub.isHeld = (what, request) => request === older;
    await send(laptop, '4', 'l2');
    await look(phone);
    await send(laptop, '4', 'l3');
    hub.isHeld = () => false;
    await lookUntilNothingIsDue(hub, [phone, laptop]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l1', 4: 'l3' }));
  });

  it('a file on its way when another device submits the PR is not sent after it', async () => {
    const { hub, phone, laptop, arrive, look, send } = await both();
    hub.isHeld = (what) => what === 'phone putFile file';
    await send(phone, '1', 'p1');
    await look(laptop);
    const submitted = laptop.engine.finalize();
    await arrive();
    await submitted;
    const { sha } = hub.files[FILE];
    hub.isHeld = () => false;
    await lookUntilNothingIsDue(hub, [phone]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l0' }));
    assert.deepStrictEqual([hub.files[FILE].sha, hub.prs[0].draft, phone.status()], [sha, false, 'synced']);
  });

  it('a device that could not make its file says nothing is waiting once the PR is submitted from another', async () => {
    const { phone, laptop, arrive, look, send } = await both();
    phone.hasRows = false;
    await send(phone, '1', 'p1');
    assert.strictEqual(phone.status(), 'pending');
    await look(laptop);
    const submitted = laptop.engine.finalize();
    await arrive();
    await submitted;
    await look(phone);
    assert.deepStrictEqual([phone.status(), phone.timers.size], ['synced', 0]);
  });

  it('nor does the one it did not wait for, at its next visit, take a submitted PR back to draft', async () => {
    const { hub, phone, laptop, arrive, look, send } = await both({ isFirstPush: true });
    hub.lose = (what) => (what === 'phone putFile file' ? 'on its way' : null);
    await send(phone, '1', 'p1');
    await phone.close();
    await arrive();
    hub.lose = () => null;
    await look(laptop);
    await send(laptop, '2', 'l1');
    const submitted = laptop.engine.finalize();
    await arrive();
    await submitted;
    const { sha } = hub.files[FILE];
    phone.open();
    await lookUntilNothingIsDue(hub, [phone]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l1' }));
    assert.deepStrictEqual([hub.files[FILE].sha, hub.prs[0].draft, phone.status()], [sha, false, 'ready']);
  });

  it('a correction sent as another device submits the PR goes with it', async () => {
    const { hub, phone, laptop, arrive, look, send } = await both({ isFirstPush: true });
    await send(phone, '1', 'p0');
    hub.isHeld = (what) => ['phone putFile file', 'laptop putFile file'].includes(what);
    await send(phone, '1', 'p1');
    const submitted = phone.engine.finalize();
    await look(laptop);
    await send(laptop, '2', 'l1');
    hub.isHeld = (what) => what === 'laptop putFile file';
    await arrive();
    await submitted;
    hub.isHeld = () => false;
    await lookUntilNothingIsDue(hub, [phone, laptop]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l1' }));
    assert.deepStrictEqual([hub.files[STATE], hub.prs[0].draft], [undefined, false]);
  });

  it('submitting takes in what another device has sent since the last look', async () => {
    const { hub, phone, laptop, arrive, send } = await both();
    await send(phone, '1', 'p1');
    const sent = hub.commits.length;
    const submitted = laptop.engine.finalize();
    await arrive();
    await submitted;
    assert.strictEqual(hub.commits.length, sent + 1, 'the state file taken away, and nothing sent again');
    assert.deepStrictEqual(laptop.edits(), { 1: 'p1', 2: 'l0' });
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l0' }));
    assert.deepStrictEqual([hub.files[STATE], hub.prs[0].draft], [undefined, false]);
  });

  // The laptop has gone on since the phone looked last, and has submitted the PR.
  async function submittedFromTheLaptop() {
    const all = await both();
    await all.send(all.laptop, '2', 'l1');
    await all.send(all.laptop, '4', 'l2');
    await all.submit(all.laptop);
    all.sent = all.hub.commits.length;
    return all;
  }
  const SUBMITTED = { 1: 'p0', 2: 'l1', 4: 'l2' };
  const WITH_ONE_MORE = { 1: 'p0', 2: 'l1', 3: 'p1', 4: 'l2' };
  function assertGoesOnWith(hub, edits, dev) {
    assert.deepStrictEqual([hub.state(), hub.file(), hub.prs[0].draft], [edits, correctedFile(edits), true]);
    assert.deepStrictEqual([dev.edits(), dev.status()], [edits, 'synced']);
  }

  for (const [name, prepare] of [
    ['has not looked since', async ({ phone }) => phone],
    ['has looked since', async ({ phone, look }) => { await look(phone); return phone; }],
    ['has never seen the talk', async ({ hub, arrive }) => { const tablet = device(hub, 'tablet'); await arrive(); return tablet; }],
  ]) {
    it('a correction made after the PR was submitted, on a device that ' + name + ', joins what was submitted', async () => {
      const all = await submittedFromTheLaptop(), { hub, laptop, look, send } = all;
      const other = await prepare(all);
      await send(other, '3', 'p1');
      await look(laptop);
      assert.deepStrictEqual([hub.file(), other.edits(), laptop.edits()], [correctedFile(WITH_ONE_MORE), WITH_ONE_MORE, WITH_ONE_MORE]);
      assert.deepStrictEqual([hub.prs[0].draft, other.status(), laptop.status()], [true, 'synced', 'synced']);
    });
  }

  for (const [name, fail] of [
    ['the answer to it is lost', ({ hub, send }) => { hub.lose = (what) => (what === 'phone putFile state' ? 'on its way back' : null); return send; }],
    ['the page is closed before the answer', ({ hub, phone, send }) => async (...typed) => {
      hub.isHeld = (what) => what === 'phone putFile state answered';
      await send(...typed);
      await phone.close();
    }],
    ['what was submitted cannot be read', ({ hub, send }) => { hub.lose = (what) => (/getFileVersions/.test(what) ? 'on its way' : null); return send; }],
  ]) {
    it('nor is it taken out of the file where ' + name, async () => {
      const all = await submittedFromTheLaptop(), { hub, phone, laptop } = all;
      await fail(all)(phone, '3', 'p1');
      assert.strictEqual(hub.file(), correctedFile(SUBMITTED));
      hub.lose = () => null;
      hub.isHeld = () => false;
      if (phone.page.isClosed) phone.open();
      await lookUntilNothingIsDue(hub, [phone, laptop]);
      assert.deepStrictEqual([hub.file(), phone.edits(), laptop.edits()], [correctedFile(WITH_ONE_MORE), WITH_ONE_MORE, WITH_ONE_MORE]);
      assert.strictEqual(hub.prs[0].draft, true);
    });
  }

  for (const name of ['its page', 'another tab']) {
    it('nor is it left out of the state file where ' + name + ' is looked at before the answer', async () => {
      const { hub, phone, arrive, look, send } = await submittedFromTheLaptop();
      const looked = name === 'its page' ? phone : device(hub, 'tab', phone.storage);
      await arrive();
      hub.isHeld = (what) => what === 'phone putFile state answered';
      await send(phone, '3', 'p1');
      await look(looked);
      hub.isHeld = () => false;
      await arrive();
      assertGoesOnWith(hub, WITH_ONE_MORE, phone);
    });
  }

  for (const isClosed of [false, true]) {
    it('nor put back to an older text by a push sent before the last look' + (isClosed ? ', on a page closed since' : ''), async () => {
      const { hub, phone, laptop, arrive, look, send, submit } = await both();
      hub.isHeld = (what) => what === 'phone putFile state';
      await send(phone, '3', 'p1');
      await send(laptop, '2', 'l1');
      await look(phone);
      await submit(laptop);
      if (isClosed) await phone.close();
      hub.isHeld = () => false;
      await arrive();
      if (isClosed) {
        phone.open();
        await lookUntilNothingIsDue(hub, [phone]);
      }
      assertGoesOnWith(hub, { 1: 'p0', 2: 'l1', 3: 'p1' }, phone);
    });
  }

  it('the first correction of a device that knows of no PR yet makes it a draft again', async () => {
    const { hub, phone, laptop, arrive, send, submit } = await both({ isFirstPush: true });
    await send(phone, '1', 'p0');
    hub.isHeld = (what) => what === 'laptop putFile state';
    await send(laptop, '2', 'l0');
    await submit(phone);
    hub.isHeld = () => false;
    await arrive();
    assertGoesOnWith(hub, { 1: 'p0', 2: 'l0' }, laptop);
  });

  it('nor is a PR taken for a draft that was submitted again since this device made it one', async () => {
    const { hub, phone, laptop, look, send, submit } = await submittedFromTheLaptop();
    await look(phone);
    hub.lose = (what) => (what === 'phone putFile state' ? 'on its way' : null);
    await send(phone, '3', 'p1');
    hub.lose = () => null;
    await send(laptop, '4', 'l3');
    await submit(laptop);
    await lookUntilNothingIsDue(hub, [phone]);
    assertGoesOnWith(hub, { ...WITH_ONE_MORE, 4: 'l3' }, phone);
  });

  it('nor one that was still a draft when the page was opened', async () => {
    const { hub, laptop, arrive, send } = await both();
    hub.isHeld = (what) => what === 'laptop markPullReady';
    laptop.engine.finalize();
    await arrive();
    const tablet = device(hub, 'tablet');
    await arrive();
    hub.isHeld = () => false;
    await arrive();
    await send(tablet, '3', 't1');
    assertGoesOnWith(hub, { 1: 'p0', 2: 'l0', 3: 't1' }, tablet);
  });

  it('a state file made anew just before the history is read is no submitted one', async () => {
    const { hub, phone, laptop, arrive, look, send } = await submittedFromTheLaptop();
    await look(phone);
    hub.isHeld = (what) => what === 'phone getFileVersions state';
    await send(phone, '3', 'p1');
    await send(laptop, '4', 'l3');
    hub.isHeld = () => false;
    await arrive();
    assertGoesOnWith(hub, { ...WITH_ONE_MORE, 4: 'l3' }, phone);
  });

  it('a look in the middle of a submission leaves the chip at work', async () => {
    const { hub, laptop, arrive, look } = await both();
    hub.isHeld = (what) => what === 'laptop markPullReady';
    laptop.engine.finalize();
    await arrive();
    await look(laptop);
    assert.strictEqual(laptop.status(), 'syncing');
    hub.isHeld = () => false;
    await arrive();
    assert.strictEqual(laptop.status(), 'ready');
  });

  it('the device it was submitted from can submit it again once another has gone on, after a reload too', async () => {
    const { phone, laptop, arrive, look, send, submit } = await submittedFromTheLaptop();
    const says = () => { const { status, isSubmitted } = laptop.engine.getInfo(); return [status, isSubmitted]; };
    assert.deepStrictEqual(says(), ['ready', true]);
    await send(phone, '3', 'p1');
    await look(laptop);
    assert.deepStrictEqual(says(), ['synced', false]);
    const reload = async () => { await laptop.close(); laptop.open(); await arrive(); };
    await reload();
    assert.deepStrictEqual(says(), ['synced', false]);
    await submit(phone);
    await look(laptop);
    assert.deepStrictEqual(says(), ['ready', true], 'submitted from the other one this time');
    await reload();
    assert.deepStrictEqual(says(), ['ready', true]);
  });

  it('a push whose answer was lost, with nothing submitted before it, is finished with the corrected file alone', async () => {
    const { hub, phone, send } = await both();
    const sent = hub.commits.length;
    hub.lose = (what) => (what === 'phone putFile state' ? 'on its way back' : null);
    await send(phone, '3', 'p1');
    hub.lose = () => null;
    await lookUntilNothingIsDue(hub, [phone]);
    assert.deepStrictEqual([hub.commits.slice(sent), hub.file()], [[STATE, FILE], correctedFile({ 1: 'p0', 2: 'l0', 3: 'p1' })]);
  });

  it('and what was submitted is not put back over what its device has sent since', async () => {
    const { hub, phone, laptop, look, send } = await submittedFromTheLaptop();
    hub.isHeld = (what) => what === 'phone getFileVersions state answered';
    await send(phone, '3', 'p1');
    await look(laptop);
    await send(laptop, '2', 'l3');
    hub.isHeld = () => false;
    await lookUntilNothingIsDue(hub, [phone, laptop]);
    const all = { ...WITH_ONE_MORE, 2: 'l3' };
    assert.deepStrictEqual([hub.file(), phone.edits(), laptop.edits()], [correctedFile(all), all, all]);
  });

  it('nor over what another tab has sent and submitted since', async () => {
    const { hub, phone, arrive, look, send, submit } = await submittedFromTheLaptop();
    const tab = device(hub, 'tab', phone.storage);
    await arrive();
    hub.isHeld = (what) => what === 'phone getFileVersions state answered';
    await look(phone);
    await send(phone, '3', 'p1');
    await send(tab, '2', 't1');
    await submit(tab);
    hub.isHeld = () => false;
    await lookUntilNothingIsDue(hub, [phone, tab]);
    const all = { ...WITH_ONE_MORE, 2: 't1' };
    assert.deepStrictEqual([hub.file(), phone.edits(), tab.edits()], [correctedFile(all), all, all]);
  });

  it('nor is a push whose answer was lost put back, for a moment even, over what another tab has sent since', async () => {
    const { hub, phone, arrive, look, send } = await both();
    const tab = device(hub, 'tab', phone.storage);
    await arrive();
    hub.lose = (what) => (what === 'phone putFile state' ? 'on its way back' : null);
    await send(phone, '3', 'p1');
    hub.lose = () => null;
    hub.isHeld = (what) => what === 'phone getFileVersions state answered';
    await look(phone);
    await send(tab, '3', 't1');
    hub.isHeld = () => false;
    await arrive();
    assert.deepStrictEqual(phone.edits(), { 1: 'p0', 2: 'l0', 3: 't1' });
  });

  function holdTheFirst(hub, name) {
    let first = null;
    hub.isHeld = (what, request) => what === name && request === (first = first || request);
  }

  it('nor is an older text put back by a look taken before a submission and answered after it', async () => {
    const { hub, phone, arrive, look, send, submit } = await both();
    await submit(phone);
    hub.isHeld = (what) => what === 'phone putFile state answered';
    await send(phone, '3', 'p1');
    holdTheFirst(hub, 'phone getFileContent state answered');
    await look(phone);
    await send(phone, '3', 'p2');
    await submit(phone);
    hub.isHeld = () => false;
    await arrive();
    assert.deepStrictEqual(phone.edits(), { 1: 'p0', 2: 'l0', 3: 'p2' });
  });

  it('nor does such a look, with nothing typed since, bring back the file that was submitted', async () => {
    const { hub, phone, arrive, look, submit } = await both();
    holdTheFirst(hub, 'phone getFileContent state answered');
    await look(phone);
    await submit(phone);
    hub.isHeld = () => false;
    await arrive();
    assert.strictEqual(phone.status(), 'ready');
  });

  it('nor where the device has taken back all it had seen', async () => {
    const { hub, phone, look } = await submittedFromTheLaptop();
    await look(phone);
    phone.type('1', null);
    phone.type('2', null);
    await lookUntilNothingIsDue(hub, [phone]);
    assert.deepStrictEqual([hub.file(), phone.edits(), hub.prs.map((pr) => pr.state)], [correctedFile({ 4: 'l2' }), { 4: 'l2' }, ['open']]);
  });

  for (const name of ['phone', 'tablet']) {
    it('nor where the PR was closed since and its branch left, on a device that has ' + (name === 'phone' ? 'seen it' : 'not'), async () => {
      const { hub, phone, arrive, send } = await submittedFromTheLaptop();
      hub.prs[0].state = 'closed';
      const other = name === 'phone' ? phone : device(hub, name);
      await arrive();
      await send(other, '3', 'p1');
      assert.deepStrictEqual([hub.file(), other.edits(), other.status()], [correctedFile(WITH_ONE_MORE), WITH_ONE_MORE, 'synced']);
      assert.deepStrictEqual(hub.prs.map(({ state, draft }) => [state, draft]), [['open', true], ['closed', false]]);
    });
  }

  it('a letter typed and taken back on another device leaves the PR submitted', async () => {
    const { hub, sent, arrive } = await submittedFromTheLaptop();
    const tablet = device(hub, 'tablet');
    await arrive();
    tablet.type('3', 'x');
    tablet.type('3', null);
    await lookUntilNothingIsDue(hub, [tablet]);
    assert.deepStrictEqual([hub.prs.map(({ state, draft }) => [state, draft]), hub.commits.length - sent, tablet.status()], [[['open', false]], 0, 'ready']);
  });

  it('a correction sent while its page is still opening is sent once', async () => {
    const hub = github(), phone = device(hub, 'phone');
    phone.type('1', 'x');
    phone.engine.flush();
    await lookUntilNothingIsDue(hub, [phone]);
    assert.deepStrictEqual([hub.commits, phone.status()], [[STATE, FILE], 'synced']);
  });
});

async function corrected() {
  const hub = github(), phone = device(hub, 'phone');
  const arrive = () => hub.deliverAllButTheHeld();
  const send = async (dev, i, text) => { dev.type(i, text); dev.engine.flush(); await arrive(); };
  const open = async (name) => { const dev = device(hub, name); await arrive(); return dev; };
  const reload = async (dev) => { await dev.close(); dev.open(); await arrive(); };
  const assertHolds = (edits, dev = phone) => assert.deepStrictEqual([hub.file(), dev.status()], [correctedFile(edits), 'synced']);
  await arrive();
  await send(phone, '1', 'p1');
  return { hub, phone, arrive, send, open, reload, assertHolds };
}

describe('what main has changed in the corrected file', () => {
  it('stays in a PR made anew by another device that was closed before its own file went out', async () => {
    const { hub, phone, arrive, send, open, assertHolds } = await corrected();
    const laptop = await open('laptop');
    await send(laptop, '2', 'l1');
    await laptop.close();
    hub.merge();
    // The new branch has the very file the laptop had sent last.
    hub.lose = (what) => (what === 'phone putFile file' ? 'on its way' : null);
    await send(phone, '3', 'p2');
    await phone.close();
    await arrive();
    hub.lose = () => null;
    laptop.open();
    await arrive();
    await send(laptop, '4', 'l2');
    assertHolds({ 1: 'p1', 2: 'l1', 3: 'p2', 4: 'l2' }, laptop);
  });

  for (const isOpenedAgain of [false, true]) {
    it('stays once main is taken in, though the branch had it already' + (isOpenedAgain ? ', and the page is opened again' : ''), async () => {
      const { hub, phone, send, reload, assertHolds } = await corrected();
      hub.changeOnMain({ 1: 'p1' });
      hub.updateBranch();
      if (isOpenedAgain) await reload(phone);
      await send(phone, '2', 'p2');
      assertHolds({ 1: 'p1', 2: 'p2' });
    });
  }

  it('stays where it was taken in while a file had yet to go out, and the page is opened again', async () => {
    const { hub, phone, arrive, send, assertHolds } = await corrected();
    hub.lose = (what) => (what === 'phone putFile file' ? 'on its way' : null);
    await send(phone, '2', 'p2');
    await phone.close();
    await arrive();
    hub.changeOnMain({ 1: 'p1' });
    hub.updateBranch();
    hub.lose = () => null;
    phone.open();
    await arrive();
    await lookUntilNothingIsDue(hub, [phone]);
    assertHolds({ 1: 'p1', 2: 'p2' });
  });

  for (const isOpenedAgain of [false, true]) {
    it('leaves what was committed by hand where main was taken in without it' + (isOpenedAgain ? ', and the page is opened again' : ''), async () => {
      const { hub, phone, send, reload, assertHolds } = await corrected();
      hub.repair({ 6: 'repair', 7: 'repair' });
      hub.changeOnMain({ 6: 'on main', 8: 'on main' });
      // Whoever takes it in keeps the branch's own 6.
      hub.updateBranch();
      if (isOpenedAgain) await reload(phone);
      await send(phone, '2', 'p2');
      assertHolds({ 1: 'p1', 2: 'p2', 6: 'repair', 7: 'repair', 8: 'on main' });
      await send(phone, '3', 'p3');
      assertHolds({ 1: 'p1', 2: 'p2', 3: 'p3', 6: 'repair', 7: 'repair', 8: 'on main' });
    });
  }

  it('can be changed again by hand, on the branch it was taken into', async () => {
    const { hub, phone, send, reload, assertHolds } = await corrected();
    hub.repair({ 7: 'repair' });
    hub.changeOnMain({ 6: 'on main' });
    hub.updateBranch();
    hub.repair({ 6: 'on main, mended' });
    await send(phone, '2', 'p2');
    assertHolds({ 1: 'p1', 2: 'p2', 6: 'on main, mended', 7: 'repair' });
    await reload(phone);
    await send(phone, '3', 'p3');
    assertHolds({ 1: 'p1', 2: 'p2', 3: 'p3', 6: 'on main, mended', 7: 'repair' });
  });
});

describe('what somebody has changed in the corrected file by a commit of their own', () => {
  it('stays there with every correction sent after it, at the next visit too', async () => {
    const { hub, phone, send, reload, assertHolds } = await corrected();
    hub.repair({ 7: 'repair' });
    await send(phone, '2', 'p2');
    assertHolds({ 1: 'p1', 2: 'p2', 7: 'repair' });
    await send(phone, '3', 'p3');
    assertHolds({ 1: 'p1', 2: 'p2', 3: 'p3', 7: 'repair' });
    await reload(phone);
    await send(phone, '4', 'p4');
    assertHolds({ 1: 'p1', 2: 'p2', 3: 'p3', 4: 'p4', 7: 'repair' });
  });

  it('stays in the correction it was made in, until that one is corrected again', async () => {
    const { hub, phone, send, assertHolds } = await corrected();
    hub.repair({ 1: 'p1.' });
    await send(phone, '2', 'p2');
    assertHolds({ 1: 'p1.', 2: 'p2' });
    await send(phone, '1', 'p1 again');
    assertHolds({ 1: 'p1 again', 2: 'p2' });
  });

  it('stays whatever else was committed since, by the page or by hand', async () => {
    const { hub, phone, send, assertHolds } = await corrected();
    hub.repair({ 7: 'repair' });
    hub.repair({ 8: 'repair' });
    await send(phone, '2', 'p2');
    hub.repair({ 7: 'repair of the repair', 9: 'repair' });
    await send(phone, '3', 'p3');
    assertHolds({ 1: 'p1', 2: 'p2', 3: 'p3', 7: 'repair of the repair', 8: 'repair', 9: 'repair' });
  });

  it('stays where another device goes on, one that knows the branch or one that does not', async () => {
    const { hub, phone, send, open, assertHolds } = await corrected();
    const laptop = await open('laptop');
    await send(laptop, '2', 'l1');
    hub.repair({ 7: 'repair' });
    await send(phone, '3', 'p2');
    await send(laptop, '4', 'l2');
    assertHolds({ 1: 'p1', 2: 'l1', 3: 'p2', 4: 'l2', 7: 'repair' }, laptop);
    const tablet = await open('tablet');
    await send(tablet, '5', 't1');
    assertHolds({ 1: 'p1', 2: 'l1', 3: 'p2', 4: 'l2', 5: 't1', 7: 'repair' }, tablet);
  });

  it('stays where the PR was submitted before it, and a correction takes it back to draft', async () => {
    const { hub, phone, arrive, send, assertHolds } = await corrected();
    const submitted = phone.engine.finalize();
    await arrive();
    await submitted;
    hub.repair({ 7: 'repair' });
    await send(phone, '2', 'p2');
    assertHolds({ 1: 'p1', 2: 'p2', 7: 'repair' });
    assert.strictEqual(hub.prs[0].draft, true);
  });

  it('stays where it was made while a correction was on its way', async () => {
    const { hub, phone, arrive, send, assertHolds } = await corrected();
    hub.isHeld = (what) => what === 'phone putFile file';
    await send(phone, '2', 'p2');
    hub.repair({ 7: 'repair' });
    hub.isHeld = () => false;
    await arrive();
    assertHolds({ 1: 'p1', 2: 'p2', 7: 'repair' });
  });

  it('stays where it was made once the commits had been listed', async () => {
    const { hub, phone, arrive, send, assertHolds } = await corrected();
    hub.repair({ 7: 'repair' });
    hub.isHeld = (what) => what === 'phone getFileContent file';
    await send(phone, '2', 'p2');
    hub.repair({ 8: 'repair' });
    hub.isHeld = () => false;
    await arrive();
    assertHolds({ 1: 'p1', 2: 'p2', 7: 'repair', 8: 'repair' });
  });

  it('stays where the page is closed at once, and the correction follows at the next visit', async () => {
    const { hub, phone, arrive, send, reload, assertHolds } = await corrected();
    hub.repair({ 7: 'repair' });
    await send(phone, '2', 'p2');
    await reload(phone);
    phone.type('3', 'p3');
    await phone.close();
    await arrive();
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'p2', 7: 'repair' }));
    phone.open();
    await lookUntilNothingIsDue(hub, [phone]);
    assertHolds({ 1: 'p1', 2: 'p2', 3: 'p3', 7: 'repair' });
  });

  for (const request of ['getFileCommits', 'getFileContent file']) {
    it('is not written over while it cannot be read: ' + request, async () => {
      const { hub, phone, send, assertHolds } = await corrected();
      hub.repair({ 7: 'repair' });
      hub.lose = (what) => (what.includes(request) ? 'on its way' : null);
      await send(phone, '2', 'p2');
      assert.deepStrictEqual([hub.file(), phone.status()], [correctedFile({ 1: 'p1', 7: 'repair' }), 'pending']);
      hub.lose = () => null;
      await lookUntilNothingIsDue(hub, [phone]);
      assertHolds({ 1: 'p1', 2: 'p2', 7: 'repair' });
    });
  }

  it('is told from what main has had before the branch, which a correction may take back', async () => {
    const hub = github();
    hub.changeOnMain({ 1: 'older' });
    hub.changeOnMain({ 1: undefined });
    const phone = device(hub, 'phone');
    await hub.deliverAllButTheHeld();
    for (const [i, text] of [['1', 'older'], ['2', 'p2']]) {
      phone.type(i, text);
      phone.engine.flush();
      await hub.deliverAllButTheHeld();
      hub.repair({ 7: 'repair' });
    }
    phone.type('3', 'p3');
    phone.engine.flush();
    await hub.deliverAllButTheHeld();
    assert.strictEqual(hub.file(), correctedFile({ 1: 'older', 2: 'p2', 3: 'p3', 7: 'repair' }));
  });

  it('keeps the PR open where every correction is taken back', async () => {
    const { hub, phone, assertHolds } = await corrected();
    hub.repair({ 7: 'repair' });
    phone.type('1', null);
    await lookUntilNothingIsDue(hub, [phone]);
    assertHolds({ 7: 'repair' });
    assert.deepStrictEqual(hub.prs.map((pr) => pr.state), ['open']);
  });

  it('keeps it open where there is no telling yet, for want of the rows to make the file of', async () => {
    const { hub, phone, send, assertHolds } = await corrected();
    hub.repair({ 7: 'repair' });
    phone.hasRows = false;
    await send(phone, '1', null);
    assert.deepStrictEqual([hub.prs.map((pr) => pr.state), phone.status()], [['open'], 'pending']);
    phone.hasRows = true;
    await lookUntilNothingIsDue(hub, [phone]);
    assertHolds({ 7: 'repair' });
  });

  for (const isListed of [false, true]) {
    for (const [what, byHand] of [
      ['was made in a correction taken back since', [{ 1: 'p1.' }]],
      ['took that correction back itself', [{ 1: undefined }]],
      ['has been taken back by hand as well', [{ 7: 'repair' }, { 7: undefined }]],
    ]) {
      it('leaves no PR open once every correction is taken back, where it ' + what + (isListed ? ', known here before' : ''), async () => {
        const { hub, phone, send } = await corrected();
        byHand.forEach(hub.repair);
        hub.changeOnMain({ 9: 'on main' });
        if (isListed) {
          await send(phone, '2', 'p2');
          phone.type('2', null);
        }
        phone.type('1', null);
        await lookUntilNothingIsDue(hub, [phone]);
        assert.deepStrictEqual([hub.prs.map((pr) => pr.state), hub.files, phone.status()], [['closed'], null, 'idle']);
      });
    }
  }

  it('leaves no PR open once every correction is taken back and main has it too', async () => {
    const { hub, phone, send } = await corrected();
    hub.repair({ 7: 'repair' });
    phone.type('1', null);
    await lookUntilNothingIsDue(hub, [phone]);
    assert.deepStrictEqual([hub.prs.map((pr) => pr.state), phone.status()], [['open'], 'synced']);
    hub.changeOnMain({ 7: 'repair' });
    await send(phone, '1', 'p1');
    phone.type('1', null);
    await lookUntilNothingIsDue(hub, [phone]);
    assert.deepStrictEqual([hub.prs.map((pr) => pr.state), hub.files, phone.status()], [['closed'], null, 'idle']);
  });

  it('leaves none open over what main had changed before the branch, and since its page was opened', async () => {
    const hub = github(), phone = device(hub, 'phone');
    await hub.deliverAllButTheHeld();
    hub.changeOnMain({ 8: 'on main' });
    phone.type('1', 'p1');
    await lookUntilNothingIsDue(hub, [phone]);
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 8: 'on main' }));
    hub.repair({ 7: 'repair' });
    hub.repair({ 7: undefined });
    hub.changeOnMain({ 9: 'on main since' });
    phone.type('1', null);
    await lookUntilNothingIsDue(hub, [phone]);
    assert.deepStrictEqual([hub.prs.map((pr) => pr.state), hub.files, phone.status()], [['closed'], null, 'idle']);
  });

  it('is not put in again once it has been taken back by hand', async () => {
    const { hub, phone, send, assertHolds } = await corrected();
    hub.repair({ 7: 'repair' });
    hub.lose = (what) => (what === 'phone getFileContent file' ? 'on its way' : null);
    await send(phone, '2', 'p2');
    assert.strictEqual(phone.status(), 'pending');
    hub.repair({ 7: undefined });
    hub.lose = () => null;
    await lookUntilNothingIsDue(hub, [phone]);
    assertHolds({ 1: 'p1', 2: 'p2' });
  });

  it('is not put in again where another tab has heard of it and it was taken back before the file on its way arrived', async () => {
    const { hub, phone, arrive, send, assertHolds } = await corrected();
    const laptop = device(hub, 'laptop', phone.storage);
    await arrive();
    hub.isHeld = (what) => what === 'phone putFile file';
    await send(phone, '2', 'p2');
    hub.repair({ 7: 'repair' });
    await send(laptop, '3', 'l3');
    // The very version that file is to replace.
    hub.repair({ 2: undefined, 3: undefined, 7: undefined });
    hub.isHeld = () => false;
    await arrive();
    await send(phone, '1', 'p1 again');
    assertHolds({ 1: 'p1 again' });
  });

  for (const [what, act, left] of [
    ['is not put in again where it is taken back by hand', ({ hub }) => hub.repair({ 7: undefined }), [correctedFile({}), 'synced']],
    ['opens no other PR where its own is closed', ({ hub }) => { hub.files = null; hub.prs[0].state = 'closed'; }, [null, 'idle']],
  ]) {
    it(what + ' while the file without any correction is on its way', async () => {
      const all = await corrected(), { hub, phone, arrive, send } = all;
      hub.repair({ 7: 'repair' });
      hub.isHeld = (what) => what === 'phone putFile state';
      await send(phone, '1', null);
      act(all);
      hub.isHeld = () => false;
      await arrive();
      await lookUntilNothingIsDue(hub, [phone]);
      assert.deepStrictEqual([hub.files && hub.file(), phone.status(), hub.prs.length], [...left, 1]);
    });
  }

  it('opens no other PR where another tab has closed it while this one was finding out what is in it', async () => {
    const { hub, phone, arrive, send } = await corrected();
    const laptop = device(hub, 'laptop', phone.storage);
    await arrive();
    hub.repair({ 7: 'repair' });
    hub.isHeld = (what) => what === 'phone getFileContent file';
    await send(phone, '1', null);
    hub.repair({ 7: undefined });
    await send(laptop, '2', 'l2');
    await send(laptop, '2', null);
    assert.strictEqual(hub.files, null);
    hub.isHeld = () => false;
    await lookUntilNothingIsDue(hub, [phone, laptop]);
    assert.deepStrictEqual([hub.files, hub.prs.length, phone.status()], [null, 1, 'idle']);
  });

  it('is not taken for the file a device was closed before it had sent', async () => {
    const { hub, phone, arrive, send, open } = await corrected();
    const laptop = await open('laptop');
    hub.isHeld = (what) => what === 'phone putFile state answered';
    await send(phone, '2', 'p2');
    await phone.close();
    hub.isHeld = () => false;
    await arrive();
    hub.repair({ 7: 'repair' });
    const submitted = laptop.engine.finalize();
    await arrive();
    await submitted;
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'p2', 7: 'repair' }));
    assert.deepStrictEqual([hub.files[STATE], hub.prs[0].draft], [undefined, false]);
  });

  it('is not carried into the PR of a branch made anew', async () => {
    const { hub, phone, send, assertHolds } = await corrected();
    hub.repair({ 7: 'repair' });
    await send(phone, '2', 'p2');
    hub.files = null;
    hub.prs[0].state = 'closed';
    await lookUntilNothingIsDue(hub, [phone]);
    await send(phone, '3', 'p3');
    assertHolds({ 1: 'p1', 2: 'p2', 3: 'p3' });
  });

  it('opens no other PR once its own is closed and no correction is left', async () => {
    const { hub, phone, send } = await corrected();
    hub.repair({ 7: 'repair' });
    await send(phone, '2', 'p2');
    hub.files = null;
    hub.prs[0].state = 'closed';
    await lookUntilNothingIsDue(hub, [phone]);
    phone.type('1', null);
    phone.type('2', null);
    await lookUntilNothingIsDue(hub, [phone]);
    assert.deepStrictEqual([hub.files, hub.prs.length, phone.status()], [null, 1, 'idle']);
  });
});

describe('a correction that another device has changed since, once the PR has merged', () => {
  async function changedOnTheLaptop(text, { isSubmitted = false, isRepaired = false } = {}) {
    const made = await corrected(), { hub, phone, arrive, send, open } = made;
    await send(phone, '2', 'p2');
    const laptop = await open('laptop');
    if (isRepaired) hub.repair({ 7: 'repair' });
    await send(laptop, '2', text);
    if (isSubmitted) laptop.engine.finalize();
    await arrive();
    if (isSubmitted) assert.strictEqual(hub.files[STATE], undefined);
    return { ...made, laptop, look: async (dev = phone) => { dev.look(); await arrive(); } };
  }

  for (const [what, text] of [['reworded', 'l1'], ['taken back', undefined]]) for (const isSubmitted of [true, false]) for (const isRepaired of [true, false]) {
    it([what, isSubmitted ? 'submitted' : 'merged as a draft', isRepaired ? 'after a repair by hand' : ''].filter(Boolean).join(', ')
      + ': does not go out again as it was', async () => {
      const { hub, phone, send, look } = await changedOnTheLaptop(text || null, { isSubmitted, isRepaired });
      const merged = { 1: 'p1', 2: text, ...(isRepaired && { 7: 'repair' }) };
      assert.strictEqual(hub.file(), correctedFile(merged));
      hub.merge();
      await look();
      assert.deepStrictEqual([phone.edits(), phone.status()], [{}, 'idle']);
      await send(phone, '3', 'p3');
      assert.strictEqual(hub.file(), correctedFile({ ...merged, 3: 'p3' }));
    });
  }

  it('nor where somebody had changed it further', async () => {
    const { hub, phone, look } = await changedOnTheLaptop('l1');
    hub.repair({ 2: 'l1, repaired' });
    hub.merge();
    await look();
    assert.deepStrictEqual([phone.edits(), phone.status()], [{}, 'idle']);
  });

  it('nor where the next one is made there before a look', async () => {
    const { hub, phone, send } = await changedOnTheLaptop('l1');
    hub.merge();
    await send(phone, '3', 'p3');
    assert.deepStrictEqual([hub.file(), hub.state()], [correctedFile({ 1: 'p1', 2: 'l1', 3: 'p3' }), { 3: 'p3' }]);
  });

  it('is left to the device that has changed it where no file has it as it is now, and looking opens no PR for it', async () => {
    const { hub, phone, laptop, send, look } = await changedOnTheLaptop('l1');
    hub.lose = (what) => (what === 'laptop putFile file' ? 'on its way' : null);
    await send(laptop, '2', 'l2');
    hub.lose = () => null;
    assert.deepStrictEqual([hub.file(), hub.state()], [correctedFile({ 1: 'p1', 2: 'l1' }), { 1: 'p1', 2: 'l2' }]);
    hub.merge();
    for (const dev of [phone, laptop, phone]) await look(dev);
    assert.deepStrictEqual([phone, laptop].map((dev) => [dev.edits(), dev.status()]), [[{}, 'idle'], [{ 2: 'l2' }, 'pending']]);
    assert.deepStrictEqual([hub.files, laptop.timers.size], [null, 0]);
    await send(laptop, '2', 'l3');
    await look(phone);
    await send(phone, '3', 'p3');
    assert.strictEqual(hub.file(), correctedFile({ 1: 'p1', 2: 'l3', 3: 'p3' }));
  });

  it('takes back nothing that another tab has sent since, to the next PR', async () => {
    const { hub, phone, arrive, send } = await changedOnTheLaptop('l1');
    const second = device(hub, 'second tab', phone.storage);
    await arrive();
    await send(second, '4', 'p4');
    hub.merge();
    hub.isHeld = (what) => what === 'phone getFileVersions state';
    await send(phone, '3', 'p3');
    await send(second, '4', 'p5');
    assert.strictEqual(hub.prs.length, 2);
    hub.isHeld = () => false;
    await arrive();
    assert.deepStrictEqual([phone.edits(), hub.file()], [{ 3: 'p3', 4: 'p5' }, correctedFile({ 1: 'p1', 2: 'l1', 3: 'p3', 4: 'p5' })]);
  });

  it('nor what another tab has typed back since, and sent to the next PR', async () => {
    const { hub, phone, arrive, send } = await corrected();
    await send(phone, '2', 'p2');
    const second = device(hub, 'second tab', phone.storage);
    await arrive();
    hub.isHeld = (what) => what === 'phone putFile state';
    await send(phone, '3', 'p3');
    await send(second, '2', 'p4');
    hub.repair({ 1: 'p1, repaired' });
    hub.merge();
    hub.isHeld = (what) => what === 'phone getFileVersions state';
    await arrive();
    await send(second, '2', 'p2');
    assert.strictEqual(hub.prs.length, 2);
    hub.isHeld = () => false;
    await arrive();
    assert.deepStrictEqual([phone.edits(), hub.file()], [{ 2: 'p2' }, correctedFile({ 1: 'p1, repaired', 2: 'p2', 3: 'p3' })]);
  });

  it('goes out as it was typed here after that', async () => {
    const { hub, phone, send } = await changedOnTheLaptop('l1');
    hub.merge();
    await send(phone, '2', 'p3');
    assert.deepStrictEqual([hub.file(), hub.state()], [correctedFile({ 1: 'p1', 2: 'p3' }), { 2: 'p3' }]);
  });

  it('stays where it was typed here as it had been, and neither push had reached the file', async () => {
    const { hub, phone, arrive, send } = await corrected();
    for (const [lost, how, text] of [['phone putFile file', 'on its way', 'p2'], ['phone putFile state', 'on its way back', 'p3']]) {
      hub.lose = (what) => (what === lost ? how : null);
      await send(phone, '2', text);
    }
    hub.lose = () => null;
    phone.type('2', 'p2');
    hub.merge();
    phone.look();
    await arrive();
    assert.deepStrictEqual([phone.edits(), hub.main[0].files[FILE].content], [{ 2: 'p2' }, correctedFile({ 1: 'p1' })]);
  });

  it('does not come back where it was taken back here, its push unanswered', async () => {
    const { hub, phone, arrive, send } = await corrected();
    hub.lose = (what) => (what === 'phone putFile state' ? 'on its way back' : null);
    await send(phone, '2', 'p2');
    hub.lose = () => null;
    phone.type('2', null);
    hub.merge();
    phone.look();
    await arrive();
    assert.deepStrictEqual(phone.edits(), {});
  });
});

for (const isOneBrowser of [false, true]) describe(isOneBrowser ? 'two tabs at random' : 'two devices at random', () => {
  function randomFrom(seed) {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
    };
  }

  async function runAtRandom(seed, { isSubmitted = false, isRepaired = false, isMerged = false, wordings = null } = {}) {
    const random = randomFrom(seed);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const hub = github(), storage = isOneBrowser ? memStorage() : undefined;
    const devices = [device(hub, 'phone', storage), device(hub, 'laptop', storage)];
    const typed = {}, repaired = {};
    let typings = 0;
    const type = (dev, block, text) => { typed[block] = text; dev.type(block, text); };
    // Of the two blocks a device corrects, one always keeps a correction: with none left the PR is closed.
    const blocksOf = (dev) => (isOneBrowser || dev === devices[0] ? ['1', '3'] : ['2', '4']);
    const acts = {
      type(dev) { type(dev, pick(blocksOf(dev)), wordings ? pick(wordings) : 'text ' + (typings += 1)); },
      takeBack(dev) { type(dev, blocksOf(dev)[1], null); },
      timer(dev) { if (dev.timers.size) dev.fireTimer(pick([...dev.timers.keys()])); },
      look(dev) { dev.look(); },
      rowsArrive(dev) { dev.hasRows = true; },
      comeBack(dev) { dev.leave(); dev.open({ hasRows: random() < 0.7 }); },
      async reload(dev) { await dev.close(); dev.open({ hasRows: random() < 0.7 }); },
      ...(isSubmitted && { submit(dev) { dev.engine.finalize().catch(() => {}); } }),
      ...(isRepaired && { repair() {
        if (!hub.files) return;
        const repair = { [pick(['7', '8'])]: random() < 0.3 ? undefined : 'repair ' + (typings += 1) };
        hub.repair(repair);
        Object.assign(repaired, repair);
      } }),
      ...(isMerged && {
        mend() {
          if (!hub.files) return;
          const block = pick(['1', '2', '3', '4']), text = 'mended ' + (typings += 1);
          if (textsOf(hub.file())[block] === typed[block]) typed[block] = text;
          hub.repair({ [block]: text });
        },
        merge() { if (hub.files && hub.prs.some((pr) => pr.state === 'open')) hub.merge({ isSquashed: random() < 0.7 }); },
        changeOnMain() { hub.changeOnMain({ 6: 'on main ' + (typings += 1) }); },
        updateBranch() { if (hub.files && hub.log[0] !== hub.main[0]) hub.updateBranch(); },
        // The same as main has made, or something else.
        mendOfMain() { if (hub.files) hub.repair({ 6: random() < 0.5 ? textsOf(hub.main[0].files[FILE].content)[6] : 'mended ' + (typings += 1) }); },
      }),
    };
    const likely = Object.keys(acts).flatMap((act) => Array(1 + Math.floor(9 * random() * random())).fill(act));
    const lossRate = 0.4 * random() * random(), actRate = 0.2 + 0.5 * random();

    devices.forEach((dev) => type(dev, blocksOf(dev)[0], 'text ' + (typings += 1)));
    // A PR to merge.
    if (isMerged) await lookUntilNothingIsDue(hub, devices);
    hub.lose = () => (random() < lossRate ? pick(['on its way', 'on its way back']) : null);
    for (let step = 0; step < (isMerged ? 250 : 120); step++) {
      if (random() < actRate) await acts[pick(likely)](pick(devices));
      else if (hub.waiting.length) hub.waiting.splice(Math.floor(random() * hub.waiting.length), 1)[0].go();
      await settle();
    }
    hub.lose = () => null;
    devices.forEach(acts.rowsArrive);
    await lookUntilNothingIsDue(hub, devices);
    return { hub, devices, typed, repaired };
  }

  it('whatever is lost, late, left or closed, the corrected file ends up with every correction and an open PR', async () => {
    for (let seed = 1; seed <= 500; seed++) {
      const { hub, devices, typed } = await runAtRandom(seed);
      const [onPhone, onLaptop] = devices.map((dev) => dev.edits());
      const kept = Object.fromEntries(Object.entries(typed).filter(([, text]) => text !== null));
      // One taken back can return from another device, sent on by it before this one was told that it had arrived.
      const returned = isOneBrowser ? {} : onPhone;
      assert.deepStrictEqual({ seed, onPhone, onLaptop }, { seed, onPhone: { ...returned, ...kept }, onLaptop: onPhone });
      assert.strictEqual(hub.file(), correctedFile(onPhone), 'seed ' + seed);
      assert.strictEqual(hub.prs[0].state, 'open', 'seed ' + seed);
      assert.deepStrictEqual(devices.map((dev) => dev.status()), ['synced', 'synced'], 'seed ' + seed);
    }
  });

  it('nor does submitting the PR in the middle of it take a correction out of the file', async () => {
    for (let seed = 1; seed <= 500; seed++) {
      const { hub, typed } = await runAtRandom(seed, { isSubmitted: true });
      const inFile = Object.fromEntries(JSON.parse(hub.file()));
      const kept = Object.fromEntries(Object.entries(typed).filter(([, text]) => text !== null));
      assert.deepStrictEqual({ seed, ...inFile }, { seed, ...inFile, ...kept });
      assert.strictEqual(hub.prs[0].state, 'open', 'seed ' + seed);
      if (hub.state()) assert.deepStrictEqual([seed, hub.state(), hub.prs[0].draft], [seed, inFile, true]);
    }
  });

  if (isOneBrowser) it('nor does a merge lose a correction, or let one come back over what it was mended to', async () => {
    let merges = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const { hub, devices, typed } = await runAtRandom(seed, { isMerged: true });
      merges += hub.prs.filter((pr) => pr.merged).length;
      // Whatever was held back goes out with the next one.
      devices[0].type('5', 'one more');
      await lookUntilNothingIsDue(hub, devices);
      const inFile = textsOf(hub.file());
      const kept = Object.fromEntries(Object.entries(typed).filter(([, text]) => text !== null));
      assert.deepStrictEqual({ seed, ...inFile }, { seed, ...inFile, ...kept });
      assertNothingElseChanged(seed, hub);
    }
    assert.ok(merges > 50, merges + ' merges');
  });

  // Nor does a push change what nobody has corrected, whatever main and others have made of it.
  function assertNothingElseChanged(seed, hub) {
    const [there, sent] = [0, 1].map((i) => hub.replaced.map((files) => files[i]));
    assert.deepStrictEqual({ seed, sent }, { seed, sent: there });
    return sent.length;
  }

  if (!isOneBrowser) it('nor does a push change what nobody has corrected, whatever main and others have made of it', async () => {
    let pushes = 0;
    for (let seed = 1; seed <= 300; seed++) pushes += assertNothingElseChanged(seed, (await runAtRandom(seed, { isMerged: true })).hub);
    assert.ok(pushes > 1000, pushes + ' pushes');
  });

  if (isOneBrowser) it('nor one that brings an earlier wording back', async () => {
    for (let seed = 1; seed <= 500; seed++) {
      const { hub, devices, typed } = await runAtRandom(seed, { isMerged: true, wordings: ['one', 'another', 'a third'] });
      devices[0].type('5', 'one more');
      await lookUntilNothingIsDue(hub, devices);
      // Typed again as it is held, it gives way to what it was mended to, as it did before.
      const inFile = textsOf(hub.file()), lost = Object.keys(typed).filter((block) => typed[block] !== null && !(block in inFile));
      assert.deepStrictEqual({ seed, lost }, { seed, lost: [] });
    }
  });

  for (const isSubmitted of [false, true]) {
    it('nor does it take out what was committed by hand' + (isSubmitted ? ', the PR submitted or not' : ''), async () => {
      for (let seed = 1; seed <= 500; seed++) {
        const { hub, devices, typed, repaired } = await runAtRandom(seed, { isSubmitted, isRepaired: true });
        const kept = Object.fromEntries(Object.entries(typed).filter(([, text]) => text !== null));
        const { 7: seventh, 8: eighth, ...inFile } = Object.fromEntries(JSON.parse(hub.file()));
        assert.deepStrictEqual({ seed, 7: seventh, 8: eighth }, { seed, 7: undefined, 8: undefined, ...repaired });
        assert.deepStrictEqual({ seed, ...inFile }, { seed, ...inFile, ...kept });
        assert.strictEqual(hub.prs[0].state, 'open', 'seed ' + seed);
        if (!isSubmitted) assert.deepStrictEqual({ seed, ...devices[0].edits() }, { seed, ...inFile });
      }
    });
  }
});
