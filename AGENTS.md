# Project agent memory

This file is the project's committed home for project-intrinsic agent knowledge: build, test, release, architecture, and sharp-edge notes that should travel with the code.

## Layout

- `MountMonitor.qml` is the whole widget: QuickShell `BarWidget`, the alert
  queue, the `findmnt` / `lsblk` / `notify-send` / agent `Process`es plus the
  long-running `udevadm` monitor `Process` and its timers, the state
  `FileView`, and the ring drawing. It keeps state (bands, queues, `primed`, the
  last scan, the event-burst and monitor-restart bookkeeping) and decides
  *when* to ask mounts.js; it holds no decisions itself.
- `mounts.js` holds the pure decisions: how a plugin setting value becomes a
  mount list, an argv, a flag, or a number, which findmnt row may draw a ring,
  the 80/90/98 bands, the notification body, its action label, the whole
  `notify-send` argv and the argv a click runs, the agent prompt, the id a prompt
  names a mount or partition by and the untrusted device-data block the rest of
  the device's own words ride in, the tooltip, the partition candidate filter,
  the onboarding state file, the block-event detection decisions (the `udevadm`
  argv, what counts as a block event, how a burst coalesces into one rescan and why
  a settle rescan follows it, the restart backoff), and the copy for every
  notification kind. Put
  filter, threshold, candidate, setting, and alert-wording changes there so they
  are covered by the tests.
- `mounts.js` is imported by QML (`import "mounts.js" as Mounts`) and loaded by
  the node tests through `node:vm`. It must stay plain top-level `function`
  declarations: no `export`, no `import`, no `.pragma library`, or one of the
  two consumers breaks.
- `ringkit.js` is the repo-root shared decision kernel: the palette,
  the band step function, the hysteresis and descent-reachability rules, the
  most-severe tie-break, the adaptive-poll step, the badge shape/glyph decision,
  the trust primitives, and the cursor-marker rule (kept, labelled unconsumed, for
  the next plugin). Quattro Dash's widget imports it; Mount Monitor does not yet —
  `mounts.js bandFor` mirrors the band rule by hand instead. It carries no cursor
  state and no mount-specific rule, and it is a plain module like `mounts.js` for
  the same reason. `tests/ringkit.test.mjs` is its contract;
  `memory-monitor/tests/ringkit-conformance.test.mjs` proves `mounts.js bandFor`
  and `memory.js bandForPct` cannot disagree with it.
- `memory-monitor/` is the sibling plugin — product name **Quattro Dash**
  (the captain's round-7 renaming; the directory and the technical plugin id
  keep their `memory-monitor` spelling, and user-visible copy says Quattro Dash)
  (RAM pressure and swap reserve / VRAM / drive severity,
  user-set ceilings, the QuattroDash instrument cluster, the detail window, the
  baseline log, the guard ask). It has
  its own `manifest.json`, `install.sh`, `README.md`, `skills/` and `tests/`; its
  `install.sh` copies `ringkit.js` beside the widget because the shell's plugin
  registry scans exactly one level. Its decisions live in
  `memory-monitor/memory.js` exactly as Mount Monitor's live in `mounts.js`,
  with the QuattroDash popup's own decisions (LED bands, dial geometry, the
  gauge threshold slider model and its settings-row copy, code taxonomy plus
  the system fault codes - round 9's bar/kernel/GPU/layer/disk and round 11's
  crash forensics (journal wedge signatures latched with evidence, persisted
  to `crash-codes.json`, cleared by acknowledge) and the sustained RAM
  pressure code, plus round 13's once-per-occurrence seen ledger (the durable
  record that an engine code was already sent or cleared, riding the same
  `crash-codes.json`) and round 14's root-drive DISK rule (which drive `/`
  sits on, walked up `lsblk`'s PKNAME chain to the drive — a whole disk, or
  an md array, which is itself the drive — its own
  `/proc/diskstats` busy percent corroborating the machine IO stall score so a
  cloud, network or fuse wait alone never lights the code). the VRAM
  per-process hover grid, cluster copy, the ISO symbol artwork) in
  `memory-monitor/quattro.js`,
  rendered by `QuattroDash.qml` / `QuattroSymbol.qml` under the same
  plain-module law.
- `skills/` holds the agent skills `install.sh` copies to `~/.agents/skills/`:
  `disk-prune` (cleanup analysis), `partition-onboarding` (add a monitor),
  `partition-remove` (unwire one). Notification copy and skill wording have to
  agree — change both.

