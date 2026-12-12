# QUATTRO DASH 🏁
### the instrument cluster that bolts into your omarchy bar

omarchy is stupid fast. featherweight. a kick-ass distribution that stays out of your way. quattro dash is the plugin for people who want to wring everything out of it.

**🟥 STALL GAUGE**
rpm tells you how fast you're going. this tells you if the engine is STRUGGLING. the kernel literally snitches on itself — the needle shows how much of your machine's work is stuck waiting on memory. pedal flat with a model loaded and the needle's asleep? full throttle. needle climbing? that's your knock sensor. back off before you spin a bearing — the oom killer does not leave a note.

**🔧 DYNO STRESS TEST**
you wouldn't race on someone else's tune. one button, and this thing does a full pull on your RAM — climbs grade by grade to the wall, finds the exact point where YOUR machine taps out, then paints amber and red lines that are real. not factory guesses. not vibes. your tune.
and it's done safe: the pull takes your rig right up to the limit and backs off before anything bad happens. your machine never sees the cliff.

**🎮 THE VRAM DIAL**
your card has a fuel gauge. amber and red lines for free memory, set where YOU want them — so you know the card's running dry before your generation chokes, not after. hover the dial and it names names: top three hogs on the card, one line for everything else, total always matches the needle. live, not a snapshot.

**🔋 SWAP MONITOR**
your reserve light. when the kernel starts leaning on zram to keep going, it lights up. not a panic button — a "battery's low now, plan your stop."

**⚠️ CHECK ENGINE CODES**
check-engine lights for linux. five telltales — bar, kernel, gpu, layer, disk. something wedges mid-generation, the dash tells you which system coughed.

**🧑‍🔧 TOASTS**
every warning is one click from answers. tap the alert and your agent opens with the reading AND the dash's own diagnosis already in its hands. on a critical, the dash arms a spotter to guard against the big one — and it never claims it did unless it really did.

**🛡️ IT NEVER GRABS THE WHEEL**
this is a monitor, not a backseat driver. it doesn't kill, throttle, or touch your system, period. crossing a line is your call, made with your crew. the scary band doesn't even exist until you set it. your lines, your tune, your car.

**🎓 FIRST LAP ONBOARDING**
bolt it on and it asks for your ceilings like a good crew chief. drive a bit and the recommendations start coming from your machine's real resting numbers. it suggests. you decide.

## Keep Omarchy fast. Quattro Dash. 🏁

# Quattro Dash

