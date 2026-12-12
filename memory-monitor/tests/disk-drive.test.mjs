// Round 14: the DISK code is about ONE device, the physical drive behind /.
// The captain's complaint about C3998 was that "Disk stalls" fired off the
// machine-wide /proc/pressure/io average, which a slow cloud, network or fuse
// mount can raise while the machine's own root drive is doing nothing at all.
// The fix is corroboration: name the drive / actually sits on, read that
// device's own busy time from /proc/diskstats between two of the bar's own
// polls, and require BOTH halves over the same bar before a band exists.
//
// This file pins the naming half (findmnt's root SOURCE walked up lsblk's
// PKNAME chain to the whole disk), the measurement half (io_ticks and its
// window rules), the hostile-name boundary, and the two corroboration rules a
// cloud wait cannot get past: pressure with an idle root drive raises nothing,
// a busy drive with nobody waiting on it raises nothing.
//
// Fixtures. root-source-rig.txt, lsblk-tree-rig.txt and the four
// diskstats-rig-*.txt files are real captures from the rig: findmnt -n -o
// SOURCE /, lsblk -P -o KNAME,NAME,TYPE,PKNAME, and whole reads of
// /proc/diskstats. The busy pair brackets one O_DIRECT read of a real 324 MB
// file, wall window measured at 134 ms, which moved nvme2n1's io_ticks by 77 ms
// and its weighted pair by 85 ms while every other disk in the file stayed
// exactly where it was: the field layout and the measurement in one capture.
// The idle pair is the same file 3003 ms later with nothing asked of the drive,
// and its after capture is byte-identical to the busy pair's before one: the
// idle window ends the moment the read burst begins, so one capture serves as
// both.
// diskstats-quiet-a.txt and diskstats-quiet-b.txt are the rig's own rows with
// only nvme2n1's busy field changed, to express a drive that is quiet right now.
// The lvm, crypt, raid, loop, nbd and virtio trees are shape-true stand-ins for
// storage this rig does not have, and so are the name-shadow tree (a volume whose
// human name is another row's kernel name), the mapper-collision tree (that same
// name, reached as a /dev/mapper source over a DIFFERENT disk, which is the second
// independent look's finding: the two namespaces must stay apart or the root gets
// measured on the disk it is not on), the named-md tree (an array whose NAME is the
// name its /dev/md/<name> path prints, which must land on the array and never on a
// member disk), the net tree (rbd, drbd, AoE and an nbd a ceph client named after
// its monitor) and the mapper-spaced tree (a dm volume named with a space in it,
// which only pairs output can carry) and the mapper-trailing pair (a volume whose
// name ENDS in a space, which findmnt's default mode prints raw, beside a
// space-less twin of the same name on another disk - a trimmed key is the twin's
// key) and the mapper-bracket pair (a volume NAMED with brackets -
// /dev/mapper/data[1] - beside a bracket-less twin of the same prefix name on
// another disk, with and without findmnt's [/@] annotation on top, which is the
// compound shape: the annotation is everything from the first "[/" to the end
// of the source, so a key cut at the first bracket is the twin's key). A busy window is measured between two diskstats READS, and a test that
// wants a slow cycle says so with `extra.lagMs`, the reader that delays the commit
// while the ticks were already read.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { Quattro, repoFile, fixture, same } from "./load.mjs";

const QML = repoFile("memory-monitor/MemoryMonitor.qml");

const RIG_SOURCE = fixture("root-source-rig.txt");
const RIG_TREE = fixture("lsblk-tree-rig.txt");
const RIG_STATS = fixture("diskstats-rig-idle-before.txt");
// nvme2n1's io_ticks at capture. The base every synthetic window is measured
// from, moved through the same token index parseDiskStats reads.
const RIG_IO_TICKS = 5258172;
const T0 = 1700000000000;
const POLL_MS = 2000; // the watch-lane interval round 8 settled on

// Rewrite one diskstats row's busy field, against the rig's real rows, so a
// test can ask for a drive that was busy for a chosen number of milliseconds.
function statsWithBusy(text, ioTicks, device) {
  const want = device === undefined ? "nvme2n1" : device;
  return String(text).split("\n").map(line => {
    const parts = line.trim().split(/\s+/);
    if (parts[2] !== want) return line;
    // A row this file is meant to refuse stays refused: rewriting a field that
    // is not a number, or padding a row that is too short, would turn a broken
    // fixture into a readable one.
    if (parts.length < 14 || parts[12] === undefined || Number.isNaN(Number(parts[12]))) return line;
    parts[12] = String(ioTicks);
    return parts.join(" ");
  }).join("\n");
}

// A stand-in for the widget's own loop. MemoryMonitor.qml keeps one session
// state (`sysDiskPrev`) that carries both the amber run and the last io_ticks
// sample, calls rootDriveSample and diskSysCode against the same clock, and
// hands back `merged.diskNext`. A test that built its own prev objects by hand
// could hand the code a state the widget could never produce, so every stateful
// test here walks the same chain.
function widget(opts) {
  const o = opts || {};
  const source = o.source === undefined ? RIG_SOURCE : o.source;
  const sourceOk = o.sourceOk === undefined ? true : o.sourceOk;
  const tree = o.tree === undefined ? RIG_TREE : o.tree;
  const treeOk = o.treeOk === undefined ? true : o.treeOk;
  const stats = o.stats === undefined ? RIG_STATS : o.stats;
  const self = {
    at: o.at0 === undefined ? T0 : o.at0,
    // When the DISKSTATS READING was taken, which is where the busy window starts
    // and ends. The cycle commits only once its slowest reader answers, so `at`
    // (the commit) and `readAt` (the read) are the same instant exactly as long
    // as no reader is slow; `extra.lagMs` is a reader that is.
    readAt: o.at0 === undefined ? T0 : o.at0,
    ioTicks: o.ioTicks === undefined ? RIG_IO_TICKS : o.ioTicks,
    device: o.device === undefined ? "nvme2n1" : o.device,
    statsOk: o.statsOk === undefined ? true : o.statsOk,
    prev: null,
    drive: null,
    // One poll: the drive was busy `busyMs` inside `stepMs` of wall time, and
    // the machine's IO stall score read `psi` (null reads the pressure file as
    // unreadable, the way a failed ioPsiProc exit does).
    poll: function (busyMs, stepMs, psi, extra) {
      const x = extra || {};
      if (x.statsOk !== undefined) self.statsOk = x.statsOk;
      self.readAt += stepMs === undefined ? POLL_MS : stepMs;
      self.at = self.readAt + (x.lagMs === undefined ? 0 : x.lagMs);
      self.ioTicks += busyMs;
      self.drive = Quattro.rootDriveSample(source, sourceOk, tree, treeOk,
        statsWithBusy(stats, self.ioTicks, self.device), self.statsOk, self.prev, self.at,
        self.readAt);
      const out = Quattro.diskSysCode(psi === null || psi === undefined
        ? { someAvg60: null } : { someAvg60: psi }, psi !== null && psi !== undefined
        ? true : false, self.drive, self.prev, self.at);
      self.prev = out.next;
      return out;
    },
    // A drive-only poll, for the tests about measuring rather than deciding.
    sample: function (busyMs, stepMs, extra) {
      const x = extra || {};
      if (x.statsOk !== undefined) self.statsOk = x.statsOk;
      self.readAt += stepMs === undefined ? POLL_MS : stepMs;
      self.at = self.readAt + (x.lagMs === undefined ? 0 : x.lagMs);
      self.ioTicks += busyMs;
      self.drive = Quattro.rootDriveSample(source, sourceOk, tree, treeOk,
        statsWithBusy(stats, self.ioTicks, self.device), self.statsOk, self.prev, self.at,
        self.readAt);
      self.prev = self.drive.sample === null ? self.prev : { sample: self.drive.sample };
      return self.drive;
    },
  };
  return self;
}

// The drive half of two polls: a baseline sample, then `busyMs` of device busy
// time across `windowMs` of wall time.
function twoPoll(busyMs, windowMs, opts) {
  const w = widget(opts);
  if (busyMs === null) return w.sample(0, 0);
  w.sample(0, 0);
  return w.sample(busyMs, windowMs);
}

// ---------------------------------------------------------------------------
// The reads themselves: typed argvs that ask a mounted filesystem nothing
// ---------------------------------------------------------------------------