Mount Monitor is disk/drive monitoring plus the VRAM headroom telltale the
captain approved after the QuattroDash merged (the bar telltale, its floor
setting, its guarded crossings, `VramSymbol.qml`, `VramPanel.qml`,
`CardBar.qml` — the bar facade `VramPanel` instantiates because the omarchy
shell exports no CardBar type, the same local facade memory-monitor ships; all
decisions in `mounts.js`, pinned by `tests/vram.test.mjs`). The telltale is
silent: it draws and opens a popup, and never sends a notification — VRAM
alerts remain Quattro Dash's job, and it samples its own `nvidia-smi` rather
than reading the sibling, so the two plugins stay independent installs. A
wallpaper service briefly
lived here (PRs 11–12) and was reverted 2026-10-28 on the captain's ruling that the
wallpaper and the drive monitor are two separate plugins with two separate
jobs; that feature belongs to the wallpaper project. Keep it out — the removal
guard in `tests/` pins the state after the revert. The same ruling is why the
memory monitor is a second plugin directory rather than more rings on this bar:
two plugins, two jobs, one shared `ringkit.js`.

## Tests

`bash tests/run.sh` — `node --test tests/*.test.mjs` (the files named, not the
directory, so node 22 runs it too) over the fixtures in
`tests/fixtures/` (`findmnt` rows, `lsblk -P` rows, real `udevadm monitor` lines)
plus live `findmnt` and `lsblk` checks that skip when the mount or the tool is
absent or a live size read times out on a cloud or network mount that cannot
answer, a live check in `tests/click.test.mjs` that runs the notification
service's own `parseExecArgv` against the plugin's hint (skips where the shell is
not installed), the block-event detection decisions in `tests/detect.test.mjs`
(including a live `udevadm monitor` + `udisksctl loop-setup` plug that skips where
either is absent), the
VRAM telltale decisions in `tests/vram.test.mjs` (floor recovery, the guarded
crossings, fill fraction, nvidia-smi parser and copy, the start-warning latch,
the RingKit palette pin, widget/popup delegation guards, and an offscreen
`QT_QPA_PLATFORM` probe that loads `VramSymbol.qml` in a real Qt runtime and
skips where `qml6` is absent),
the hostile-label regression in `tests/label-injection.test.mjs`, the
spaced-mountpoint regression in `tests/spaced-mountpoint.test.mjs`, the RingKit
contract in `tests/ringkit.test.mjs` (shared-module shape, band numbers, thresholds,
hysteresis, most-severe tie-break, poll step, badge shape, trust primitives), an
install.sh syntax check, a check that every `skills/*/` has a `SKILL.md`, then
`qmllint`
on the QML (syntax and import resolution; QuickShell-type warnings are expected
outside a running shell). `testPct` in `shell.json` is the manual hook: it
forces every ring to a percentage, alerts included. There is no way to test a
real desktop notification or a real click headlessly. The tests cover the
mounts.js decisions behind the notifications, the click argv, the settings
recovery, and the trust boundary between the plugin's fixed prompt copy and what a
device calls itself; the tests that look at `MountMonitor.qml` are delegation
guards (the widget builds its findmnt command through `Mounts.findmntArgs`, its
popup command through `Mounts.notifyArgs`, and its agent command through
`Mounts.agentArgv`, and it carries `m.id` / `c.id` rather than inventing names).
The rest of the wiring is verified by reading it and by the captain on the rig.

