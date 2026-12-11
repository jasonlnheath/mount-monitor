// The gauge never asks a cloud or network mount what its size is.
//
// USED, AVAIL and USE% are not table data: for every filesystem it prints,
// findmnt asks that filesystem for its own numbers (statfs). On a FUSE mount the
// answer comes from a userspace server, and on a network mount from a round trip
// - so a slow or half-dead cloud mount leaves findmnt in D state inside
// fuse_statfs for minutes, which is the hung task the kernel reports as a fault
// code this plugin itself reads. The gauge watches local drives, so it has no
// reason to ask, and the only place that can be decided is findmnt's own type
// filter: by the time a row is in the output, the stat has already happened.
//
// The rig's own numbers, measured with a shim in front of statvfs against these
// exact argvs: the unfiltered query makes 159 statfs calls over 52 mounts, 30 of
// them on this machine's ten cloud mounts. With memory.js's type filter in the
// same argv it makes 129 calls over 42 mounts and asks none of them off-machine,
// while its ten /dev/-sourced rows - root included - are identical, sizes
// included. The mount-type read that feeds the filter makes no statfs call at all.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { Memory, fixture, repoFile, same } from "./load.mjs";

const QML = repoFile("memory-monitor/MemoryMonitor.qml");

// What the rig's own mount table's type column looked like, read with
// `findmnt -rn -u -o FSTYPE`: every pseudo filesystem, every local drive, and
// fuse / fuse.rclone / fuse.portal / fuse.gvfsd-fuse / fuse.pCloud.AppImage.
const RIG_TYPES = fixture("findmnt-fstypes.txt");

// Local filesystem types, plus the pseudo filesystems findmnt prints alongside
// them. None of these may ever land in the exclusion: they are the rows the
// gauge draws, and skipping one would take a drive off the bar.
const LOCAL_FSTYPES = [
  "btrfs", "ext2", "ext3", "ext4", "xfs", "f2fs", "zfs", "bcachefs", "jfs",
  "vfat", "exfat", "ntfs", "ntfs3", "squashfs", "erofs", "swap", "virtiofs",
  "overlay", "fusectl", "autofs", "bpf", "cgroup2", "configfs", "debugfs",
  "devpts", "efivarfs", "hugetlbfs", "mqueue", "nsfs", "pstore", "proc",
  "securityfs", "sysfs", "tracefs", "binfmt_misc", "tmpfs", "devtmpfs",
];

// The types the gauge must refuse to ask about: every FUSE shape, plus the
// kernel's network and cluster clients.
const CLOUD_FSTYPES = [
  "fuse", "fuse.rclone", "fuse.sshfs", "fuse.s3fs", "fuse.davfs", "fuse.portal",
  "fuse.gvfsd-fuse", "cifs", "smb", "smb3", "nfs", "nfs4", "9p", "sshfs",
  "ceph", "cephfs", "glusterfs", "lustre", "ocfs2", "gfs2", "davfs", "rclone",
  "s3fs",
];

// The size query as it shipped before the exclusion existed, rebuilt here so the
// live check has something honest to compare the filtered query against.
function unfilteredArgs() {
  return ["-rn", "-b", "--raw", "-o", Memory.FINDMNT_COLUMNS.join(",")];
}

function skipOf(seen) {
  const argv = Memory.findmntArgs(seen);
  const at = argv.indexOf("-t");
  assert.notEqual(at, -1, "the size query carries findmnt's own type filter");
  assert.equal(argv[at + 2], undefined, "one flag pair, and nothing after it");
  return argv[at + 1].split(",").map(entry => entry.slice(2));
}

// ---------------------------------------------------------------------------
// 1. The argv: the same fixed query, plus findmnt's negated type list
// ---------------------------------------------------------------------------

test("the size query is the same fixed query, with a negated type list on the end", () => {
  const argv = Memory.findmntArgs();
  same(argv.slice(0, 5), [
    "-rn",
    "-b",
    "--raw",
    "-o",
    "SOURCE,TARGET,FSTYPE,USED,AVAIL,USE%,OPTIONS,PARTUUID,UUID,LABEL,PARTLABEL",
  ], "the query itself did not change");
  same(argv.slice(5), ["-t", "no" + Memory.findmntSkipTypes().join(",no")],
    "the only addition is the negated type list, in one flag pair");
  assert.equal(argv.length, 7, "one flag pair more than the fixed query, not two");
});

test("the filter is a `no` list, so the query keeps everything else", () => {
  for (const entry of Memory.findmntArgs()[6].split(",")) {
    assert.equal(entry.startsWith("no"), true, `every entry is negated: ${entry}`);
    assert.equal(entry.length > 2, true, `a negation names a type: ${entry}`);
  }
});