test("the three root-drive reads are typed argvs, and none of them opens a mount", () => {
  same(Quattro.diskstatsArgs(), ["cat", "/proc/diskstats"]);
  same(Quattro.rootSourceArgs(), ["findmnt", "-n", "-o", "SOURCE", "/"]);
  same(Quattro.blockTreeArgs(), ["lsblk", "-P", "-o", "KNAME,NAME,TYPE,PKNAME"]);
  for (const argv of [Quattro.diskstatsArgs(), Quattro.rootSourceArgs(), Quattro.blockTreeArgs()]) {
    for (const arg of argv) {
      // No shell, no redirect, no pipe, no quoting, no command substitution:
      // these argvs go to a Process the way every other read in this plugin
      // does, and the delegation test keeps a shell out of the widget.
      assert.ok(!/^[A-Za-z0-9_-]*sh$/.test(arg), `argv element ${arg} is a shell`);
      assert.ok(!/[><|&;()$`*'"]/.test(arg), `argv element ${arg} carries a shell metacharacter`);
    }
  }
  // The findmnt ask names no size, free, usage or filesystem column. A column
  // that needs statfs is what lets a wedged cloud mount hold the read open
  // (mount-monitor #38, the cloud-mount skip this plugin shares).
  const source = Quattro.rootSourceArgs();
  const at = source.indexOf("-o");
  assert.ok(at >= 0, "findmnt must be asked with an explicit column list");
  const columns = source[at + 1];
  assert.equal(columns, "SOURCE");
  assert.equal(source[source.length - 1], "/");
  for (const bad of ["SIZE", "USED", "FREE", "FSTYPE", "LABEL", "UUID"]) {
    assert.ok(columns.indexOf(bad) < 0, `the root source read must never ask for ${bad}`);
  }
  // lsblk is asked in pairs output for the four fields the walk needs, the way
  // mount-monitor asks it: pairs quotes every value, so a volume name containing a
  // space stays one value instead of breaking one row into the wrong tokens, and an
  // empty PKNAME stays an empty PKNAME. Pairs output carries no header row, so the
  // argv needs no -n.
  const tree = Quattro.blockTreeArgs().join(" ");
  assert.ok(tree.indexOf(" -P ") > 0, "lsblk must be asked in pairs output");
  assert.ok(tree.indexOf(" -n ") < 0, "pairs output has no header row to suppress");
  for (const needed of ["KNAME", "NAME", "TYPE", "PKNAME"]) {
    assert.ok(tree.indexOf(needed) > 0, `the device read must name ${needed}`);
  }
});

test("MemoryMonitor.qml runs the drive reads through those argvs and the same cycle", () => {
  for (const argv of ["Quattro.diskstatsArgs()", "Quattro.rootSourceArgs()", "Quattro.blockTreeArgs()"]) {
    assert.ok(QML.includes(`command: ${argv}`), `MemoryMonitor.qml must run ${argv}`);
  }
  for (const name of ["diskstats", "drivesrc", "blocktree"]) {
    assert.ok(QML.includes(`"${name}"`), `the cycle gate must count the ${name} read`);
  }
  // diskstats is a per-cycle sample (the busy percent is a delta between two of
  // the bar's own polls); the two reads that name the drive answer once a
  // session and are retried until they answer, the crash lane's pattern. The
  // sample is stamped at the START of the read, which is the fifth look's fix:
  // the stamp is pinned in the same breath as the read it belongs to.
  assert.match(QML, /\n\s*root\.diskstatsAtMs = new Date\(\)\.getTime\(\);\n\s*diskstatsProc\.running = true;\n\s*crashbootProc\.running = true;/);
  assert.match(QML, /if \(root\.driveSourceDone\) root\.markDone\("drivesrc"\); else driveSourceProc\.running = true;/);
  assert.match(QML, /if \(root\.blockTreeDone\) root\.markDone\("blocktree"\); else blockTreeProc\.running = true;/);
  assert.match(QML, /root\.driveSourceDone = exitCode === 0;/);
  assert.match(QML, /root\.blockTreeDone = exitCode === 0;/);
  // A wedged reader must not wedge the bar: all three stop with the rest.
  for (const proc of ["diskstatsProc", "driveSourceProc", "blockTreeProc"]) {
    assert.match(QML, new RegExp(`if \\(${proc}\\.running\\) ${proc}\\.running = false;`));
  }
  // The io_ticks sample and the amber run ride one session state, and
  // sysCodesQuiet carries both forward untouched. The sample window is the gap
  // between the two READS (root.diskstatsAtMs); driveNow stays the clock the run
  // start and the occurrence identity are stamped on.
  assert.match(QML, /var drive = Quattro\.rootDriveSample\([\s\S]{0,200}?sysDiskPrev, driveNow, root\.diskstatsAtMs\);/);
  assert.match(QML, /property real diskstatsAtMs: 0\b/);
  assert.match(QML, /var disk = Quattro\.diskSysCode\(ioPsi, ioPsiOk, drive, sysDiskPrev, driveNow\);/);
  assert.match(QML, /sysDiskPrev = merged\.diskNext;/);
  // No device name is ever put into a command string.
  assert.ok(!/command:\s*"[^"]*\+/.test(QML), "a command must never be built by concatenation");
  // The widget hands the diskstats text to quattro.js and never reads a field of
  // it. Comments about the field are fine; code that indexes it is not.
  const qmlCode = QML.split("\n").filter(line => !line.trim().startsWith("//")).join("\n");
  assert.ok(!qmlCode.includes("io_ticks"), "the widget must not read a diskstats field itself");
  assert.ok(!/root\.diskstatsText\.(split|slice|indexOf|match|replace)/.test(qmlCode),
    "the widget must not parse diskstats itself");
});

// ---------------------------------------------------------------------------
// Naming the drive: findmnt's SOURCE, lsblk's table, the walk up PKNAME
// ---------------------------------------------------------------------------

test("parseRootSource names the device behind /, and strips what findmnt adds", () => {
  // The namespace travels with the name: a plain /dev/<name> is the kernel's, and
  // anything deeper under /dev/ is a name someone wrote. rootDriveOf answers the two
  // against different lsblk columns, so which one a source is cannot be lost here.
  same(Quattro.parseRootSource(RIG_SOURCE),
    { name: "nvme2n1p2", shown: "/dev/nvme2n1p2[/@]", via: "kname" });
  same(Quattro.parseRootSource(fixture("root-source-lvm.txt")),
    { name: "vg--root", shown: "/dev/mapper/vg--root", via: "name" });
  same(Quattro.parseRootSource(fixture("root-source-crypt.txt")),
    { name: "cryptroot", shown: "/dev/mapper/cryptroot", via: "name" });
  same(Quattro.parseRootSource(fixture("root-source-raid.txt")),
    { name: "md127", shown: "/dev/md127", via: "kname" });
  same(Quattro.parseRootSource(fixture("root-source-virtio.txt")),
    { name: "vda3", shown: "/dev/vda3", via: "kname" });
  same(Quattro.parseRootSource("/dev/sda2[/home]\n"),
    { name: "sda2", shown: "/dev/sda2[/home]", via: "kname" });
  // tmpfs, proc, an overlay, a squashfs image, a FUSE mount, a remote mount: the
  // read answered and names no block device, which is a different fact from the
  // read failing. No drive, and therefore no drive code.
  same(Quattro.parseRootSource(fixture("root-source-tmpfs.txt")), { name: null, shown: null, via: null });
  same(Quattro.parseRootSource("proc\n"), { name: null, shown: null, via: null });
  same(Quattro.parseRootSource("overlay\n"), { name: null, shown: null, via: null });
  same(Quattro.parseRootSource("squashfs on / type squashfs (ro,relatime)\n"),
    { name: null, shown: null, via: null });
  same(Quattro.parseRootSource("jason@host:/mnt/remote\n"), { name: null, shown: null, via: null });
  same(Quattro.parseRootSource("//fileserver/share\n"), { name: null, shown: null, via: null });
  // findmnt prints a FUSE mount's SOURCE as /dev/fuse. It is the FUSE character
  // device, never a drive, and a fuse mount is exactly the wait this code must
  // not blame a root drive for.
  same(Quattro.parseRootSource("/dev/fuse\n"), { name: null, shown: null, via: null });
  assert.equal(Quattro.rootDriveOf("fuse", Quattro.parseBlockTree(RIG_TREE), "kname"), null);
  assert.equal(Quattro.parseRootSource(""), null, "an empty answer is a failed read");
  assert.equal(Quattro.parseRootSource(null), null);
  assert.equal(Quattro.parseRootSource("\n\n"), null);
  // A by-uuid source is a link whose last component looks like a device name: the
  // name is legal, it arrived through a name path, and it is the walk that says
  // there is no drive behind it.
  same(Quattro.parseRootSource(fixture("root-source-by-uuid.txt")),
    { name: "1E0C-B39E", shown: "/dev/disk/by-uuid/1E0C-B39E", via: "name" });
});

test("a mount source cannot write its own name into the drive name", () => {
  // The bracket suffix is findmnt's own (/dev/nvme2n1p2[/@]) and a subvolume
  // name is written by whoever made the subvolume. It is cut before the name is
  // validated, so the drive is still the drive and the hostile text is no part
  // of the answer. The whole line is the one SOURCE value findmnt printed, raw
  // or escaped: default mode hex-escapes a non-printable byte and a backslash
  // whose next character is x, and this fixture's \xHH form is raw mode's
  // shape, the decoder's other accepted input. The bracket is cut from the
  // decoded value either way, never split on the spaces inside it.
  same(Quattro.parseRootSource(fixture("root-source-hostile-subvol.txt")),
    { name: "nvme2n1p2", shown: "/dev/nvme2n1p2[/data\\x20sub;rm\\x20-rf\\x20/]", via: "kname" });
  const hostileParse = Quattro.parseRootSource(fixture("root-source-hostile-subvol.txt"));
  const drive = Quattro.rootDriveOf(hostileParse.name,
    Quattro.parseBlockTree(RIG_TREE), hostileParse.via);
  same(drive, { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 1 });
  // A source that reads like a command names no device at all.
  same(Quattro.parseRootSource(fixture("root-source-hostile-name.txt")),
    { name: null, shown: null, via: null });
  same(Quattro.parseRootSource("/dev/$(`id`)\n"), { name: null, shown: null, via: null });
  same(Quattro.parseRootSource("/run/media/jason/My Drive\n"), { name: null, shown: null, via: null });
  same(Quattro.blockDeviceNameOf("/dev/../evil"), { name: "evil", via: "name" },
    "a path that doubles back is still a name path");
  assert.equal(Quattro.blockDeviceNameOf("/dev/"), null);
  assert.equal(Quattro.blockDeviceNameOf("/dev/$(reboot)"), null);
  assert.equal(Quattro.blockDeviceNameOf("/dev/;rm -rf /"), null);
  assert.equal(Quattro.blockDeviceNameOf(""), null);
  same(Quattro.blockDeviceNameOf("/dev/sdb"), { name: "sdb", via: "kname" });
  same(Quattro.blockDeviceNameOf("/dev/mapper/cryptroot"), { name: "cryptroot", via: "name" });
  for (const hostile of ["nvme2n1; reboot", "-exec", "a b", "x`id`", "n\name", "nvme2n1|ls",
    "a".repeat(49), "<script>", "..", ".", "/dev/sda", "nvme2n1[/@]"]) {
    assert.equal(Quattro.isBlockDeviceName(hostile), false,
      `${hostile} must not be treated as a device name`);
  }
  for (const ok of ["nvme2n1p2", "dm-0", "md127", "vg--root", "loop0", "zram0", "sda1",
    "mmcblk0p3", "vda3", "1E0C-B39E", "a".repeat(48)]) {
    assert.equal(Quattro.isBlockDeviceName(ok), true, `${ok} is a device name`);
  }
});

test("parseBlockTree reads the device table, and skips rows that are not devices", () => {
  const rows = Quattro.parseBlockTree(RIG_TREE);
  assert.ok(rows.length >= 20, "the rig's own device table must parse");
  const byKname = {};
  for (const row of rows) byKname[row.kname] = row;
  same(byKname.nvme2n1.type, "disk");
  same(byKname.nvme2n1p2.pkname, "nvme2n1");
  same(byKname.loop0.type, "loop");
  same(byKname.zram0.type, "disk");
  // A blank PKNAME column is no parent, not an empty-string parent.
  assert.equal(byKname.nvme2n1.pkname, null);
  const lvm = {};
  for (const row of Quattro.parseBlockTree(fixture("lsblk-tree-lvm.txt"))) lvm[row.kname] = row;
  same(lvm["dm-0"], { kname: "dm-0", name: "vg--root", type: "lvm", pkname: "sda5" });
  // Hostile, short and malformed rows are dropped, not half-read.
  const junk = Quattro.parseBlockTree('KNAME="ok-row" NAME="ok-row" TYPE="disk"\n;rm -rf / junk disk sda\nshort\n  \ndisk-only disk\n');
  same(junk, [{ kname: "ok-row", name: "ok-row", type: "disk", pkname: null }]);
  assert.equal(Quattro.parseBlockTree("").length, 0);
  assert.equal(Quattro.parseBlockTree(null).length, 0);
  // A pairs row this read did not ask for is not a device row.
  assert.equal(Quattro.parseBlockTree('FOO="bar" NAME="sda"\n# a capture comment\n\n').length, 0);
  // A hostile human name cannot become the row's identity: the row survives on its
  // own KNAME, and the name it reports is that KNAME.
  same(Quattro.parseBlockTree('KNAME="dm-0" NAME="x; rm -rf /" TYPE="lvm" PKNAME="sda5"')[0],
    { kname: "dm-0", name: "dm-0", type: "lvm", pkname: "sda5" });
  same(Quattro.parseBlockTree('KNAME="dm-0" NAME="a" TYPE="lvm" PKNAME="sda5"; rm')[0],
    { kname: "dm-0", name: "a", type: "lvm", pkname: "sda5" });
  // A row that is not pairs output is no row at all: pairs is the only shape the
  // widget's own argv asks lsblk for, so a raw table - even one whose columns
  // happen to line up - reads as no device table, and a spaced name can never be
  // half-read into a fabricated TYPE or PKNAME.
  assert.equal(Quattro.parseBlockTree("dm-9 my-disk crypt sda2\n").length, 0,
    "a flat row whose columns line up is not a device row");
  assert.equal(Quattro.parseBlockTree("dm-9 my disk crypt sda2\n").length, 0,
    "a spaced name is never half-read into the wrong tokens");
  // Pairs output is what the live read produces, and a capture comment is not a row.
  const pairs = Quattro.parseBlockTree(fixture("lsblk-tree-name-shadow.txt"));
  assert.equal(pairs.length, 5, "the comments around a capture are not device rows");
});

test("rootDriveOf walks the parent chain to the whole drive, and stops at one", () => {
  const tree = (name) => Quattro.parseBlockTree(fixture(name));
  // Every call says which namespace the source came from, because that is which
  // lsblk column the source may be answered by: "kname" for a plain /dev/<name>,
  // "name" for a /dev/mapper/<name>, /dev/md/<name> or by-uuid path.
  // The rig: a btrfs subvolume mount on a partition on a whole disk.
  same(Quattro.rootDriveOf("nvme2n1p2", tree("lsblk-tree-rig.txt"), "kname"),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 1 });
  // A whole disk mounted directly is its own drive.
  same(Quattro.rootDriveOf("nvme2n1", tree("lsblk-tree-rig.txt"), "kname"),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 0 });
  // LVM: the mapper name to the dm row, to the container partition, to the disk.
  same(Quattro.rootDriveOf("vg--root", tree("lsblk-tree-lvm.txt"), "name"),
    { device: "sda", name: "sda", type: "disk", hops: 2 });
  same(Quattro.rootDriveOf("dm-0", tree("lsblk-tree-lvm.txt"), "kname"),
    { device: "sda", name: "sda", type: "disk", hops: 2 });
  // LUKS: the mapped name, the crypt row, the container partition, the disk.
  same(Quattro.rootDriveOf("cryptroot", tree("lsblk-tree-crypt.txt"), "name"),
    { device: "nvme0n1", name: "nvme0n1", type: "disk", hops: 2 });
  same(Quattro.rootDriveOf("dm-0", tree("lsblk-tree-crypt.txt"), "kname"),
    { device: "nvme0n1", name: "nvme0n1", type: "disk", hops: 2 });
  // An array that IS the drive keeps its own name: lsblk types the md row by
  // its personality (md/level, lowercased) and points its PKNAME at one of the
  // member partitions, so the walk must stop at the array row rather than
  // climb to an arbitrary member disk. A partition on the array resolves to
  // the array, and a member partition resolves to the physical disk it was
  // built from.
  same(Quattro.rootDriveOf("md127", tree("lsblk-tree-raid.txt"), "kname"),
    { device: "md127", name: "md127", type: "raid1", hops: 0 });
  same(Quattro.rootDriveOf("md127p1", tree("lsblk-tree-raid.txt"), "kname"),
    { device: "md127", name: "md127", type: "raid1", hops: 1 });
  same(Quattro.rootDriveOf("nvme0n1p1", tree("lsblk-tree-raid.txt"), "kname"),
    { device: "nvme0n1", name: "nvme0n1", type: "disk", hops: 1 });
  // A VM's virtio root is still that machine's drive.
  same(Quattro.rootDriveOf("vda3", tree("lsblk-tree-virtio.txt"), "kname"),
    { device: "vda", name: "vda", type: "disk", hops: 1 });
  // No chain, no drive: a loop-backed image, zram, a network block device, an
  // optical drive. lsblk calls zram0 and nbd0 TYPE disk and neither is physical
  // media, so neither may wear a code that says a root drive stalled.
  assert.equal(Quattro.rootDriveOf("loop0", tree("lsblk-tree-loop.txt"), "kname"), null);
  assert.equal(Quattro.rootDriveOf("dm-1", tree("lsblk-tree-loop.txt"), "kname"), null);
  assert.equal(Quattro.rootDriveOf("dm-0", tree("lsblk-tree-loop.txt"), "kname"), null);
  assert.equal(Quattro.rootDriveOf("zram0", tree("lsblk-tree-loop.txt"), "kname"), null);
  assert.equal(Quattro.rootDriveOf("zram0", tree("lsblk-tree-virtio.txt"), "kname"), null);
  assert.equal(Quattro.rootDriveOf("sr0", tree("lsblk-tree-loop.txt"), "kname"), null);
  assert.equal(Quattro.rootDriveOf("nbd0", tree("lsblk-tree-nbd.txt"), "kname"), null);
  assert.equal(Quattro.rootDriveOf("nbd0p1", tree("lsblk-tree-nbd.txt"), "kname"), null);
  // A source the table does not name, a self-parenting row, a cycle, a chain
  // deeper than the cap and an empty table all name no drive.
  assert.equal(Quattro.rootDriveOf("1E0C-B39E", tree("lsblk-tree-rig.txt"), "name"), null,
    "a by-uuid link names no volume");
  assert.equal(Quattro.rootDriveOf("sda9", tree("lsblk-tree-rig.txt"), "kname"), null);
  assert.equal(Quattro.rootDriveOf("nvme2n1p2", [], "kname"), null);
  assert.equal(Quattro.rootDriveOf(null, tree("lsblk-tree-rig.txt"), "kname"), null);
  assert.equal(Quattro.rootDriveOf("nvme2n1p2", null, "kname"), null);
  assert.equal(Quattro.rootDriveOf("dm-9",
    Quattro.parseBlockTree('KNAME="dm-9" NAME="dm-9" TYPE="lvm" PKNAME="dm-9"\n'), "kname"), null);
  assert.equal(Quattro.rootDriveOf("dm-1",
    Quattro.parseBlockTree('KNAME="dm-1" NAME="a" TYPE="lvm" PKNAME="dm-2"\nKNAME="dm-2" NAME="b" TYPE="lvm" PKNAME="dm-1"\n'), "kname"), null);
  let deep = 'KNAME="sdz" NAME="sdz" TYPE="disk" PKNAME=""\n';
  let parent = "sdz";
  for (let i = 0; i < 12; i++) {
    deep = `KNAME="dm-${i}" NAME="layer${i}" TYPE="lvm" PKNAME="${parent}"\n` + deep;
    parent = `dm-${i}`;
  }
  assert.equal(Quattro.rootDriveOf("dm-11", Quattro.parseBlockTree(deep), "kname"), null,
    "a chain longer than the cap names no drive");
  assert.equal(Quattro.rootDriveOf("dm-4",
    Quattro.parseBlockTree('KNAME="dm-4" NAME="dm-4" TYPE="lvm" PKNAME="loop5"\nKNAME="loop5" NAME="loop5" TYPE="disk"\n'), "kname"), null,
    "a drive-typed row that names a pseudo device ends the walk as unknown");
  // The NAME namespace is how a mapper or array source finds its row, and it never
  // becomes the name the code reports: that is always the kernel's own KNAME. A
  // human name (an md array's, an LVM volume's) can point at a row, and a name that
  // imitates a real disk in a row that is not one resolves to no drive.
  same(Quattro.rootDriveOf("data--raid",
    Quattro.parseBlockTree('KNAME="md127" NAME="data--raid" TYPE="raid1"\n'), "name"),
    { device: "md127", name: "data--raid", type: "raid1", hops: 0 });
  // A human name that imitates a real disk in a row that is not one resolves to
  // no drive; the same name asked as a kernel name, on a row that IS the disk,
  // resolves to it.
  assert.equal(Quattro.rootDriveOf("nvme2n1",
    Quattro.parseBlockTree('KNAME="loop0" NAME="nvme2n1" TYPE="loop"\n'), "name"), null);
  assert.equal(Quattro.rootDriveOf("nvme2n1",
    Quattro.parseBlockTree('KNAME="loop0" NAME="nvme2n1" TYPE="loop"\n'), "kname"), null,
    "a row whose NAME is nvme2n1 is not a kernel name nvme2n1");
  same(Quattro.rootDriveOf("nvme2n1",
    Quattro.parseBlockTree('KNAME="nvme2n1" NAME="nvme2n1" TYPE="disk"\n'), "kname"),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 0 });
});

// ---------------------------------------------------------------------------
// The second look's four defects, each with the case that found it
// ---------------------------------------------------------------------------

test("a row's human NAME never shadows another row's kernel KNAME", () => {
  // A LUKS header, an md array's name and an LVM logical volume name are all
  // written by whoever made the volume, and lsblk prints them in NAME while the
  // kernel's own name sits in KNAME. A volume labelled with the name of a real
  // partition is the trap: a parser that indexed NAME and KNAME as it went would
  // let the label own the key, and a root mounted on the real partition would walk
  // the LABEL's chain onto another disk entirely - here /dev/nvme2n1p2 resolving to
  // sda, on a disk this machine's root is not on at all.
  const tree = Quattro.parseBlockTree(fixture("lsblk-tree-name-shadow.txt"));
  same(Quattro.rootDriveOf("nvme2n1p2", tree, "kname"),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 1 });
  // The imposter row is still itself when its own KNAME is asked for, and it is
  // honest: it walks to the disk its own parent sits on. Its NAME namespace does the
  // same walk, and that is the answer a /dev/mapper/nvme2n1p2 root must get.
  same(Quattro.rootDriveOf("dm-7", tree, "kname"),
    { device: "sda", name: "sda", type: "disk", hops: 2 });
  same(Quattro.rootDriveOf("nvme2n1p2", tree, "name"),
    { device: "sda", name: "sda", type: "disk", hops: 2 },
    "the volume labelled nvme2n1p2 is answered in the name namespace, on its own disk");
  // The other shape of the same trap: the label owns the name of the whole disk the
  // volume's own parent chain climbs through. A root mounted directly on /dev/sdb
  // is that disk, not a cycle and not a walk into the volume that imitated it.
  const shadow2 = Quattro.parseBlockTree([
    'KNAME="dm-3" NAME="sdb" TYPE="crypt" PKNAME="sdb1"',
    'KNAME="sdb1" NAME="sdb1" TYPE="part" PKNAME="sdb"',
    'KNAME="sdb" NAME="sdb" TYPE="disk" PKNAME=""',
  ].join("\n"));
  same(Quattro.rootDriveOf("sdb", shadow2, "kname"),
    { device: "sdb", name: "sdb", type: "disk", hops: 0 });
  // A volume may be named after something Object.prototype already answers for.
  // The index is built with no inherited keys, so __proto__ is a volume name and a
  // name the table was never asked about still names no drive.
  const proto = Quattro.parseBlockTree([
    'KNAME="dm-4" NAME="__proto__" TYPE="crypt" PKNAME="nvme2n1p2"',
    fixture("lsblk-tree-rig.txt"),
  ].join("\n"));
  same(Quattro.rootDriveOf("__proto__", proto, "name"),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 2 });
  same(Quattro.rootDriveOf("nvme2n1p2", proto, "kname"),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 1 });
  for (const inherited of ["toString", "constructor", "hasOwnProperty", "valueOf"]) {
    assert.equal(Quattro.rootDriveOf(inherited, proto, "name"), null,
      `${inherited} is an inherited answer, not a device row`);
    assert.equal(Quattro.rootDriveOf(inherited, proto, "kname"), null,
      `${inherited} is an inherited answer, not a kernel name`);
  }
  // And end to end: the root the rig actually has is measured as the rig's own
  // drive even with an imposter row listed above it.
  const w = widget({ tree: fixture("lsblk-tree-name-shadow.txt") + fixture("lsblk-tree-rig.txt") });
  const sample = w.sample(0, 0);
  assert.equal(sample.device, "nvme2n1", "the shadow row never names the root drive");
});

// The mirror of that trap, and the defect a second independent look found on the
// head that fixed it: the SAME string reached through two different namespaces.
// findmnt prints a kernel device as /dev/<kname> and a device-mapper or named md
// volume as /dev/mapper/<name> or /dev/md/<name>. Keep which one it was and the
// two questions have two different answers; drop it and both collapse into the
// one string, and a volume labelled with a real partition's kernel name answers
// for that partition. Here the root is a LUKS volume named nvme2n1p2 sitting on
// sda2, the machine also owns an unrelated nvme2n1 with a real nvme2n1p2, and the
// wrong answer measures the wrong disk's busy time.
test("a mapper root named after another disk's kernel name stays on its own disk", () => {
  const tree = Quattro.parseBlockTree(fixture("lsblk-tree-mapper-collision.txt"));
  // The two namespaces are named in the kernel rather than spelled out at each call
  // site, so the words are pinned: a rename that reached one side only would read as
  // a namespace that answers to nothing, and every root would go unknown.
  assert.equal(Quattro.ROOT_MATCH_BY_KNAME, "kname");
  assert.equal(Quattro.ROOT_MATCH_BY_NAME, "name");
  // The parse reports which namespace the source came from, because that is what
  // decides which lsblk column the source may be answered by.
  same(Quattro.parseRootSource(fixture("root-source-mapper-collision.txt")),
    { name: "nvme2n1p2", shown: "/dev/mapper/nvme2n1p2", via: "name" });
  same(Quattro.parseRootSource(RIG_SOURCE),
    { name: "nvme2n1p2", shown: "/dev/nvme2n1p2[/@]", via: "kname" });
  same(Quattro.parseRootSource(fixture("root-source-mapper-spaced.txt")),
    { name: "my disk", shown: "/dev/mapper/my\\x20disk", via: "name" });
  same(Quattro.parseRootSource(fixture("root-source-by-uuid.txt")),
    { name: "1E0C-B39E", shown: "/dev/disk/by-uuid/1E0C-B39E", via: "name" });
  // The volume is answered by the row whose NAME is that label, and walks to the
  // disk under its own chain: sda2 over sda.
  same(Quattro.rootDriveOf("nvme2n1p2", tree, "name"),
    { device: "sda", name: "sda", type: "disk", hops: 2 });
  // The kernel path in the same table is answered by the row whose KNAME is that,
  // and stays on the disk its own partition sits on.
  same(Quattro.rootDriveOf("nvme2n1p2", tree, "kname"),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 1 });
  // Neither namespace borrows the other one's answer, because a borrowed answer is
  // a named disk the root is not on. A name path that matches no volume name is
  // unresolved even when a disk happens to be called sdb, and a bare /dev/<name>
  // that matches no kernel device is unresolved even when a volume is labelled
  // with it.
  const sdbTree = Quattro.parseBlockTree([
    'KNAME="dm-3" NAME="cryptroot" TYPE="crypt" PKNAME="sdb1"',
    'KNAME="sdb1" NAME="sdb1" TYPE="part" PKNAME="sdb"',
    'KNAME="sdb" NAME="sdb" TYPE="disk" PKNAME=""',
  ].join("\n"));
  assert.equal(Quattro.rootDriveOf("sdb", sdbTree, "name"), null,
    "/dev/mapper/sdb names no volume, and the disk called sdb is not its answer");
  assert.equal(Quattro.rootDriveOf("cryptroot", sdbTree, "kname"), null,
    "/dev/cryptroot is no kernel device, and a volume label is not its answer");
  same(Quattro.rootDriveOf("sdb", sdbTree, "kname"),
    { device: "sdb", name: "sdb", type: "disk", hops: 0 });
  // A call that does not say which namespace it came from asks the strict question:
  // its own kernel row or nothing. The default is the safe side, not a name lookup -
  // an unmarked source may degrade to the unknown row, it may not borrow.
  assert.equal(Quattro.rootDriveOf("cryptroot", sdbTree), null,
    "no namespace given, so no volume label is consulted");
  same(Quattro.rootDriveOf("nvme2n1p2", tree),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 1 },
    "no namespace given, so only the kernel row answers, and the imposter label never does");
  assert.equal(Quattro.rootDriveOf("cryptroot", sdbTree, "Kernel"), null,
    "a namespace token that is not the one the kernel names never opens the label index");
  same(Quattro.rootDriveOf("nvme2n1p2", tree, Quattro.ROOT_MATCH_BY_KNAME),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 1 });
  // The other namespace a human name arrives through: a named md array printed as
  // /dev/md/<name>. The array is the drive, and the answer is never a member disk.
  const md = Quattro.parseBlockTree(fixture("lsblk-tree-md-named.txt"));
  same(Quattro.parseRootSource(fixture("root-source-md-named.txt")),
    { name: "data--raid", shown: "/dev/md/data--raid", via: "name" });
  same(Quattro.rootDriveOf("data--raid", md, "name"),
    { device: "md127", name: "data--raid", type: "raid1", hops: 0 });
  same(Quattro.rootDriveOf("md127", md, "kname"),
    { device: "md127", name: "data--raid", type: "raid1", hops: 0 });
  // End to end, which is the whole point of the code: the drive measured is the
  // drive the root is on. The volume's own disk is pegged here and the unrelated
  // nvme2n1 is idle, so the row names sda and no other disk.
  const collision = { source: fixture("root-source-mapper-collision.txt"),
    tree: fixture("lsblk-tree-mapper-collision.txt") };
  const onItsOwnDisk = widget(Object.assign({ device: "sda" }, collision));
  const base = onItsOwnDisk.sample(0, 0);
  assert.equal(base.resolved, true);
  assert.equal(base.device, "sda", "a mapper root is measured on the disk under its own volume");
  assert.equal(base.reason, "not-sampled-yet");
  onItsOwnDisk.poll(1300, POLL_MS, 12.6);
  const lit = onItsOwnDisk.poll(1300, POLL_MS, 12.6);
  assert.equal(lit.entry.issue, "Root drive sda stalls: 65.0% busy, IO pressure 12.6 held 2 polls.");
  assert.equal(lit.entry.alert.detail.device, "sda");
  assert.equal(lit.entry.alert.detail.source, "/dev/mapper/nvme2n1p2");
  // And the report's other half: the unrelated disk being pegged while the volume's
  // own disk idles is not this root's stall, even with the machine's pressure score
  // far over its red bar. Before the fix this was the same wrong-drive naming, in
  // the shape of a red.
  const otherDisk = widget(Object.assign({ device: "nvme2n1" }, collision));
  otherDisk.sample(0, 0);
  otherDisk.poll(1990, POLL_MS, 45.0);
  const quietRoot = otherDisk.poll(1990, POLL_MS, 45.0);
  assert.equal(otherDisk.drive.device, "sda");
  assert.equal(otherDisk.drive.busyPct, 0, "the volume's own disk was idle the whole window");
  assert.equal(quietRoot.entry, null,
    "another disk's busy time is not this root's drive half, and raises no code");
});

test("a volume name's whitespace run is kept exactly, so a volume finds its own disk", () => {
  // Third second look, defect D1. The root is on the device-mapper volume "a  b"
  // (two spaces) on sdc, and another volume on the same machine is named "a b"
  // (one space) on sda. The \xHH form this fixture carries is the decoder's
  // other accepted input, raw mode's shape; default mode, the argv this read
  // runs, prints the spaces raw. Either way the decoded source has to reach
  // the device table as the name lsblk printed there. A key with one of the
  // two spaces collapsed finds the other volume, and a red then names and measures
  // the wrong drive.
  const src = Quattro.parseRootSource(fixture("root-source-mapper-run.txt"));
  same(src, { name: "a  b", shown: "/dev/mapper/a\\x20\\x20b", via: "name" },
    "two escaped spaces decode to two spaces");
  for (const text of [fixture("lsblk-tree-mapper-run.txt"), fixture("lsblk-tree-mapper-run-rev.txt")]) {
    const tree = Quattro.parseBlockTree(text);
    same(Quattro.rootDriveOf(src.name, tree, src.via),
      { device: "sdc", name: "sdc", type: "disk", hops: 2 },
      "the double-spaced volume resolves to the disk under it, in either row order");
    same(Quattro.rootDriveOf("a b", tree, "name"),
      { device: "sda", name: "sda", type: "disk", hops: 2 },
      "the single-spaced volume still resolves to its own disk");
  }
  // A single escaped space is still one space, and a name whose space sits at the
  // end is still its own name. Both were reachable before and must stay so.
  same(Quattro.parseRootSource("/dev/mapper/a\\x20b\n"),
    { name: "a b", shown: "/dev/mapper/a\\x20b", via: "name" });
  same(Quattro.parseRootSource("/dev/mapper/my\\x20\n"),
    { name: "my ", shown: "/dev/mapper/my\\x20", via: "name" },
    "a trailing space belongs to the name and is not trimmed off the key");

  // End to end: the drive measured and named is sdc, the disk under the root's own
  // volume. sdc is stood up out of the rig's own sda rows because a dm volume needs
  // root, a disk and dmsetup to build, so only this one row set is synthetic.
  const both = RIG_STATS + "\n" + RIG_STATS.replace(/\bsda/g, "sdc");
  const run = { source: fixture("root-source-mapper-run.txt"),
    tree: fixture("lsblk-tree-mapper-run.txt"), stats: both };
  const own = widget(Object.assign({ device: "sdc" }, run));
  const base = own.sample(0, 0);
  assert.equal(base.device, "sdc", "the root is measured on the disk under its own volume");
  const red = own.poll(1900, POLL_MS, 31.0);
  assert.equal(red.entry.issue,
    "Root drive sdc stalls: 95.0% busy, IO pressure 31.0 over the red bar.");
  assert.equal(red.entry.alert.detail.device, "sdc");
  // The other half: pegging the volume this root is NOT on raises nothing, because
  // the root's own disk idled the whole window.
  const wrong = widget(Object.assign({ device: "sda" }, run));
  wrong.sample(0, 0);
  const peggedOther = wrong.poll(1990, POLL_MS, 45.0);
  assert.equal(wrong.drive.device, "sdc");
  assert.equal(wrong.drive.busyPct, 0, "the root's own disk was idle the whole window");
  assert.equal(peggedOther.entry, null,
    "another disk's busy time is not this root's drive half, and raises no code");
});

test("a control character in a volume name is refused, not softened into a space", () => {
  // Fourth second look, the residue of defect D1. Keeping the whitespace was
  // right, but replacing a tab, a NUL, a DEL or a C1 byte with a space is the
  // same wrong drive in another shape: a space is exactly what a different
  // volume's name holds, so the root on "a<TAB>b" would be looked up as "a b"
  // and land on that volume's disk. The control character stays in the string,
  // isLookupLabel is what refuses it, and the answer is device-unresolved.
  for (const name of ["a\tb", "a\u0000b", "a\u007fb", "a\u001bb", "a\nb"]) {
    assert.equal(Quattro.isBlockDeviceName(name), false, "a kernel name holds no control character");
    assert.equal(Quattro.isLookupLabel(name), false, "a lookup label holds no control character");
    same(Quattro.blockDeviceNameOf("/dev/mapper/" + name),
      { name: null, via: "name", namedDevice: true },
      "a source named with a control character names a device this file cannot resolve, and is never a space-named lookalike");
  }
  same(Quattro.blockDeviceNameOf("/dev/mapper/" + "a b"), { name: "a b", via: "name" },
    "a plain space is still a name this file may look up");
  for (const unsafe of ["a b;id", "a$(reboot)", "a\"b"]) {
    assert.equal(Quattro.blockDeviceNameOf("/dev/mapper/" + unsafe), null,
      "an unsafe name that is not a control character still names no drive");
  }
  const CTL_TREES = [fixture("lsblk-tree-mapper-ctl.txt"), fixture("lsblk-tree-mapper-ctl-rev.txt")];
  const CTL_SOURCES = ["root-source-mapper-tab.txt", "root-source-mapper-nul.txt"];
  for (const file of CTL_SOURCES) {
    same(Quattro.parseRootSource(fixture(file)),
      { name: null, shown: null, via: null, namedDevice: true },
      `${file}: the row named something under /dev/, and this file could not resolve it`);
  }
  for (const text of CTL_TREES) {
    const tree = Quattro.parseBlockTree(text);
    // The machine is intact: the space-named volume still finds its own disk, in
    // either row order, and the control-named volume is still reachable by the
    // name the kernel gave it - which is the only name lsblk indexes for it.
    same(Quattro.rootDriveOf("a b", tree, "name"),
      { device: "sda", name: "sda", type: "disk", hops: 2 },
      "the plain-spaced twin resolves to its own disk either way");
    same(Quattro.rootDriveOf("dm-8", tree, "kname"),
      { device: "sdc", name: "sdc", type: "disk", hops: 2 },
      "the control-named volume's own kernel name still resolves");
    assert.equal(Quattro.rootDriveOf("a\tb", tree, "name"), null,
      "its own name is never a key into the table");
    assert.equal(Quattro.rootDriveOf("ax09b", tree, "name"), null,
      "the escape's own text with its backslash gone is not any volume's name");
    for (const file of CTL_SOURCES) {
      const w = widget({ source: fixture(file), tree: text, stats: RIG_STATS, device: "sda" });
      const base = w.sample(0, 0);
      assert.equal(base.resolved, false);
      assert.equal(base.device, null, "no drive is named, because none was resolved");
      assert.equal(base.reason, "device-unresolved");
      assert.equal(base.busyPct, null, "nothing is measured on a drive that was not resolved");
      // Pegging the twin's disk with the machine's pressure score far over its red
      // bar is exactly the shape of the old wrong-drive red. It stays the caution
      // row that says this file cannot tell.
      const out = w.poll(1990, POLL_MS, 45.0);
      assert.equal(out.entry.issue, "Root drive unknown, its device could not be resolved.");
      assert.equal(out.entry.band, 1, "an unresolved device is never a red band");
      assert.equal(out.entry.alert.detail.device, null);
      assert.equal(out.entry.alert.detail.reason, "device-unresolved");
    }
  }
});

test("a volume name's trailing space is part of its key and is not trimmed into a twin's", () => {
  // Fifth independent look, defect 2. parseRootSource trimmed the whole line
  // before asking anything about it, and findmnt's DEFAULT mode prints a real
  // space raw (it hex-escapes only non-printable bytes and a backslash whose
  // next character is x; every printable byte, non-ASCII included, prints raw),
  // so a volume named
  // "vol " lost the space that makes it a DIFFERENT volume from a machine's other
  // volume named "vol", and the root was measured and named on the disk under the
  // other one. Only the line terminator may come off, and a line is skipped only
  // when it is blank after trimming - the blank-line test, never the key.
  const source = fixture("root-source-mapper-trailing.txt");
  same(Quattro.parseRootSource(source), { name: "vol ", shown: "/dev/mapper/vol", via: "name" },
    "the lookup key keeps the space at its end, and the record beside it is display text");
  const trees = [fixture("lsblk-tree-mapper-trailing.txt"),
    fixture("lsblk-tree-mapper-trailing-rev.txt")];
  for (const text of trees) {
    const tree = Quattro.parseBlockTree(text);
    same(Quattro.rootDriveOf("vol ", tree, "name"),
      { device: "sda", name: "sda", type: "disk", hops: 2 },
      "the trailing-space volume resolves to the disk under it, in either row order");
    same(Quattro.rootDriveOf("vol", tree, "name"),
      { device: "sdb", name: "sdb", type: "disk", hops: 2 },
      "the space-less twin keeps its own disk, in either row order");
    // End to end: the drive measured, named and reported is sda, the disk under the
    // root's own volume, and pegging the twin it could have aliased to (sdb) would
    // have been the wrong drive's busy time read as this root's drive half.
    const w = widget({ source, tree: text, stats: RIG_STATS, device: "sda" });
    w.sample(0, 0);
    const out = w.poll(1800, POLL_MS, 31.4);
    assert.equal(w.drive.device, "sda", "the drive measured is the disk the root is on");
    assert.equal(out.entry.issue,
      "Root drive sda stalls: 90.0% busy, IO pressure 31.4 over the red bar.");
    assert.equal(out.entry.alert.detail.source, "/dev/mapper/vol");
  }
});

test("a volume name's own brackets are its key, not the prefix in front of them", () => {
  // findmnt composes the SOURCE column as source[root], and the root - a
  // btrfs subvolume's path - always starts with its slash, so the first "[/"
  // marks findmnt's annotation: everything from there to the END of the source
  // comes off and everything before it stays, whatever brackets either side
  // carries. A device-mapper or md volume may be NAMED with brackets, and
  // /dev/mapper/data[1] is then that volume's whole name - a source cut at its
  // FIRST bracket keyed "data", which is a DIFFERENT volume's name on this
  // machine, and the root was measured and named on that twin's disk, so the
  // compound /dev/mapper/data[1][/@] is still the volume data[1]; and the
  // annotation's own subvolume path may hold brackets of its own, balanced or
  // not, because a subvolume name may: a subvolume "a]b" prints
  // /dev/nvme2n1p2[/a]b], still the volume nvme2n1p2.
  same(Quattro.blockDeviceNameOf("/dev/mapper/data[1]"),
    { name: "data[1]", via: "name" },
    "the bracket belongs to the name, and the name is the whole component");
  same(Quattro.blockDeviceNameOf("/dev/mapper/data[1][/@]"),
    { name: "data[1]", via: "name" },
    "the annotation comes off and the volume's own brackets do not");
  same(Quattro.parseRootSource(fixture("root-source-mapper-bracket.txt")),
    { name: "data[1]", shown: "/dev/mapper/data[1]", via: "name" });
  same(Quattro.parseRootSource(fixture("root-source-mapper-bracket-subvol.txt")),
    { name: "data[1]", shown: "/dev/mapper/data[1][/@]", via: "name" },
    "both fixtures key the same volume, annotation or none");
  same(Quattro.parseRootSource("/dev/mapper/data[/@]\n"),
    { name: "data", shown: "/dev/mapper/data[/@]", via: "name" },
    "a volume with no brackets of its own is its cut name once annotated");
  same(Quattro.parseRootSource("/dev/mapper/data[/a[b]]\n"),
    { name: "data", shown: "/dev/mapper/data[/a[b]]", via: "name" },
    "an annotation whose subvolume name holds brackets is still the annotation");
  same(Quattro.parseRootSource("/dev/nvme2n1p2[/@]\n"),
    { name: "nvme2n1p2", shown: "/dev/nvme2n1p2[/@]", via: "kname" },
    "the rig's own annotated source still keys the partition, by kname");
  // The annotation's subvolume path may hold brackets that do not balance -
  // findmnt prints the root's bytes raw - and the strip still finds the
  // annotation at the first "[/", keys the partition, and resolves the rig's
  // own drive: the DISK code's drive half is present, not a false row saying
  // the root mount is not on a physical drive.
  for (const line of ["/dev/nvme2n1p2[/a]b]\n", "/dev/nvme2n1p2[/a[b]\n"]) {
    const parsed = Quattro.parseRootSource(line);
    same(parsed, { name: "nvme2n1p2", shown: line.replace(/\n$/, ""), via: "kname" },
      "an unbalanced subvolume name is still stripped as the annotation");
    same(Quattro.rootDriveOf(parsed.name, Quattro.parseBlockTree(RIG_TREE), parsed.via),
      { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 1 },
      "an unbalanced subvolume name still resolves the root's own drive");
  }
  for (const file of ["lsblk-tree-mapper-bracket.txt", "lsblk-tree-mapper-bracket-rev.txt"]) {
    const tree = Quattro.parseBlockTree(fixture(file));
    same(Quattro.rootDriveOf("data[1]", tree, "name"),
      { device: "sda", name: "sda", type: "disk", hops: 2 },
      `${file}: the bracketed volume resolves to the disk under it`);
    same(Quattro.rootDriveOf("data", tree, "name"),
      { device: "sdb", name: "sdb", type: "disk", hops: 2 },
      `${file}: the prefix twin keeps its own disk`);
  }
  // A bracketed name that matches no row stays unresolved: the honest unknown
  // row, never the twin the cut prefix would have reached. And findmnt's suffix
  // shape never becomes a key, because it carries the slash a label refuses.
  const twinOnly = Quattro.parseBlockTree([
    'KNAME="dm-6" NAME="data" TYPE="crypt" PKNAME="sdb2"',
    'KNAME="sdb2" NAME="sdb2" TYPE="part" PKNAME="sdb"',
    'KNAME="sdb" NAME="sdb" TYPE="disk" PKNAME=""',
  ].join("\n"));
  assert.equal(Quattro.rootDriveOf("data[1]", twinOnly, "name"), null,
    "a bracketed name that matches no volume names no drive, not the prefix twin");
  assert.equal(Quattro.rootDriveOf("data[/@]", twinOnly, "name"), null,
    "findmnt's suffix shape is not a name any row is asked for");
  // End to end, for both source shapes: the drive measured, named and reported
  // is sda, the disk under the root's own bracketed volume, and pegging the
  // twin the cut would have reached (sdb) would have been the wrong drive's
  // busy time read as this root's drive half.
  for (const file of ["root-source-mapper-bracket.txt", "root-source-mapper-bracket-subvol.txt"]) {
    const source = fixture(file);
    const w = widget({ source, tree: fixture("lsblk-tree-mapper-bracket.txt"), stats: RIG_STATS, device: "sda" });
    w.sample(0, 0);
    const out = w.poll(1800, POLL_MS, 31.4);
    assert.equal(w.drive.device, "sda", `${file}: the drive measured is the disk the root is on`);
    assert.equal(out.entry.issue,
      "Root drive sda stalls: 90.0% busy, IO pressure 31.4 over the red bar.");
    assert.equal(out.entry.alert.detail.source,
      file === "root-source-mapper-bracket.txt" ? "/dev/mapper/data[1]" : "/dev/mapper/data[1][/@]");
    const twin = widget({ source, tree: fixture("lsblk-tree-mapper-bracket.txt"), stats: RIG_STATS, device: "sdb" });
    twin.sample(0, 0);
    const pegged = twin.poll(1990, POLL_MS, 45.0);
    assert.equal(twin.drive.device, "sda");
    assert.equal(twin.drive.busyPct, 0, `${file}: the root's own disk was idle the whole window`);
    assert.equal(pegged.entry, null,
      `${file}: the twin's busy time is not this root's drive half, and raises no code`);
  }
});

test("the busy window is the gap between two diskstats READS, not between two commits", () => {
  // Fifth independent look, defect 1 (important). Every reader starts together in
  // startSample and the cycle commits when its SLOWEST one answers, so a
  // commit-to-commit gap is that slow reader's story and not the drive's: a wedged
  // findmnt size read or a slow journalctl in the same cycle stretches the gap
  // while the io_ticks were read at the cycle's start. Dividing the tick delta by
  // the commit gap read a drive busy 2400 ms out of an 8 s read window as 100%
  // busy - a severe C3998 under a red IO pressure score, which is the false red
  // the captain is getting rid of - and the other order hid a drive that really
  // was pegged. The sample is therefore stamped when the reading is taken, and the
  // ratio guard applies to the READ window.
  const RED_PSI = 31.4;
  // A slow cycle first: its ticks were read at T0 and its commit landed 6 s later
  // (under the 8 s readWatchdog, so the cycle does commit), and the next cycle is
  // prompt. The drive was busy 2400 ms of the 8000 ms between the two reads.
  const slowThenFast = widget();
  const base = slowThenFast.poll(0, 0, RED_PSI, { lagMs: 6000 });
  assert.equal(base.entry, null, "the first read of a drive is a baseline, not a code");
  const late = slowThenFast.poll(2400, 8000, RED_PSI, { lagMs: 0 });
  assert.equal(slowThenFast.drive.busyPct, 30,
    "2400 ms of busy over the 8000 ms between the two reads is 30%, not 100%");
  assert.equal(slowThenFast.drive.sample.atMs, slowThenFast.readAt,
    "the sample carries the time the diskstats were read, not the time the cycle committed");
  assert.equal(late.entry, null,
    "a drive busy 30% of the window is nowhere near the drive bar, and no red code exists for it");
  // The other direction: a prompt cycle followed by a slow commit. The drive really
  // was pegged for 900 ms of a 1000 ms read window, and a commit 8 s later must
  // not read that as 10% and hide it.
  const fastThenSlow = widget();
  fastThenSlow.poll(0, 0, RED_PSI);
  const hidden = fastThenSlow.poll(900, 1000, RED_PSI, { lagMs: 8000 });
  assert.equal(fastThenSlow.drive.busyPct, 90, "900 ms of busy over 1000 ms read is 90%");
  assert.equal(hidden.entry.issue,
    "Root drive nvme2n1 stalls: 90.0% busy, IO pressure 31.4 over the red bar.",
    "a drive pegged inside its own read window is not hidden by a slow commit");
  // And the guard stays a guard: 2000 ms of busy over a 1000 ms read window is more
  // busy than the window had time for, and reads as no usable measurement at all -
  // even though the commit-to-commit gap of 9000 ms would have looked calm.
  const impossible = widget();
  impossible.poll(0, 0, RED_PSI);
  const over = impossible.poll(2000, 1000, RED_PSI, { lagMs: 8000 });
  assert.equal(impossible.drive.busyPct, null, "busy time cannot exceed the window it was read across");
  assert.equal(impossible.drive.reason, "busy-unusable");
  // An unusable measurement is the honest caution row, never a red one - which is
  // what keeps a stretched or squeezed window from becoming a severe code at all.
  assert.equal(over.entry.issue, "Root drive nvme2n1 busy unknown, the busy sample is unusable.");
  assert.equal(over.entry.band, 1, "an unusable measurement is never a red band");
  assert.equal(over.entry.alert.detail.reason, "busy-unusable");
});

test("a network or mirrored block device is not a physical root drive", () => {
  // lsblk calls all of these TYPE disk. A kernel that exports a remote or mirrored
  // volume as a block device has no reason to say so in the TYPE column, and an
  // rbd, drbd or AoE root mount is exactly the remote wait this code must not blame
  // on the machine's own drive. The kernel's own names are rbdN, drbdN and aoeN.
  for (const name of ["rbd0", "rbd0p1", "drbd0", "drbd1", "aoe0", "nbd0", "loop0", "zram0",
    "ram0", "mtdblock0", "ubiblock0"]) {
    assert.equal(Quattro.isPhysicalDriveName(name), false, `${name} is not physical media`);
  }
  for (const name of ["nvme2n1", "sda", "vda", "xvda", "mmcblk0", "md127"]) {
    assert.equal(Quattro.isPhysicalDriveName(name), true, `${name} is a drive name`);
  }
  const tree = Quattro.parseBlockTree(fixture("lsblk-tree-net.txt"));
  for (const name of ["rbd0", "rbd0p1", "drbd0", "drbd0p1", "aoe0", "nbd1"]) {
    assert.equal(Quattro.rootDriveOf(name, tree, "kname"), null, `${name} names no physical drive`);
  }
  // The deny-list is about the device, not about the table: a real drive in the same
  // capture still resolves.
  same(Quattro.rootDriveOf("nvme2n1p2", tree, "kname"),
    { device: "nvme2n1", name: "nvme2n1", type: "disk", hops: 1 });
  // End to end: an rbd or drbd root, machine IO pressure far over the machine's own
  // red bar, and the drive half never corroborates it. Nothing fires and the row
  // says it is unknown rather than naming a drive.
  for (const sourceFile of ["root-source-rbd.txt", "root-source-drbd.txt"]) {
    const w = widget({ source: fixture(sourceFile), tree: fixture("lsblk-tree-net.txt"),
      stats: fixture("diskstats-no-root.txt") });
    const first = w.sample(0, 0);
    assert.equal(first.resolved, false, `${sourceFile} names no root drive`);
    assert.equal(first.reason, "device-unresolved", `${sourceFile} resolves to no drive`);
    w.poll(1900, POLL_MS, 45.0);
    const held = w.poll(1900, POLL_MS, 45.0);
    assert.equal(held.entry.band, 1, "an unknown drive half is the caution row, never a red");
    assert.equal(held.entry.sev, "a");
    assert.equal(held.entry.issue, "Root drive unknown, its device could not be resolved.");
    assert.equal(held.entry.alert.detail.device, null);
    assert.equal(held.next.amberRuns, 0, "pressure with no physical root drive sustains nothing");
    assert.equal(w.drive.reason, "device-unresolved");
  }
});

test("a device-mapper name in findmnt's escaped form is still the root drive", () => {
  // findmnt's -r raw mode hex-escapes the space, control bytes, the backslash
  // and non-ASCII, so a dm, LVM or md volume whose own name contains a space
  // prints as /dev/mapper/my\x20disk there; default mode, the argv this read
  // runs, prints the space raw, and the escaped form here is the decoder's
  // other accepted input. Kept escaped, the name is not a legal device name, the
  // source is reported as a root that is not on a physical drive at all, and
  // the drive behind it is never measured.
  same(Quattro.parseRootSource(fixture("root-source-mapper-spaced.txt")),
    { name: "my disk", shown: "/dev/mapper/my\\x20disk", via: "name" },
    "an escaped mapper name is a name-path source");
  // A non-ASCII name arrives as a run of escaped bytes from raw mode (default
  // mode prints it raw) and decodes as one run, the way mount-monitor's
  // unescapeFindmnt reads every column it splits.
  same(Quattro.parseRootSource("/dev/mapper/\\xe4\\xba\\x9c\\xe8\\x88\\x9f\\x20raid\n"),
    { name: "亜舟 raid", shown: "/dev/mapper/\\xe4\\xba\\x9c\\xe8\\x88\\x9f\\x20raid", via: "name" });
  // The lsblk side of the same name: pairs output escapes the non-ASCII bytes with
  // the same \xHH form findmnt's columns use, so both sides of the lookup hold the
  // same string and the volume's row answers the name the mount source decoded to.
  const utf8Tree = Quattro.parseBlockTree([
    'KNAME="dm-10" NAME="\\xe4\\xba\\x9c\\xe8\\x88\\x9f raid" TYPE="crypt" PKNAME="sda2"',
    'KNAME="sda2" NAME="sda2" TYPE="part" PKNAME="sda"',
    'KNAME="sda" NAME="sda" TYPE="disk" PKNAME=""',
  ].join("\n"));
  same(Quattro.rootDriveOf("亜舟 raid", utf8Tree, "name"),
    { device: "sda", name: "sda", type: "disk", hops: 2 },
    "a non-ASCII volume name is the same string on both sides of the lookup");
  // The escaped form is what the record keeps, so the diagnosis shows what findmnt
  // printed rather than a string this file invented. Undoing the escape first is
  // also what lets the validator see the character the escape was hiding: an
  // escaped dollar sign is a dollar sign, and names no drive.
  const rows = Quattro.parseBlockTree(fixture("lsblk-tree-mapper-spaced.txt"));
  same(Quattro.rootDriveOf("my disk", rows, "name"),
    { device: "sda", name: "sda", type: "disk", hops: 2 });
  same(Quattro.parseRootSource("/dev/mapper/x\\x24(id)\n"), { name: null, shown: null, via: null });
  same(Quattro.parseRootSource("/dev/mapper/real\\x20volume\\x20name\n"),
    { name: "real volume name", shown: "/dev/mapper/real\\x20volume\\x20name", via: "name" });
  // End to end on the real chain: the drive behind the escaped name is resolved,
  // measured, and named.
  const w = widget({ source: fixture("root-source-mapper-spaced.txt"),
    tree: fixture("lsblk-tree-mapper-spaced.txt"), stats: fixture("diskstats-no-root.txt"),
    device: "sda", ioTicks: 2539 });
  const baseline = w.sample(0, 0);
  assert.equal(baseline.resolved, true, "an escaped mapper name is a block device");
  assert.equal(baseline.device, "sda");
  assert.equal(baseline.reason, "not-sampled-yet");
  w.poll(1300, POLL_MS, 12.6);
  const held = w.poll(1300, POLL_MS, 12.6);
  assert.equal(w.drive.busyPct, 65);
  assert.equal(held.entry.band, 1);
  assert.equal(held.entry.issue,
    "Root drive sda stalls: 65.0% busy, IO pressure 12.6 held 2 polls.");
});

test("rootDriveLabel never prints a name it did not validate", () => {
  assert.equal(Quattro.rootDriveLabel("nvme2n1"), "Root drive nvme2n1");
  assert.equal(Quattro.rootDriveLabel("md127"), "Root drive md127");
  assert.equal(Quattro.rootDriveLabel(null), "Root drive");
  assert.equal(Quattro.rootDriveLabel(undefined), "Root drive");
  assert.equal(Quattro.rootDriveLabel(""), "Root drive");
  assert.equal(Quattro.rootDriveLabel("nvme2n1; reboot"), "Root drive");
  assert.equal(Quattro.rootDriveLabel("x`id`"), "Root drive");
  assert.equal(Quattro.rootDriveLabel("-dash"), "Root drive");
  assert.equal(Quattro.rootDriveLabel(42), "Root drive");
  assert.equal(Quattro.rootDriveLabel("nvme2n1[/@]"), "Root drive");
});

// ---------------------------------------------------------------------------
// The drive's own busy time: /proc/diskstats io_ticks and the window rules
// ---------------------------------------------------------------------------

test("the busy field is io_ticks, and the field before it is requests in progress", () => {
  // Pinned against this rig's own capture rather than a memory of the kernel
  // ABI: field 13 of the row is the time the device had a request in flight,
  // field 12 is the count of requests in flight right now (0 in both captures
  // of the burst pair), and field 14 is that busy time scaled by queue depth.
  // What proves the index is the rig's own burst
  // read back: the read moved the busy field by 77 ms and the queue-depth-scaled
  // field beside it by 85 ms, while every other disk in the same capture stood
  // exactly still.
  assert.equal(Quattro.DISKSTATS_NAME_AT, 2);
  assert.equal(Quattro.DISKSTATS_IO_TICKS_AT, 12);
  assert.equal(Quattro.DISKSTATS_WEIGHTED_AT, 13);
  assert.equal(Quattro.DISKSTATS_MIN_TOKENS, 14);
  const row = " 259       1 nvme2n1 43251001 189561 703208035 9830821 4798096 228212 277742498 3043402 0 5258172 13244883 483544 0 1811532264 211354 121095 159305";
  const tokens = row.trim().split(/\s+/);
  assert.equal(tokens.length, 20);
  assert.equal(tokens[11], "0", "the field before the busy time is requests in progress");
  assert.equal(tokens[12], "5258172", "field 13 of the row is the busy time");
  assert.equal(tokens[13], "13244883", "field 14 is busy time scaled by queue depth");
  assert.ok(Number(tokens[13]) >= Number(tokens[12]));
  // The rig's measured burst: 134 ms of wall time, 77 ms of busy time, 85 ms
  // of weighted time, and every other disk in the same file unchanged. That a
  // 324 MB read lands on the disk that was read and on nothing else is the
  // reason this code can tell a root drive from the machine's IO mood.
  const before = Quattro.parseDiskStats(fixture("diskstats-rig-busy-before.txt"));
  const after = Quattro.parseDiskStats(fixture("diskstats-rig-busy-after.txt"));
  assert.equal(before.devices.nvme2n1.ioTicksMs, 5259174);
  assert.equal(after.devices.nvme2n1.ioTicksMs, 5259251);
  assert.equal(after.devices.nvme2n1p2.ioTicksMs - before.devices.nvme2n1p2.ioTicksMs, 77);
  for (const idle of ["nvme0n1", "nvme1n1", "sda", "sdb", "zram0", "loop0"]) {
    assert.equal(after.devices[idle].ioTicksMs, before.devices[idle].ioTicksMs,
      `${idle} was not the device that was read and must not move`);
  }
  // What is NOT an invariant on real rows: the weighted field below the busy
  // time. This rig's own zram0 row reads 23780 busy against 15257 weighted and
  // its nvme1n1p6 row 1 against 0, so a weighted-below-busy check would throw
  // away genuine kernel rows and read a real device as unknown. The weighted
  // field is asked for as a number and no more.
  const rig = Quattro.parseDiskStats(RIG_STATS);
  assert.ok(rig.devices.zram0.ioTicksMs > 15257, "zram0's busy time is above its weighted time on this rig");
  assert.equal(rig.devices.nvme1n1p6.ioTicksMs, 1);
  // Busy time scaled by queue depth is not a busy percent. On this rig's burst the
  // weighted field moved 85 ms against the busy field's 77, and on a quiet disk
  // the pair is nothing like a ratio. Only the busy field is a percent.
  const rowOf = (text, name) => String(text).split("\n")
    .find(line => line.trim().split(/\s+/)[2] === name).trim().split(/\s+/);
  const busyRow = rowOf(fixture("diskstats-rig-busy-before.txt"), "nvme2n1");
  const busyRowAfter = rowOf(fixture("diskstats-rig-busy-after.txt"), "nvme2n1");
  assert.equal(Number(busyRow[12]), 5259174);
  assert.equal(Number(busyRowAfter[12]) - Number(busyRow[12]), 77);
  assert.equal(Number(busyRowAfter[13]) - Number(busyRow[13]), 85);
  assert.ok(Number(busyRow[13]) > 2 * Number(busyRow[12]),
    "the weighted field is a queue-depth-scaled sum, not a busy time");
});

test("parseDiskStats reads each device's own busy milliseconds, off the real rows", () => {
  const stats = Quattro.parseDiskStats(RIG_STATS);
  assert.equal(stats.readable, true);
  assert.equal(stats.devices.nvme2n1.ioTicksMs, RIG_IO_TICKS);
  assert.equal(stats.devices.nvme2n1p2.ioTicksMs, 4170133);
  assert.equal(stats.devices.zram0.ioTicksMs, 23780);
  assert.equal(stats.devices.sdb.ioTicksMs, 864825);
  // Rows that are not rows: too short to carry the pair, a busy field that is
  // not a number, a weighted field that is not a number, and names that are not
  // device names. None of them parse, and the file is still readable because of
  // the one row in it that is.
  const broken = Quattro.parseDiskStats(fixture("diskstats-broken.txt"));
  assert.equal(broken.devices.nvme2n1, undefined);
  assert.equal(broken.devices["nvme2n1;reboot"], undefined);
  assert.equal(broken.devices["-evil"], undefined);
  assert.equal(broken.devices.nvme9n9.ioTicksMs, 1);
  assert.equal(broken.readable, true);
  assert.equal(Quattro.parseDiskStats("").readable, false);
  assert.equal(Quattro.parseDiskStats("major minor name reads\n").readable, false);
  assert.equal(Quattro.parseDiskStats("garbage text with no numbers at all whatsoever\n").readable, false);
  assert.equal(Quattro.parseDiskStats(null).readable, false);
  // A negative busy time is not a reading.
  assert.equal(Quattro.parseDiskStats(
    "259 1 nvme2n1 1 1 1 1 1 1 1 1 1 -5 13244883 1 1 1 1 1 1 1 1").devices.nvme2n1, undefined);
});

test("diskBusyPercent is the drive's busy milliseconds over the wall milliseconds between two samples", () => {
  // The rig's own burst capture is 134 ms wide, shorter than any poll: it is a
  // field proof, not a measurement, and the window rule refuses it. Spread the
  // same 77 ms of busy time across one real 2 s poll window and the drive reads
  // 3.9% busy: one big read is not a stall, and no code fires off it.
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme2n1", atMs: 1000, ioTicksMs: 5259174 },
    { device: "nvme2n1", atMs: 1134, ioTicksMs: 5259251 }), null);
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme2n1", atMs: 1000, ioTicksMs: 5259174 },
    { device: "nvme2n1", atMs: 3000, ioTicksMs: 5259251 }), 3.9);
  // The rig's own idle capture, loaded as the pair the bar would read: 1002 ms
  // of busy time across the capture's real 3003 ms of the machine's own
  // background.
  const idleBefore = Quattro.parseDiskStats(fixture("diskstats-rig-idle-before.txt"));
  const idleAfter = Quattro.parseDiskStats(fixture("diskstats-rig-idle-after.txt"));
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme2n1", atMs: 1000, ioTicksMs: idleBefore.devices.nvme2n1.ioTicksMs },
    { device: "nvme2n1", atMs: 4003, ioTicksMs: idleAfter.devices.nvme2n1.ioTicksMs }), 33.4);
  // A quiet drive (the diskstats-quiet fixtures) and a pegged one.
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme2n1", atMs: 1000, ioTicksMs: 5258172 },
    { device: "nvme2n1", atMs: 3000, ioTicksMs: 5258190 }), 0.9);
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme2n1", atMs: 1000, ioTicksMs: 1000 },
    { device: "nvme2n1", atMs: 3000, ioTicksMs: 3000 }), 100);
  // A device cannot be busier than the window it was measured across. A delta a
  // little over the window (a clock written a different way) still reads as
  // fully busy; a delta past the plausible ceiling is a sample pair to throw
  // away, not a drive.
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme2n1", atMs: 1000, ioTicksMs: 1000 },
    { device: "nvme2n1", atMs: 2000, ioTicksMs: 2400 }), 100);
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme2n1", atMs: 1000, ioTicksMs: 1000 },
    { device: "nvme2n1", atMs: 2000, ioTicksMs: 2600 }), null);
  // Null pairs: a re-resolved root onto a different drive is not a delta, a
  // window shorter than a poll is not a measurement, and a counter that went
  // backwards (a device that re-registered) is not a reading.
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme0n1", atMs: 1000, ioTicksMs: 1000 },
    { device: "nvme2n1", atMs: 3000, ioTicksMs: 1100 }), null);
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme2n1", atMs: 1000, ioTicksMs: 1000 },
    { device: "nvme2n1", atMs: 1010, ioTicksMs: 1005 }), null);
  assert.equal(Quattro.diskBusyPercent(
    { device: "nvme2n1", atMs: 3000, ioTicksMs: 1000 },
    { device: "nvme2n1", atMs: 4000, ioTicksMs: 900 }), null);
  assert.equal(Quattro.diskBusyPercent(null, { device: "nvme2n1", atMs: 4000, ioTicksMs: 900 }), null);
  assert.equal(Quattro.diskBusyPercent({ device: "nvme2n1", atMs: null, ioTicksMs: 900 },
    { device: "nvme2n1", atMs: 4000, ioTicksMs: 900 }), null);
  assert.equal(Quattro.diskBusyPercent({}, {}), null);
});