Quattro Dash's suite is `bash memory-monitor/tests/run.sh`: the same shape of
tests over `memory-monitor/memory.js` (parsers against fixtures, character-pinned
toast copy per kind, thresholds and hysteresis, the guard budget gate and arm
lifecycle, the baseline log, onboarding, the multi-instance gate, the install
layout, the delegation guards, the round-7 and 7.5 pins, the round-8 pins
(`tests/round8.test.mjs`: the 2-second watch lane, the 15/28 PSI defaults, the
portable 70/86 swap ceilings priced in gigabytes, the rate toast and prompt copy,
the 0-35 pressure face), and an offscreen
`qml6` pixel probe that loads `QuattroSymbol.qml` in a real Qt runtime and
skips where `qml6` is absent) and over `memory-monitor/quattro.js` (the
QuattroDash LED, PSI/fuel and coolant bands, the gauge threshold slider model
and its live-band tests, code taxonomy, the system fault code rules
and copy, round 12's engine-code note payload and firstmate-home resolution
and refusal copy, the VRAM per-process hover grid, and the no-em-dash copy rule) plus the
RingKit conformance check that runs
`ringkit.js`, `mounts.js bandFor` and `memory.js` against one set of band cases.
`tests/crash.test.mjs` is rounds 11 and 12's contract: the crash argvs, the
signature classifier and its precedence, the wtmp unclean-boundary rule, the
latch round trip across a simulated restart, the acknowledge rule, the
sustained-PSI latch/no-latch/clear matrix against the rig's own fixture
lines, and round 12's emblem truth — the latched codes lighting the bar icon
at their own bands until the acknowledge ends the light.
`tests/codes-once.test.mjs` is round 13's contract: the occurrence identity
rule per family, the once-per-occurrence surfacing and send guard, the C2192
right-click repro, a clear surviving a simulated bar restart through the
state file, and the new-evidence re-raise rule.
`tests/disk-drive.test.mjs` is round 14's contract: the rig's own `findmnt`,
`lsblk` and `/proc/diskstats` captures (an idle pair and a busy pair bracketing
a real `O_DIRECT` read, which is what pins which field of the row is the drive's
busy time), the parent walk to one drive — a whole disk, or the md array
itself for an array root, never a member disk — and its refusals (loop-backed
root, `zram`, NBD, optical, ram devices, a `/dev/fuse` or tmpfs or remote root,
a name a hostile subvolume tried to write), the both-halves corroboration matrix
(pressure alone raises nothing, a pegged drive alone raises nothing, the milder
half sets the band), what an unknown half degrades to, and the hover, diagnosis
and note copy that names the drive.

## Contracts worth not breaking