An [Omarchy](https://omarchy.org) bar plugin that watches **System RAM, VRAM,
and your drives**, and tells you when one of them crosses a line **you** set.

It is a monitor first. It measures, shows, alerts, logs, and hands the reading
to your agent. It never kills, throttles, unloads, or reconfigures anything —
what happens when a line is crossed is your decision, made with your agent.

Quattro Dash is the sibling plugin of [Mount Monitor](../README.md) in this
repository. Mount Monitor owns which drives are watched (its `mounts` setting
and its partition onboarding); Quattro Dash reads that same list, shows the
severity of those drives, and alerts only for drives Mount Monitor is not
already alerting on — so one drive produces one toast, not two.

## What the bar shows

- **No alerts:** the QuattroDash emblem — the standard check-engine telltale
  (ISO 2575 artwork) in plain white. Monochrome means all systems go — no live
  resource over a line and no unacknowledged latched crash code sitting under
  the icon — just like an instrument cluster.
- **Amber / red / critical:** the same check-engine telltale, tinted by the
  most severe alert across the three types (amber, then red, then critical's
  red with a breathing pulse), chosen by a deterministic rule (severity, then
  the smallest headroom to its own critical line, then a fixed type order). A
  resource that is not on the machine is never named. An unacknowledged
  **latched crash code** lights the same telltale at its own band — amber for
  the moderate signatures (oom-kill, unclean power), red for the severe ones
  (lockup, RCU stall, hung task, watchdog, NVRM Xid) — until you acknowledge
  it, and the history only ever raises the tint: it never downgrades a live
  fault.
- **Click opens the QuattroDash** instrument cluster. The tooltip is the
  popup's compact form: a centered "Quattro Dash" title, the RAM / VRAM /
  Drive names in one aligned left column, and a status column that is a
  color dot only (white nothing over the line, orange amber, red red and
  critical). While a popup is open, bar hover tooltips hide instead of
  cutting off against it.

## Thresholds: you set the ceilings

- **Amber 80%** and **red 90%** are the documented drive and VRAM defaults.
  System RAM reads in PSI, and its defaults are the round 8 rig numbers:
  **amber 15 PSI** and **red 28 PSI** — the rig played comfortably at a sustained
  8-15 and hit its wall at 28, so pressure is worth warning about far earlier than
  a drive filling up. The swap reserve defaults to **70%** and **86%** of the swap
  used (30% and 14% of it left), the same pair any machine can carry, and the dash
  prices it in your own gigabytes.
- **Critical ships unset.** No critical band exists, no critical toast can fire,
  and the bar cannot glow for a ceiling you never chose. First run asks you for
  your ceilings; until the baseline log has enough samples the question says
  plainly it has no resting claim yet and recommends the documented defaults as
  defaults, and once measured it recommends from what your machine actually rests
  at. The recommendation is a recommendation, and your value wins.
- One critical control per memory type — hard drive, VRAM, system RAM — set in
  the detail window or answered at onboarding. Each value records whether you
  set it or it is still the default. The amber and red ceilings can also be
  dragged live from the QuattroDash's gauge settings row.
- Validation is `0 < amber < red < critical < 100`, with critical allowed to be
  unset. Thresholds live in `~/.local/state/memory-monitor/settings.json`.
- Quattro Dash never writes a system limit. Your ceiling and the kernel's
  ceiling (systemd-oomd's PSI and swap limits) are shown side by side, because
  they are different numbers and only one of them is yours.

## What "used" means

- **The RAM band is pressure plus the swap reserve** (round 7): the kernel's
  Pressure Stall Information (`/proc/pressure/memory`, some avg10) against the
  PSI pair, and the swap reserve's used percent against the reserve pair —
  whichever band is more severe — and the toast names its signal, pressure or
  swap. **A reserve that is climbing fast is a band of its own** (round 8): two
  consecutive samples at least 2 GiB apart, no more than 90 s between them, reads
  amber with no ceiling crossed, because the direction is the finding. A climb is
  never red, it never rewrites a ceiling, and its toast says *climbing fast*
  instead of quoting a percent nobody set a line at.
  Percent-used never resolves a band: it stays a reading, logged and
  handed to the agent beside the absolute `MemAvailable` in GiB (`MemFree` is
  the flattering number; `MemAvailable` is what the kernel thinks a large
  allocation can actually get).
- **PSI is also the re-alert gate.** A held band re-fires
  when its severity increases, when PSI memory crosses the stall floor, or when
  swap crosses oomd's swap limit — because a machine sitting at its ceiling and
  a machine stalling are not the same event. Polling is not the escalator's job
  any more: round 8's watch lane (§Adaptive polling) shortens the whole loop.
- **Toasts are events, not states.** An alert fires on a crossing. A resource
  that merely sits in a band is carried by the badge, the detail window, and the
  log — so a machine that rests high does not re-toast forever, and a genuinely
  worse excursion still gets a toast.
- **Swap and zram are in the RAM picture** (swap used%, zram fill, compression
  ratio). The swap reserve is one of the RAM band's signals, a fast climb is
  another, and swap past oomd's own limit re-fires a held band; swap is not a
  fourth resource with an alert of its own. The reserve ceilings are stored as
  percents and **shown as gigabytes with a 5 GB step** (on a 64 GB swap that is
  your 45 GB and 55 GB), and the gauge hover reads
  `Now: 61% Free (39/64 GiB)`.
- **VRAM** shows total, used and free with absolute MiB beside every percent, the
  per-process breakdown `nvidia-smi` can see, and an explicit **desktop /
  compositor (unattributed)** row — clamped at zero — because `nvidia-smi` cannot
  see the compositor, and the desktop is what the red band exists to protect.
  The per-process breakdown also surfaces on the dash: hovering the VRAM
  instrument shows the top three processes by MiB held (percent of total VRAM
  beside each), an "Other" remainder row, and the Total row matching the dial;
  a fresh sample refreshes the open popover in place.
  First card only, and the detail window says so.

## Alerts

A toast on every amber, red and critical alert event, in the spec's own words:

```
Quattro Dash
Caution: Amber Alert
System RAM pressure has reached 16 PSI.
Click to address with agent, otherwise ignore.
```

```
Quattro Dash
Caution: Amber Alert
Swap reserve is climbing fast, 20 percent used right now.
Click to address with agent, otherwise ignore.
```

```
Quattro Dash
WARNING: RED ALERT
Swap reserve is 88 percent used.
Click to open an agent to actively monitor/guard against OOM, otherwise ignore.
```

```
Quattro Dash
CRITICAL ALERT!
System RAM pressure has reached 33 PSI.
Agent has been notified and is guarding against OOM.
```

A ram toast names its signal's own number: PSI for a pressure band, the used
percent for the swap reserve — and when the band is a fast climb rather than a
ceiling it crossed, it says **climbing fast** instead of quoting a low percent as
if it were an alarm line. Drives and VRAM keep the percent-used wording,
and the percentage is the **live reading, rounded up**, not the threshold: a
mount at 97% is not told "reached 95%". Every toast wears the check-engine
emblem logo, tinted plain, amber or red by the band. The logo is a file handed to
the notification daemon (`-i icons/mil-<tint>.png`), and Omarchy's toast paints a
sender's file as a **picture**: it crop-fills it into a square slot, so an asset
wider than tall loses its left and right to the cut. The three emblems in
`icons/` are therefore square, rendered from `quattro.js`'s own `mil` artwork by
the same `QuattroSymbol` the bar and the dash draw, with the emblem inset inside
the canvas so cover and fit are the same transform and nothing is cut at any
toast width (`tests/round8.test.mjs` pins the square canvas, the inset and the
tint).

- **Amber** is normal urgency. If Do Not Disturb is on, the notification service
  silences it — and Quattro Dash records it, in the log and in the detail
  window's **"Alerts you did not see"** section. Silenced, never lost.
- **Red and critical ride normal urgency too** (round 7: every toast is
  temporary — normal urgency with a finite timeout, the tinted emblem logo
  carrying the severity). Critical preempts an unanswered lower-band toast
  rather than queueing behind it.
- **Clicking** an amber or red toast opens your agent (Omarchy's default agent,
  `omarchy agent prompt`, overridable with `agentCommand`) with the reading.
  Clicking a critical toast opens the detail window — never a second agent on
  top of the one already armed.
- Every toast carries the typed-argv exec hint Omarchy's notification service
  prefers, so a notice that outlived a shell restart is still clickable.

## The guard

The sentence "Agent has been notified and is guarding against OOM." is only ever
emitted when an agent was actually started. The plugin arms one agent at a time
per machine, and only when the machine has headroom for it — the agent and the
terminal it opens are themselves memory consumers, inside the cgroup oomd is
watching. When the claim does not hold, the toast says so:

- `The standing guard is off. Click to open Quattro Dash, otherwise ignore.`
- `The guard could not start. Click to open Quattro Dash, otherwise ignore.`
- `The guard did not survive. Click to open Quattro Dash, otherwise ignore.`

The last one replaces the claim toast it retracts, by the notification id captured
when the claim was sent, so a guarantee cannot outlive the thing it names.

Onboarding asks whether you want the guard, and insists that it does guard. On
yes, it runs a read-only system health check first (the `memory-health` skill:
largest consumers of RAM, VRAM and drives, with ranked throttle/prune
recommendations — nothing is killed or throttled without your word). On decline,
monitoring continues and a critical still notifies you, with the guard-off copy.

## QuattroDash, the instrument cluster

Clicking the bar emblem opens the dashboard under a hero header: the
check-engine emblem again, tinted by the machine's one tier, beside the
"Quattro Dash" title and its ALL-CAPS tier phrase naming the worst thing the
dash knows. Below it, two round meters drawn at
exactly the same size (RAM PRESSURE reading the kernel's Pressure Stall
Information from `/proc/pressure/memory`, some avg10, on a face scaled 0 to 35
PSI with a tick for every PSI and true numbers at 0, 5, 10, 15, 20, 25, 30 and
35 - no hidden rescale from a 0-100 dial, so 28 PSI sits 28/35 of the sweep,
near the top, with the red zone running to the top of the face; amber from 15
and red at 28 by default; ROOT DRIVE as a fuel gauge where F is 100 percent free, the amber zone
from 20 down to 10 percent free, the red zone below 10 percent free), a SWAP
RESERVE battery telltale with a
ten-segment LED bar (the recommended pair colors the bars at 30 percent of the
reserve left and 14 percent left, pulsing when red, no swap configured reads as the empty state), and BELOW
the battery, centered, the VRAM instrument: a square the size of the SWAP
RESERVE square carrying the STANDARD ISO coolant warning light (the
thermometer-in-liquid telltale) over a reservoir bar that drains right to
left behind a red needle, with a gas-tank scale along its bottom (E red, F
green, quarter marks grey). The light and the bar's red and amber zones take
the free-VRAM thresholds (floor
500 MiB unset, the captain's defaults, sampled by this plugin's own nvidia-smi
read; red below the floor, amber the 1000 MiB approach zone above it, so amber
at 1500 MiB free when unset). The instrument has no green anywhere: clear is
the unlit monochrome glyph, and a missing reading reads unlit with no needle.
The three percent-gauge bands start at the settings row's recommended
defaults, the coolant light follows the VRAM floor until its sliders are
touched, and the row moves them all live.
Hovering the instrument reads the standard free format, and hovering the reserve
tells the same story the values popup's SWAP row tells: `Now: 61% Free
(39/64 GiB).` When the VRAM sample carries a per-process list (nvidia-smi saw
current compute processes), the VRAM hover becomes the per-process grid
instead: the top three processes by MiB held, sorted descending, each with its
percent of total VRAM, then one remainder row labelled "Other", then a Total
row matching the dial's own used number. A fresh sample refreshes the open
popover in place, so the grid and the dial never disagree while it shows.
With no per-process list - an idle GPU or no NVML - the hover keeps the plain
free-percent line, never a broken or empty grid. Under the cluster, the
codes area: ONE column under one check-engine head, always most critical at
the top, rows stretched across the full card so each code carries its reading
and its status. The doctrine is round 2's: RAM monitoring is PRESSURE + SWAP
RESERVE, never amount used, so a high System RAM reading is the pressure gauge
and the reserve battery and NO code (revised round 11: PRESSURE HELD over your
red line for minutes IS a code, see RAM below - a spike and a cache-resident
machine still stay gauge-only); VRAM high lights the coolant light only.
A drive code is a watched DRIVE sitting over your amber or red ceiling,
wearing an OBD-style name (C plus four stable digits) and a one-line hover
status (round 7: the severity line only). Round 9 extends the codes family to
system health, five boolean faults on the same taxonomy, no calibration
curves and no settings of their own (the gauges stay four; gauges watch
calibrated curves, codes watch discrete faults):

- **BAR** - the bar shell process (quickshell) died or restarted itself
  recently. A shell younger than fifteen minutes that did not start with the
  session is the moderate code; a missing shell process is severe; a process
  that came up with the machine is a boot, not a fault. The visible row names
  the restart age in minutes, never a PID.
- **KERNEL** - new kernel fault lines (err priority and above) since the last
  look, with a count and the culprit module named (NVRM, igc, usb, Out of
  memory). The first look of a session sets the baseline and counts nothing,
  and the cursor keeps honest books: a line can never report twice.
- **GPU** - the driver-wedge fingerprint: the NVRM `GspRmAlloc` /
  `NV_ERR_STATE_IN_USE` signature in this boot's kernel log. This is the big
  red one, and its copy says plainly that a reboot clears it: there is no
  in-place GPU reset on this hardware, and neither the code row nor the
  diagnosis ever pretends otherwise. A scan capped past five hundred matching
  lines reads "500+".
- **LAYER** - a background systemd user unit (a small built-in list of the
  Omarchy background units, wallpaper hosts included) climbing its own restart
  count. Two restarts in one poll interval, or one climb on each of two
  consecutive polls, is the fault; one restart alone - your own deliberate
  `systemctl restart` - never is. A unit that is not installed drops off the
  list.
- **DISK** - the physical drive under `/` busy past a bar, with the machine's
  own IO stall score agreeing. The mount table's source for `/` is walked through
  the kernel's own device table (`lsblk -P -o KNAME,NAME,TYPE,PKNAME`: pairs
  output, the shape mount-monitor's own candidate read uses, because a volume name
  with a space in it stays one quoted value instead of breaking one row into the
  wrong tokens) to the
  drive it sits on — a whole disk, or an md array, which is itself the drive —
  so a partition, an LVM or LUKS mapper or a crypt container all end at one
  drive, `nvme2n1` on the rig, and an md root stops at the array, never a
  member disk. Rows are matched in two namespaces, because `findmnt` says which
  namespace its source came from: a plain `/dev/<name>` is the kernel's own name and
  is answered only by a row's `KNAME`, which is also the name `/proc/diskstats`
  answers to, while a deeper path under `/dev/` — a device-mapper volume's
  `/dev/mapper/<name>`, a named md array's `/dev/md/<name>`, an LVM `<vg>/<lv>`, a
  `/dev/disk/by-uuid/…` link — is a name someone wrote and is answered only by that
  name, lsblk's `NAME`. `NAME` is what whoever formatted a volume chose to call it,
  and the two namespaces are indexed apart so neither borrows the other's answer: a
  volume labelled `nvme2n1p2` reached through `/dev/mapper/` walks to the disk under
  its own volume, a root mounted on the real `/dev/nvme2n1p2` stays on the disk its
  own partition sits on, and a name that matches nothing in its own namespace stays
  unresolved rather than naming a disk the root is not on. The name reported,
  displayed and looked up in `/proc/diskstats` is always a validated `KNAME`; a
  `NAME` match is a bounded way into the table and nothing more.
  `findmnt`'s hex escapes are undone before a source is used, and the decoded
  name keeps its whitespace exactly — a name-namespace source is the key into
  `lsblk`'s `NAME` column, whose quoted pairs values print the same `\xHH`
  escapes and are undone by the same decoder, so a non-ASCII volume name is the
  same string on both sides of the lookup. Only the line terminator comes off the
  `findmnt` line — a line is skipped only when it is blank — so a run of spaces or
  a space at either end belongs to the volume's own name, never collapsed or
  trimmed into a similar volume's: a root on a volume named `vol ` is measured and
  named on the disk under `vol `, not on the disk of that machine's other volume
  named `vol`. A name that holds a control character inside it is left
  exactly as it is and refused outright, because a tab softened into a space
  would land on a volume genuinely named with a space in that place: such a root
  says its device could not be resolved. Control characters that are only
  leading or trailing whitespace survive validation instead and stay part of the
  exact key — they match their own row or nothing, never a lookalike. So
  `/dev/mapper/my\x20disk` is the volume `my disk` and reaches the disk under it,
  and a volume whose own name carries brackets is keyed by that whole name
  (`/dev/mapper/data[1]` is the volume `data[1]`, never the volume `data`, and
  the same volume mounted from a subvolume — `/dev/mapper/data[1][/@]` — is
  still `data[1]`): `findmnt` composes the column as `source[root]` and the
  root always starts with its slash, so the annotation is everything from the
  first `[/` to the end of the source — whatever brackets the subvolume's own
  path carries, balanced or not — and everything before it, brackets included,
  is the volume's name, which can never hold the slash that would confuse the
  two.
  A drive-shaped row with a network or pseudo name — `rbd`, `drbd`, AoE, NBD,
  loop, `zram` or a ram device — is not physical media and gets no drive half at
  all: the row stays the honest unknown row that says the root drive could not be
  resolved. A kernel that exports a remote or mirrored volume as a block device
  does not say so in `TYPE`, and the name is what says it. That drive's
  own busy time (`/proc/diskstats` field 13, `io_ticks`, milliseconds with a
  request in flight) becomes a percent of the wall time between the two moments
  those readings were **taken**, never between two cycle commits: a cycle commits
  when its slowest reader answers, and dividing the tick delta by that gap reads a
  drive busy 2400 ms of an 8 second read window as 100 percent busy, which is a
  false red, or hides a drive that really was pegged. The
  band is the **milder** of the two halves, each judged against its own bars:
  the drive at or over 60 percent busy together with the kernel's IO stall score
  (`some avg60` from `/proc/pressure/io`) at or over 10 lights amber on two
  consecutive polls, the drive at or over 85 with the score at or over 25 lights
  red on one poll. The drive's own bars sit clear of this rig's measured ordinary
  background busy — 33.4 percent over the idle capture's own window — so an
  ordinary window never lends the drive half to a cloud wait. Machine-wide
  pressure with the root drive idle raises nothing at all —
  `/proc/pressure/io` is a machine-wide score that counts every mount, so a
  wedged rclone, sshfs, NFS, CIFS or FUSE mount is a wait on someone else's disk,
  and that is not this signal. A root drive pegged while the stall score stays
  low raises nothing either: a drive busy with nobody waiting on it is workload,
  not a stall. A drive that cannot be resolved, is not in `diskstats`, or cannot
  be measured is an unknown row naming which of those it is, never a guess and
  never a red. The named drive appears in the row, the hover
  (`Drive: root drive nvme2n1, 40.0% busy, io pressure avg60 31.4`), the
  diagnosis and the note. The pressure bars are honest first cuts; the drive's
  own bars are set above the measured background, not guessed. Swap stays the
  predictive gauge tripwire it is; DISK is the
  present-tense stall code, and it is the physical drive's own.

Round 11 adds two families. The first answers the night the machine wedged and
a hard cycle was the only way out: the round-9 codes all die with the bar, so
after a crash the dash showed nothing. **CRASH** reads the system journal for
the wedge signatures across the current boot AND the previous one - soft
lockup, RCU stall, hung task, watchdog BUG, NVRM Xid, oom-kill - and latches
one code per signature with the evidence: the hit count, the culprit or victim
name, and the exact journal lines, visible on the code's hover; the click's
note carries the diagnosis with those lines summarized to a count. Each code is seeded from the signatures' own
kernel text (kernel messages only, so userspace chatter cannot forge one),
scanned as bounded deltas (a journal cursor, plus one bounded grep of the
previous boot per session) so the sample cycle never blocks. The latches live
in their own file beside the settings (`~/.local/state/memory-monitor/crash-codes.json`),
so they survive the restart that follows the crash: opening the dash after a
hard cycle throws the code for what happened. A reboot never clears them; the
journal's read of the shutdown boundary (via `last -x`, wtmp, no root) also
latches a **POWER** code when the previous boot did not end cleanly. The
second family is **RAM** - the round-2 revision: RAM pressure held at or over
your red PSI ceiling for a sustained window (three minutes by default, the
`psiPressureSustainSec` setting tunes it) lights a severe code; falling back
under your amber line for five minutes clears it. Pressure is stall time, not
footprint: a single spike and a cache-resident machine reading PSI 0 can
never light it. A crash latch clears only by acknowledge - right-click the
code's row, which says "cleared, it stays cleared until new evidence
arrives"; nothing is deleted from the journal. Every fault code clears that
way (round 13): the clear, and a click that sends the code's note, record
the code's occurrence in a seen ledger persisted beside the latch, so a bar
restart cannot un-see it. An occurrence is identified by its stable evidence
- the journal epochs and count for a crash signature, the unclean boot for
POWER, the restart event itself for BAR - its boot-relative moment paired
with the boot it happened in, so a clear from one boot never suppresses a
restart in the next (never the age the row prints),
systemd's own restart counter for LAYER, the batch's newest fault epoch for
KERNEL and GPU, the sustained window's start for DISK and RAM - so the same
event never notifies twice, and only genuinely new evidence (a later epoch,
a changed count, a new unclean boot) re-raises a code. A calibration run induces the pressure it measures,
so a run holds the RAM code (and the KERNEL and DISK codes, as before) and
freezes its windows; crash latches pass through, a lockup during a run is
genuine.

A system read that cannot be taken (the journal unreadable, systemd
unreadable, no pressure file) renders the honest unknown row, never a fake
clean zero. The visible rows stay terse - subject, count, culprit name, never
a raw PID - while the code's hover carries its evidence line and the
critical-band dispatch's prompt carries the full detail. An empty column reads "ENGINE CLEAR" under
the unlit head; no severity ever gets an empty section of its own. Clicking a
code queues an inbox note to firstmate: the note is the send that actually
arrives (the old default-agent spawn exited silently on a machine with no
default agent configured, while the toast claimed a send). The note is one
line - the code, its one-line issue, and the dashboard's own pre-computed
diagnosis as JSON (code, severity, cause, top consumers, recommendation - for
a system fault: subject, cause and the detail, with the evidence journal
lines summarized to a count) - and the green toast says what really happens:
"to firstmate" for red codes, "queued to firstmate, processing on next wake"
for the rest. The firstmate home is resolved, never hardcoded: the
`firstmateHome` setting first, then `~/Work/firstmate` when that directory
exists; when neither resolves, the click refuses - the red "not sent. no
firstmate home found." toast, nothing grayed, the code stays lit. A click of
an occurrence that was already sent refuses the same way (round 13's once
guard) - the red "not sent. this code was already sent." toast.
Only a code at the critical band goes through the guard's arm gate first - the
same single-flight, budget-gated check that owns every critical-band agent
launch; its prompt carries the diagnosis too. Armed, the agent starts;
refused, nothing starts and the red "not sent." toast says why: the guard is
off, an agent is already on it, no memory headroom, or another screen owns
the guard. Swap's numbers live in the values
popup (the SWAP row), not on the bar card, and swap, VRAM and disk free-ness
all read one standard format: "80% Free (6.4/8 GiB)".

The bottom of the dash carries the gauge settings row, collapsed until you
open it (and always collapsed when the popup opens or closes: the section
never survives a screen exit expanded): one amber/red slider pair per gauge,
each with its two-sentence paragraph in the row (what the metric is, why we
measure it), and a reset button that writes back the recommended defaults
without closing the popup: the state watcher skips this widget's own write,
so the reset cannot bounce the card shut mid-click. The VRAM sliders move in
50 MiB steps, the swap reserve sliders in **5 GiB** on a machine that has swap,
priced against its own measured swap total (and shown as the percent they really
store when the swap is too small for two ordered 5 GiB handles, or when there is
no swap at all), and the RAM pressure sliders drag across the dial's own 0-35
face. The mouse wheel works on any of them while hovered: a plain scroll nudges
the value by that row's own step — up increments, down decrements — with no
button or modifier. The pairs move the drawn
bands live — the RAM and ROOT DRIVE dials redraw their zones, and the battery
under SWAP RESERVE recolors its bars: each bar takes its color from its own
center percentage against the drawn pair, two red bars at 20, three at 30,
duplicates allowed, no hidden reorder. The VRAM battery re-tints amber or red
as free VRAM crosses its thresholds — and red never crosses amber on the RAM
and root drive pairs: moving one slider through the other pushes it.
There is no warning message; the push is the whole rule. The RAM pressure and
root drive pairs are the plugin's real alert ceilings (the same numbers the
detail window edits), the reserve pair resolves the RAM band's swap signal —
stored as percents of the swap used, so the ceiling you set here is the ceiling
the next machine can carry — and
the coolant thresholds stay a display pair — all stored in
`~/.local/state/memory-monitor/settings.json`, so everything loads back on the
next shell start.

## The detail window

A critical toast's click (or the `openDetail` IPC) opens the whole picture:
per-drive rows grouped by device, the RAM picture with absolute GiB, PSI, swap
and zram, the VRAM picture with its consumers and its unattributed remainder,
your ceilings next to the kernel's, the guard's real state, the alerts DND
silenced, and the baseline log path. Thresholds are set there: a value box per
threshold, changed by clicking the step buttons, by typing, or by arrow keys
(up/right increments, down/left decrements, one percentage point). An
unavailable measurement reads as unavailable — never as 0%.

## The baseline log

Samples are appended to `~/.local/state/memory-monitor/baseline.log`, size-capped
and rotated, with **absolute numbers** — kB, MiB, bytes — not only percentages,
plus the band decisions, hysteresis state, poll interval, arm records, and every
alert event with its delivery verdict (`shown`, `silenced-dnd`, `unknown`). A
percent-only log cannot answer "how fast did it climb". Logging never blocks
monitoring: a failed append is reported and monitoring continues.

Not every sample writes a row, and that is what keeps the log a **window of days**
rather than an hour of trace: a row is due when the resting cadence comes round
(30 s, `Memory.LOG_ROW_MIN_MS`), or at once when the row has something to say —
an alert event, a band change or latch, a whole percent of a watched resource, a
PSI move of a full point, a drive that appeared or went, a ceiling the user
moved, the guard state. Round 8's 2-second watch lane is where the climb is
*caught*; the kilobyte-and-hundredth wobble between two of its samples is not a
fact about the machine, and a row each 2 seconds would erase the resting
distribution the ceilings question and the recommendation read.

## Adaptive polling

**Round 8's watch lane comes first: any monitored resource at amber or worse, or
a Quattro Dash window open, polls everything every 2 seconds.** A resource
already at red or critical is amber-or-worse, so it is watched too. The lax
nominal intervals — drives 60 s, RAM 30 s, VRAM 60 s — are what normal passive
cruising gets: everything green and nothing open. The older escalator (red or
critical at 10-20 s, 5 s while PSI memory is stalling) still decides the ladder a
watch only caps, so a `pollMs` override or a vanished mount still behaves, and a
resource that is gone never holds the loop at 2 s. Opening or closing a surface
re-arms the timers at once instead of waiting for the next sample. Quattro Dash
runs no `udevadm monitor` of its own — Mount Monitor's is
this machine's event-driven block watcher. Faster sampling does not make the log
faster: `Memory.logDue` decides which of those samples earns a row (§The baseline
log), so a watched stretch at 2 seconds still leaves the log's window the length
it was.

The five round-9 system reads (the bar probe, the kernel fault delta, the GPU
wedge grep, the unit show, the IO pressure file) ride this same sample cycle —
no second timer system, no poll cadence of their own. They are cheap reads:
process liveness, unit properties, a journaled delta and a pressure file. Their
decision state is session-only — the kernel log cursor, the layer climb memory
and the disk amber run — and a shell restart re-baselines all of it. The three
root-drive reads of round 14 (`cat /proc/diskstats` every cycle, and
`findmnt -n -o SOURCE /` plus `lsblk -P -o KNAME,NAME,TYPE,PKNAME` once per
session, retried only when one of them fails) ride this same cycle too, and the
root source read asks the mount table for its source column and nothing else —
never a size, never a `statfs` — so a wedged mount cannot stall it. Round
11's three crash readers (the boot-0 wedge grep every cycle; the previous-boot
grep and the wtmp boundary read once per session) ride this same cycle, and
the sustained-pressure code reads the same PSI sample — but the crash latch
and the once-per-occurrence seen ledger are the two decision states a restart
does not re-baseline: they persist in `crash-codes.json`. The drive reading
never asks a cloud or network mount for its size either: FUSE and network
filesystem types are excluded inside `findmnt`'s own type filter — widened
each cycle by a mount-table type read that asks no filesystem anything and
rides this same sample cycle — so a wedged cloud mount can never stall the
gauge. No drive row is lost to it: a cloud mount has no device behind it and
never drew one.

## Stress calibration (round 10)

The settings section has a button under RESET TO DEFAULTS: **RUN STRESS
CALIBRATION** — the twin function. Reset says use the fleet's numbers; this
says measure this machine. It exists so a new install gets honest bands in
minutes, and a hardware change gets a re-tune, without anyone guessing.

What a run does: about three minutes of graded MEMORY-ONLY pressure (eight
steps of roughly twenty seconds, each step holding its allocation — the ladder
climbs until the machine holds everything but a small reserve, about 1.5 GiB,
of its free memory, so the run ends where reclaim and swap actually engage on
any machine with headroom; a step larger than the stressor's own per-grade
bound splits into sub-grades rather than shrinking the climb) while the dash
records this machine's own stall curve grade by
category: memory PSI, swap used and its rate, dirty pages. No files are
written anywhere; the stressor (`calibrate.py`, shipped beside the widget)
allocates and touches anonymous memory and nothing else.

The rails, none optional: the stressor runs as a transient systemd **user
unit** (`quattrodash-calib`) whose `MemoryMax` is the kernel wall above the
ladder and clamped below physical RAM, whose `MemorySwapMax` bounds the
reserve exposure at half the reserve, whose `RuntimeMaxSec` kills it at the
cap even if the shell dies, and whose `TimeoutStopSec` makes CANCEL land in
seconds. The stressor never runs unbounded: if `systemd-run` or `python3` is
missing, calibration refuses. Under 1 GiB of MemAvailable it refuses too —
close something and try again.

The run auto-aborts on sustained memory PSI: three consecutive `some avg10`
readings at or over 40 (the wall class), or two consecutive `some avg60`
readings at or over 25 (the sustained bar). The two stops speak their own
sentences — the class hit says the class was hit, the sustained bar says
pressure held at its bar — and the proposal's wall scan recognizes both
signs, so a stop always has a wall to propose. The avg60 bar arms only once
the run itself is 60 seconds old — avg60 is the kernel's own 60 s window, so
a younger run's readings still carry the minute before the run, and pre-run
PSI carryover never stops a fresh run. One- and two-sample transients are
fault-in reclaim, not a wall — they land in the record's MAX column and
never abort. The swap rate never aborts either: on zram-backed swap a
high rate is compression throughput, not danger (the rig probe measured
16 GB/min of swap-in at PSI 1.4), so the rate is recorded curve data
that still feeds the proposal's wall detection. A wall abort stops the
ladder early and still proposes — the partial curve is real data. The
watchdog cap, a surprise exit and a cancel dismiss instead: they say
nothing about where this machine's wall is.

While a run is live — and through the settle window after it — the dash holds
the alert lanes a deliberate stress could trip: the KERNEL and DISK codes stay
quiet (a calibration causes those two; it can cause none of BAR, GPU and
LAYER, so a genuine fault there still shows), RAM/swap band toasts are held
until quiet releases, the critical guard does not arm, and baseline log rows
written inside the window carry a `calib` mark so the round-8 evidence reads
can exclude the excursion. The gauges keep showing the honest live bands
throughout; nothing is hidden, only the paging is held.

The proposal screen shows the measured curve beside the proposed numbers: RAM
amber/red as fractions (0.35 / 0.65) of the anchored wall — the greater of
the wall grade's sustained average and the 40 PSI wall class, so a
spike-found, swap-rate or sustained-bar wall cannot talk the pair below the
class — the swap
reserve pair scaled between the knee and the wall in percent used, and — when
the machine shrugged off the whole ladder — the fleet defaults as the honest
floor. APPLY and KEEP DEFAULTS are equal citizens; APPLY writes through the
same paths a slider drag uses, so ordering rules and a user-set critical
ceiling are enforced unchanged (a critical that blocks the proposed red blocks
the apply and says so). Root drive and VRAM are never proposed — a memory-only
run measures pressure and the reserve. Only the writer instance starts a run;
a fixed unit name means one calibration per machine, enforced by systemd.

## Install

```bash
memory-monitor/install.sh
```

The `memory-monitor/` directory in this checkout is **source layout only**: the
shell's plugin registry scans exactly one level
(`~/.config/omarchy/plugins/*/manifest.json`), so the installer copies the
plugin — plus `ringkit.js`, the module its widget imports — into its own
top-level plugin directory, `~/.config/omarchy/plugins/io.github.jasonlnheath.memory-monitor/`.

Then add it to the right section of `~/.config/omarchy/shell.json` yourself —
the installer does not touch that file:

```json
{ "id": "io.github.jasonlnheath.memory-monitor" }
```

Then `omarchy restart shell`. Plugin QML does not hot-reload.

Deleting `~/.local/state/memory-monitor/` re-runs first run on the next shell
start; restart the shell first, because a live widget keeps its state in memory
and writes it back.

## Settings

On the widget's entry in `shell.json`:

| Setting | Default | What it does |
|---|---|---|
| `mounts` | Mount Monitor's `mounts` list | The HD watch list, used only when no Mount Monitor widget is present. An empty list means no drive rows, not garbage. |
| `agentCommand` | `["omarchy", "agent", "prompt"]` | The agent an amber or red click opens. |
| `agentInline` | `false` | `true` passes `--inline` to `omarchy agent prompt`, skipping the terminal the agent normally opens. |
| `firstmateHome` | unset | Where the dash's engine-code click delivers its firstmate inbox note. Unset falls back to `~/Work/firstmate` when that directory exists; when neither resolves, the click refuses ("not sent. no firstmate home found.") and the code stays lit. |
| `pollMs` | per resource (60000 HD / 30000 RAM / 60000 VRAM) | One override for all three resources. A positive value pins the interval and replaces the escalator — a resource at red or critical, and round 8's 2-second watch lane, poll at it too. |
| `onboarding` | `true` | `false` skips the ceiling question and the guard ask. |
| `vramFloorMib` | `500` | The QuattroDash coolant light's floor, in MiB. Red sits below it; the amber approach zone is 1000 MiB above the floor (amber at 1500 MiB free when unset). A display floor only; it sets no alert ceiling. The light follows it until the dash's gauge settings row sets the coolant thresholds. |
| `psiPressureSustainSec` | `180` | How long RAM PSI (`some avg10`) must hold at or over your red ceiling before the sustained-pressure engine code latches, in seconds. Unset or non-positive uses the three-minute default; the clear window (five minutes back under amber) is fixed, not a setting. |
| `testPct` | unset | The manual hook: force every badge to one percentage, alerts included. |

Thresholds and the guard answer are not `shell.json` settings — they live in
`~/.local/state/memory-monitor/settings.json`, written by onboarding, the
detail window, and the dash's gauge settings row.

## Tests

```bash
bash memory-monitor/tests/run.sh
```

Node tests over `memory.js`, `quattro.js` and `ringkit.js` with fixtures for
every parser, character-pinned toast copy per kind, the QuattroDash bands and
code copy (round 9's system codes included: the real 2026-11-10 NVRM wedge
lines as a fixture, synthetic IO pressure files, and fake process and unit
state for BAR and LAYER), the RingKit ↔ `mounts.js bandFor` conformance check,
the
hostile-label regression, the cloud-mounts regression, the multi-instance
one-alert/one-log-row/one-arm
check, the install-layout check, an `install.sh` syntax check, a `SKILL.md`
check, and `qmllint` on the QML. `tests/disk-drive.test.mjs` is round 14's
contract: the rig's own `findmnt`, `lsblk` and `/proc/diskstats` captures (an
idle pair 3003 ms wide and a busy pair bracketing an `O_DIRECT` read of a real
324 MB file, which is what proves which field of the row is the drive's own busy
time - the read moved that field by 77 ms and the queue-depth-scaled field
beside it by 85 ms while every other disk in the capture stood still), the device
table read in pairs output — the only shape the widget's argv asks for, an answer
in any other shape reading as no table at all — the parent walk from a partition, an LVM or LUKS mapper and an md array to one
drive — the array itself for md, never a member disk — and the refusals
(loop-backed root images, `zram0`, NBD, `rbd`, `drbd`, AoE, optical drives,
ram devices, a `/dev/fuse` mount, a tmpfs or remote root, a name a hostile
subvolume tried to write, a volume whose human `NAME` is another row's kernel
`KNAME`, and the two namespaces kept apart — `/dev/mapper/nvme2n1p2` over one
disk answered by its volume row while `/dev/nvme2n1p2` on another stays on its
own disk, a named md array reached through `/dev/md/<name>` answered by the
array and never a member), a mapper volume whose spaced name is read in
`findmnt`'s `\xHH`-escaped form (`/dev/mapper/my\x20disk`, raw mode's shape and
the decoder's other accepted input — default mode, the argv this read runs,
prints the space raw — resolved and measured as the disk behind it), a
non-ASCII volume name arriving as `\xHH`-escaped bytes from pairs output and
`findmnt`'s raw mode (default mode prints it raw) and resolving through them to
its own disk, a
volume whose name holds a run of two spaces resolving to its own disk and never
the similar single-spaced volume's, in either row order, and a volume name
holding a tab or a NUL refused outright rather than aliased onto that
space-named twin (degraded to `device-unresolved`, in either row order), a
volume whose name ENDS in a space resolving to its own disk and not to that
machine's space-less twin on another disk, in either row order, a volume whose
own name carries brackets keyed by that whole name and never by the prefix in
front of them (which is a different volume's name — alone and with findmnt's
trailing `[/@]` annotation on top, in either row order, the annotation being
everything from the first `[/` to the end, so the rig's own annotated source
still keys the partition, and one whose subvolume name holds unbalanced
brackets still keys the partition and resolves the drive, and a bracketed
name that matches no row degrades to `device-unresolved`), and the busy
window measured between the two diskstats READS rather than between two cycle
commits (a slow cycle followed by a prompt one reads 30 percent and not 100, a
prompt cycle followed by a slow commit does not hide a drive pegged at 90, and a
delta bigger than its read window stays the unusable caution row it was), the
both-halves corroboration matrix (pressure alone
raises nothing, a pegged drive alone raises nothing, the milder half sets the
band), what an unknown half degrades to, and the hover, diagnosis and note copy
that names the drive. `tests/round8.test.mjs` pins the captain's
third-test-drive rulings (the 2-second watch lane, 15/28 PSI, the 70%/86% swap
ceilings shown in gigabytes on a 5 GB step, the `Now: XX% Free (x/y GiB)` hover,
the 0-35 pressure face with true tick numbers, and the square-canvas toast
emblem the notification daemon cannot crop) and guards that the QML asks for
every one of those decisions instead of carrying its own copy of them;
`tests/qml-ids.test.mjs` drives the declared poll timers on a virtual clock.
`tests/calibration.test.mjs` pins round 10's stress calibration (the bounded
grade plan, the wall-abort and quiet-window decisions, the proposal math, the
copy) and executes the runner-to-helper seam for real: the unit argv's own
`--plan` payload runs in `calibrate.py` and a cancelled run dies in seconds,
and systemd itself accepts every property that argv builds (the live checks
skip where `python3` or `systemd-run` is absent). `tests/vram-grid.test.mjs`
pins the VRAM hover grid (the top-three/Other/Total rows, the shortened
process names, the no-list fallback to the plain free-percent tip) and guards
that the popover stays hover-only. `tests/crash.test.mjs` pins round 11: the
crash argvs, the journal signature classifier and its precedence, the wtmp
unclean-boundary rule, the latch round trip across a simulated restart, the
acknowledge rule, and the sustained-pressure latch/clear matrix, against the
rig's own wedge lines and wtmp shapes. `tests/codes-once.test.mjs` pins
round 13: the once-per-occurrence ledger - the occurrence identity rule per
family, the send-and-clear once guard, the C2192 right-click repro, the
survival of a clear across a simulated restart, and the new-evidence
re-raise rule. `tests/cloud-mounts.test.mjs` pins the gauge's cloud filter:
the negated type list, the local and pseudo types that may never be excluded,
the cloud types this machine's own mount-table read adds, the trust boundary
around a type name, and - live, where `findmnt` is present - that every local
row and the root drive reading are identical to the unfiltered read, exact
sizes included. There is no CI in
this repository: `bash tests/run.sh` and `bash memory-monitor/tests/run.sh` are
the gates.

### Verifying a change on the rig

Plugin QML does not hot-reload, and a bar change is only proven once the bar is
actually drawn. The loop:

```bash
memory-monitor/install.sh
# add { "id": "io.github.jasonlnheath.memory-monitor" } to the bar section of
# ~/.config/omarchy/shell.json, then:
omarchy restart shell
grim /tmp/mm-bar.png                      # the bar, unmodified
magick compare -metric AE /tmp/mm-bar.png memory-monitor/bar-screenshot.png null:   # 0 pixels
```

`compare -metric AE` reports the count of pixels that differ: an unrelated change
must report `0`. `memory-monitor/bar-screenshot.png` is the saved render the next
change is diffed against. No baseline ships with the repo: the first verified
change saves its render — `cp /tmp/mm-bar.png memory-monitor/bar-screenshot.png`
— and every later change is diffed against that baseline, updating it when
verified. Force a band without waiting for a real emergency with
`"testPct": 91` on the widget's `shell.json` entry. Remove `testPct` and restart
the shell again before the render counts as verified.