// ---------------------------------------------------------------------------
// rootDriveSample: the one call the widget makes, and every way it can fail
// ---------------------------------------------------------------------------

test("rootDriveSample measures the real chain end to end", () => {
  const base = widget();
  const first = base.sample(0, 0);
  // The first poll of a fresh bar measures and reports nothing: there is no
  // window to measure across yet, and a baseline sample is not a fault.
  assert.equal(first.resolved, true);
  assert.equal(first.device, "nvme2n1");
  assert.equal(first.type, "disk");
  assert.equal(first.source, "/dev/nvme2n1p2[/@]");
  assert.equal(first.busyPct, null);
  assert.equal(first.reason, "not-sampled-yet");
  same(first.sample, { device: "nvme2n1", atMs: T0, ioTicksMs: RIG_IO_TICKS });

  const second = base.sample(1400, POLL_MS);
  assert.equal(second.reason, null);
  assert.equal(second.busyPct, 70);
  assert.equal(second.sample.atMs, T0 + POLL_MS);
  // The chain keeps measuring through a quiet stretch, and a long window is
  // still one honest window: 1400 ms of busy time across 2000 ms is 70%, the
  // same drive across 20 s of near-quiet is 7%.
  const stretch = base.sample(1400, 20000);
  assert.equal(stretch.busyPct, 7);
});