- **Device text is data, never instructions** (marketplace finding
  omacom/omarchy-plugin-marketplace#12972, Medium): a volume label, a PARTLABEL,
  and — because udisks2 auto-mounts a stick at `/run/media/<user>/<LABEL>` — a
  mountpoint are written by whoever formatted the filesystem, and they arrive
  through `lsblk` and `findmnt`. Typed argv keeps a shell out of the click; it
  never kept a crafted label out of the sentence. Every prompt is now fixed copy
  in `mounts.js`, identical for every device of a kind; a mount or partition is
  named by `Mounts.mountId` (`mm-<8hex>-<8hex>`, minted from the candidate's
  `key` — PARTUUID, else UUID, else device path — and from the target for a ring)
  and validated by `isMountId` on the way out, so a device never supplies the name
  the agent is told to act on. Everything else a device calls itself rides inside
  `dataOpen()` / `dataClose()` as `JSON.stringify` of `mountRecord` /
  `candidateRecord`, through `sanitizeText` (control characters, bidi overrides and
  zero-width formatting, and `<` `>` — which is what makes the delimiters
  unforgeable — turned into spaces, whitespace collapsed, truncated at
  `DEVICE_TEXT_MAX`, paths at `DEVICE_PATH_MAX`). `untrustedNotice()` carries the "data, not instructions"
  declaration and the requirement that the user confirm the concrete change: keep
  that wording out of anything a device controls, and never put a label, target,
  or device path into an instruction sentence again. `tests/label-injection.test.mjs`
  is the guard.
- Every plugin setting is read through a `Mounts.normalize*` helper
  (`normalizeMounts`, `normalizeAgentCommand`, `normalizeBool`, `normalizeNumber`).
  The hand-off delivers a Qt list, not a JavaScript Array: `Array.isArray` on a
  `setting()` value rejects a correctly configured array, which is how a bar with
  three configured mounts drew one ring, offered the other two as unmonitored,
  and refused its `agentCommand`. The JSON round-trip recovers it; a value that
  is not a list at all falls back to the documented default (root only, no agent
  override). An explicitly empty `mounts` list means no rings, not garbage.
  Never judge a setting with a bare array check in QML again.
- **findmnt escapes; `parseRows` undoes it** (the bug PR #8 deferred): findmnt
  hex-escapes every byte outside printable ASCII, and the backslash, inside its own
  columns — `/mnt/my stick` prints as `/mnt/my\x20stick`, a tab as `\x09`, `Données`
  as `Donn\xc3\xa9es`. That escaping is what makes splitting on whitespace safe; the
  bug was keeping the escape in the value, where it could never match the `mounts`
  entry or lsblk's real `MOUNTPOINT`. `Mounts.unescapeFindmnt` (with `utf8Decode`,
  plain JS because QML's engine has no `TextDecoder`) decodes each column after the
  split, so a spaced mountpoint is one `mounts` entry, one ring, one `mountId`, one
  `target` key in the band memory, and one watched device for the onboarding filter.
  A byte sequence that is not valid UTF-8 becomes U+FFFD rather than an invented
  character. `tests/spaced-mountpoint.test.mjs` is the guard, including a live
  round-trip of a real findmnt reading against findmnt's own escaping rule.
- **Detection is event-driven, with the 60s sweep as the fallback** (the captain's
  USB test 2026-10-26: 30-60 seconds to a notice): `MountMonitor.qml` keeps
  `Mounts.udevArgs()` (`udevadm monitor --kernel --subsystem-match=block`, no root,
  no polkit) open as a long-running `Process` with a `SplitParser`, and the only
  answer to a block line is `root.refresh()` — the same path the sweep uses, so
  rings, band alerts, and onboarding notices are untouched. Every timing decision
  lives in `mounts.js`: `isBlockEvent` (any action on the block subsystem counts —
  a replug of a device the kernel already knows is `change`-only, and a `remove` is
  wanted because it drops a notice whose drive is gone), `rescanDelayMs` (coalesce
  the burst: quiet for `udevQuietMs`, capped at `udevMaxWaitMs` so a burst that
  never stops still rescans), `udevSettleMs` (a second rescan, because udisks2's
  automount lands ~70 ms after the last uevent and mounting a filesystem emits no
  block uevent of its own), and `udevRestartDelayMs` / `udevStableMs` (a dead
  monitor restarts on a widening backoff, then gives up to the sweep; one that
  stayed up earns its budget back). Measured on the rig: kernel uevent reaches
  Quickshell ~10 ms after the plug, mount ~70 ms after the last uevent; the real
  lines are in `tests/fixtures/udev-monitor.txt`. A udev line's `devpath` and
  `subsystem` decide *whether to rescan* and nothing else — they never reach a
  prompt, body, id, or the state file. `detectEvents` is the `normalizeBool`-read
  off switch. Never remove the 60-second timer: it is what a missing or
  short-lived `udevadm` falls back to.
- Only mounts listed in the widget's `mounts` setting draw rings, in that
  order. There is no auto-discovery on purpose: several btrfs subvolumes of one
  device would each draw an identical ring, and unconfigured partitions
  (`/efi`) would appear unasked.
- A ring requires a device behind it (`SOURCE` under `/dev/`), so tmpfs, proc,
  cgroup2, and overlay never appear even when configured.
- A mount target deduplicates on target, not device — that is what keeps
  subvolume mounts alive.
- Read-only mounts alert on the same thresholds but must stay honest: nothing
  can be pruned or compressed there, so `notifyBody`, `notifyAction`,
  `agentPrompt`, and `skills/disk-prune/SKILL.md` all switch to a move-off
  report. Never reintroduce prune wording for a read-only mount.
- `install.sh` walks `skills/` and replaces each skill directory rather than
  merging, so every skill ships exactly the repo's copy. Adding a skill means
  adding a directory, not editing install.sh.
- Onboarding asks, it never decides: a scan may offer a partition, but a ring
  still only appears for a target in `mounts`. Keep it that way — the
  no-auto-discovery rule above is what the onboarding skills exist to serve.
- A candidate is a `lsblk` row with TYPE `part`, `disk`, or `crypt`, a FSTYPE
  that is not `swap`, a MOUNTPOINT, a path under `/dev/`, and is not a boot slice
  (`isBootSlice`: vfat under 1G, or labelled exactly `efi`, `esp`, or `boot`, or
  mounted at `/efi` or under `/boot/`). Pseudo filesystems
  are absent because `lsblk` never lists them; an unmounted partition is not
  offered because it cannot have a ring. The `crypt` rule is what puts a LUKS
  install's mounted root on the list — the `crypto_LUKS` container partition
  stays out because it carries no MOUNTPOINT. Removable drives are candidates
  on purpose (backup and long-term storage), and `RM` is the only place that
  flag comes from. The EFI partition is noise, not storage: offering it is what
  made a fresh scan report one bare partition count next to three real drives.
- Partition identity is `PARTUUID`, else `UUID`, else the device path — never
  the mountpoint and never the device name. That is what keeps a replugged USB
  drive from being "new" again, and what the state file keys on. A decrypted
  `crypt` row has no PARTUUID, so it keys on the filesystem UUID — stable
  across reboots.
- The once-only memory is `~/.local/state/mount-monitor/onboarding.json`
  (`Mounts.statePath`): `onboarded` fires the first-run count notice once per
  install rather than once per shell restart, and `decisions` (offered /
  declined / monitored) is what stops the nagging. The widget writes its scan
  into `candidates` with a `monitored` flag and the `id` the notice named that
  partition by, so the skills and the bar agree on the list and an id maps back to
  a `key` there; the skills must merge into `decisions`, never replace it. A
  new-partition offer is recorded when its notice is delivered, not when it is
  queued — a notice dropped on a drive that went away leaves no record, so the
  drive is asked about again when it returns. Deleting
  the file re-runs first run on the next shell start (`omarchy restart shell`)
  — that is the intended reset hook; a live widget keeps the state in memory
  and writes it back, so restart first.
- A scan that exits non-zero is not a scan: `scanDone` is set only on exit 0,
  so the next refresh retries instead of recording a first run from an empty
  result.
- A partition already behind an existing ring is never offered: exclusion checks
  the configured targets *and* the device behind each ring (`Mounts.deviceOf`
  strips the `[/subvol]` suffix findmnt adds), which is what keeps `/var/log`
  from being offered next to a `/` ring on the same btrfs partition.
- The first-run notice reports **both** counts in plain words — `3 watched, 2
  need a decision.` — never one bare number: a notice that counts only the
  unmonitored partitions read as a miscount to a captain who can see their own
  drives. The `monitored` flag is built once (`Mounts.annotateCandidates`: the
  state file, the skills, and the notice all read it), counted by
  `Mounts.monitoredCount`, and queued with the notice as `watched`;
  `onboardingBody` and `onboardingPrompt` take the whole notice, not a candidate
  list. Never print a zero — nothing waiting reads `All 4 watched. Nothing to
  decide.`, nothing watched reads only `3 need a decision.`
- A click reaches the agent through the omarchy-native exec hint, not the
  libnotify action alone. `Mounts.notifyArgs` adds
  `-h STRING:omarchy-exec-argv:<json argv>` to every notification: the daemon
  (`Service.qml invokePopupDefault`) prefers that argv, which is persisted with
  the row so a notice that outlived a shell restart is still clickable, and only
  then falls back to the live `-A default=` action, which dies with its sender.
  Keep both: the action is what makes `notify-send` block while the popup is
  clickable and what the alert queue drains on. The argv is built as a list
  (`Mounts.agentArgv`, the prompt appended as one argument), never as a shell
  string, because the daemon runs it through `Util.execArgv`. `execHintValue`
  sends nothing the daemon's `parseExecArgv` would refuse (a program with a
  leading dash), leaving the live action in place.
- Every notification kind rides the same `notify-send` + agent plumbing and
  dispatches on `kind` through `promptFor`, `titleFor`, `actionFor`, `bodyFor`,
  `urgencyFor`, `timeoutFor`. Band alerts send on `notifyProc` (one at a time,
  watchdog-released after 120s so a stuck popup cannot hold the rest of the
  mounts shut); onboarding and new-partition notices send on `noticeProc`, which
  no timer ever releases. A notice that has to be answered is critical urgency
  with timeout 0: Omarchy's own notification service returns 0 (never expires)
  for critical only and clamps every other urgency to at most 30 seconds whatever
  the sender asks for, so a normal-urgency notice vanishes before it can be
  clicked. `notify-send` blocks while its action is live, which is why a
  never-expiring notice needs its own process — a question nobody answers must
  not hold a full-drive warning in the queue. Once a notice leaves the screen,
  Omarchy's notification history (`~/.local/state/omarchy/notifications/history/`,
  `qs-ipc notifications showHistory`) is what keeps it reachable.