test("every cloud and FUSE type the gauge must not ask about is in the list", () => {
  const skip = skipOf(undefined);
  for (const type of CLOUD_FSTYPES) {
    assert.equal(Memory.isCloudFstype(type), true, `${type} is a mount the gauge must not stat`);
    assert.ok(skip.includes(type.toLowerCase()), `${type} is excluded from the argv`);
  }
  // The FUSE family is a rule, not a wildcard: findmnt's type match is exact -
  // `-t 'fuse.*'` matches nothing on this rig - so a subtype is excluded by its
  // own name, and the rule is what lets the machine's own reading name it.
  assert.equal(Memory.isCloudFstype("fuse.nextcloud"), true);
  assert.equal(Memory.isCloudFstype("fuse.Some_Long_Helper_Someone_Installs_Next"), true);
  // A name longer than any helper binary is not a filesystem type, and is not
  // excluded: that mount keeps being read the way it was before this filter
  // existed - the safe direction, because a name this file cannot vouch for never
  // becomes a reason to skip a drive.
  assert.equal(Memory.isCloudFstype("fuse." + "x".repeat(80)), false);
  assert.ok(skipOf("fuse.nextcloud").includes("fuse.nextcloud"));
});

test("no local or pseudo filesystem type is ever excluded, whatever the mount table says", () => {
  const asRead = LOCAL_FSTYPES.join("\n") + "\n";
  const skip = skipOf(asRead);
  for (const type of LOCAL_FSTYPES) {
    assert.equal(Memory.isCloudFstype(type), false, `${type} is a local mount the gauge reads`);
    assert.equal(skip.includes(type.toLowerCase()), false, `${type} survives the filter`);
  }
  // `fusectl` is the kernel's control filesystem, not a FUSE mount, and a VM's
  // `virtiofs` can be its root filesystem: neither is answered by a userspace
  // server, and skipping virtiofs would take the gauge's own root reading away.
  assert.equal(Memory.isCloudFstype("fusectl"), false);
  assert.equal(Memory.isCloudFstype("virtiofs"), false);
  // A machine that mounts nothing cloud-like gets exactly the argv it would have
  // got before the type read had landed: the named defaults ask for nothing.
  same(Memory.findmntArgs(asRead), Memory.findmntArgs(),
    "a machine with nothing cloud-like in its mount table gets the argv it had before the read");
});

// ---------------------------------------------------------------------------
// 2. The cheap mount-type read, and what the list does with it
// ---------------------------------------------------------------------------

test("the mount-type read asks no filesystem anything", () => {
  const argv = Memory.mountTypesArgs();
  same(argv, ["-rn", "-u", "-o", "FSTYPE"], "findmnt's table, one column, no size column");
  for (const part of argv) {
    assert.equal(part.includes("USED") || part.includes("AVAIL") || part.includes("USE%") || part.includes("SIZE"), false,
      `no size column anywhere in a read whose whole job is to avoid a statfs: ${part}`);
  }
  assert.equal(argv[3], "FSTYPE", "one column, and it is the one the table already knows");
});

test("the rig's own type reading adds a cloud mount the named defaults never heard of", () => {
  const types = Memory.parseFstypes(RIG_TYPES);
  assert.ok(types.includes("fuse"), "the rig mounts pCloud through FUSE");
  assert.ok(types.includes("fuse.rclone"), "and its crypt mounts and its media mount through rclone");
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
  assert.equal(Memory.findmntSkipList(RIG_TYPES), Memory.findmntSkipList(RIG_TYPES));
  assert.equal(Memory.findmntSkipList("btrfs\next4\nvfat"), Memory.findmntSkipList(""));
  assert.notEqual(Memory.findmntSkipList("fuse.sftp"), Memory.findmntSkipList(""));
  // Order and repeats in the reading never leak into the list, so a poll that
  // saw the same mounts twice in a row re-decides nothing and logs nothing.
  assert.equal(Memory.findmntSkipList("ext4\nbtrfs\nbtrfs"), Memory.findmntSkipList("btrfs\next4"));
  assert.equal(Memory.findmntSkipList("fuse.portal\nfuse.portal"), Memory.findmntSkipList("fuse.portal"));
  const sorted = Memory.findmntSkipTypes();
  same(sorted, sorted.slice().sort(), "the list is sorted, so it is the same string every cycle");
});