test("rootDriveSample says what is unknown instead of guessing a drive", () => {
  const unreadable = widget({ source: "", sourceOk: false }).sample(0, 0);
  assert.equal(unreadable.reason, "source-unreadable");
  assert.equal(unreadable.resolved, false);
  assert.equal(unreadable.device, null);
  assert.equal(unreadable.sample, null);

  const noTree = widget({ tree: "", treeOk: false }).sample(0, 0);
  assert.equal(noTree.reason, "device-unresolved");
  assert.equal(noTree.resolved, false);

  const loopRoot = twoPoll(0, POLL_MS, { source: fixture("root-source-loop.txt") });
  assert.equal(loopRoot.resolved, false);
  assert.equal(loopRoot.reason, "device-unresolved");
  const nbdRoot = twoPoll(0, POLL_MS, {
    source: fixture("root-source-nbd.txt"), tree: fixture("lsblk-tree-nbd.txt") });
  assert.equal(nbdRoot.resolved, false);
  assert.equal(nbdRoot.reason, "device-unresolved");
  const byUuid = twoPoll(0, POLL_MS, { source: fixture("root-source-by-uuid.txt") });
  assert.equal(byUuid.resolved, false);
  assert.equal(byUuid.reason, "device-unresolved");
  const tmpfsRoot = twoPoll(0, POLL_MS, { source: fixture("root-source-tmpfs.txt") });
  assert.equal(tmpfsRoot.resolved, false);
  assert.equal(tmpfsRoot.reason, "no-block-device");
  const fuseRoot = twoPoll(0, POLL_MS, { source: "/dev/fuse\n" });
  assert.equal(fuseRoot.resolved, false);
  assert.equal(fuseRoot.reason, "no-block-device");
  const remoteRoot = twoPoll(0, POLL_MS, { source: "jason@host:/mnt/remote\n" });
  assert.equal(remoteRoot.resolved, false);
  assert.equal(remoteRoot.reason, "no-block-device");

  // A resolved drive with an unreadable or incomplete diskstats is an unknown
  // busy time, never an idle one, and the resolved name is still carried.
  const statsDown = widget({ statsOk: false }).sample(0, 0);
  assert.equal(statsDown.resolved, true);
  assert.equal(statsDown.device, "nvme2n1");
  assert.equal(statsDown.reason, "diskstats-unreadable");
  assert.equal(statsDown.sample, null);
  const noRow = twoPoll(0, POLL_MS, { stats: fixture("diskstats-no-root.txt") });
  assert.equal(noRow.resolved, true);
  assert.equal(noRow.reason, "device-not-in-diskstats");
  const brokenRows = twoPoll(0, POLL_MS, { stats: fixture("diskstats-broken.txt") });
  assert.equal(brokenRows.resolved, true);
  assert.equal(brokenRows.reason, "device-not-in-diskstats");

  // A window shorter than the poll, and a counter that went backwards, are an
  // unusable pair: the sample is still offered, so the next poll measures from
  // here instead of comparing against a reading ten minutes stale.
  const tooShort = twoPoll(5, 400);
  assert.equal(tooShort.reason, "busy-unusable");
  assert.equal(tooShort.busyPct, null);
  assert.ok(tooShort.sample !== null);
  const backW = widget();
  backW.sample(0, 0);
  const backwards = backW.sample(-6000, POLL_MS);
  assert.equal(backwards.reason, "busy-unusable", "a counter that went backwards is not a percent");
  assert.equal(backwards.busyPct, null);
  same(backwards.sample, { device: "nvme2n1", atMs: T0 + POLL_MS, ioTicksMs: RIG_IO_TICKS - 6000 });
});

