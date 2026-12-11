// The sweep's size read never asks a cloud or network mount anything.
//
// USED, AVAIL and USE% are not table data: for every filesystem it prints,
// findmnt asks that filesystem for its own numbers (statfs). On a FUSE mount
// the answer comes from a userspace server, and on a network mount from a
// round trip - so a slow or half-dead cloud mount leaves findmnt in D state
// inside fuse_statfs for minutes, which is the hung task the kernel reports
// and the sibling plugin reports as an engine code. The bar watches local
// drives, so it has no reason to ask, and the only place that can be decided
// is findmnt's own type filter: by the time a row is in the output, the stat
// has already happened. Mirrors memory-monitor/tests/cloud-mounts.test.mjs,
// the gauge's contract for the same rule.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.dirname(here);

// mounts.js is a Qt-importable JavaScript file (plain top-level functions), so
// it is loaded into a VM context instead of imported as an ES module.
function loadMounts() {
  const src = readFileSync(path.join(repo, "mounts.js"), "utf8");
  const ctx = { Math, Number, parseInt, isFinite, String, Array, RegExp, console };
  vm.runInNewContext(src, ctx);
  return ctx;
}

const Mounts = loadMounts();
const QML = readFileSync(path.join(repo, "MountMonitor.qml"), "utf8");

// Objects built inside the vm context have that context's prototypes, so
// assert.deepEqual rejects a list mounts.js built. Compare through JSON.
function same(actual, expected, message) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), JSON.parse(JSON.stringify(expected)), message);
}

// What the rig's own mount table's type column looked like, read with
// `findmnt -rn -u -o FSTYPE`: every pseudo filesystem, every local drive, and
// fuse / fuse.rclone / fuse.portal / fuse.gvfsd-fuse / fuse.pCloud.AppImage.
const RIG_TYPES = readFileSync(path.join(here, "fixtures", "findmnt-fstypes.txt"), "utf8");

// Local filesystem types, plus the pseudo filesystems findmnt prints alongside
// them. None of these may ever land in the exclusion: they are the rows the
// bar draws rings for - the read-only NTFS models partition included - and
// skipping one would take a drive off the bar.
const LOCAL_FSTYPES = [
  "btrfs", "ext2", "ext3", "ext4", "xfs", "f2fs", "zfs", "bcachefs", "jfs",
  "vfat", "exfat", "ntfs", "ntfs3", "squashfs", "erofs", "swap", "virtiofs",
  "overlay", "fusectl", "autofs", "bpf", "cgroup2", "configfs", "debugfs",
  "devpts", "efivarfs", "hugetlbfs", "mqueue", "nsfs", "pstore", "proc",
  "securityfs", "sysfs", "tracefs", "binfmt_misc", "tmpfs", "devtmpfs",
];

// The types the sweep must refuse to ask about: every FUSE shape, plus the
// kernel's network and cluster clients.
const CLOUD_FSTYPES = [
  "fuse", "fuse.rclone", "fuse.sshfs", "fuse.s3fs", "fuse.davfs", "fuse.portal",
  "fuse.gvfsd-fuse", "cifs", "smb", "smb3", "nfs", "nfs4", "9p", "sshfs",
  "ceph", "cephfs", "glusterfs", "lustre", "ocfs2", "gfs2", "davfs", "rclone",
  "s3fs",
];

// The size query as it shipped before the exclusion existed, rebuilt here so
// the live check has something honest to compare the filtered query against.
function unfilteredArgs() {
  return ["-rn", "-o", "SOURCE,TARGET,FSTYPE,USED,AVAIL,USE%,OPTIONS"];
}

function skipOf(seen) {
  const argv = Mounts.findmntArgs(seen);
  const at = argv.indexOf("-t");
  assert.notEqual(at, -1, "the size query carries findmnt's own type filter");
  assert.equal(argv[at + 2], undefined, "one flag pair, and nothing after it");
  return argv[at + 1].split(",").map(entry => entry.slice(2));
}

// ---------------------------------------------------------------------------
// 1. The argv: the same fixed query, plus findmnt's negated type list
// ---------------------------------------------------------------------------

test("the size query is the same fixed query, with a negated type list on the end", () => {
  const argv = Mounts.findmntArgs();
  same(argv.slice(0, 3), ["-rn", "-o", "SOURCE,TARGET,FSTYPE,USED,AVAIL,USE%,OPTIONS"],
    "the query itself did not change");
  same(argv.slice(3), ["-t", "no" + Mounts.findmntSkipTypes().join(",no")],
    "the only addition is the negated type list, in one flag pair");
  assert.equal(argv.length, 5, "one flag pair more than the fixed query, not two");
});