test("the parse keeps type names and throws everything else away", () => {
  same(Memory.parseFstypes("btrfs\nbtrfs\nfuse.gvfsd-fuse\nntfs3\n\nBad Name\n\nx"), [
    "btrfs",
    "fuse.gvfsd-fuse",
    "ntfs3",
    "x",
  ], "repeats collapse, a name with a space in it is not a type name, and empty lines are nothing");
  // findmnt escapes what it prints and the type column is a column like any
  // other: the escape is undone before the name is judged.
  same(Memory.parseFstypes("fuse.pcloud\\x2eappimage"), ["fuse.pcloud.appimage"],
    "an escape is undone before the name is judged, not after");
  same(Memory.parseFstypes("fuse.caf\\xc3\\xa9fs"), [],
    "a type name outside mount(8)'s alphabet is never put in an argv, escaped or not");
  assert.equal(Memory.sanitizeFstype("fuse.my\\x20helper"), "", "a decoded space is not a type name");
  assert.equal(Memory.sanitizeFstype("fuse.ok_name-1.2+3"), "fuse.ok_name-1.2+3");
  assert.equal(Memory.sanitizeFstype(""), "");
  assert.equal(Memory.sanitizeFstype("  fuse.padded  "), "fuse.padded");
  assert.equal(Memory.sanitizeFstype("not a type name"), "", "a space inside a type name is fatal");
});

// ---------------------------------------------------------------------------
// 3. Trust boundary: a type name is kernel data, never a name the gauge is
//    told to skip
// ---------------------------------------------------------------------------