test("rootDriveSample re-baselines when the root moves onto another drive", () => {
  const w = widget();
  w.sample(0, 0);
  assert.equal(w.sample(400, POLL_MS).busyPct, 20);
  // A root remounted onto a different disk mid-session: the first sample on the
  // new drive is a baseline, not a delta between two different devices. The
  // virtio rows below are the rig's own diskstats table with the kernel names
  // renamed onto a vda-style VM layout.
  const vdaStats = (name) => fixture(name).replace(/nvme2n1/g, "vda");
  const moved = Quattro.rootDriveSample(fixture("root-source-virtio.txt"), true,
    fixture("lsblk-tree-virtio.txt"), true, vdaStats("diskstats-quiet-a.txt"),
    true, { sample: w.drive.sample }, T0 + 4000);
  assert.equal(moved.device, "vda");
  assert.equal(moved.reason, "not-sampled-yet");
  const next = Quattro.rootDriveSample(fixture("root-source-virtio.txt"), true,
    fixture("lsblk-tree-virtio.txt"), true, vdaStats("diskstats-quiet-b.txt"),
    true, { sample: moved.sample }, T0 + 6000);
  assert.equal(next.device, "vda");
  assert.equal(next.reason, null);
  assert.equal(next.busyPct, 0.9);
});