test("the filter is a `no` list, so the query keeps everything else", () => {
  for (const entry of Mounts.findmntArgs()[4].split(",")) {
    assert.equal(entry.startsWith("no"), true, `every entry is negated: ${entry}`);
    assert.equal(entry.length > 2, true, `a negation names a type: ${entry}`);
    assert.equal(Mounts.isCloudFstype(entry.slice(2)), true,
      `a negated name is a cloud or network type, never a local one: ${entry}`);
  }
});

test("every cloud and FUSE type the sweep must not ask about is in the list", () => {
  const skip = skipOf(undefined);
  for (const type of CLOUD_FSTYPES) {
    assert.equal(Mounts.isCloudFstype(type), true, `${type} is a mount the sweep must not stat`);
    assert.ok(skip.includes(type.toLowerCase()), `${type} is excluded from the argv`);
  }
  // The FUSE family is a rule, not a wildcard: findmnt's type match is exact -
  // `-t 'fuse.*'` matches nothing on this rig - so a subtype is excluded by its
  // own name, and the rule is what lets the machine's own reading name it.
  assert.equal(Mounts.isCloudFstype("fuse.nextcloud"), true);
  assert.equal(Mounts.isCloudFstype("fuse.Some_Long_Helper_Someone_Installs_Next"), true);
  // A name longer than any helper binary is not a filesystem type, and is not
  // excluded: that mount keeps being read the way it was before this filter
  // existed - the safe direction, because a name this file cannot vouch for
  // never becomes a reason to skip a drive.
  assert.equal(Mounts.isCloudFstype("fuse." + "x".repeat(80)), false);
  assert.ok(skipOf("fuse.nextcloud").includes("fuse.nextcloud"));
});

test("no local or pseudo filesystem type is ever excluded, whatever the mount table says", () => {
  const asRead = LOCAL_FSTYPES.join("\n") + "\n";
  const skip = skipOf(asRead);
  for (const type of LOCAL_FSTYPES) {
    assert.equal(Mounts.isCloudFstype(type), false, `${type} is a local mount the bar reads`);
    assert.equal(skip.includes(type.toLowerCase()), false, `${type} survives the filter`);
  }
  // `fusectl` is the kernel's control filesystem, not a FUSE mount, and a VM's
  // `virtiofs` can be its root filesystem: neither is answered by a userspace
  // server, and skipping virtiofs would take a ring away.
  assert.equal(Mounts.isCloudFstype("fusectl"), false);
  assert.equal(Mounts.isCloudFstype("virtiofs"), false);
  // A machine that mounts nothing cloud-like gets exactly the argv it would
  // have got before the type read had landed: the named defaults ask for
  // nothing the bar did not already ask for.
  same(Mounts.findmntArgs(asRead), Mounts.findmntArgs(),
    "a machine with nothing cloud-like in its mount table gets the argv it had before the read");
});

// ---------------------------------------------------------------------------
// 2. The cheap mount-type read, and what the list does with it
// ---------------------------------------------------------------------------

test("the mount-type read asks no filesystem anything", () => {
  const argv = Mounts.mountTypesArgs();
  same(argv, ["-rn", "-u", "-o", "FSTYPE"], "findmnt's table, one column, no size column");
  for (const part of argv) {
    assert.equal(part.includes("USED") || part.includes("AVAIL") || part.includes("USE%") || part.includes("SIZE"), false,
      `no size column anywhere in a read whose whole job is to avoid a statfs: ${part}`);
  }
  assert.equal(argv[3], "FSTYPE", "one column, and it is the one the table already knows");
});

test("the rig's own type reading adds a cloud mount the named defaults never heard of", () => {
  const names = Mounts.fstypeNames(RIG_TYPES);
  assert.ok(names.includes("fuse"), "the rig mounts pCloud through FUSE");
  assert.ok(names.includes("fuse.rclone"), "and its crypt mounts and its media mount through rclone");
  const skip = skipOf(RIG_TYPES);
  assert.equal(skip.includes("fuse.pcloud.appimage"), true,
    "pCloud's own AppImage mount is excluded once this machine has been read");
  assert.equal(skipOf(undefined).includes("fuse.pcloud.appimage"), false,
    "and it is the mount-type read that adds it, not a name hardcoded for this machine");
  assert.ok(skip.length > skipOf(undefined).length, "the reading taught the filter something new");
  // It added only the cloud half of the reading.
  for (const type of ["btrfs", "ntfs3", "ext4", "exfat", "vfat", "overlay", "tmpfs", "fusectl"]) {
    assert.equal(skip.includes(type), false, `${type} is still asked about, as it should be`);
  }
});