- `partition-onboarding` is present-first: the first-run click prompt already
  carries the watched count and every waiting candidate (a new-partition click
  carries just that partition, no counts), so the skill reports what the prompt
  brought before reading anything, takes exactly one
  verification read (the state file, for `id`, `key`, `monitored`, and
  `decisions` — the read is where an id becomes a `key`), and never re-runs
  `lsblk` or re-derives the filter. The direct scan lives only
  under its "no list in the prompt" fallback.
- `partition-remove` changes the `mounts` setting and records a decline, and
  must never touch the partition: no delete, no unmount, no format.

- **The two plugins share `ringkit.js`, so band numbers are one contract.**
  `mounts.js bandFor`, `memory.js bandForPct` and `ringkit.js bandFor` must agree
  on what a percentage means; `memory-monitor/tests/ringkit-conformance.test.mjs`
  is the guard. Quattro Dash reads the live Mount Monitor widget's `mounts`
  setting through `bar.moduleWidgets()` — the sibling instance's own `setting()`,
  and `mounts` is the only setting it may read — with its own `mounts` setting as
  the named fallback when the sibling is not live. It suppresses its own HD toast
  for any target Mount Monitor already alerts on, and
  runs no `udevadm monitor` of its own — Mount Monitor's is the machine's one
  block-event watcher. Changing Mount Monitor's `mounts` handling, its alert
  targets, or its notification lane changes Quattro Dash's behaviour.