// ---------------------------------------------------------------------------
// The corroboration rule: the two halves, and the cloud wait neither half lets
// through on its own
// ---------------------------------------------------------------------------

test("DISK: machine IO pressure with the root drive idle raises nothing at all", () => {
  // The whole point of the change. /proc/pressure/io is machine-wide, and a
  // stalled rclone, sshfs, NFS, CIFS or fuse mount raises it while this
  // machine's own root drive is doing nothing. Quattro Dash ships no verified-
  // down mount monitor, so nothing here may call that a root-drive stall.
  const w = widget();
  w.sample(0, 0);
  for (const pressure of [12.6, 25.0, 31.4, 45.0, 99.9]) {
    const out = w.poll(4, 2000, pressure);
    assert.equal(out.entry, null, `pressure ${pressure} across a drive busy 0.2% is not a code`);
    assert.equal(out.next.amberRuns, 0, "the sustained run resets when the drive half is under the bar");
    assert.equal(out.next.runStartMs, null);
  }
  // And a run that was already going ends the moment the drive half drops under
  // the bar, whatever the machine score is doing.
  const hot = widget();
  hot.poll(1300, 0, 31.4);
  const run = hot.poll(1300, POLL_MS, 31.4);
  assert.equal(hot.drive.busyPct, 65);
  assert.equal(run.next.amberRuns, 1);
  const cooled = hot.poll(4, 2000, 99.9);
  assert.equal(cooled.entry, null);
  assert.equal(cooled.next.amberRuns, 0);
  assert.equal(cooled.next.runStartMs, null);
});