test("the list is one stable string, and changes only when the machine's mounts change", () => {
  assert.equal(Mounts.findmntSkipList(RIG_TYPES), Mounts.findmntSkipList(RIG_TYPES));
  assert.equal(Mounts.findmntSkipList("btrfs\next4\nvfat"), Mounts.findmntSkipList(""));
  assert.notEqual(Mounts.findmntSkipList("fuse.sftp"), Mounts.findmntSkipList(""));
  // Order and repeats in the reading never leak into the list, so a sweep that
  // saw the same mounts twice in a row re-decides nothing and logs nothing.
  assert.equal(Mounts.findmntSkipList("ext4\nbtrfs\nbtrfs"), Mounts.findmntSkipList("btrfs\next4"));
  assert.equal(Mounts.findmntSkipList("fuse.portal\nfuse.portal"), Mounts.findmntSkipList("fuse.portal"));
  const sorted = Mounts.findmntSkipTypes();
  same(sorted, sorted.slice().sort(), "the list is sorted, so it is the same string every sweep");
});

// ---------------------------------------------------------------------------
// 3. Trust boundary: a type name is kernel data, never a name the sweep is
//    told to skip
// ---------------------------------------------------------------------------

test("a type name is validated before it can name something the sweep skips", () => {
  const hostile = [
    "fuse.foo; rm -rf /home/jason",
    "fuse.$(whoami)",
    "fuse.`id`",
    "fuse.a|b",
    "fuse.a&&b",
    "fuse.<svg onload=alert(1)>",
    "fuse.‮portal",
    "fuse." + "x".repeat(80),
    "fuse.\tnewline",
    "fuse./etc/passwd",
    "-t",
    "--timeout",
    "no",
    "",
  ];
  const skip = Mounts.findmntSkipTypes(hostile.join("\n"));
  for (const name of hostile) {
    const clean = Mounts.sanitizeFstype(name);
    if (clean.length === 0) continue;
    assert.equal(skip.includes(clean.toLowerCase()), false,
      `a name this file cannot vouch for never becomes an exclusion: ${name}`);
  }
  const argv = Mounts.findmntArgs(hostile.join("\n"));
  for (const part of argv) {
    assert.equal(typeof part, "string");
    assert.equal(/[;|&`$<>\n]/.test(part), false, `no shell metacharacter in a typed argv: ${part}`);
    assert.equal(part.includes("/"), false, `no path - no mount target, no configured mount - reaches the argv: ${part}`);
  }
  // Nothing a mount can name removes an exclusion the plugin decided.
  for (const type of ["fuse", "fuse.rclone", "cifs", "nfs4"]) {
    assert.ok(argv[4].includes(`no${type}`), `${type} is still excluded: ${argv[4]}`);
  }
  // Garbage in the reading adds nothing to the list and removes nothing from it.
  assert.equal(Mounts.findmntSkipList("fuse.ok\n-t --timeout 1 rm -rf /"), Mounts.findmntSkipList("fuse.ok"),
    "a line that is not a filesystem type changes nothing at all");
});

test("the log line about the list is copy this file owns, and it names no mount", () => {
  const text = Mounts.skipListLogText(Mounts.findmntSkipList("fuse.zfs"));
  assert.match(text, /^the sweep never asks these filesystem types: /);
  assert.match(text, /fuse\.zfs/);
  assert.equal(text.includes("—"), false, "no em dash in shipped copy");
  assert.equal(text.includes("/"), false, "a type name is not a path: the log line names no mountpoint");
});

// ---------------------------------------------------------------------------
// 4. The widget's wiring: the type read rides the same sweep, and the list it
//    produced is what the size read is built from
// ---------------------------------------------------------------------------

test("the type read rides the same sweep as the size read", () => {
  assert.equal(QML.includes("Mounts.mountTypesArgs()"), true, "the widget builds it through mounts.js");
  assert.equal(QML.includes("Mounts.findmntArgs(root.findmntSkipCsv)"), true,
    "the size read is built from the list the type read produced");
  assert.equal(QML.includes("fstypesProc.running = true"), true, "and it is actually started");
  assert.equal(QML.includes("root.applyMountSkipList()"), true);
  assert.equal(QML.includes("Mounts.findmntSkipList("), true);
  // The list is re-derived while findmnt is idle, before its argv is built.
  const sweep = QML.slice(QML.indexOf("function refreshSelf"), QML.indexOf("function syncVram"));
  assert.ok(sweep.length > 0);
  assert.ok(sweep.indexOf("applyMountSkipList") < sweep.indexOf("dfProc.running"),
    "the argv is decided while findmnt is idle, not while it runs");
});

// ---------------------------------------------------------------------------
// 5. Live: this machine's real mount table, filtered and unfiltered
// ---------------------------------------------------------------------------

// A cloud mount that cannot answer is the premise of the bug being fixed, not
// a test failure: every live call is bounded, and a timeout skips the check.
const FINDMNT_TIMEOUT_MS = 10000;

function runFindmnt(argv) {
  try {
    return execFileSync("findmnt", argv, { encoding: "utf8", timeout: FINDMNT_TIMEOUT_MS });
  } catch (err) {
    if (err.code === "ENOENT") return null; // no findmnt on this host: the live check skips
    if (err.code === "ETIMEDOUT" || err.signal === "SIGTERM") return undefined; // a mount that cannot answer is the premise of the bug, not a failure
    throw err;
  }
}

test("the filtered reading keeps every local row and asks nothing off this machine", (t) => {
  const before = runFindmnt(unfilteredArgs());
  if (before === null) return;
  if (before === undefined) {
    t.skip("the unfiltered query timed out: a cloud mount here cannot answer, which is what this filter exists for");
    return;
  }
  const types = runFindmnt(Mounts.mountTypesArgs());
  const after = runFindmnt(Mounts.findmntArgs(types));
  if (types === undefined || after === undefined) {
    t.skip("a bounded findmnt call timed out: a mount here cannot answer, which is what this filter exists for");
    return;
  }

  const beforeRows = Array.from(Mounts.parseRows(before));
  const afterRows = Array.from(Mounts.parseRows(after));
  assert.ok(beforeRows.length > 0, "findmnt produced rows");

  // Every local, /dev/-sourced row survives the filter: same target, same type,
  // same exact sizes, same percent, root included.
  const localRows = (rows) => rows
    .filter((row) => String(row.source).startsWith("/dev/"))
    .map((row) => [row.target, row.fstype, row.source, row.used, row.avail, row.pct].join("\t"))
    .sort();
  same(localRows(afterRows), localRows(beforeRows), "the bar's drive rows are untouched by the filter");
  assert.ok(localRows(beforeRows).length > 0, "this machine has a local drive to read");

  // The rings the bar would draw, over every local target in the table, are
  // the same rings - target, device, type, sizes, percent and id alike.
  const watched = beforeRows
    .filter((row) => String(row.source).startsWith("/dev/"))
    .map((row) => row.target);
  same(Mounts.selectMounts(after, watched, -1), Mounts.selectMounts(before, watched, -1),
    "every ring an unfiltered reading would have drawn is still drawn, unchanged");

  // Not one line the filtered query printed is a cloud or network mount...
  for (const line of after.split("\n")) {
    if (line.trim() === "") continue;
    const cols = line.trim().split(/\s+/);
    if (cols.length < 3) continue;
    assert.equal(Mounts.isCloudFstype(Mounts.unescapeFindmnt(cols[2])), false,
      `the filtered reading carries ${cols[1]} (${cols[2]})`);
  }
  // ...and every cloud or network mount this machine really has is gone from
  // it, which is the point: the sweep never asks one anything.
  const cloud = beforeRows.filter((row) => Mounts.isCloudFstype(row.fstype));
  const kept = new Set(afterRows.map((row) => row.target));
  const stillAsked = cloud.filter((row) => kept.has(row.target)).map((row) => row.target);
  same(stillAsked, [], `cloud mounts the sweep still stats: ${JSON.stringify(stillAsked)}`);

  // And what the filter dropped was never a ring: a ring requires a SOURCE
  // under /dev/ (isRingable), and no FUSE or network mount has one.
  for (const row of cloud) {
    assert.equal(String(row.source).startsWith("/dev/"), false,
      `${row.target} (${row.fstype}, SOURCE ${row.source}) was never a ring`);
  }
  // The type read saw every cloud mount on this machine without asking any of
  // them anything, which is what makes the exclusion complete on the next sweep.
  for (const row of cloud) {
    assert.ok(Mounts.fstypeNames(types).includes(row.fstype),
      `${row.fstype} (${row.target}) is in the type read that excludes it`);
  }
  // Nothing new is stat-ed: every row the filtered reading produced was
  // already in the unfiltered one.
  const beforeKeys = new Set(beforeRows.map((row) => row.source + " " + row.target));
  for (const row of afterRows) {
    assert.ok(beforeKeys.has(row.source + " " + row.target),
      `nothing new is asked: ${row.target} was not in the unfiltered reading`);
  }
});