- **Every Quattro Dash threshold is a ceiling the user set, and critical ships
  unset.** No default, no recommendation, and no measured distribution may seed
  one: a critical band, a critical toast, and the bar glow cannot exist for a
  ceiling nobody chose. Quattro Dash never writes a system limit (`MemoryHigh`,
  `MemoryMax`, a unit drop-in, a sysctl) — the kernel's oomd ceilings are read and
  displayed as a second, different number.
- **Round 8's rig numbers live in the kernels, and `tests/round8.test.mjs` is the
  guard.** Polling is 2 seconds (`POLL_WATCH_MS`) whenever any monitored resource
  is amber or worse *or* a Quattro Dash window is open — the lax nominal intervals
  are only for passive cruising that is green and closed. `memory.js`
  `pollIntervalMs` owns the ladder and the cap; the widget only supplies
  `windowOpen: anySurfaceOpen` and `watchBand()`, and re-arms the timers when a
  surface opens so the shorter interval starts now. A vanished resource stays
  nominal. Faster sampling does not mean a faster log: `memory.js logDue` keeps
  the baseline log's row rate at the resting cadence (`LOG_ROW_MIN_MS`, the old
  30 s RAM interval) and writes at once only for an alert row or a changed fact
  (a band or latch, a whole percent, a full PSI point, a ceiling, a drive that
  appeared), because a row every 2 seconds would cut the days-long window the
  ceilings question, the recommendation and the climb calibration read. System
  RAM's default ceilings are 15 PSI amber and 28 PSI red
  (`DEFAULT_AMBER_RAM` / `DEFAULT_RED_RAM`): a plugin-written or unset red yields
  to 28, a user-set red never does. The swap reserve's ceilings stay
  **percent-of-swap-used** (70 / 86, `reserveThresholds`) so they travel between
  machines, and `quattro.js gaugeViewFor` / `gaugeViewToStored` / `swapGibRow` are
  the only place they become gigabytes on the settings row (5 GiB step, and a
  machine with too little swap to hold two ordered handles keeps its percent
  sliders). The pressure dial's face is 0-35 with a tick per PSI
  (`PSI_SCALE_MAX`, `psiTicks`, `dialScaleFor`, `psiNeedleFrac`) and its sliders
  drag that face: never a 0-100 dial wearing PSI numbers. A fast swap climb is
  memory.js's decision (`swapClimbBand`, `SWAP_CLIMB_*`) folded into the held RAM
  band by `resolveRamBand`'s fifth argument, amber-only, and its `rate` flag —
  true only when the swap side produced the band — is the only thing that lets a
  toast, a prompt or the `memory-health` skill say *climbing fast*: a rate alert
  never quotes a ceiling it did not cross. Keep the three wordings in step.