test("DISK: a pegged root drive with nobody waiting on it raises nothing", () => {
  // A stall is waiting. A drive at 95% busy while the machine's stall score
  // stays calm is somebody's workload, not a fault, and it is not what this
  // code is for.
  const w = widget();
  w.poll(0, 0, 4.0);
  assert.equal(w.poll(1900, POLL_MS, 4.0).entry, null);
  assert.equal(w.drive.busyPct, 95);
  assert.equal(w.poll(1900, POLL_MS, 4.0).entry, null);
  assert.equal(w.prev.amberRuns, 0);
  assert.equal(w.prev.runStartMs, null);
});

test("DISK: the rig's own ordinary busy window raises nothing, the milder half sets the band", () => {
  // The idle pair read the way the bar reads it: rootDriveSample measures the
  // drive half between the two real captures across their 3003 ms window, and
  // diskSysCode sees it beside pressure scores far over the machine's own red
  // bar - the rig's real red-band capture, the C3998 incident's own 64.2, and
  // the ceiling. The rig's ordinary background busy (33.4 percent) sits under
  // the drive's own amber bar, so the drive is the milder half, a cloud-wait
  // class score never gets its corroboration, nothing fires, and a run already
  // held resets.
  const before = Quattro.parseDiskStats(fixture("diskstats-rig-idle-before.txt"));
  const baseline = { device: "nvme2n1", atMs: T0, ioTicksMs: before.devices.nvme2n1.ioTicksMs };
  const drive = Quattro.rootDriveSample(RIG_SOURCE, true, RIG_TREE, true,
    fixture("diskstats-rig-idle-after.txt"), true, { sample: baseline }, T0 + 3003);
  assert.equal(drive.resolved, true);
  assert.equal(drive.device, "nvme2n1");
  assert.equal(drive.busyPct, 33.4);
  assert.ok(drive.busyPct < Quattro.DISK_DRIVE_AMBER_AT,
    "the rig's own ordinary background busy sits under the drive amber bar");
  const red = Quattro.parseIoPsi(fixture("io-psi-red.txt"));
  for (const psi of [red, { someAvg60: 64.2 }, { someAvg60: 99.9 }]) {
    const out = Quattro.diskSysCode(psi, red.readable, drive,
      { amberRuns: 1, runStartMs: T0, sample: baseline }, T0 + 3003);
    assert.equal(out.entry, null,
      `pressure ${psi.someAvg60} across the rig's own background busy is not a code`);
    assert.equal(out.next.amberRuns, 0, "the sustained run resets when the drive half is under the bar");
    assert.equal(out.next.runStartMs, null);
    assert.ok(out.next.sample !== null);
  }
});

test("DISK: both halves over the same bar is the code, and the milder half sets the band", () => {
  const w = widget();
  w.sample(0, 0);
  const bothRed = w.poll(1800, POLL_MS, 31.4);
  assert.equal(w.drive.busyPct, 90);
  assert.equal(bothRed.entry.band, 2);
  assert.equal(bothRed.entry.sev, "r");
  assert.equal(bothRed.entry.issue,
    "Root drive nvme2n1 stalls: 90.0% busy, IO pressure 31.4 over the red bar.");
  // Drive red, machine score only amber: at most amber, and amber still needs
  // the sustain.
  const driveRedScoreAmber = w.poll(1800, POLL_MS, 12.6);
  assert.equal(driveRedScoreAmber.entry, null, "one poll is not yet a sustained amber");
  assert.equal(driveRedScoreAmber.next.amberRuns, 1);
  const sustained = w.poll(1800, POLL_MS, 12.6);
  assert.equal(sustained.entry.band, 1);
  assert.equal(sustained.entry.issue,
    "Root drive nvme2n1 stalls: 90.0% busy, IO pressure 12.6 held 2 polls.");
  // Machine score red, drive only amber: amber at most, never red.
  const calm = widget();
  calm.sample(0, 0);
  calm.poll(1300, POLL_MS, 31.4);
  assert.equal(calm.drive.busyPct, 65);
  const pressureRed = calm.poll(1300, POLL_MS, 31.4);
  assert.equal(pressureRed.entry.band, 1);
  assert.equal(pressureRed.entry.issue,
    "Root drive nvme2n1 stalls: 65.0% busy, IO pressure 31.4 held 2 polls.");
});

test("DISK: the pressure bars sit at 10 amber and 25 red, the drive's own at 60 and 85", () => {
  const at = widget();
  at.sample(0, 0);
  at.poll(1200, POLL_MS, 10.0); // drive exactly 60, score exactly 10
  assert.equal(at.drive.busyPct, 60);
  const held = at.poll(1200, POLL_MS, 10.0);
  assert.equal(held.entry.band, 1, "60 busy and 10 pressure are at the amber bar on both halves");
  assert.equal(held.entry.issue, "Root drive nvme2n1 stalls: 60.0% busy, IO pressure 10.0 held 2 polls.");
  const under = widget();
  under.sample(0, 0);
  under.poll(1198, POLL_MS, 9.9);
  assert.equal(under.drive.busyPct, 59.9);
  assert.equal(under.poll(1198, POLL_MS, 9.9).entry, null, "under the bar on either half is not a code");
  const red = widget();
  red.sample(0, 0);
  const justRed = red.poll(1700, POLL_MS, 25.0);
  assert.equal(red.drive.busyPct, 85);
  assert.equal(justRed.entry.band, 2, "85 busy and 25 pressure are at the red bar on both halves");
  const justUnder = widget();
  justUnder.sample(0, 0);
  assert.equal(justUnder.poll(1698, POLL_MS, 24.9).entry, null, "24.9 is not the red bar");
  const notRed = justUnder.poll(1698, POLL_MS, 24.9);
  assert.equal(justUnder.drive.busyPct, 84.9);
  assert.equal(notRed.entry.band, 1);
  assert.equal(notRed.entry.issue, "Root drive nvme2n1 stalls: 84.9% busy, IO pressure 24.9 held 2 polls.");
  assert.equal(Quattro.DISK_AMBER_AT, 10);
  assert.equal(Quattro.DISK_RED_AT, 25);
  assert.equal(Quattro.DISK_DRIVE_AMBER_AT, 60);
  assert.equal(Quattro.DISK_DRIVE_RED_AT, 85);
  assert.equal(Quattro.DISK_SUSTAIN_POLLS, 2);
});

test("DISK: the row names the drive this machine's root actually sits on", () => {
  const w = widget();
  w.sample(0, 0);
  const out = w.poll(1800, POLL_MS, 31.4);
  assert.equal(w.drive.busyPct, 90);
  assert.equal(out.entry.code, "C3998", "the DISK code keeps its identity, only its meaning changes");
  assert.equal(out.entry.alert.sys, "disk");
  assert.equal(out.entry.alert.key, "sys|disk");
  const detail = out.entry.alert.detail;
  assert.equal(detail.device, "nvme2n1");
  assert.equal(detail.source, "/dev/nvme2n1p2[/@]");
  assert.equal(detail.busyPct, 90);
  assert.equal(detail.someAvg60, 31.4);
  assert.equal(detail.pressureAmberAt, 10);
  assert.equal(detail.pressureRedAt, 25);
  assert.equal(detail.driveAmberAt, 60);
  assert.equal(detail.driveRedAt, 85);
  // The hover names the drive and both numbers, so a root-drive stall can be
  // told from a cloud wait without opening anything.
  const tip = Quattro.codeTip(out.entry);
  const row = tip.rows.filter(part => part.label === "Drive:")[0];
  assert.ok(row !== undefined, "a DISK row must carry a Drive: hover row");
  assert.equal(row.text, "root drive nvme2n1, 90.0% busy, io pressure avg60 31.4");
  assert.equal(tip.header, "C3998");
  // The diagnosis and the click's note both say which device the code is about.
  const diagnosis = JSON.parse(Quattro.systemDiagnosisJson(out.entry));
  assert.equal(diagnosis.detail.device, "nvme2n1");
  assert.equal(diagnosis.detail.busyPct, 90);
  assert.equal(diagnosis.cause, "Root drive nvme2n1 stalls: 90.0% busy, IO pressure 31.4 over the red bar.");
  assert.match(diagnosis.recommendation, /physical root drive named in the detail/);
  assert.match(diagnosis.recommendation, /never a cloud, network or fuse mount/);
  const note = Quattro.codeNotePayload(out.entry, []);
  assert.ok(note.indexOf('"device":"nvme2n1"') > 0, note);
  assert.ok(note.indexOf("Root drive nvme2n1 stalls") > 0, note);
  assert.ok(note.indexOf('"evidenceLines":0') > 0, note);
  // An unknown drive half never lends its name to a red row, and a resolved one
  // is named in the unknown rows too.
  const tipUnknown = Quattro.codeTip(Quattro.diskSysCode({ someAvg60: 31.4 }, true,
    twoPoll(0, POLL_MS, { source: fixture("root-source-loop.txt") }), null, T0).entry);
  const unknownRow = tipUnknown.rows.filter(part => part.label === "Drive:")[0];
  assert.equal(unknownRow.text, "root drive unknown, busy unknown, io pressure avg60 31.4");
});

test("DISK: an unknown drive half is an honest unknown row at the caution band, never a red", () => {
  const cases = [
    ["", false, RIG_TREE, true, RIG_STATS, true, "Root drive unknown, the mount table could not be read."],
    [RIG_SOURCE, true, "", false, RIG_STATS, true, "Root drive unknown, its device could not be resolved."],
    [fixture("root-source-loop.txt"), true, RIG_TREE, true, RIG_STATS, true,
      "Root drive unknown, its device could not be resolved."],
    [fixture("root-source-nbd.txt"), true, fixture("lsblk-tree-nbd.txt"), true, RIG_STATS, true,
      "Root drive unknown, its device could not be resolved."],
    [fixture("root-source-hostile-name.txt"), true, RIG_TREE, true, RIG_STATS, true,
      "Root drive unknown, the root mount is not on a physical drive."],
    [fixture("root-source-mapper-tab.txt"), true, fixture("lsblk-tree-mapper-ctl.txt"), true,
      RIG_STATS, true, "Root drive unknown, its device could not be resolved."],
    [fixture("root-source-mapper-nul.txt"), true, fixture("lsblk-tree-mapper-ctl-rev.txt"), true,
      RIG_STATS, true, "Root drive unknown, its device could not be resolved."],
    [fixture("root-source-tmpfs.txt"), true, RIG_TREE, true, RIG_STATS, true,
      "Root drive unknown, the root mount is not on a physical drive."],
    ["/dev/fuse", true, RIG_TREE, true, RIG_STATS, true,
      "Root drive unknown, the root mount is not on a physical drive."],
    [RIG_SOURCE, true, RIG_TREE, true, "", false, "Root drive nvme2n1 busy unknown, diskstats unreadable."],
    [RIG_SOURCE, true, RIG_TREE, true, fixture("diskstats-no-root.txt"), true,
      "Root drive nvme2n1 busy unknown, diskstats names no such device."],
  ];
  for (const c of cases) {
    const expect = c[6];
    // The read failed on a live bar: the row says it cannot tell, and a red
    // machine score next to an unknown drive never becomes a severe row.
    const w = widget({ source: c[0], sourceOk: c[1], tree: c[2], treeOk: c[3], stats: c[4] });
    const out = w.poll(800, POLL_MS, 31.4, { statsOk: c[5] });
    const entry = out.entry;
    assert.ok(entry !== null, `${expect}: an unknown half still says something`);
    assert.equal(entry.issue, expect);
    assert.equal(entry.band, 1, `${expect} is a caution row, never a red band`);
    assert.equal(entry.sev, "a");
    assert.equal(entry.status, Quattro.SYS_STATUS.unknown);
    assert.equal(entry.alert.detail.someAvg60, 31.4);
    assert.equal(entry.alert.detail.amberRuns, null);
    assert.ok(entry.alert.detail.reason !== null);
    // An unknown row is a sensor state, not an occurrence: it rides the DISK
    // code and no right-click can dismiss it into a lie.
    assert.equal(Quattro.codeOccurrenceOf(entry), null);
    assert.equal(Quattro.codeAckable(entry), false);
  }
  // The first poll of a fresh bar says nothing at all: no row, and no nag. The
  // baseline sample still advances, so the next poll has something to measure
  // against.
  const fresh = widget();
  const first = fresh.poll(0, 0, 31.4);
  assert.equal(first.entry, null);
  assert.ok(fresh.prev.sample !== null);
  // An unusable busy pair is the unusable row: a window shorter than a poll is
  // not a measurement, and it is said as unknown rather than read as a quiet
  // drive.
  const short = widget();
  short.poll(800, POLL_MS, 31.4);
  const unusable = short.poll(5, 400, 31.4);
  assert.equal(short.drive.reason, "busy-unusable");
  assert.equal(unusable.entry.issue, "Root drive nvme2n1 busy unknown, the busy sample is unusable.");
  assert.equal(unusable.entry.band, 1);
  // The pressure file itself unreadable stays the pressure row it was, and the
  // drive half is not blamed for it.
  const pressureDown = widget();
  const row = pressureDown.poll(800, POLL_MS, null);
  assert.equal(row.entry.issue, "IO pressure unknown, pressure file unreadable.");
  assert.equal(row.entry.band, 1);
  assert.equal(row.entry.alert.detail.reason, "pressure-unreadable");
  assert.equal(row.entry.alert.detail.device, "nvme2n1");
});