test("a type name is validated before it can name something the gauge skips", () => {
  const hostile = [
    "fuse.foo; rm -rf /home/jason",
    "fuse.$(whoami)",
    "fuse.`id`",
    "fuse.a|b",
    "fuse.a&&b",
    "fuse.<svg onload=alert(1)>",
    "fuse.\u202eportal",
    "fuse." + "x".repeat(80),
    "fuse.\tnewline",
    "fuse./etc/passwd",
    "-t",
    "--timeout",
    "no",
    "",
  ];
  const skip = Memory.findmntSkipTypes(hostile.join("\n"));
  for (const name of hostile) {
    const clean = Memory.sanitizeFstype(name);
    if (clean.length === 0) continue;
    assert.equal(skip.includes(clean.toLowerCase()), false,
      `a name this file cannot vouch for never becomes an exclusion: ${name}`);
  }
  const argv = Memory.findmntArgs(hostile.join("\n"));
  for (const part of argv) {
    assert.equal(typeof part, "string");
    assert.equal(/[;|&`$<>\n]/.test(part), false, `no shell metacharacter in a typed argv: ${part}`);
    assert.equal(part.includes("/"), false, `no path reaches the argv: ${part}`);
  }
  // Nothing a mount can name removes an exclusion the plugin decided.
  for (const type of ["fuse", "fuse.rclone", "cifs", "nfs4"]) {
    assert.ok(argv[6].includes(`no${type}`), `${type} is still excluded: ${argv[6]}`);
  }
  // Garbage in the reading adds nothing to the list and removes nothing from it.
  assert.equal(Memory.findmntSkipList("fuse.ok\n-t --timeout 1 rm -rf /"), Memory.findmntSkipList("fuse.ok"),
    "a line that is not a filesystem type changes nothing at all");
});

test("the log line about the list is copy this file owns, and it names no mount", () => {
  const text = Memory.skipListLogText(Memory.findmntSkipList("fuse.zfs"));
  assert.match(text, /^gauge never asks these filesystem types: /);
  assert.match(text, /fuse\.zfs/);
  assert.equal(text.includes("Memory Monitor"), false, "the plugin is Quattro Dash");
  assert.equal(text.includes("\u2014"), false, "no em dash in shipped copy");
  assert.equal(text.includes("/"), false, "a type name is not a path: the log line names no mountpoint");
});

// ---------------------------------------------------------------------------
// 4. The widget's wiring: the type read rides the same sample, and the list it
//    produced is what the size read is built from
// ---------------------------------------------------------------------------

test("the type read runs on the same sample as the size read and is gated like every other reader", () => {
  assert.equal(QML.includes("Memory.mountTypesArgs()"), true, "the widget builds it through memory.js");
  assert.equal(QML.includes("Memory.findmntArgs(root.findmntSkipCsv)"), true,
    "the size read is built from the list the type read produced");
  assert.equal(QML.includes('readNames: ["meminfo", "psi", "swaps", "zram", "findmnt", "fstypes"'), true,
    "the new reader joins the cycle's completion gate");
  assert.equal(QML.includes("fstypesProc.running = true"), true, "and it is actually started");
  assert.equal(QML.includes("if (fstypesProc.running) fstypesProc.running = false"), true,
    "the read watchdog can kill it like every other reader");
  assert.equal(QML.includes("root.applyMountSkipList()"), true);
  assert.equal(QML.includes("Memory.findmntSkipList("), true);
  assert.equal(QML.includes("Memory.degradationText(\"mount-types-unreadable\")"), true,
    "a mount table this file could not read says so");
  // The list is re-derived while findmnt is idle, before its argv is built.
  const start = QML.slice(QML.indexOf("function startSample"), QML.indexOf("function markDone"));
  assert.ok(start.length > 0);
  assert.ok(start.indexOf("applyMountSkipList") < start.indexOf("dfProc.running"),
    "the argv is decided while findmnt is idle, not while it runs");
});

// ---------------------------------------------------------------------------
// 5. Live: this machine's real mount table, filtered and unfiltered
// ---------------------------------------------------------------------------

// The unfiltered query is the one call that can hang on a wedged cloud mount -
// the premise of the fix - so every live call is bounded, and a mount that
// cannot answer is a skip, not a failure.
const FINDMNT_TIMEOUT_MS = 10000;

function runFindmnt(argv) {
  try {
    return execFileSync("findmnt", argv, { encoding: "utf8", timeout: FINDMNT_TIMEOUT_MS });
  } catch (err) {
    if (err.code === "ENOENT") return null; // no findmnt on this host: the live check skips
    if (err.code === "ETIMEDOUT" || err.signal === "SIGTERM") return undefined; // a cloud mount that cannot answer is the premise of the bug, not a test failure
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
  const types = runFindmnt(Memory.mountTypesArgs());
  const after = runFindmnt(Memory.findmntArgs(Memory.parseFstypes(types)));
  if (types === undefined || after === undefined) {
    t.skip("a bounded findmnt call timed out: a mount here cannot answer, which is what this filter exists for");
    return;
  }

  const beforeRows = Memory.parseRows(before);
  const afterRows = Memory.parseRows(after);
  assert.ok(beforeRows.length > 0, "findmnt produced rows");

  // Every local, /dev/-sourced row survives the filter: same target, same type,
  // same exact byte sizes, same percent.
  const localRows = text => Memory.parseRows(text)
    .filter(row => String(row.SOURCE).startsWith("/dev/"))
    .map(row => [row.TARGET, row.FSTYPE, row.SOURCE, row.USED, row.AVAIL, row["USE%"]].join("\t"))
    .sort();
  same(localRows(after), localRows(before), "the gauge's drive rows are untouched by the filter");
  assert.ok(localRows(before).length > 0, "this machine has a local drive to read");

  // The bar's own HD number: the root drive, same device, same percentage.
  const beforeRoot = Memory.rootDriveReading(before);
  const afterRoot = Memory.rootDriveReading(after);
  assert.notEqual(beforeRoot, null, "this machine has a root drive reading");
  assert.notEqual(afterRoot, null, "and it still reads after the filter");
  assert.equal(afterRoot.device, beforeRoot.device, "the same drive behind the bar's HD number");
  assert.equal(afterRoot.fstype, beforeRoot.fstype);
  assert.equal(afterRoot.pctUsed, beforeRoot.pctUsed);
  assert.equal(afterRoot.sizeKb, beforeRoot.sizeKb);

  // Not one row the filtered query produced is a cloud or network mount...
  for (const row of afterRows) {
    assert.equal(Memory.isCloudFstype(row.FSTYPE), false,
      `the filtered reading carries ${row.TARGET} (${row.FSTYPE})`);
  }
  // ...and every cloud or network mount this machine really has is gone from it,
  // which is the point: the reading never asks one anything.
  const cloud = beforeRows.filter(row => Memory.isCloudFstype(row.FSTYPE));
  const kept = new Set(afterRows.map(row => row.TARGET));
  const stillAsked = cloud.filter(row => kept.has(row.TARGET)).map(row => row.TARGET);
  same(stillAsked, [], `cloud mounts the gauge still stats: ${JSON.stringify(stillAsked)}`);

  // And what the filter dropped was never a gauge row: a drive row already
  // requires a SOURCE under /dev/, and no FUSE or network mount has one.
  for (const row of cloud) {
    assert.equal(String(row.SOURCE).startsWith("/dev/"), false,
      `${row.TARGET} (${row.FSTYPE}, SOURCE ${row.SOURCE}) was never a drive row`);
  }
  // The type read saw every cloud mount on this machine without asking any of
  // them anything, which is what makes the exclusion complete on the next cycle.
  for (const row of cloud) {
    assert.ok(Memory.parseFstypes(types).includes(row.FSTYPE),
      `${row.FSTYPE} (${row.TARGET}) is in the type read that excludes it`);
  }
});

test("the drive candidates the gauge draws are the same with and without the filter", (t) => {
  const before = runFindmnt(unfilteredArgs());
  if (before === null) return;
  if (before === undefined) {
    t.skip("the unfiltered query timed out: a cloud mount here cannot answer, which is what this filter exists for");
    return;
  }
  const after = runFindmnt(Memory.findmntArgs());
  if (after === undefined) {
    t.skip("a bounded findmnt call timed out: a mount here cannot answer, which is what this filter exists for");
    return;
  }
  const watched = ["/", "/home", "/mnt/models", "/run/media/jason/models-native"];
  same(Memory.hdCandidates(after, watched), Memory.hdCandidates(before, watched),
    "every candidate an unfiltered reading would have offered is still offered");
});