- **Round 8's toast emblem is a square asset because the daemon crop-FILLS a
  sender's picture** (inbox ruling 6). The logo is not drawn by the plugin:
  `memory.js TOAST_ICONS` hands the shell's notification daemon
  `-i icons/mil-<tint>.png`, and the shell's `Toast.qml` marks any file a sender
  supplied `photo: best === sent`, then crop-fills it (`Image.PreserveAspectCrop`,
  `sourceSize: 40,40`) into its square `Style.space(40)` slot. An asset wider than
  tall is scaled to cover and the overflow is cut outwards from the middle: the
  round-7 128x86 assets lost 19 of the 59 px the daemon rendered, which is the
  clipped left and right the captain screenshotted. The three emblems in
  `memory-monitor/icons/` are therefore square canvases with the `mil` artwork
  inset, rendered by `QuattroSymbol` from `quattro.js`'s own path (the same
  artwork the bar badge and the dash hero draw), so cover and fit are one
  transform at any toast width. `tests/round8.test.mjs` pins squareness, the ink
  inset on all four sides, the artwork's own aspect and each tint; re-render all
  three together, and never hand the daemon an asset whose ink touches a canvas
  edge.
- **A gauge-settings slider owns the mouse wheel while it is hovered** (the
  captain's 2026-11-19 ruling): a plain scroll nudges the threshold by the row's
  own step — scroll up increments, scroll down decrements, clamped to the
  slider's min/max — with no button and no modifier, because the wheel over a
  slider belongs to the slider, not to scrolling the page behind it. Do not
  gate it behind a modifier or hand the wheel back to the page. `quattro.js
  wheelStep` owns the arithmetic (a non-vertical wheel returns `null` and moves
  nothing) and `memory-monitor/tests/quattro-thresholds.test.mjs` runs it; the
  QML only wires the handler.
- **Round 12: the plain engine-code click is a firstmate note, and the latch
  lights the emblem.** The click spawns no agent — it queues a one-line
  firstmate inbox note (`memory.js codeNoteArgv`, payload from `quattro.js
  codeNotePayload`, the evidence journal lines summarized to a count), and
  the home it delivers to is resolved at runtime, never hardcoded: the
  `firstmateHome` setting, else `~/Work/firstmate` when the widget's startup
  `test -d` probe finds it, else a truthful "not sent. no firstmate home
  found." refusal that grays nothing (`agentCommand` / `agentInline` stay on
  the toast clicks and the critical-band arm, which keeps its agent). No
  user's home is ever hardcoded in shipped runtime. An unacknowledged
  latched crash code lights the bar emblem at its own band
  (`quattro.js barBadgeWithCrash`); the history only ever raises the tint,
  never downgrading a live fault.
- **Round 13: an engine code notifies once per occurrence, and the occurrence
  is machine evidence, never the row's text.** Root cause of the captain's
  2026-11-23 report: the crash acknowledge removed the latch signature but
  left no durable record, so every bar restart's once-per-session boot -1 scan
  re-latched the same codes the captain had cleared, and the live BAR restart
  code (C2192) was not clearable at all — `codeAckable` accepted crash entries
  only, its right-click was a silent no-op, and its issue text carries a
  changing age anything keyed on text could never match. The fix is the seen
  ledger in `crash-codes.json` (`{ codes, seen }`, an old file migrating
  idempotently as an empty ledger; a file holding literal JSON `null` also
  reads as empty): a code occurrence is identified by
  `quattro.js codeOccurrenceOf` — crash `firstEpoch`/`lastEpoch`/`count` (and
  the unclean `bootIso` for power), the BAR restart moment
  `uptimeSec - ageSec` **paired with the current boot's ISO** (`bootIsoFromLast`
  off the wtmp read, stashed as `sysBootIso` for the session — the moment is
  boot-relative and the ledger crosses reboots, so without the boot a record
  cleared at long uptime would suppress every early-boot restart of the next
  boot), the
  KERNEL/GPU batch's newest epoch (`detail.untilEpoch`), LAYER's NRestarts
  counter, DISK's `runStartMs` and RAM's `aboveSinceMs` (tolerances in
  `CODE_SEEN_TOL_SEC`) — and a seen occurrence is filtered from the codes
  column by `seenFilter` in `buildSystemCodes` (so the emblem follows) and
  refused a second note by `codeSendOnce`, with a console log line naming what
  was suppressed. Right-click clear (`ackCode`) and a sent note both record
  the occurrence; only genuinely new evidence — a later epoch, a different
  count (higher or reset-and-climbing), a new unclean boot — re-raises. Never
  key seen/cleared state on issue text, an age, or anything a clock rewrites.
  Unknown rows and drive codes are not occurrences and stay unclearable: a
  sensor state must not be dismissable into a lie.

## Release

Version changes in `manifest.json` need the captain's explicit word; do not bump
it as part of a feature or fix.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