test("DISK: the sustained run, the sample and the occurrence identity survive a poll whose read failed", () => {
  const w = widget();
  w.poll(800, 0, 12.6); // the baseline poll says nothing
  const first = w.poll(1300, POLL_MS, 12.6);
  assert.equal(first.entry, null, "one poll over the amber bar is not yet a sustained one");
  assert.equal(w.prev.amberRuns, 1);
  assert.equal(w.prev.runStartMs, T0 + POLL_MS);
  // A poll that could not read diskstats at all: the row says it cannot tell,
  // and both the run and the io_ticks baseline are held rather than wiped.
  const blind = w.poll(0, POLL_MS, 12.6, { statsOk: false });
  assert.equal(blind.entry.status, Quattro.SYS_STATUS.unknown);
  assert.equal(blind.entry.band, 1);
  assert.equal(w.prev.amberRuns, 1);
  assert.equal(w.prev.runStartMs, T0 + POLL_MS);
  assert.ok(w.prev.sample !== null);
  // The run that goes on to sustain keeps the run's ORIGINAL start: one
  // sustained stall is one occurrence (round 13) however long it holds, and a
  // poll that failed in the middle of it does not start a second one. The failed
  // poll's wall time is not erased either - the honest window spans it, so the
  // busy percent is measured across 4 s rather than 2.
  const sustained = w.poll(2800, POLL_MS, 12.6, { statsOk: true });
  assert.equal(sustained.entry.issue,
    "Root drive nvme2n1 stalls: 70.0% busy, IO pressure 12.6 held 2 polls.");
  assert.equal(sustained.entry.alert.detail.runStartMs, T0 + POLL_MS);
  const occurrence = Quattro.codeOccurrenceOf(sustained.entry);
  assert.equal(occurrence.key, "sys|disk");
  assert.equal(occurrence.epoch, (T0 + POLL_MS) / 1000);
  // The same stall on the next poll is the same occurrence, and a seen record
  // of it suppresses a second note.
  const again = w.poll(1300, POLL_MS, 12.6);
  assert.equal(again.entry.alert.detail.runStartMs, T0 + POLL_MS);
  assert.equal(Quattro.codeOccurrenceOf(again.entry).epoch, (T0 + POLL_MS) / 1000);
  assert.equal(Quattro.seenSuppressed(Quattro.codeOccurrenceOf(again.entry), occurrence), true);
  // A release, then a re-sustain past the seen tolerance, is a new occurrence.
  const calm = w.poll(2, 60000, 1.0);
  assert.equal(w.drive.busyPct, 0);
  assert.equal(calm.entry, null);
  assert.equal(w.prev.amberRuns, 0);
  assert.equal(w.prev.runStartMs, null);
  const fresh = w.poll(46000, 70000, 12.6);
  assert.equal(w.drive.busyPct, 65.7);
  assert.equal(fresh.entry, null, "the first poll of the new run says nothing");
  const fresh2 = w.poll(1300, POLL_MS, 12.6);
  assert.equal(w.drive.busyPct, 65);
  const newer = Quattro.codeOccurrenceOf(fresh2.entry);
  assert.ok(newer.epoch > occurrence.epoch + Quattro.CODE_SEEN_TOL_SEC.disk,
    "a stall that released and re-sustained is a new occurrence");
  assert.equal(Quattro.seenSuppressed(newer, occurrence), false);
});

test("DISK: a calibration quiet window drops the row and keeps the measurement", () => {
  const w = widget();
  w.poll(0, 0, 31.4);
  const out = w.poll(1800, POLL_MS, 31.4);
  assert.equal(out.entry.band, 2);
  const quiet = Quattro.sysCodesQuiet(null, null, null, null, out, true);
  same(quiet.entries, []);
  assert.equal(quiet.diskNext.amberRuns, 0);
  assert.equal(quiet.diskNext.runStartMs, T0 + POLL_MS);
  same(quiet.diskNext.sample, w.drive.sample);
  // After the run the next poll measures against the sample taken during it, so
  // a quiet window is one long honest window rather than a lost baseline.
  const next = w.poll(1800, POLL_MS, 31.4);
  assert.equal(next.entry.alert.detail.busyPct, 90);
  // A code family the quiet window does not touch rides through untouched.
  const notQuiet = Quattro.sysCodesQuiet({ code: "C0001" }, null, null, null, out, true);
  assert.equal(notQuiet.entries.length, 1);
});

test("DISK copy follows the plugin's language law", () => {
  const banned = [/—/, /–/, /;/];
  const rows = [];
  const w = widget();
  w.sample(0, 0);
  rows.push(w.poll(1800, POLL_MS, 31.4).entry.issue);
  assert.equal(w.poll(1300, POLL_MS, 12.6).entry, null, "one amber poll says nothing");
  rows.push(w.poll(1300, POLL_MS, 12.6).entry.issue);
  rows.push(w.poll(0, POLL_MS, 31.4, { statsOk: false }).entry.issue);
  rows.push(Quattro.diskSysCode({ someAvg60: 31.4 }, true,
    twoPoll(0, POLL_MS, { source: fixture("root-source-nbd.txt"), tree: fixture("lsblk-tree-nbd.txt") }),
    null, T0).entry.issue);
  rows.push(Quattro.diskSysCode({ someAvg60: 31.4 }, true,
    twoPoll(1800, POLL_MS, { source: fixture("root-source-hostile-subvol.txt") }), null, T0).entry.issue);
  rows.push(Quattro.diskTipRow({ device: "nvme2n1", busyPct: 40, someAvg60: 31.4 }));
  rows.push(Quattro.diskTipRow({ device: null, busyPct: null, someAvg60: 31.4 }));
  rows.push(Quattro.systemDiagnosisRecommendation("disk", "r"));
  for (const text of rows) {
    assert.ok(typeof text === "string" && text.length > 0, `expected copy text, got ${JSON.stringify(text)}`);
    for (const re of banned) {
      assert.ok(!re.test(text), `copy must not contain ${re}: ${text}`);
    }
  }
  // A hostile subvolume name never reaches the sentence even though the source
  // string is kept in the record.
  const hostile = Quattro.diskSysCode({ someAvg60: 31.4 }, true,
    twoPoll(1800, POLL_MS, { source: fixture("root-source-hostile-subvol.txt") }), null, T0);
  assert.equal(hostile.entry.issue, "Root drive nvme2n1 stalls: 90.0% busy, IO pressure 31.4 over the red bar.");
  assert.equal(hostile.entry.alert.detail.source, "/dev/nvme2n1p2[/data\\x20sub;rm\\x20-rf\\x20/]");
  const note = Quattro.codeNotePayload(hostile.entry, []);
  assert.ok(note.indexOf("rm -rf") < 0, `a mount source must not write a note sentence: ${note}`);
});

// ---------------------------------------------------------------------------
// Live on the rig: the drive this machine really has, measured for real
// ---------------------------------------------------------------------------

function runTyped(argv, timeoutMs) {
  try {
    return execFileSync(argv[0], argv.slice(1), { encoding: "utf8", timeout: timeoutMs });
  } catch (err) {
    return null;
  }
}

function sleepMs(ms) {
  // A real wait, not a busy spin: the window has to be wall time the drive was
  // alive through.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

test("live: / sits on one named physical drive, and that drive's own busy time is readable", (t, done) => {
  const sourceText = runTyped(Quattro.rootSourceArgs(), 4000);
  if (sourceText === null) {
    t.skip("findmnt is unavailable or hung on this machine");
    done();
    return;
  }
  const treeText = runTyped(Quattro.blockTreeArgs(), 6000);
  if (treeText === null) {
    t.skip("lsblk is unavailable on this machine");
    done();
    return;
  }
  const tree = Quattro.parseBlockTree(treeText);
  const source = Quattro.parseRootSource(sourceText);
  if (source === null) {
    t.skip(`this machine's root source (${sourceText.trim()}) names no block device`);
    done();
    return;
  }
  const drive = Quattro.rootDriveOf(source.name, tree, source.via);
  if (drive === null) {
    // A machine whose root is a loop image or a pseudo device is honest about
    // it (the code renders the unknown row), and this check has no drive to name.
    t.skip(`this machine's root (${source.name}) resolves to no physical drive`);
    done();
    return;
  }
  assert.equal(Quattro.isPhysicalDriveName(drive.device), true);
  // A type lsblk really prints for a drive: "disk", an md array's personality
  // or its bare "md", never a partition or a dm layer.
  assert.ok(drive.type === "disk" || drive.type === "md" ||
    drive.type.indexOf("raid") === 0 ||
    ["linear", "faulty", "multipath"].indexOf(drive.type) >= 0);
  assert.ok(!/p\d+$/.test(drive.device),
    `the resolved drive ${drive.device} is a partition, not the whole drive it sits on`);
  const statsText = runTyped(Quattro.diskstatsArgs(), 4000);
  if (statsText === null) {
    t.skip("/proc/diskstats unreadable");
    done();
    return;
  }
  const first = Quattro.parseDiskStats(statsText);
  if (first.devices[drive.device] === undefined) {
    t.skip(`${drive.device} has no row in /proc/diskstats on this machine`);
    done();
    return;
  }
  // What the kernel does promise about the busy field, checked on live data over
  // every device this machine names: it is a millisecond counter, never a gauge,
  // finite and non-negative. A counter that reads backwards between two samples
  // is a device that re-registered under the same name, and the pair rule treats
  // that as no reading at all rather than a machine to fail on.
  let seen = 0;
  for (const row of tree) {
    const now = first.devices[row.kname];
    if (now === undefined) continue;
    seen += 1;
    assert.ok(Number.isFinite(now.ioTicksMs) && now.ioTicksMs >= 0,
      `${row.kname} busy field ${now.ioTicksMs} is not a millisecond counter`);
  }
  assert.ok(seen > 0, "no device on this machine could be checked");
  // What the kernel does NOT promise, and what this rig disproves against itself:
  // that a whole disk has been busy at least as long as a partition on it. Its own
  // sdb row reads 947082 ms of busy against its own sdb1's 1555302 ms, because the
  // block layer accounts in-flight intervals per gendisk and a partition's interval
  // set need not nest inside its parent's. Asserting it here fails on a machine
  // that is merely working, so the field layout is pinned by the captured rig pair
  // in the fixture tests instead, where busy moved 77 ms against weighted 85 ms and
  // every other row in the same file stood still.
  // The bar's own two samples, one watch-lane interval apart, produce a busy
  // percent in the only range that means anything.
  const at0 = Date.now();
  sleepMs(1200);
  const at1 = Date.now();
  const secondText = runTyped(Quattro.diskstatsArgs(), 4000);
  if (secondText === null) {
    t.skip("/proc/diskstats unreadable on the second sample");
    done();
    return;
  }
  const secondAll = Quattro.parseDiskStats(secondText).devices;
  const second = secondAll[drive.device];
  const pct = Quattro.diskBusyPercent(
    { device: drive.device, atMs: at0, ioTicksMs: first.devices[drive.device].ioTicksMs },
    { device: drive.device, atMs: at1, ioTicksMs: second.ioTicksMs });
  if (pct === null) {
    t.skip(`the ${drive.device} pair across ${at1 - at0} ms was not a usable window`);
    done();
    return;
  }
  assert.ok(pct >= 0 && pct <= 100, `${drive.device} busy percent ${pct} out of range`);
  // And the live sample feeds the real chain: whatever this machine is doing, a
  // row built from live readings names the drive it measured and never a
  // severe band on the pressure half alone.
  const psiText = runTyped(Quattro.ioPsiArgs(), 4000);
  if (psiText !== null) {
    const psi = Quattro.parseIoPsi(psiText);
    const row = Quattro.diskSysCode(psi, psi.readable, {
      resolved: true, device: drive.device, type: drive.type,
      source: source.shown, busyPct: pct, reason: null,
      sample: { device: drive.device, atMs: at1, ioTicksMs: second.ioTicksMs },
    }, { amberRuns: 0, runStartMs: null, sample: null }, at1);
    if (row.entry !== null) {
      assert.ok(row.entry.issue.indexOf("Root drive " + drive.device) === 0, row.entry.issue);
      assert.equal(row.entry.alert.detail.device, drive.device);
      if (row.entry.band === 2) {
        assert.ok(pct >= Quattro.DISK_DRIVE_RED_AT,
          `a severe row needs the drive itself over its own red bar, not pressure alone (${pct})`);
        assert.ok(psi.someAvg60 >= Quattro.DISK_RED_AT,
          `a severe row needs the stall score over the red bar too (${psi.someAvg60})`);
      }
    }
  }
  done();
});
