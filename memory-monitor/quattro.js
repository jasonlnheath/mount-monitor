// quattro.js — the QuattroDash decision kernel: the approved instrument-
// cluster popup for Memory Monitor (board verdict "ship it", design rounds 1-7
// at data/mm-dashboard-standard-design/ in the firstmate home).
//
// This file owns every decision the dashboard makes, for the same reason the
// plugin's other decisions live in memory.js: they are testable without a
// running shell, and the panel (QuattroDash.qml) stays a pure renderer. The
// locked design defaults live here as named constants: the LED bands
// (green >= 25 / yellow 10-25 / red < 10), the PSI zones (amber 60-80, red at
// 80 and above), the fuel red zone (below 10 percent free), the 240-degree
// dial, the instrument names (RAM PRESSURE / SWAP RESERVE / ROOT DRIVE /
// VRAM - round 3 renamed the lane from VRAM COOLANT), the two-column popup
// content, the code taxonomy, and the
// dispatch toast copy.
//
// The language rule is round 4's, and it is law: NO em dashes, NO en dashes,
// NO semicolons in any string this module can produce. The copy register is
// terse and casual, five words ideal. tests/quattro.test.mjs scans every
// output this module can produce for banned characters.
//
// The codes area renders what the monitor actually sees: each watched DRIVE
// sitting over its amber or red ceiling becomes a code row, the way a real
// check-engine light shows active faults and clears when they clear. A code is
// C (component) plus four stable digits, so the same condition wears the same
// code while it is present. Round 2 doctrine (the captain's 2026-11-07
// live-look ruling): System RAM and VRAM high are NEVER engine codes. RAM
// monitoring is PRESSURE + SWAP RESERVE, never amount used, so RAM high is the
// PSI gauge and the battery and nothing else; VRAM high lights the coolant
// light only. Both Fix lines are the locked design copies: moderate codes say
// the click sends the pattern to the agent, severe codes say the agent has the
// pattern and is processing now. The click also carries the dash's own
// pre-computed diagnosis (diagnosisJson) as a fenced JSON block in the agent
// prompt, so Hermes explains from the dashboard's numbers instead of
// re-diagnosing from scratch.
// Round 11 revision (the captain's ruling after the 2026-11-20 wedge): RAM
// AMOUNT high is still never a code, but RAM PRESSURE held over the red
// ceiling is (psiPressureSysCode, the sys|ram subject), and crash evidence
// from the journal is (crashSysUpdate, the sys|crash:<sig> family). Pressure
// is stall time, not footprint: a spike and a cache-resident machine stay
// gauge-only.
//
// Round 2 also replaced the VRAM COOLANT tank card with the STANDARD ISO
// coolant warning light: the thermometer-in-liquid artwork this file already
// owns (SYMBOLS.temp), centered below the battery, tinted by coolantBand's
// own thresholds (amber / red only: round 3's ruling put no green anywhere on
// the VRAM instrument - clear is the unlit glyph). The tank painter's
// coolantFill and COOLANT geometry left with the card; the band and the tip
// stayed.
//
// The ISO 2575 / ISO 7000 telltale artwork in SYMBOLS is extracted verbatim
// from the approved mockup (Public domain / CC0 on Wikimedia Commons, licenses
// recorded in the design report). Rects and circles are pre-converted to path
// data so the QML side renders one PathSvg per item with no geometry code of
// its own.
//
// Loaded by QML (`import "quattro.js" as Quattro`) and by the node tests
// through node:vm. Plain top-level `function` declarations only: no `export`,
// no `import`, no pragma line, or one of the two consumers breaks.
// The trust primitives (asNumber, sanitizeText, fnv1a) are this repo's copies
// of the ringkit.js primitives, kept by hand because a QML JavaScript module
// cannot import another one.

// --- instrument names (round 5: brief names below each instrument; the VRAM
// --- COOLANT lane joined them at the captain's live-look ruling) ------------

// Round 3 iteration 2 (captain's board ruling): the lane is called VRAM, not
// VRAM HEADROOM, and it shows the ENTIRE amount of VRAM - the whole tank from
// E (nothing free) to F (all of it free) - not a headroom remainder.
var INSTRUMENTS = { psi: "RAM PRESSURE", batt: "SWAP RESERVE", fuel: "ROOT DRIVE", coolant: "VRAM", swap: "SWAP" };

// The settings row names each gauge by its instrument name; the pair keys are
// the gauge keys, so this is the one bridge between the two vocabularies.
// Round 7 item 4: the lane is VRAM everywhere - dash, settings row, tooltip.
var GAUGE_TITLES = {
  psi: INSTRUMENTS.psi,
  hd: INSTRUMENTS.fuel,
  batt: INSTRUMENTS.batt,
  vram: "VRAM",
};

function gaugeTitle(key) {
  return GAUGE_TITLES[key] || "";
}

// --- palette (the approved mockup's colors, by role) -------------------------

var PAL = {
  amber: "#e3b341",
  amberDeep: "#d29922",
  green: "#3fb950",
  red: "#e5484d",
  redHi: "#ff6b6f",
  redHot: "#ff3b30",
  needle: "#ff6b6f",
  hub: "#e5484d",
  face: "#101418",
  faceRing: "#1c2128",
  line: "#30363d",
  ledOff: "#232a33",
  mut: "#8b949e",
  faceSym: "#59646f",
  tickMinor: "#59646f",
  tickMajor: "#e6edf3",
  hubDot: "#0d1117",
  tooltipBg: "#0a0e13",
  hoverBg: "#181e26",
};

// --- thresholds and shapes (round 7 defaults, locked) ------------------------

var LED_COUNT = 10;
var LED_GREEN_AT = 25;
var LED_YELLOW_AT = 10;
// The RAM PRESSURE dial's face (round 8 ruling 5, the captain's 2026-11-12
// re-measurement): the face runs 0 to 35 PSI and every numeral on it is a real
// PSI number off that face. The old face was the kernel's whole 0-100 scale, so
// the useful part of the band - 8 to 15 playable, 28 the observed wall - lived
// in the bottom quarter of the dial and 28 sat down by 25. Nothing rescales
// behind the drawing here: a threshold of 28 lands at 28/35 of the sweep.
// The kernel's own scale is still 0-100, and a ceiling set above the face stays
// the number it is in the settings row and in the alert, with its zone pinned to
// the top of the face instead of smuggled back onto a hidden 100.
var PSI_SCALE_MAX = 35;
var PSI_TICK_EVERY = 1;
var PSI_LABEL_EVERY = 5;

// The drawn zones' fallback pair. The dash always draws the live pair; these
// are the no-pair answer, and they mirror GAUGE_DEFAULTS.psi (round 8 ruling 2:
// amber 15 PSI, red 28 PSI), pinned against it in tests/round8.test.mjs.
var PSI_AMBER_AT = 15;
var PSI_RED_AT = 28;
var FUEL_RED_BELOW = 10;
// The coolant light's approach zone, a fixed MiB margin above the floor: amber
// when free VRAM falls under the floor plus this much. The captain's
// 2026-11-06 defaults steer set the light's lines at amber=1500 MiB free,
// red=500 MiB free, so the margin is 1000 over the 500 default floor.
var VRAM_AMBER_MARGIN_MIB = 1000;

// The face's numerals, read off PSI_SCALE_MAX: 0 5 10 15 20 25 30 35, the top
// numeral red like the red end of the zone arc it sits at. psiScaleLabels owns
// the scale so the numerals, the ticks and the zones can never drift onto
// different scales of their own.
function psiScaleLabels() {
  const out = [];
  for (let i = 0; i <= PSI_SCALE_MAX; i += PSI_LABEL_EVERY) {
    out.push({ f: i / PSI_SCALE_MAX, t: String(i), color: i === PSI_SCALE_MAX ? "redHi" : undefined });
  }
  return out;
}

var psiLabels = psiScaleLabels();
var fuelLabels = [
  { f: 0, t: "E", color: "redHi" },
  { f: 0.25, t: "¼" },
  { f: 0.5, t: "½" },
  { f: 0.75, t: "¾" },
  { f: 1, t: "F", color: "green" },
];

// --- gauge threshold settings (the captain's 2026-11-07 round-1 ruling) -----
//
// Each gauge carries an amber/red pair the captain drags in the settings row
// at the bottom of the dash, and the pair moves the drawn bands live. The law
// the sliders enforce is mechanical: on the gauges where the bad end is high
// (RAM pressure, root drive) red can never sit below amber, and on the VRAM
// coolant lines (MiB free) amber can never sit below red. Moving one slider
// through the other pushes the other, and no warning text exists. The battery
// pair is round 7's exception: the captain's own drawing, duplicates allowed,
// no reorder and no push - the dragged side moves, the other keeps its count.
//
// Defaults are the captain-approved recommended values: RAM pressure 15/28 PSI
// and root drive 80/90 percent (both are the plugin's own alert ceilings), swap
// reserve 30/14 percent free - which is 70 and 86 percent of the swap USED,
// the portable pair round 8 ruling 3 ships - and VRAM coolant 1500/500 MiB
// free. psi and hd pairs are memory.js's threshold store itself; the batt pair
// resolves the RAM band's swap-reserve signal (round 7) and is shown in GiB on
// a machine that has swap (ruling 4); the vram pair is a display decision
// stored beside them.
//
// The gauge slider ranges (psi 1-99, drive 1-99, coolant 1-8192 MiB free, and
// the swap pair's GiB view) are what a drag can reach; the stored pair keeps
// its range either way, so a value the captain typed by hand is never pulled
// onto a slider.

var GAUGE_KEYS = ["psi", "hd", "batt", "vram"];

var GAUGE_DEFAULTS = {
  psi: { amber: 15, red: 28 },
  hd: { amber: 80, red: 90 },
  batt: { amber: 30, red: 14 },
  vram: { amber: 1500, red: 500 },
};

// Slider ranges. The percent gauges drag 1-99; the coolant lines drag 1-8192
// MiB free, wide enough for the low half of any card this rig will see.
var GAUGE_PCT_MIN = 1;
var GAUGE_PCT_MAX = 99;
var GAUGE_MIB_MAX = 8192;

// True when the red number sits above the amber number (more used is worse).
// The reserve and coolant marks run the other way: their red sits below amber.
function gaugeRedAbove(key) {
  return key === "psi" || key === "hd";
}

function gaugeRange(key) {
  return key === "vram"
    ? { min: GAUGE_PCT_MIN, max: GAUGE_MIB_MAX }
    : { min: GAUGE_PCT_MIN, max: GAUGE_PCT_MAX };
}

function gaugeClamp(key, value) {
  const n = asNumber(value);
  if (n === null) return null;
  const range = gaugeRange(key);
  return Math.max(range.min, Math.min(range.max, Math.round(n)));
}

// The stored pair, sanitized. Absent or junk fields take the defaults, except
// a coolant red the captain moved on his own: its amber then rides the same
// fixed margin above it the card has always drawn, so a shell vramFloorMib of
// 3400 still lands amber at 4400. A pair that arrives ordered the wrong way
// round is brought back by the same push rule the sliders use, because a
// stored pair and a dragged pair obey one law.
function gaugePair(key, raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const defaults = GAUGE_DEFAULTS[key] || GAUGE_DEFAULTS.psi;
  const range = gaugeRange(key);
  let red = gaugeClamp(key, source.red);
  if (red === null) red = defaults.red;
  let amber = gaugeClamp(key, source.amber);
  if (amber === null) {
    amber = key === "vram" && red !== defaults.red
      ? red + VRAM_AMBER_MARGIN_MIB
      : defaults.amber;
  }
  amber = Math.max(range.min, Math.min(range.max, amber));
  // Round 7 item 1: the battery pair is the captain's own drawing, not an
  // alert ladder - two colors may start on the same bar and red may sit above
  // amber to color MORE bars red. No reorder, no push.
  if (key === "batt") return { amber: amber, red: red };
  if (gaugeRedAbove(key)) return { amber: amber, red: Math.max(red, amber) };
  return { amber: Math.max(amber, red), red: red };
}

// One slider moved: `which` is "amber" or "red", `value` the dragged number.
// Moving one slider through the other pushes the other, so the drawn bands
// never cross and no warning is ever needed. The RAM and root pairs are real
// alert ceilings, whose store demands strictly amber < red, so on those gauges
// the push keeps one percentage point of gap and drags the pushed slider off
// the boundary rather than onto it. Returns the new pair.
function adjustGaugePair(key, which, value, current) {
  const moved = gaugeClamp(key, value);
  if (moved === null) return gaugePair(key, current);
  const now = gaugePair(key, current);
  const range = gaugeRange(key);
  if (gaugeRedAbove(key)) {
    if (which === "red") {
      let amber = Math.max(range.min, Math.min(now.amber, moved - 1));
      let red = moved;
      if (amber >= red) red = amber + 1;
      return { amber: amber, red: red };
    }
    let amber = moved;
    let red = Math.min(range.max, Math.max(now.red, moved + 1));
    if (red <= amber) amber = red - 1;
    return { amber: amber, red: red };
  }
  if (key === "batt") {
    // The dragged side moves, the other side keeps its count.
    return which === "amber" ? { amber: moved, red: now.red } : { amber: now.amber, red: moved };
  }
  if (which === "amber") return { amber: moved, red: Math.min(now.red, moved) };
  return { amber: Math.max(now.amber, moved), red: moved };
}

// The color of one battery bar segment at a center percentage (round 7 item
// 1: the battery threshold display is a row of colored bars, not a dial with
// tick lines). Green at the amber line or above, amber between the lines,
// red below the red line. A crossed pair extends red upward, and a duplicated
// pair draws one run: the color jump happens exactly where the captain drew
// it, with no hidden reorder. The crossed-pair law itself is ledBandWith's,
// the one owner - this is the segment word for its band word.

// Live dial zones from a pair. The drive gauge needle reads percent FREE, so
// its used-percent thresholds flip ends when they land on the dial; at the
// defaults the red zone is the locked one and the amber band extends it.
// How wide the dial's face is for this gauge: the PSI meter's face is its own
// 0-35 scale, everything else is a percent of its resource. It is the one
// number the numerals, the ticks, the zone arcs and the needle all divide by,
// which is what makes a hidden 0-100 rescaling impossible.
function dialScaleFor(key) {
  return key === "psi" ? PSI_SCALE_MAX : 100;
}

function zoneArcsFor(key, amber, red) {
  const p = gaugePair(key, { amber: amber, red: red });
  const scale = dialScaleFor(key);
  const a = Math.max(0, Math.min(1, p.amber / scale));
  const r = Math.max(0, Math.min(1, p.red / scale));
  if (gaugeRedAbove(key)) {
    return [
      { from: a, to: r, kind: "amber" },
      { from: r, to: 1, kind: "red" },
    ];
  }
  return [
    { from: 0, to: r, kind: "red" },
    { from: r, to: a, kind: "amber" },
  ];
}

function psiZoneArcsFor(amber, red) {
  return zoneArcsFor("psi", amber, red);
}

function fuelZoneArcsFor(amberUsed, redUsed) {
  const p = gaugePair("hd", { amber: amberUsed, red: redUsed });
  const aFree = Math.max(0, Math.min(1, (100 - p.amber) / 100));
  const rFree = Math.max(0, Math.min(1, (100 - p.red) / 100));
  const lo = Math.min(aFree, rFree);
  const hi = Math.max(aFree, rFree);
  return [
    { from: 0, to: lo, kind: "red" },
    { from: lo, to: hi, kind: "amber" },
  ];
}

var psiZoneArcs = psiZoneArcsFor(PSI_AMBER_AT, PSI_RED_AT);
var fuelZoneArcs = [{ from: 0, to: FUEL_RED_BELOW / 100, kind: "red" }];

function battSegmentZone(center, pair) {
  const p = gaugePair("batt", pair);
  const band = ledBandWith(center, p.amber, p.red);
  return band === "yellow" ? "amber" : band;
}

// The battery band from the pair: green at the amber line or above, yellow
// between the lines, red below the red line - red first, so a crossed pair
// colors the same bars the segment coloring does. ledBand is the
// locked-constants form the tests pin; the dash and the tips call this with
// the drawn pair.
function ledBandWith(pct, amber, red) {
  const p = gaugePair("batt", { amber: amber, red: red });
  const v = asNumber(pct);
  if (v === null) return "red";
  if (v >= Math.max(p.amber, p.red)) return "green";
  if (v >= p.red && p.red <= p.amber) return "yellow";
  return "red";
}

// The pair behind the coolant band and its hover decode. It arrives from the
// monitor's gaugePairFor already sanitized, so it keeps gaugePair's junk
// fallback and amber-over-red ordering but never the slider-range clamp: a
// vramFloorMib above GAUGE_MIB_MAX hands over the raw floor chain, whose
// lines legitimately sit past the slider scale.
function coolantPairUnclamped(redMib, amberMib) {
  const defaults = GAUGE_DEFAULTS.vram;
  let red = asNumber(redMib);
  if (red === null) red = defaults.red;
  let amber = asNumber(amberMib);
  if (amber === null)
    amber = red !== defaults.red ? red + VRAM_AMBER_MARGIN_MIB : defaults.amber;
  return { amber: Math.max(amber, red), red: red };
}

// The coolant band from the settings pair instead of the fixed margin. A junk
// or missing amber line falls back to the fixed margin above the red one, the
// same shape the locked coolantBand draws. No reading is null, the dash's rule
// that an unavailable reading never draws as healthy.
function coolantBandWith(freeMib, totalMib, redMib, amberMib) {
  const free = asNumber(freeMib);
  const total = asNumber(totalMib);
  if (free === null || total === null || total <= 0) return null;
  const p = coolantPairUnclamped(redMib, amberMib);
  if (free < p.red) return 2;
  if (free < p.amber) return 1;
  return 0;
}

// --- round 3 iteration 2: the gas-tank scale on the VRAM bar -----------------
//
// The captain copied the gas tank method onto the VRAM gauge: F is full, E is
// empty, with 3/4, 1/2 and 1/4 tick marks, all on a horizontal scale along
// the bottom of the bar. The marks wear the gas gauge's own colors (same
// ruling, third board pass): F green, E red, the rest gray. E hugs the left
// end (almost nothing free), F the right (the entire VRAM free) - the same
// ends the needle already travels between, so gauge and scale cannot
// disagree.
var vramScaleMarks = [
  { f: 0, t: "E", color: "redHi" },
  { f: 0.25, t: "¼" },
  { f: 0.5, t: "½" },
  { f: 0.75, t: "¾" },
  { f: 1, t: "F", color: "green" },
];

function vramScaleTicks() {
  const out = [];
  for (let i = 0; i < vramScaleMarks.length; i += 1) out.push(vramScaleMarks[i].f);
  return out;
}

// --- round 4 (captain's marks 1-4, 6): the cluster law lives here -----------
//
// Round 3 tiled the three instrument lanes edge to edge (148 + 6 + 111 + 6 +
// 148 = the whole 419-unit inner width), so the round gauges sat against the
// frame and the squares could not close on them. The cluster now has its OWN
// measured width and its own lane gap, and the frame's leftover becomes
// symmetric margin.
//
// The measured trade the board has to show: a dial's ring diameter IS
// 2 * DIAL.faceR * (dialItemWidth / DIAL.viewW) = 0.8308 * its lane, so the
// visual gap between a gauge's ink and the middle column is the lane's own
// slack (0.0846 * lane) plus the row spacing - and shrinking the MIDDLE lane
// moves the squares' edges inward, AWAY from the gauges. Closing the gauges on
// each other therefore comes out of either the lane (the ring shrinks) or the
// gap (the slack is all that is left). Both variants are rendered: A at
// 148u/2u.
var DIAL_LANE_U = 148;
var MID_LANE_U = 111;      // unchanged from round 3: the squares keep their size
var CLUSTER_GAP_U = 2;
var INNER_U = 419;

function dialLaneWidthU() { return DIAL_LANE_U; }
function midLaneWidthU() { return MID_LANE_U; }
function clusterGapU() { return CLUSTER_GAP_U; }
function clusterWidthU() { return 2 * DIAL_LANE_U + MID_LANE_U + 2 * CLUSTER_GAP_U; }
function frameMarginU() { return (INNER_U - clusterWidthU()) / 2; }

// The dial Item's height tracks its lane at the viewbox's own aspect ratio, so
// the ring sits in the lane the way it did at 148u (under 1px of slack) and the
// gauge-to-own-label gap does not move.
function dialItemHeightU(laneW) {
  const w = asNumber(laneW);
  if (w === null || w <= 0) return null;
  return (DIAL.viewH / DIAL.viewW) * w;
}

// MARK 6 ("I want the font to be legible. Sharp."): the gauge faces' own words.
// The dial drew them at 15 viewbox units, which at this card's scale rasterizes
// as 8px of resampled type at fractional pen positions - and the gas-tank scale
// matched it (round 3's ruling: the scale follows the dial). The number now
// lives here, one rule for both, in DEVICE pixels with a floor: a graduation
// that cannot reach 11px is bumped to 11px instead of dissolving into the dark
// face. The faces' plain numerals wear the dial's own graduation color, the
// token the VRAM scale's tick marks already wear (iteration 4's ruling).
// Round 5: the captain pinned the face at 13px - "go with this with 13 pt
// font" - so the floor is 13 and the viewbox-derived term stays under it at
// shipped card widths; the floor is what the faces actually draw.
var FACE_FONT_U = 19;
var FACE_FONT_PX_MIN = 13;
// Round 5: the captain pinned the faces' look to round 3's graduation grey -
// "go with this with 13 pt font" on the control face crop - so the plain
// numerals wear mut again, not bright tickMajor.
var faceLabelColor = "mut";

function gaugeFaceFontPx(dialItemW) {
  const s = (asNumber(dialItemW) || 0) / DIAL.viewW;
  if (!(s > 0)) return FACE_FONT_PX_MIN;
  return Math.max(FACE_FONT_PX_MIN, Math.round(FACE_FONT_U * s));
}

// --- round 3 iteration 3: the scale draws at the fuel dial's scale -----------
//
// The captain's ruling: the scale's letters and tick marks shrink to EXACTLY
// the same scale the ROOT DRIVE fuel dial draws its own E, F, 1/4, 1/2, 3/4
// marks - the dial's 15px label face and its major tick (tickOuter to
// tickMajor, 2.6 wide), shrunk by the dial canvas's own width-to-view factor.
// The QML hands in the dial Item's LAID-OUT width (the Canvas's real scale
// basis), not the lane width: the layout shrinks the dial Item a little below
// the lane, and the scale must follow the dial, not the lane.
function vramScaleSize(dialItemW) {
  const s = (asNumber(dialItemW) || 0) / DIAL.viewW;
  // Iteration 4: tickW floors at 2 device pixels. The dial-parity width
  // (2.6 view units) shrinks to 1.45px on this card, and a sub-2px mark
  // blends into the dark card - the captain wants the scale read as an
  // actual gauge, so a graduation must render as one.
  return {
    // Round 4: the same rule the dial faces use - the gas-tank letters and
    // the gauge numerals stay matched (the round-3 ruling). Round 5: grey.
    // Round 6: the reservoir drops one point under the faces (captain:
    // "reduce to next point size") with its own 12px floor.
    letterPx: Math.max(12, gaugeFaceFontPx(dialItemW) - 1),
    tickH: Math.round((DIAL.tickOuter - DIAL.tickMajor) * s),
    tickW: Math.max(2, Math.round(2.6 * s)),
  };
}

// --- round 3 iteration 4: the scale reads the bar's real track ---------------
//
// The captain's ruling: the gas-tank scale is an actual gauge, not a picture.
// E sits on the bar's LEFT EDGE and F on the RIGHT EDGE, a reading at 1/2
// lands on the bar's exact midpoint, and tick marks ride at E, 1/4, 1/2, 3/4
// and F. One mapping serves the needle, the zones, the ticks and the letters:
// the bar's 2px face inset is the track every fraction travels, so the scale
// cannot disagree with the reading it sits under. (The v2/v3 letters were
// centered on the strip width and clamped to it, which hung E and F eight
// pixels inside the bar ends - an inset scale on an inset-less needle.)
function vramTrackX(frac, trackW) {
  const w = asNumber(trackW);
  if (w === null || w <= 0) return 0;
  const inset = 2;
  let f = asNumber(frac);
  if (f === null) f = 0;
  f = Math.max(0, Math.min(1, f));
  return inset + f * (w - inset * 2);
}

// The hero emblem IS the product logo now (the twin-ring mark is retired):
// the check-engine artwork, tinted the way the bar's badge tints - monochrome
// ink when all is good, amber at the first warning, red when something is
// severe or the arm is live. The tier ladder already folds every state the
// dash knows into 1..5, so the tint rides it: 1 plain, 2 amber, 3 and above
// red (tier 3 is a severe band, tier 4 critical, tier 5 the live arm).
function heroTint(tier) {
  const t = asNumber(tier);
  if (t === null) return "plain";
  if (t >= 3) return "red";
  if (t === 2) return "amber";
  return "plain";
}

// --- trust primitives (the ringkit.js copies, by hand) -----------------------

var DEVICE_PATH_MAX = 256;

function asNumber(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return isFinite(value) ? value : null;
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const n = Number(value);
  return isFinite(n) ? n : null;
}

// memory.js's asString, kept identical so one state value cannot read as two
// different strings depending on which file reports it.
function asString(value) {
  if (value === undefined || value === null) return "";
  return String(value);
}

// memory.js's asList, kept identical for the same reason. The calibration's
// sample and record lists cross the QML boundary, where a list is a Qt list:
// array-like with a numeric length and NOT a JavaScript Array, the exact trap
// the setting reads already learned to normalize around.
function asList(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return null;
  if (typeof value.length === "number" && typeof value !== "string") {
    const out = [];
    for (let i = 0; i < value.length; i += 1) out.push(value[i]);
    return out;
  }
  try {
    const round = JSON.parse(JSON.stringify(value));
    if (Array.isArray(round)) return round;
  } catch (ignored) {
    // Not list-shaped at all. The caller falls back to the documented default.
  }
  return null;
}

function sanitizePath(value) {
  return String(value === undefined || value === null ? "" : value)
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, DEVICE_PATH_MAX);
}

// memory.js's sanitizeText, kept identical so one kernel or journal string
// cannot read as two different strings depending on which file reports it.
// The angle-bracket strip is what keeps the diagnosis delimiters unforgeable.
function sanitizeText(value, max) {
  const limit = asNumber(max) === null || asNumber(max) < 8 ? 160 : asNumber(max);
  const text = String(value === undefined || value === null ? "" : value);
  const stripped = text.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
  const safe = stripped
    .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/g, " ")
    .replace(/[<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return safe.length > limit ? safe.slice(0, limit - 3) + "..." : safe;
}

function fnv1a(text, seed) {
  let h = seed >>> 0;
  const t = String(text === undefined || text === null ? "" : text);
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619) >>> 0;
  return h >>> 0;
}

// --- dial geometry (the mockup's 260x232 viewbox, 240 degrees from -120) -----

var DIAL = {
  viewW: 260,
  viewH: 232,
  cx: 130,
  cy: 122,
  sweep: 240,
  a0: -120,
  faceR: 108,
  faceRingR: 108,
  zoneR: 100,
  zoneWidth: 9,
  tickOuter: 90,
  tickMajor: 79,
  tickMid: 83,
  tickMinor: 86,
  labelR: 64,
  needleTail: 15,
  needleTip: 80,
  hubR: 9,
  hubDotR: 3.2,
};

function polar(cx, cy, r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

function needleAngleDeg(frac) {
  const v = asNumber(frac);
  if (v === null) return null;
  return DIAL.a0 + DIAL.sweep * Math.max(0, Math.min(1, v));
}

function dialTicksFor(max, every, majorEvery, midEvery) {
  const out = [];
  for (let i = 0; i <= max; i += every) {
    const major = i % majorEvery === 0;
    const mid = midEvery > 0 && i % midEvery === 0 && !major;
    out.push({ f: i / max, major: major, mid: mid });
  }
  return out;
}

// The drive gauge's face: 40 intervals, a labelled major every 10 and a mid at
// every 5 - its own 0-100 percent scale.
function dialTicks() {
  return dialTicksFor(40, 1, 10, 5);
}

// The PSI gauge's face (round 8 ruling 5): a tick for every PSI of the 0-35
// scale, a labelled major every 5. The tick at 28 is where the red line is,
// because the tick IS 28.
function psiTicks() {
  return dialTicksFor(PSI_SCALE_MAX, PSI_TICK_EVERY, PSI_LABEL_EVERY, 0);
}

// --- readings to needles and bands -------------------------------------------

function ledBand(pct) {
  return ledBandWith(pct, LED_GREEN_AT, LED_YELLOW_AT);
}

function litSegments(pct) {
  const v = asNumber(pct);
  if (v === null) return 0;
  return Math.max(0, Math.min(LED_COUNT, Math.round(v / 10)));
}

// The battery is the emergency swap RESERVE: charge is what is free, and it
// trickles down as the kernel fills swap. No swap configured is the empty
// state, not a green one.
function reserveReading(swapTotals) {
  const t = swapTotals || {};
  const total = asNumber(t.swapTotalKb) || 0;
  const used = asNumber(t.swapUsedKb) || 0;
  if (total <= 0) return { present: false, pct: 0 };
  const pct = ((total - used) / total) * 100;
  return { present: true, pct: Math.max(0, Math.min(100, pct)) };
}

function psiZone(psi) {
  return psiZoneWith(psi, PSI_AMBER_AT, PSI_RED_AT);
}

function psiNeedleFrac(psi) {
  const v = asNumber(psi);
  if (v === null) return null;
  return Math.max(0, Math.min(1, v / PSI_SCALE_MAX));
}

function fuelNeedleFrac(pctFree) {
  const v = asNumber(pctFree);
  if (v === null) return null;
  return Math.max(0, Math.min(1, v / 100));
}

// --- the VRAM COOLANT light (round 2) ---------------------------------------
//
// The tank card is gone; the light is the STANDARD ISO coolant warning glyph,
// the thermometer-in-liquid artwork SYMBOLS.temp already owns. What stays is
// the band the light tints by, over this plugin's own VRAM reading (memory.js
// vramReading, the nvidia-smi numbers), floored by this plugin's own
// vramFloorMib setting (memory.js vramFloorMib, 500 MiB unset). The band is
// the captain's own steer: red below the floor, amber a fixed 1000 MiB above
// it, so the unset lines are 500 and 1500 MiB free. High VRAM lights this
// light and throws no engine code.

// The band on its own, forgetting history - a gauge has no crossing to guard:
// 2 below the floor, 1 inside the approach zone, 0 above it. No reading is
// null, the dash's rule that an unavailable reading never draws as healthy.
// The thresholds are the captain's own steer: red at the floor (500 MiB free
// unset), amber a fixed 1000 MiB above it (1500 free unset), green above that.
function coolantBand(freeMib, totalMib, floorMib) {
  const floor = asNumber(floorMib);
  const base = floor === null || floor < 0 ? 0 : floor;
  return coolantBandWith(freeMib, totalMib, base, base + VRAM_AMBER_MARGIN_MIB);
}

// GiB with one decimal, the rounding the fuel gauge's mib() uses at the top
// of its range. The coolant light's hover says used and free of total in
// these units.
function gibFromMib(mibValue) {
  const v = asNumber(mibValue);
  if (v === null) return "unknown";
  return (v / 1024).toFixed(1) + " GiB";
}

// MARK 5 asks for the number on its own, with the word the captain used. The
// number is still the GiB figure the gauge already read (7.1 of 15.9); the word
// is his. FLAG on the board, not buried here: 7.1 GiB is 7.6 decimal GB, so if
// he means decimal the digits change too. The tip keeps the full unit truth.
function gibDigits(mibValue) {
  const v = asNumber(mibValue);
  if (v === null) return null;
  return (v / 1024).toFixed(1);
}

function coolantTip(reading, floorMib) {
  // The locked wrapper: the drawn floor and its fixed amber margin. Round 7
  // item 2 makes it the same one-line reading the drawn pair shows.
  const floor = asNumber(floorMib);
  const red = floor === null ? null : floor;
  const amber = red === null ? null : red + VRAM_AMBER_MARGIN_MIB;
  return coolantTipWith(reading, red, amber);
}

function gbFromKb(kb) {
  const v = asNumber(kb);
  if (v === null) return null;
  return Math.round((v * 1024) / 1000000000);
}

// --- popup content (round 4: two columns, label | sentence) ------------------

function psiZoneWord(psi) {
  const zone = psiZone(psi);
  if (zone === "red") return "red, act now";
  if (zone === "amber") return "amber, getting heavy";
  if (zone === "green") return "green, healthy";
  return null;
}

function psiTip(psi) {
  return psiTipWith(psi, PSI_AMBER_AT, PSI_RED_AT);
}

function battTip(reserve) {
  return battTipWith(reserve, LED_GREEN_AT, LED_YELLOW_AT);
}

function fuelTip(root) {
  return fuelTipWith(root, GAUGE_DEFAULTS.hd.amber, GAUGE_DEFAULTS.hd.red);
}

// --- live-threshold tips ------------------------------------------------------
//
// The same four decodes with the drawn thresholds in the Ranges line, so hover
// copy always matches what the gauges draw. The dash calls these, because its
// gauges follow the settings pair; the locked decodes above are thin wrappers
// over these at the locked constants, with the fuel and coolant tips keeping
// their genuinely distinct locked Ranges wording.

function psiZoneWith(psi, amber, red) {
  const p = gaugePair("psi", { amber: amber, red: red });
  const v = asNumber(psi);
  if (v === null) return null;
  if (v >= p.red) return "red";
  if (v >= p.amber) return "amber";
  return "green";
}

function psiTipWith(psi, amber, red) {
  const p = gaugePair("psi", { amber: amber, red: red });
  const some = asNumber(psi && psi.some_avg10);
  const zone = psiZoneWith(some, p.amber, p.red);
  const word = zone === "red" ? "red, act now"
    : (zone === "amber" ? "amber, getting heavy"
    : (zone === "green" ? "green, healthy" : null));
  const now = some === null || word === null
    ? "no pressure reading yet."
    : some.toFixed(1) + " PSI, " + word + ".";
  // Round 7 item 2: the hover is the simple reading, one line. The metric
  // explanation lives in the settings copy, not above the needle.
  return {
    header: INSTRUMENTS.psi,
    rows: [
      { label: "Now:", text: now, cls: "now" },
    ],
  };
}

function battTipWith(reserve, amber, red, swapTotals) {
  const r = reserve || { present: false, pct: 0 };
  const pct = asNumber(r.pct);
  const t = swapTotals || {};
  const totalKb = asNumber(t.swapTotalKb);
  const usedKb = asNumber(t.swapUsedKb);
  // Round 8 ruling 4: the swap hover reads the round-7.5 standard free format,
  // the percent free up front and the absolute pair behind it - the same line
  // the values popup's SWAP row carries, so the gauge and the row say the same
  // thing about the same reserve. A machine with no swap says so, never a 0%.
  const line = r.present === true && pct !== null
    ? (totalKb !== null && totalKb > 0 && usedKb !== null
      ? freeLine(pct, gibTrim((totalKb - usedKb) / 1024), gibTrim(totalKb / 1024), "GiB")
      // A caller that cannot name this machine's swap total says the percent free
      // it does know, in the same free-ness vocabulary, rather than inventing
      // gigabytes it was never given or falling back to a second phrasing.
      : Math.round(pct) + "% Free")
    : null;
  return {
    header: INSTRUMENTS.batt,
    rows: [
      { label: "Now:", text: line === null ? "no swap is configured." : line + ".", cls: "now" },
    ],
  };
}

function fuelTipWith(root, amberUsed, redUsed) {
  const p = gaugePair("hd", { amber: amberUsed, red: redUsed });
  const r = root || null;
  const pctFree = r === null ? null : asNumber(r.pctFree);
  const gb = r === null ? null : gbFromKb(r.availKb);
  const gbTotal = r === null ? null : gbFromKb(r.sizeKb);
  const line = freeLine(pctFree, gb, gbTotal, "GB");
  const now = line === null ? "no root reading yet." : line + ".";
  return {
    header: INSTRUMENTS.fuel,
    rows: [
      { label: "Now:", text: now, cls: "now" },
    ],
  };
}

function coolantTipWith(reading, redMib, amberMib) {
  const p = coolantPairUnclamped(redMib, amberMib);
  const r = reading || null;
  const used = r === null ? null : asNumber(r.usedMib);
  const free = r === null ? null : asNumber(r.freeMib);
  const total = r === null ? null : asNumber(r.totalMib);
  const line = freeLine(
    used === null || total === null || total <= 0 ? null : (free / total) * 100,
    gibDigits(free),
    gibDigits(total),
    "GiB",
  );
  const now = line === null ? "no VRAM reading yet." : line + ".";
  return {
    header: INSTRUMENTS.coolant,
    rows: [
      { label: "Now:", text: now, cls: "now" },
    ],
  };
}

// --- the VRAM per-process grid (the hover popover on the VRAM lane) ---------
//
// The plugin already collects per-process GPU memory inside every VRAM sample
// (memory.js parseNvidiaApps, pid + process name + used MiB); this surfaces it.
// The approved shape: the top three processes by MiB held, sorted descending,
// then one remainder row labelled exactly "Other", then the total row matching
// the dial - the GPU's own used number, never the apps' sum, because shared
// contexts and double-counted processes can push the sum past used. An empty
// or unsupported list is no grid at all: the panel falls back to the plain
// free-percent tip, never a broken or empty popover. Process names are machine
// data the way journal lines are: sanitized (control characters, bidi and
// angle brackets out) and shortened, but never rewritten into copy.
var VRAM_GRID = {
  header: "VRAM BY PROCESS",
  top: 3,
  other: "Other",
  total: "Total",
  unknown: "unknown",
  nameMax: 24,
};

// The MiB column must hold value + unit without clipping, at any width the
// panel supports. The QML sizes the column from the row's own text through
// vramMibColWidth, so the unit never elides; this owns the arithmetic so the
// tests pin it. The per-character budget is generous for the shell's caption
// face, and the 64px floor is the column's fixed width before this fix, so
// today's values keep their rhythm and only wider numbers grow the column.
var VRAM_MIB_COL_MIN_PX = 64;
var VRAM_MIB_CHAR_PX = 8;

function vramMibColWidth(mib) {
  const s = typeof mib === "string" ? mib : String(mib === null || mib === undefined ? "" : mib);
  return Math.max(VRAM_MIB_COL_MIN_PX, s.length * VRAM_MIB_CHAR_PX);
}

function shortAppName(name) {
  let s = sanitizeText(name, 4096);
  const slash = s.lastIndexOf("/");
  if (slash >= 0) s = s.slice(slash + 1);
  if (s.length === 0) return VRAM_GRID.unknown;
  if (s.length > VRAM_GRID.nameMax) s = s.slice(0, VRAM_GRID.nameMax - 3) + "...";
  return s;
}

// One grid row: the shortened name, the MiB held, the percent of TOTAL VRAM
// (not of used), one decimal, dash when the numbers will not make one.
function vramGridRow(name, usedMib, totalMib) {
  const used = asNumber(usedMib);
  const total = asNumber(totalMib);
  return {
    label: name,
    mib: used === null ? "-" : String(Math.round(used)) + " MiB",
    pct: used === null || total === null || total <= 0 ? "-"
      : ((used / total) * 100).toFixed(1) + "%",
  };
}

function vramAppsGrid(apps, reading, redMib, amberMib) {
  const r = reading || null;
  const total = r === null ? null : asNumber(r.vramTotalMib);
  if (total === null || total <= 0) return null;
  const raw = asList(apps) || [];
  const list = [];
  for (let i = 0; i < raw.length; i += 1) {
    const app = raw[i] || {};
    const used = asNumber(app.usedMib);
    if (used === null) continue;
    list.push({ name: shortAppName(app.processName), used: used });
  }
  if (list.length === 0) return null;
  list.sort((a, b) => b.used - a.used);
  const rows = [];
  const top = Math.min(VRAM_GRID.top, list.length);
  for (let i = 0; i < top; i += 1) rows.push(vramGridRow(list[i].name, list[i].used, total));
  if (list.length > top) {
    let rest = 0;
    for (let i = top; i < list.length; i += 1) rest += list[i].used;
    rows.push(vramGridRow(VRAM_GRID.other, rest, total));
  }
  const totalRow = vramGridRow(VRAM_GRID.total, asNumber(r.vramUsedMib), total);
  totalRow.cls = "grid-total";
  rows.push(totalRow);
  const band = coolantBandWith(asNumber(r.vramFreeMib), total, asNumber(redMib), asNumber(amberMib));
  return {
    header: VRAM_GRID.header,
    sev: band === 2 ? "r" : (band === 1 ? "a" : ""),
    rows: rows,
  };
}

// --- the settings row (the captain's round-1 ruling: one sentence per
// --- setting lives HERE, in the row, not in a popup inside the dashboard) ----

var SETTINGS = {
  header: "GAUGE SETTINGS",
  hint: "Drag a slider to set where each color starts.",
  reset: "RESET TO DEFAULTS",
  // Round 10: the twin function next to the reset. Reset says use the fleet's
  // numbers; this says measure mine. The panel's own copy lives in CALIB.
  calibrate: "RUN STRESS CALIBRATION",
  amberLabel: "AMBER",
  redLabel: "RED",
  // Round 7 item 3, reshaped by round 7.5 item 18: one what-and-why
  // paragraph per metric, no band colors in the copy. Two sentences, one
  // flowing string - the settings Text wraps it itself.
  copy: {
    psi: "Pressure Stall Information is the kernel\u2019s own measure of how long programs waited for RAM. We watch it because high pressure means every program is slowing down.",
    hd: "The root drive is the disk that holds the OS and your files. We watch it because a full root drive freezes the machine.",
    batt: "Swap is spare disk space the kernel uses when RAM runs out. We watch it because an empty swap reserve takes the machine down with it.",
    vram: "VRAM is the memory your graphics card loads programs and models into. We watch it because the next big model load needs free VRAM to fit.",
  },
};

// Round 7.5 item 21: the VRAM gauge sliders move in 50 MiB steps. The MiB
// scale is huge (the pair rides under GAUGE_MIB_MAX), so a one-MiB drag is
// invisible noise; 50 MiB is the smallest move the captain can feel. The PSI
// and drive sliders stay at 1 - their whole range is 99.
// Round 8 ruling 4: on a machine that has swap, the swap pair drags in GiB, and
// 5 GiB is its minimum step - a swap reserve is worth gigabytes, and a one-MiB
// drag on a 64 GiB reserve is noise too. With no swap configured the pair keeps
// the percent slider it has always had, because there is no total to price a
// gigabyte against.
function sliderStep(key, swapTotals) {
  if (key === "vram") return 50;
  if (key === "batt" && swapGibRow(swapTotals)) return SWAP_STEP_GIB;
  return 1;
}

// The plain hover wheel on a gauge settings slider (the captain's
// 2026-11-19 touch, settled by his 15:33 ruling): scroll up increments,
// scroll down decrements, by the same minimum step a drag quantizes to,
// clamped to the slider's own min/max. No button, no modifier. A wheel that
// is not a vertical scroll (zero or only horizontal delta) moves nothing -
// null says "not mine", and the caller keeps its value. Ordering with the
// sibling threshold stays the monitor's setGaugePair law, exactly as a
// drag's does.
function wheelStep(value, angleDelta, min, max, step) {
  if (!(angleDelta > 0) && !(angleDelta < 0)) return null;
  if (!(step > 0)) return null;
  var raw = value + (angleDelta > 0 ? step : -step);
  return Math.max(min, Math.min(max, raw));
}

// --- the gigabyte view of the swap reserve pair (round 8 ruling 4) ----------
//
// What the row SHOWS and what a drag SENDS are gigabytes, priced against this
// machine's own measured swap total. What stays STORED is a percent of swap:
// the portable unit round 8 ruling 3 says the defaults ship in (70 and 86
// percent used, which is 30 and 14 percent free), and the unit memory.js's
// whole band machinery reads - the pair inverts into the used-percent thresholds
// reserveThresholds judges. The two directions live here and nowhere else, and
// both round to the row's own 5 GiB step, so the number the row shows a dragged
// line at is the number the row shows back.
var SWAP_STEP_GIB = 5;

function swapTotalGib(swapTotals) {
  const total = asNumber(swapTotals && swapTotals.swapTotalKb) || 0;
  return total > 0 ? total / (1024 * 1024) : 0;
}

function gibSnap(value, step, max) {
  const v = asNumber(value);
  if (v === null) return null;
  const snapped = Math.round(v / step) * step;
  return Math.max(step, Math.min(max === null ? snapped : max, snapped));
}

// Whether this machine's swap is big enough for the gigabyte row ruling 4 asks
// for. A 5 GiB step needs two ordered handles, so the row needs at least two
// steps of swap; smaller, the row shows the percent it really stores rather than
// snapping both handles onto the same number and offering a setting the store
// would then refuse.
function swapGibRow(swapTotals) {
  return swapTotalGib(swapTotals) >= 2 * SWAP_STEP_GIB;
}

// Where a free-reserve line sits in gigabytes of the total, on the row's step.
function reservePctToGib(pctFree, totalGib, step) {
  const pct = asNumber(pctFree);
  const total = asNumber(totalGib);
  if (pct === null || total === null || total <= 0) return null;
  return gibSnap(total * (100 - pct) / 100, step, total);
}

// The stored free percent a dragged gigabyte line lands on.
function gibToReservePct(gib, totalGib) {
  const v = asNumber(gib);
  const total = asNumber(totalGib);
  if (v === null || total === null || total <= 0) return null;
  const used = Math.round((v / total) * 100);
  const free = 100 - used;
  return Math.max(GAUGE_PCT_MIN, Math.min(GAUGE_PCT_MAX, free));
}

// The row's whole control surface for one gauge, in the units the row shows:
// { unit, suffix, min, max, step, amber, red }. Only the swap pair on a machine
// with swap changes units (GiB on a 5 GiB step); every other row keeps the
// numbers it has always dragged, and now says what unit they are, because a row
// that shows "1500 / 500" with no unit is a row the captain has to guess at. A
// stored line outside the drag range keeps its value in the row while its handle
// sits at the end of the track it cannot fit on.
function gaugeViewFor(key, pair, swapTotals) {
  const p = gaugePair(key, pair);
  const total = swapTotalGib(swapTotals);
  if (key === "batt" && swapGibRow(swapTotals)) {
    const max = Math.max(SWAP_STEP_GIB, Math.floor(total / SWAP_STEP_GIB) * SWAP_STEP_GIB);
    // The pair stays ordered on the track: the amber handle cannot be dragged
    // past the last step below red, and red cannot sit at or under amber. A
    // stored pair that snaps onto the same number is a setting the store would
    // refuse, so the row keeps it steppable instead of offering it.
    const amberMax = Math.max(SWAP_STEP_GIB, max - SWAP_STEP_GIB);
    const amber = Math.min(reservePctToGib(p.amber, total, SWAP_STEP_GIB), amberMax);
    const red = Math.max(reservePctToGib(p.red, total, SWAP_STEP_GIB), amber + SWAP_STEP_GIB);
    return {
      unit: "GiB",
      suffix: " GiB",
      min: SWAP_STEP_GIB,
      max: max,
      step: SWAP_STEP_GIB,
      amber: amber,
      red: Math.min(max, red),
    };
  }
  const range = gaugeRange(key);
  // The PSI row speaks PSI, and its track spans the face the dial shows (0 to
  // 35) - the band of pressure this rig actually lives in - widened to whatever
  // line is already stored, so a ceiling above the face (round 7 shipped 90, and
  // the detail window allows up to 99) is never silently lowered by a drag that
  // could not reach it. A line off the face keeps its number in the row and in
  // the alert, with its zone pinned to the top of the dial. The coolant row says
  // MiB because its numbers always were MiB.
  const psi = key === "psi";
  const vram = key === "vram";
  const max = psi ? Math.max(range.min, Math.min(range.max, Math.max(PSI_SCALE_MAX, p.amber, p.red))) : range.max;
  return {
    unit: psi ? "PSI" : (vram ? "MiB" : "percent"),
    suffix: psi ? " PSI" : (vram ? " MiB" : ""),
    min: range.min,
    max: max,
    step: sliderStep(key, swapTotals),
    amber: p.amber,
    red: p.red,
  };
}

// The number to hand the monitor's setter for a value the row dragged.
function gaugeViewToStored(key, value, swapTotals) {
  if (key !== "batt" || !swapGibRow(swapTotals)) return value;
  const total = swapTotalGib(swapTotals);
  const pct = gibToReservePct(value, total);
  return pct === null ? value : pct;
}

// The settings row's pair read-out in the units the row shows it in:
// "AMBER 45 GiB   RED 55 GiB" on a machine with swap, "AMBER 15   RED 28" on the
// PSI row. The row renders the string and never assembles one: the words, the
// labels and the spacing are this module's, the same law every other sentence on
// the dash obeys.
function settingsPairText(view) {
  const v = view || {};
  const suffix = v.suffix === undefined || v.suffix === null ? "" : String(v.suffix);
  const amber = asNumber(v.amber);
  const red = asNumber(v.red);
  if (amber === null || red === null) return "";
  return SETTINGS.amberLabel + " " + amber + suffix + "   " + SETTINGS.redLabel + " " + red + suffix;
}

// Round 7.5 item 17: the one standard free format for swap, VRAM and disk.
// "z% Free (x/y GiB or GB)" - the percent free up front, the absolute pair in
// parentheses, the unit named once. Everything that reports how much of a
// resource is left reads through here, so the three resources say it the
// same way.
function freeLine(pctFree, freeAmount, totalAmount, unit) {
  const pct = asNumber(pctFree);
  const free = freeAmount === null || freeAmount === undefined ? null : String(freeAmount);
  const total = totalAmount === null || totalAmount === undefined ? null : String(totalAmount);
  if (pct === null || free === null || total === null || free === "" || total === "") return null;
  return Math.round(pct) + "% Free (" + free + "/" + total + " " + unit + ")";
}

// GiB for the swap stat line, trailing .0 trimmed: the captain reads "8 GiB",
// not "8.0 GiB", while a real fraction keeps its decimal ("1.2 GiB").
function gibTrim(mib) {
  const v = asNumber(mib);
  if (v === null) return null;
  return (v / 1024).toFixed(1).replace(/\.0$/, "");
}

// Round 7.5 item 17: swap's stat line is the one standard free format -
// "80% Free (6.4/8 GiB)" - and a machine with no swap says so. It never draws
// a healthy zero.
function swapLine(swap) {
  const s = swap || {};
  const totalKb = asNumber(s.swapTotalKb);
  const usedKb = asNumber(s.swapUsedKb);
  if (totalKb === null || totalKb <= 0 || usedKb === null) return "none configured";
  const usedPct = (usedKb / totalKb) * 100;
  const line = freeLine(100 - usedPct, gibTrim((totalKb - usedKb) / 1024), gibTrim(totalKb / 1024), "GiB");
  return line === null ? "none configured" : line;
}

// --- round 3 iteration 2: the values-only popup -----------------------------
//
// The captain turned the descriptive popups off and asked for a simple popup
// that shows the ACTUAL VALUES, nothing else: numbers and units, one row per
// instrument, no What/Why/Ranges copy - the descriptions move to the settings
// section. The rows are { label, value } pairs in the same terse voice and
// units the tips use (PSI, percent, GB, GiB). Codes ride as their id plus the
// bare percent a code is about - a code id and a number are values, not
// descriptions. A missing reading says so in five words rather than drawing
// a healthy zero.
function valueRows(psiSome, reserve, swap, rootDrive, vram, codes) {
  const rows = [];
  const psi = asNumber(psiSome);
  rows.push({
    label: INSTRUMENTS.psi,
    value: psi === null ? "no reading" : psi.toFixed(1) + " PSI",
  });
  const r = reserve || { present: false, pct: 0 };
  const pct = asNumber(r.pct);
  rows.push({
    label: INSTRUMENTS.batt,
    value: r.present !== true || pct === null ? "none configured" : String(Math.round(pct)) + " percent",
  });
  // Round 7 item 9: the SWAP line rides between the reserve and the drive.
  rows.push({
    label: INSTRUMENTS.swap,
    value: swapLine(swap),
  });
  const fuel = rootDrive || null;
  const pctFree = fuel === null ? null : asNumber(fuel.pctFree);
  const gb = fuel === null ? null : gbFromKb(fuel.availKb);
  const gbTotal = fuel === null ? null : gbFromKb(fuel.sizeKb);
  rows.push({
    label: INSTRUMENTS.fuel,
    // Round 7.5 item 17: the standard free format on the row itself.
    value: freeLine(pctFree, gb, gbTotal, "GB") === null
      ? "no reading"
      : freeLine(pctFree, gb, gbTotal, "GB"),
  });
  const freeMib = vram === null ? null : asNumber(vram.vramFreeMib);
  const totalMib = vram === null ? null : asNumber(vram.vramTotalMib);
  rows.push({
    label: INSTRUMENTS.coolant,
    // Round 7.5 item 17: the standard free format on the row itself.
    value: freeLine(
      totalMib === null || totalMib <= 0 ? null : (freeMib / totalMib) * 100,
      gibDigits(freeMib),
      gibDigits(totalMib),
      "GiB",
    ) === null
      ? "no reading"
      : freeLine(
        totalMib === null || totalMib <= 0 ? null : (freeMib / totalMib) * 100,
        gibDigits(freeMib),
        gibDigits(totalMib),
        "GiB",
      ),
  });
  const list = codes === null || codes === undefined ? [] : codes;
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i];
    if (!c) continue;
    if (c.alert && c.alert.type === "sys") {
      // A system code is boolean, no percent behind it: the values row says
      // what it is instead of guessing a reading.
      rows.push({ label: c.code, value: "system fault showing" });
      continue;
    }
    const where = c.alert && c.alert.target ? " " + sanitizePath(c.alert.target) : "";
    const p = c.alert === undefined || c.alert === null ? null : asNumber(c.alert.pct);
    rows.push({ label: c.code, value: where + " " + (p === null ? "unknown" : String(Math.round(p))) + " percent" });
  }
  return rows;
}

// --- codes: the monitor's own live state, as the approved taxonomy -----------
//
// Round 2 doctrine: DRIVE codes only. The hash input stays "hd|<key>", so a
// drive keeps the code it wore before RAM and VRAM codes were retired.

function codeFor(type, key) {
  const digits = ("0000" + (fnv1a(type + "|" + key) % 10000)).slice(-4);
  return "C" + digits;
}

function codesFromReadings(devices) {
  const out = [];
  function add(entry) {
    if (!entry) return;
    const band = asNumber(entry.band) || 0;
    if (band < 1) return;
    const severe = band >= 2;
    const kind = entry.type === "ram" ? "ram" : (entry.type === "vram" ? "vram" : "hd");
    const subject = kind === "ram" ? "System RAM" : (kind === "vram" ? "VRAM" : "Drive");
    const pct = asNumber(entry.pct);
    const where = kind === "hd" && entry.target ? " " + sanitizePath(entry.target) : "";
    const reading = pct === null ? "unknown" : String(Math.round(pct));
    out.push({
      code: codeFor(kind, entry.key),
      sev: severe ? "r" : "a",
      band: band,
      issue: subject + where + " reading " + reading + " percent.",
      status: severe ? "severe, over your red ceiling." : "moderate, over your amber ceiling.",
      fix: severe
        ? "agent has the crash pattern and is processing now."
        : "click to send crash pattern to agent.",
      alert: {
        kind: "alert",
        band: band,
        type: kind,
        key: entry.key,
        id: entry.id,
        pct: entry.pct,
        target: entry.target,
        device: entry.device,
        fstype: entry.fstype,
        label: entry.label,
        partlabel: entry.partlabel,
        sizeKb: entry.sizeKb,
        usedKb: entry.usedKb,
        availKb: entry.availKb,
        ro: entry.ro === true,
        latched: entry.latched === true,
      },
    });
  }
  if (devices) {
    for (let i = 0; i < devices.length; i += 1) add(devices[i]);
  }
  out.sort(function (a, b) {
    if (a.sev !== b.sev) return a.sev === "r" ? -1 : 1;
    if (a.band !== b.band) return b.band - a.band;
    return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
  });
  return out;
}

// The one check-engine head over the merged column. It tints by the most
// severe code showing: red when any severe code shows, amber when only
// moderate ones do, and the unlit emblem color when the column is empty. The
// captain's live-look ruling: red and amber codes share ONE space, most
// critical at the top, and no severity ever gets an empty section of its own.
function codesHeadToken(codes) {
  const list = codes === null || codes === undefined ? [] : codes;
  let token = "dim";
  for (let i = 0; i < list.length; i += 1) {
    const code = list[i];
    if (!code) continue;
    if (code.sev === "r") return "red";
    if (code.sev === "a") token = "amber";
  }
  return token;
}

// The line the empty column shows under the unlit head, in the same caps
// voice as the gauge labels (round 3).
function codesEmptyText() {
  return "ENGINE CLEAR";
}

// --- round 9: the system codes (the captain's locked scope, 2026-11-12) -----
//
// The dash doctrine holds: four gauges stay exactly as they are (no new
// gauges), gauges watch calibrated curves, codes watch discrete faults. The
// codes family extends to system health: five boolean codes, no calibration
// curves, no new settings surface (round 10 owns the settings area). Each
// code rides the same taxonomy as a drive code: stable C#### digits over a
// stable hash subject (the subject string itself is the hash input, the
// drive "hd|<key>" precedent), the codes-area rendering, and the
// moderate/severe Fix-line
// contract. The visible row stays terse (subject, count, culprit name); the
// click payload's diagnosis JSON carries the full detail (exact journal
// lines, unit names, counts) for the agent side. Never a raw PID in visible
// copy.
//
// The five (captain-approved):
//   BAR    the bar shell process died or restarted itself recently
//   KERNEL new kernel fault lines (err and crit) since the last look
//   GPU    the NVRM driver-wedge signature in the kernel log
//   LAYER  a systemd user unit stuck climbing its own restart count
//   DISK   the ROOT DRIVE busy past a bar with the IO stall score
//          corroborating it (the present-tense stall code; a cloud, network or
//          fuse mount never wears it; swap stays the predictive gauge tripwire
//          it already is)
//
// Polling joins the existing sample cadence in MemoryMonitor.qml (no second
// timer system); everything decided here: the argvs, the parsers, the
// thresholds, the sustain and climb rules, every word of copy.

// Stable hash subjects, the drive "hd|<key>" precedent. A system fault keeps
// its code for as long as the condition is present, and re-derives the same
// code on every restart. LAYER is the one per-resource family: a climbing
// unit mints "sys|layer:<unit>", so each unit keeps its own digits, and the
// bare family subject stays for the unreadable-systemd row.
var SYS_SUBJECTS = {
  bar: "sys|bar",
  kernel: "sys|kernel",
  gpu: "sys|gpu",
  layer: "sys|layer",
  disk: "sys|disk",
  crash: "sys|crash",
  ram: "sys|ram",
};

function layerSubject(unit) {
  return SYS_SUBJECTS.layer + ":" + String(unit);
}

// The crash signature's own subject, the layer precedent: stable digits over
// "sys|crash:<sig>", so each wedge signature keeps its own code.

// The layer unit watch list: a small built-in list of the background units
// this rig and Omarchy run. Absent units drop out of the readings; the list
// is not a setting (round 10 owns the settings area). A unit's restart count
// only climbs when systemd itself restarts it, so the climb is the fault and
// one restart alone (a deliberate `systemctl restart`) never is.
var LAYER_UNITS = [
  "paris-layer.service",
  "layerhost.service",
  "omarchy-earth.service",
  "omarchy-earth-pause.service",
  "owed.service",
];

// DISK bars, one pair per half (the captain's 2026-12-11 rulings, after C3998
// lit severe on a machine whose physical drives were idle for the whole
// reading window): the machine's IO stall score (some avg60) keeps its own
// first-cut bars, 10 amber and 25 red, and the ROOT DRIVE's busy percent
// carries its own, higher bars, 60 amber and 85 red, set clear of the 33.4
// percent ordinary background busy the round-14 idle capture measured on this
// rig, so an ordinary window never lends the drive half to a cloud wait. Red
// needs the drive busy past the drive red bar AND the score over its own, on
// one poll (avg60 is already a sixty-second window); amber needs both halves
// over their amber bars for DISK_SUSTAIN_POLLS consecutive polls. Pressure
// alone never raises the code, and neither does a drive busy with nobody
// waiting on it: the band is the milder of the two readings, because waiting
// is what a stall is.
var DISK_AMBER_AT = 10;
var DISK_RED_AT = 25;
var DISK_DRIVE_AMBER_AT = 60;
var DISK_DRIVE_RED_AT = 85;
var DISK_SUSTAIN_POLLS = 2;
// /proc/diskstats is major, minor, name, then the stat fields in the kernel's
// own order (Documentation/ABI/testing/procfs-diskstats, the 5.5+ layout this
// rig's kernel prints): reads completed, reads merged, sectors read, time
// reading, writes completed, writes merged, sectors written, time writing,
// requests in progress, time spent doing I/Os, weighted time doing I/Os, then
// the discard and flush fields. io_ticks is the 13th token on the row (index
// 12): the milliseconds that device had at least one request in flight. Every
// other field counts requests or sectors, or sums per-request latency across
// concurrent requests, which is not what a busy drive means. Confirmed on the rig,
// not assumed, against the captures committed with these tests: the busy pair
// brackets one O_DIRECT read of a real 324 MB file whose wall window was measured
// at 134 ms, and it moved index 12 by 77 ms and index 13 by 85 ms while every
// write field (index 7, 9 and 10) and index 11 (requests in progress, 0 in both
// captures) did not move at all. The device relation is no invariant to lean
// on: a whole disk's busy time is not guaranteed to be at least a partition on
// it - this rig's own sdb row reads fewer busy milliseconds than its sdb1 - so
// the busy time read is always the resolved drive's own row, never a
// partition's or a parent's. The weighted field is required to be there and
// to be a number, and is never compared against the busy time: this rig's own
// zram0 row reads 23780 busy against 15257 weighted and its nvme1n1p6 row 1 against 0, so a
// weighted-below-busy check would throw away genuine kernel rows. A row too
// short to carry the pair, or whose busy time is not a number, is skipped rather
// than read as zero: a device this file cannot read is unknown, not idle.
var DISKSTATS_NAME_AT = 2;
var DISKSTATS_IO_TICKS_AT = 12;
var DISKSTATS_WEIGHTED_AT = 13;
var DISKSTATS_MIN_TOKENS = 14;
// The busy percent is a delta over a window, so the window has to be long
// enough to mean anything, and busy milliseconds cannot exceed the wall
// milliseconds they were measured across.
var DISK_BUSY_MIN_INTERVAL_MS = 1000;
var DISK_BUSY_UNUSABLE_RATIO = 1.5;
// What counts as a drive: a whole disk, or an md array, which is itself the
// drive. lsblk types an md device from its md/level sysfs attribute,
// lowercased - raid0, raid1, raid4, raid5, raid6, raid10, linear, faulty,
// multipath - or "md" when the level is absent; it never prints the bare word
// "raid". The md row's PKNAME is one of its member partitions, so the walk
// stops at the array row and the code names and reads the array, not an
// arbitrary member disk. A partition, a dm/LVM/crypt layer or a loop resolves
// UP to a drive and never wears a code of its own.
var BLOCK_DRIVE_TYPES = ["disk", "md", "linear", "faulty", "multipath"];
var BLOCK_DRIVE_TYPE_PREFIX = "raid";
var BLOCK_PARENT_MAX_HOPS = 8;
// lsblk calls several block devices TYPE disk that are not physical media: a
// loop image, zram, a raw RAM disk, an MTD/UBI flash device, and the network and
// mirrored volumes - nbd, Ceph RBD (rbdN), DRBD (drbdN) and AoE (aoeN). lsblk
// names every one of them with the kernel's own name in both KNAME and NAME, so
// the deny-list is on the kernel name and never on a label. None of them may wear
// a physical-drive code: a loop-backed image and a remote- or mirror-backed
// volume are exactly the image and remote waits this code must not claim for the
// machine's own root drive.
var BLOCK_PSEUDO_PREFIXES = ["loop", "zram", "ram", "brd", "ftl", "fd", "nbd", "ubd",
  "ubi", "ubiblock", "mtdblock", "rbd", "drbd", "aoe"];
// findmnt prints a FUSE mount's SOURCE as /dev/fuse. That is the FUSE character
// device, never a drive, and a fuse mount is exactly the remote-style wait this
// code must not blame a physical root drive for.
var NOT_DRIVE_SOURCE_NAMES = ["fuse"];
// The mount table says which NAMESPACE a source came from, and the two namespaces
// are not interchangeable. A plain /dev/<name> is the kernel's own name and may be
// answered only by a row's KNAME; a deeper path under /dev/ is a name someone wrote
// - a device-mapper volume's /dev/mapper/<name>, a named md array's /dev/md/<name>,
// an LVM <vg>/<lv>, a /dev/disk/by-uuid link - and may be answered only by that
// name. Keep them apart and the two questions have two answers. Drop the namespace
// and /dev/mapper/nvme2n1p2 (a volume labelled with another disk's partition name,
// over sda) and /dev/nvme2n1p2 (that partition, on nvme2n1) collapse into the one
// string "nvme2n1p2", and a root sitting on the volume gets measured on a disk it
// is nowhere near.
var ROOT_MATCH_BY_KNAME = "kname";
var ROOT_MATCH_BY_NAME = "name";

// BAR restart recency: a quickshell younger than this window that did not
// start with the session is a recent restart. A process started within
// BAR_BOOT_MARGIN_SEC of the system uptime is a boot start, not a fault.
var BAR_RESTART_WINDOW_SEC = 900;
var BAR_BOOT_MARGIN_SEC = 180;

// The kernel fault line levels the KERNEL code watches: err and everything
// above it. The NVRM wedge lines ride warning priority, which is exactly why
// GPU is its own code with its own grep: the wedge never shows up in the
// err/crit stream.
var KERNEL_PRIORITY_ARGS = ["-p", "err"];

// The driver-wedge fingerprint (the real-world signature on this rig). The
// whole GPU signal: no vulkan probe, no driver poke - a probe would
// false-positive during VRAM squeeze. journalctl caps the scan at the last
// GPU_WEDGE_MAX_LINES matching lines; a saturated count reads "500+".
var GPU_WEDGE_WORDS = ["GspRmAlloc", "NV_ERR_STATE_IN_USE"];
var GPU_WEDGE_MAX_LINES = 500;

// How many exact journal lines ride the diagnosis JSON for the agent: the
// recent tail, not the whole history.
var SYS_DETAIL_MAX_LINES = 20;

// journalctl argv builders. The KERNEL delta reads only since the cursor (the
// epoch of the newest line already seen); the GPU grep scans this boot. Both
// outputs are short-unix: one line per entry, epoch first, so the parser can
// order and cursor them without a date library.
function journalDeltaArgs(cursor) {
  const args = ["journalctl", "-k", "--output=short-unix", "--no-pager"];
  const c = asNumber(cursor);
  if (c !== null) args.push("--since=@" + c);
  for (const a of KERNEL_PRIORITY_ARGS) args.push(a);
  return args;
}

function gpuWedgeArgs() {
  return ["journalctl", "-k", "-b", "--output=short-unix", "--no-pager",
    "-n", String(GPU_WEDGE_MAX_LINES), "--grep", GPU_WEDGE_WORDS.join("|")];
}

// One systemctl show answers for the whole watch list. LoadState is what
// separates an absent unit from a merely inactive one: a missing unit shows
// ActiveState=inactive and NRestarts=0, and only not-found tells the truth.
function layerUnitsArgs() {
  return ["systemctl", "--user", "show", "--no-pager",
    "--property=Id,LoadState,ActiveState,NRestarts,Restart"].concat(LAYER_UNITS);
}

// The bar probe: system uptime first, then quickshell's elapsed seconds, so
// one child answers liveness and restart recency together. ps exits 1 when
// nothing matches (the dead signal) and 127 when the tool is missing (which
// must never read as a dead shell).
function barArgs() {
  return ["sh", "-c", "cat /proc/uptime; ps -o etimes= -C quickshell"];
}

function ioPsiArgs() {
  return ["cat", "/proc/pressure/io"];
}

// The root-drive half of the DISK reading. None of these three asks a
// filesystem anything: no mount is opened or statfs'd by any of them, so none
// of them can join a hung task the way an unfiltered findmnt size read does
// (mount-monitor #38, the cloud-mount skip). diskstats is the per-cycle sample
// the busy percent is measured between; the two reads that name the drive
// answer once per session, the way the crash lane's prev-boot and wtmp reads
// do, and re-run until they answer.
function diskstatsArgs() {
  return ["cat", "/proc/diskstats"];
}

function rootSourceArgs() {
  return ["findmnt", "-n", "-o", "SOURCE", "/"];
}

function blockTreeArgs() {
  return ["lsblk", "-P", "-o", "KNAME,NAME,TYPE,PKNAME"];
}

// --- round 9 parsers. Machine text in, plain records out. Nothing here
// --- invents a value: an unparseable reading is readable=false.

// `1794352157.695758 omarchy kernel: NVRM: GPU0 ...` lines, any mix.
function parseJournalLines(text) {
  const out = [];
  const lines = String(text === undefined || text === null ? "" : text).split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const at = trimmed.indexOf(" ");
    if (at <= 0) continue;
    const epoch = asNumber(trimmed.slice(0, at));
    if (epoch === null) continue;
    const rest = trimmed.slice(at + 1);
    const kat = rest.indexOf("kernel: ");
    const message = kat >= 0 ? rest.slice(kat + "kernel: ".length) : rest;
    out.push({ epoch: epoch, message: sanitizeText(message, 200) });
  }
  return out;
}

// The culprit module of one kernel message: the words before the first
// colon, keeping only the leading identifier-shaped, digit-free tokens, so
// `igc 0000:05:00.0 enp5s0:` names igc, `NVRM:` names NVRM, `Out of memory:`
// names the whole phrase, and `BTRFS error (device sda2):` names BTRFS error
// without the device parenthetical. Truncated and sanitized like everything
// visible.
function kernelModuleOf(message) {
  const m = String(message === undefined || message === null ? "" : message);
  const colon = m.indexOf(":");
  if (colon < 0) return "kernel";
  const tokens = m.slice(0, colon).split(/\s+/).filter(t => /^[A-Za-z][A-Za-z0-9_-]*$/.test(t) && !/\d/.test(t));
  const kept = [];
  for (const t of tokens) {
    if (/\d/.test(t)) break;
    kept.push(t);
    if (kept.length >= 3) break;
  }
  const name = sanitizeText(kept.join(" "), 24);
  return name.length > 0 ? name : "kernel";
}

// The bar probe text: first line the uptime, the rest ps elapsed seconds.
function parseBarProbe(text) {
  const lines = String(text === undefined || text === null ? "" : text)
    .split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  if (lines.length === 0) return { readable: false, uptimeSec: null, ages: [] };
  const uptimeSec = asNumber(lines[0].split(/\s+/)[0]);
  if (uptimeSec === null) return { readable: false, uptimeSec: null, ages: [] };
  const ages = [];
  for (let i = 1; i < lines.length; i += 1) {
    const age = asNumber(lines[i]);
    if (age !== null && age >= 0) ages.push(age);
  }
  return { readable: true, uptimeSec: uptimeSec, ages: ages };
}

function parseUnitShow(text) {
  const units = [];
  const blocks = String(text === undefined || text === null ? "" : text)
    .split(/\r?\n\s*\r?\n/);
  for (const block of blocks) {
    const record = {};
    let any = false;
    for (const line of block.split(/\r?\n/)) {
      const at = line.indexOf("=");
      if (at <= 0) continue;
      record[line.slice(0, at)] = line.slice(at + 1);
      any = true;
    }
    if (!any || record.Id === undefined) continue;
    units.push({
      id: sanitizeText(record.Id, 120),
      found: record.LoadState !== "not-found",
      active: sanitizeText(record.ActiveState, 16),
      restarts: asNumber(record.NRestarts),
      restartPolicy: sanitizeText(record.Restart, 16),
    });
  }
  return units;
}

// `some avg10=0.04 avg60=0.06 avg300=0.20 total=3350258115` lines.
function parseIoPsi(text) {
  const lines = String(text === undefined || text === null ? "" : text)
    .split(/\r?\n/);
  for (const line of lines) {
    if (line.indexOf("some ") !== 0) continue;
    const m = /avg60=([0-9.]+)/.exec(line);
    const v = m === null ? null : asNumber(m[1]);
    return { readable: v !== null, someAvg60: v };
  }
  return { readable: false, someAvg60: null };
}

// --- the root drive: naming it, and reading its own busy time ---------------
//
// The DISK code is about one device: the physical drive behind /. Which one is
// not a setting and not a guess - it is read off this machine, the source of /
// from findmnt and the device table from lsblk, and resolved UP the parent
// chain to the whole disk it sits on. Nothing here is ever handed to a shell as
// a string, but the name still comes from a mount table a partition label could
// have shaped, so it is validated before it picks a row and before a sentence
// repeats it.

// A kernel block device name, and nothing else may be called one: letters,
// digits, dot, underscore and hyphen, never a leading dash, bounded in length.
// nvme2n1p2, dm-0, md127, vg--root, loop0, zram0 pass. A label, a subvolume
// name, a path with a slash or a name that reads like a command flag does not.
function isBlockDeviceName(value) {
  const s = typeof value === "string" ? value : "";
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(s);
}

// The \xHH escape form, undone before the name is validated - the same rule
// mount-monitor's unescapeFindmnt applies to every column it reads. What is
// escaped depends on the printer: findmnt's default mode (the argv
// rootSourceArgs runs) hex-escapes a non-printable byte and a backslash whose
// next character is x, and prints every printable byte, spaces and non-ASCII
// included, raw; findmnt's -r raw mode, mount-monitor's lane and the shape the
// \x20 fixtures carry, escapes the space and non-ASCII too; lsblk's pairs
// output escapes its own set, spelled out at parseBlockTree below. Whichever
// form a column arrived in, an escaped space is a space and not an illegal
// character, and an escaped control character is a control character the
// validator can actually see. A name that really contains the four characters
// \x20 arrives as \x5cx20... and stays itself.
function unescapeFindmnt(text) {
  const s = String(text === undefined || text === null ? "" : text);
  if (s.indexOf("\\x") < 0) return s;
  let out = "";
  let bytes = null;
  let i = 0;
  while (i < s.length) {
    if (s.charAt(i) === "\\" && s.charAt(i + 1) === "x" &&
        /^[0-9a-fA-F][0-9a-fA-F]$/.test(s.substring(i + 2, i + 4))) {
      if (bytes === null) bytes = [];
      bytes.push(parseInt(s.substring(i + 2, i + 4), 16));
      i += 4;
      continue;
    }
    if (bytes !== null) { out += utf8Decode(bytes); bytes = null; }
    out += s.charAt(i);
    i++;
  }
  if (bytes !== null) out += utf8Decode(bytes);
  return out;
}

// A run of bytes back into characters, mount-monitor's decoder kept identical: a
// non-ASCII name is printed as several \xNN and they decode together. This file
// runs inside QML's JS engine, which has no TextDecoder. A byte sequence that is
// not valid UTF-8 becomes U+FFFD rather than half a character.
function utf8Decode(bytes) {
  let out = "";
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 0x80) { out += String.fromCharCode(b); i++; continue; }
    const extra = b >= 0xf0 ? 3 : (b >= 0xe0 ? 2 : (b >= 0xc0 ? 1 : 0));
    let cp = b & (0xff >> (extra + 2));
    let ok = extra > 0;
    for (let k = 1; ok && k <= extra; k++) {
      const c = bytes[i + k];
      if (c === undefined || c < 0x80 || c > 0xbf) ok = false;
      else cp = (cp << 6) | (c & 0x3f);
    }
    i += extra + 1;
    if (!ok || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) { out += "\ufffd"; continue; }
    if (cp <= 0xffff) out += String.fromCharCode(cp);
    else {
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    }
  }
  return out;
}

// The name is also how a mount source FINDS its row in the device table, and that
// is a wider allowance than a kernel name is: a device-mapper volume, an LVM
// logical volume or an md array may be named with a space in it, and the name in
// lsblk's NAME column is written by whoever made the volume. A label is bounded,
// printable, and holds none of the characters that would make it a path or a
// command. It is only ever a key into the table this file just read - the name
// this file reports, displays and looks up in /proc/diskstats is always a row's
// validated KNAME.
var LOOKUP_LABEL_MAX = 96;
var LOOKUP_LABEL_UNSAFE = /[\u0000-\u001f\u007f-\u009f<>"'`|&;()$\\/*{}\[\]]/;

function isLookupLabel(value) {
  if (typeof value !== "string") return false;
  const s = value.trim();
  if (s.length === 0 || s.length > LOOKUP_LABEL_MAX) return false;
  return !LOOKUP_LABEL_UNSAFE.test(s);
}

// A name whose brackets are the only characters a lookup label refuses. A
// device-mapper or md volume may genuinely be named with them, and a bracket is
// no path or command character: such a name is still an exact key, compared and
// never executed, and it answers its own row or nothing. The bracket findmnt
// itself appends to a source - the [/subvol] suffix a btrfs mount's source
// carries - always holds the subvolume's slash, and a slash is one of the
// characters a label refuses, so findmnt's own bracket can never take this
// shape: a name that passes here is the volume's own.
function isBracketedLabel(value) {
  if (typeof value !== "string") return false;
  const s = value.trim();
  if (s.length === 0 || s.length > LOOKUP_LABEL_MAX) return false;
  if (s.indexOf("[") < 0) return false;
  return !LOOKUP_LABEL_UNSAFE.test(s.replace(/[\[\]]/g, ""));
}

// findmnt prints a block device's SOURCE as a path under /dev/ (a subvolume
// mount adds the subvolume in brackets: /dev/nvme2n1p2[/@]; LVM and LUKS come
// through /dev/mapper/; a named md array is /dev/md127 or /dev/md/<name>). Anything
// else in that column names no drive: tmpfs, proc, an overlay, a squashfs image, a
// FUSE mount, sshfs's host:/path, an rclone remote, a loop image file. The device
// name is the last path component with findmnt's annotation stripped - the one
// trailing bracket group whose content starts with the subvolume's slash, and
// nothing else, because a volume's own name may contain brackets of its own -
// taken out of the form findmnt printed and then validated: a strict kernel name
// when it is one, otherwise a lookup label or a bracketed one, and a by-id link
// or a hostile source that is neither names no drive at all. Which
// namespace it came from travels with it: one component under /dev/ is the kernel's
// name, anything deeper is a name path, and rootDriveOf answers each against its own
// lsblk column.
// The decoded mount source IS the lookup key, and the column it looks into holds
// lsblk's NAME verbatim, so the key has to stay the exact string findmnt printed.
// A device-mapper, LVM or md volume name may hold a run of spaces, or a space at
// either end, and a key that lost one of them finds a DIFFERENT volume's disk - the
// same wrong-drive naming the two namespaces above exist to rule out. Nothing is
// collapsed and nothing is trimmed. A control character is left exactly as it is
// too: softening a tab or a NUL into a space would alias such a name onto a volume
// genuinely named with a space in that place, which is the same wrong drive in a
// different shape. isLookupLabel refuses a name that holds a control character
// inside it, and the root degrades to device-unresolved; a name whose control
// characters are only leading or trailing whitespace survives it, because it
// trims before it tests, and stays an exact key that matches its own row or
// nothing - never a lookalike. What this file
// reports and displays goes through sanitizePath and sanitizeText, which do
// collapse and trim, because a sentence is not a key.
var NAME_CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

function decodedSourcePath(value) {
  return String(value === undefined || value === null ? "" : value).slice(0, DEVICE_PATH_MAX);
}

// findmnt's own annotation on a mount source: the one trailing bracket group
// whose content is the mount's root and starts with its slash ([/@],
// [/@home]). Only that group comes off, from the end of the source - the
// source is never cut at its first bracket, because a device-mapper or md
// volume may itself be named with brackets: data[1] and data[1][/@] are both
// the volume data[1] (the second mounted from subvolume /@), while a trailing
// group whose content has no slash is part of the volume's own name and stays.
// The group's opener is found by walking the brackets, not by taking the last
// one: a subvolume may itself be named with brackets, and data[/a[b]] is the
// volume data mounted from subvolume /a[b], not some volume the inner bracket
// would name.
function stripSubvolSuffix(decoded) {
  const s = String(decoded);
  if (s.length === 0 || s.charAt(s.length - 1) !== "]") return s;
  let depth = 0;
  let open = -1;
  for (let i = s.length - 1; i >= 0; i--) {
    const c = s.charAt(i);
    if (c === "]") depth++;
    else if (c === "[") {
      depth--;
      if (depth === 0) { open = i; break; }
    }
  }
  if (open < 0 || s.charAt(open + 1) !== "/") return s;
  return s.slice(0, open);
}

function blockDeviceNameOf(value) {
  const decoded = decodedSourcePath(unescapeFindmnt(value));
  const raw = stripSubvolSuffix(decoded);
  if (raw.indexOf("/dev/") !== 0) return null;
  const rest = raw.slice("/dev/".length);
  if (rest.length === 0) return null;
  const base = rest.lastIndexOf("/") >= 0 ? rest.slice(rest.lastIndexOf("/") + 1) : rest;
  const via = rest.indexOf("/") < 0 ? ROOT_MATCH_BY_KNAME : ROOT_MATCH_BY_NAME;
  if (isBlockDeviceName(base)) return { name: base, via: via };
  if (isBracketedLabel(base)) return { name: base, via: via };
  if (isLookupLabel(base)) return { name: base, via: via };
  // A name this file refuses is still a row the mount table printed as a device,
  // and a control character in it is called out because it must never be guessed
  // at: it cannot be matched, and it must not be softened into a space, so the
  // root says its device could not be resolved instead of naming a lookalike's
  // disk. Any other unsafe name stays what it was - a row that names no drive.
  if (NAME_CONTROL_CHARS.test(base)) return { name: null, via: via, namedDevice: true };
  return null;
}

// `findmnt -n -o SOURCE /`: the first row that names a block device, plus the
// source as it reads, for the diagnosis record, plus the namespace that source was
// printed in. A row that names no device is not a drive, and null here means the
// read answered and there is no drive behind /, which is a different fact from the
// read failing. The one row shape that DID name something under /dev/ with a name
// this file will not match - a control character inside it - is marked, because it
// is an unresolved device rather than a mount that is not on one.
function parseRootSource(text) {
  const lines = String(text === undefined || text === null ? "" : text).split(/\r?\n/);
  let sawRow = false;
  let namedDevice = false;
  for (const raw of lines) {
    // Only the line terminator comes off, and a line is skipped only when it is
    // BLANK after trimming - the blank-line test, never the key. findmnt's default
    // mode hex-escapes a non-printable byte and a backslash whose next character
    // is x, and prints every printable byte, spaces and non-ASCII included, raw,
    // so a space at either end of a volume's name is printed raw and belongs to
    // that name: trimming the line here would hand this key to whichever OTHER
    // volume on the machine is named the same without the space, and the root
    // would be measured on its disk.
    const shown = String(raw).replace(/\r$/, "");
    if (shown.trim().length === 0) continue;
    sawRow = true;
    const parsed = blockDeviceNameOf(shown);
    if (parsed !== null && parsed.namedDevice === true) namedDevice = true;
    if (parsed === null || parsed.name === null
      || NOT_DRIVE_SOURCE_NAMES.indexOf(parsed.name) >= 0) continue;
    return { name: parsed.name, shown: sanitizeText(shown, 96), via: parsed.via };
  }
  if (sawRow === false) return null;
  const none = { name: null, shown: null, via: null };
  if (namedDevice === true) none.namedDevice = true;
  return none;
}

// `lsblk -P -o KNAME,NAME,TYPE,PKNAME`: the device table in pairs output, the
// shape mount-monitor's own candidate read uses for the same reason. Pairs output
// quotes every value, so a volume name containing a space stays one value and an
// empty column stays an empty column instead of shifting TYPE and PKNAME onto the
// wrong token, and it has no header row to strip (-n cannot be combined with -P).
// Inside those quotes libsmartcols hex-escapes every control character, quote,
// backslash, dollar, backtick and non-ASCII byte as \xHH - the escape form
// findmnt's columns print too - so every value goes through the same
// unescapeFindmnt before it is validated, and a volume name reaches the table's
// index as the string it is really named with.
// KNAME is what /proc/diskstats calls the device, NAME is what a human calls it (an
// LVM volume group reads vg--root there and dm-0 there, a LUKS volume its own
// label), TYPE is what it is, PKNAME is the row to walk up. A row whose kernel name
// is not a device name is not a device row. The flat column shape is still read, so
// an lsblk that ignored the request still resolves - but a flat row whose columns
// do not line up into name, type and at most one parent is skipped rather than
// half-read, because a name containing a space is exactly what breaks a raw table
// into the wrong tokens.
var LSBLK_PAIR = /([A-Z_]+)="((?:[^"\\]|\\.)*)"/g;
var LSBLK_FLAT_MAX_TOKENS = 4;

function blockTreeRow(line) {
  const trimmed = line.trim();
  if (trimmed.length === 0 || trimmed.indexOf("#") === 0) return null;
  let kname = null;
  let name = null;
  let type = "";
  let pkname = null;
  if (trimmed.indexOf("=") >= 0) {
    const fields = {};
    const pair = new RegExp(LSBLK_PAIR.source, "g");
    let match;
    while ((match = pair.exec(trimmed)) !== null)
      fields[match[1].toLowerCase()] = unescapeFindmnt(match[2]);
    if (fields.kname === undefined) return null;
    kname = fields.kname;
    name = fields.name === undefined ? "" : fields.name;
    type = fields.type === undefined ? "" : fields.type;
    pkname = fields.pkname === undefined ? "" : fields.pkname;
  } else {
    const parts = trimmed.split(/\s+/);
    if (parts.length < 3 || parts.length > LSBLK_FLAT_MAX_TOKENS) return null;
    kname = parts[0];
    name = parts[1];
    type = parts[2];
    pkname = parts.length > 3 ? parts[3] : "";
  }
  if (!isBlockDeviceName(kname)) return null;
  return {
    kname: kname,
    name: (isLookupLabel(name) || isBracketedLabel(name)) ? name : kname,
    type: String(type).toLowerCase().slice(0, 16),
    pkname: isBlockDeviceName(pkname) ? pkname : null,
  };
}

function parseBlockTree(text) {
  const rows = [];
  const lines = String(text === undefined || text === null ? "" : text).split(/\r?\n/);
  for (const line of lines) {
    const row = blockTreeRow(line);
    if (row !== null) rows.push(row);
  }
  return rows;
}

// The whole drive a mount source sits on, by walking up PKNAME to the first row
// that IS a drive. A chain that ends without one (a loop-backed image), a chain
// that loops back on itself, a source with no row, or a chain deeper than the cap
// is null: no drive, and no drive code. A drive-shaped row with a non-physical name
// (zram, nbd, rbd, drbd, aoe, a loop) is null too.
//
// The name the code reports is the row's KNAME, the name the kernel and
// /proc/diskstats use, and the name a partition table or a LUKS header could not
// have written. lsblk's NAME column is a human name - an LVM volume's, an md
// array's, a LUKS volume's label - and it is indexed in a namespace of its own,
// apart from KNAME and never over it, because findmnt says which namespace a source
// came from and `via` carries that here: a plain /dev/<name> is answered by KNAME
// only, a /dev/mapper/<name>, /dev/md/<name> or <vg>/<lv> path by NAME only, and a
// name that matches nothing in its own namespace stays unresolved rather than
// borrowing the other namespace's disk. A volume labelled with the kernel name of a
// real partition is the case that separation decides, in both directions. The
// index is prototype-free for the same reason a name can be written by whoever made
// the volume: it is built with no inherited keys, so a volume called __proto__
// indexes as a volume and nothing else.
function isPhysicalDriveName(value) {
  if (!isBlockDeviceName(value)) return false;
  const prefix = /^[a-z]+/.exec(value);
  return prefix === null || BLOCK_PSEUDO_PREFIXES.indexOf(prefix[0]) < 0;
}

// The TYPE the walk stops on: an exact drive type, or an md personality whose
// level starts with "raid" - the kernel's raid levels are a family, matched by
// prefix rather than enumerated.
function isDriveType(type) {
  return typeof type === "string" &&
    (type.indexOf(BLOCK_DRIVE_TYPE_PREFIX) === 0 ||
      BLOCK_DRIVE_TYPES.indexOf(type) >= 0);
}

function rootDriveOf(sourceName, tree, via) {
  if (sourceName === null || sourceName === undefined) return null;
  if (!isLookupLabel(sourceName) && !isBracketedLabel(sourceName)) return null;
  const rows = tree === null || tree === undefined ? null : asList(tree);
  if (rows === null || rows.length === 0) return null;
  const byKname = Object.create(null);
  const byName = Object.create(null);
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    if (!isBlockDeviceName(row.kname)) continue;
    if (byKname[row.kname] === undefined) byKname[row.kname] = row;
  }
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    if (!isBlockDeviceName(row.kname)) continue;
    // A NAME that is just the row's own kernel name is not a human label, and a
    // name a human wrote is indexed here even when the same string is some other
    // row's kernel name - the two namespaces are asked separately. A bracketed
    // name is indexed as itself, because a volume may be named with brackets and
    // a bracket-carrying source is keyed by exactly this string.
    if ((!isLookupLabel(row.name) && !isBracketedLabel(row.name))
      || row.name === row.kname) continue;
    if (byName[row.name] === undefined) byName[row.name] = row;
  }
  const asked = via === ROOT_MATCH_BY_NAME ? byName : byKname;
  // An omitted or unknown namespace asks the strict question, the kernel's: a source
  // that could have come from either is answered by its own kernel row or not at
  // all, which degrades to the unknown row rather than to someone else's disk.
  let row = asked[sourceName];
  if (row === undefined) return null;
  const seen = {};
  for (let hops = 0; hops <= BLOCK_PARENT_MAX_HOPS; hops++) {
    if (seen[row.kname] === true) return null;
    seen[row.kname] = true;
    if (isDriveType(row.type))
      return isPhysicalDriveName(row.kname)
        ? { device: row.kname, name: row.name, type: row.type, hops: hops }
        : null;
    if (row.pkname === null || row.pkname === undefined || row.pkname === row.kname) return null;
    // PKNAME is a kernel name, so the walk up is always in the KNAME namespace.
    const parent = byKname[row.pkname];
    if (parent === undefined) return null;
    row = parent;
  }
  return null;
}

// /proc/diskstats, every device's own busy milliseconds. A row too short to
// carry io_ticks and its weighted pair, whose busy time is not a number, or
// whose weighted companion is not a number is skipped rather than read as zero:
// a device this file cannot read is unknown, not idle.
function parseDiskStats(text) {
  const devices = {};
  const lines = String(text === undefined || text === null ? "" : text).split(/\r?\n/);
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    if (parts.length < DISKSTATS_MIN_TOKENS) continue;
    const name = isBlockDeviceName(parts[DISKSTATS_NAME_AT]) ? parts[DISKSTATS_NAME_AT] : null;
    if (name === null) continue;
    const ioTicks = asNumber(parts[DISKSTATS_IO_TICKS_AT]);
    const weighted = asNumber(parts[DISKSTATS_WEIGHTED_AT]);
    if (ioTicks === null || weighted === null || ioTicks < 0 || weighted < 0) continue;
    devices[name] = { ioTicksMs: ioTicks };
  }
  return { readable: Object.keys(devices).length > 0, devices: devices };
}

// The drive's busy percent between two samples of its own io_ticks. Null when
// the pair means nothing: a different device (a re-resolved root is a different
// drive, not a delta), a window too short to read, a counter that went
// backwards (a re-registering device), or busy time more than half again the
// wall time it was measured across (a sample pair to throw away, not a drive
// reading 100% busy).
function diskBusyPercent(prev, current) {
  const p = prev && typeof prev === "object" ? prev : {};
  const c = current && typeof current === "object" ? current : {};
  if (p.device !== c.device) return null;
  const t0 = asNumber(p.atMs), t1 = asNumber(c.atMs);
  const i0 = asNumber(p.ioTicksMs), i1 = asNumber(c.ioTicksMs);
  if (t0 === null || t1 === null || i0 === null || i1 === null) return null;
  const elapsed = t1 - t0;
  if (elapsed < DISK_BUSY_MIN_INTERVAL_MS) return null;
  const delta = i1 - i0;
  if (delta < 0) return null;
  if (delta > elapsed * DISK_BUSY_UNUSABLE_RATIO) return null;
  return Math.round(Math.min(100, (delta / elapsed) * 100) * 10) / 10;
}

// The whole drive half of the DISK reading, in one call: the widget carries the
// six readings and this file decides what they are. `reason` is why the drive
// half is unknown, and "not-sampled-yet" is the baseline sample of a fresh bar
// or a freshly re-resolved drive - there is no delta to read from it yet, and
// nothing to say. `sample` is what the next poll measures against, and it is
// always offered, even when the percent could not be read from it.
function rootDriveSample(sourceText, sourceOk, treeText, treeOk, statsText, statsOk,
                         prevState, nowMs, readMs) {
  const out = { resolved: false, device: null, type: null, source: null,
    busyPct: null, reason: null, sample: null };
  const source = sourceOk === true ? parseRootSource(sourceText) : null;
  if (source === null) { out.reason = "source-unreadable"; return out; }
  // The read answered and named no block device: / is on tmpfs, an overlay, a
  // squashfs image, a FUSE or remote mount or a loop image file. There is no
  // physical root drive to be busy, and that is said as itself. A row that DID
  // name something under /dev/ with a name this file refuses is the other fact:
  // a device is there and this file could not resolve it.
  if (source.name === null) {
    out.reason = source.namedDevice === true ? "device-unresolved" : "no-block-device";
    return out;
  }
  out.source = source.shown;
  // The namespace findmnt printed the source in goes with it: a /dev/mapper volume
  // is answered by its own volume row, a plain /dev device by its kernel row, and
  // never by the other namespace's row.
  const drive = rootDriveOf(source.name, treeOk === true ? parseBlockTree(treeText) : null,
    source.via);
  if (drive === null) { out.reason = "device-unresolved"; return out; }
  // The name every later step uses is the kernel's own, the one /proc/diskstats
  // keys its row on and the one a partition table could not have written.
  const device = drive.device;
  out.resolved = true;
  out.device = device;
  out.type = drive.type;
  if (statsOk !== true) { out.reason = "diskstats-unreadable"; return out; }
  const stats = parseDiskStats(statsText);
  const dev = stats.devices[device];
  if (dev === undefined) {
    out.reason = stats.readable ? "device-not-in-diskstats" : "diskstats-unreadable";
    return out;
  }
  // The sample is stamped at the moment the diskstats were READ, not at the
  // moment the cycle committed. Every reader of a cycle starts together and the
  // cycle commits when its SLOWEST one answers, so a commit-to-commit gap is that
  // reader's story and not the drive's: stretch it with a wedged findmnt size read
  // and the tick delta divided by it reads a 30% busy drive as 100 (a false red),
  // shrink it and a drive that really was pegged reads as idle. When the caller
  // names no read time, the sample time is the read time.
  const readAt = readMs === undefined || readMs === null ? asNumber(nowMs) : asNumber(readMs);
  out.sample = { device: device, atMs: readAt, ioTicksMs: dev.ioTicksMs };
  const prev = prevState && typeof prevState === "object" ? prevState : null;
  const prevSample = prev === null || prev.sample === undefined ? null : prev.sample;
  const pct = diskBusyPercent(prevSample, out.sample);
  if (pct === null) {
    out.reason = prevSample === null || prevSample.device !== device ? "not-sampled-yet" : "busy-unusable";
    return out;
  }
  out.busyPct = pct;
  return out;
}

// The row names the drive the code is about, the way every other system row
// names its subject, and only ever from a name isBlockDeviceName accepted - a
// mount source, a subvolume name or a volume label never reaches a sentence.
// "Root drive" is the name the dash already wears for this instrument.
function rootDriveLabel(device) {
  return isBlockDeviceName(device) ? "Root drive " + device : "Root drive";
}

// --- round 9: one system code entry, the drive entry's exact shape ----------

function sysCode(kind, subject, band, issue, status, fix, detail) {
  const id = memIdSys(subject);
  // The hash input is the subject itself, the drive "hd|<key>" precedent: the
  // stable subject string IS what codeFor hashes, "sys|bar", not a re-prefix
  // of it.
  const code = "C" + ("0000" + (fnv1a(subject) % 10000)).slice(-4);
  return {
    code: code,
    sev: band >= 2 ? "r" : "a",
    band: band,
    issue: issue,
    status: status,
    fix: fix,
    alert: {
      kind: "alert",
      type: "sys",
      sys: kind,
      key: subject,
      id: id,
      code: code,
      band: band,
      detail: detail === undefined || detail === null ? {} : detail,
    },
  };
}

// The id a system code answers to, minted from its stable subject the way a
// drive's id is minted from its key. memory.js owns the two-round
// construction; this file cannot import it, so the digits are minted here
// with the same fnv1a seeds and the same empty-target second round the
// memory.js copy uses.
function memIdSys(subject) {
  const k = sanitizeText(subject, DEVICE_PATH_MAX);
  return "mem-" + hex32(fnv1a(k, 2166136261)) + "-" +
    hex32(fnv1a(k + "\u0001" + String(k.length), 2166136261 ^ 0x9e3779b9));
}

function hex32(n) {
  const v = (n >>> 0).toString(16);
  return "00000000".slice(v.length) + v;
}

var SYS_STATUS = {
  moderate: "moderate, system fault showing.",
  severe: "severe, system fault showing.",
  unknown: "unknown. the reading could not be taken.",
  crashModerate: "moderate, crash evidence in the journal.",
  crashSevere: "severe, crash evidence in the journal.",
};

var SYS_FIX = {
  moderate: "click to send crash pattern to agent.",
  severe: "agent has the crash pattern and is processing now.",
};

// Round 13: the sentence every clearable fault code appends to its Fix line.
// Clearing is durable now - the seen ledger persists beside the latch - so
// the promise the row makes is "until new evidence arrives", never "for this
// boot" (the old promise was the bug: the boot outlived it every restart).
var CODE_ACK_FIX_SUFFIX =
  " right-click clears the code, and it stays cleared until new evidence arrives.";

function ackFix(base) {
  return String(base) + CODE_ACK_FIX_SUFFIX;
}

// The crash code's own Fix line (round 12, reworded round 13): the acknowledge
// path the captain had to ask for, stated plainly on the row. Right-click
// clears the code and the clear is durable. The honest unknown rows keep
// SYS_FIX, because they are sensor states, not occurrences: a right-click on
// one does nothing and it must never say otherwise.
var CRASH_FIX =
  "click sends the pattern to the agent. right-click clears it, and it stays cleared until new evidence arrives.";

// --- BAR: the bar shell process --------------------------------------------
//
// Dead is severe; a restart inside the window that did not land with the
// session is moderate; a boot start is clear; an unreadable probe is the
// unknown row, never a confident healthy zero.
function barSysCode(probe, exitCode, bootIso) {
  const p = probe || { readable: false, uptimeSec: null, ages: [] };
  if (!p.readable) {
    return sysCode("bar", SYS_SUBJECTS.bar, 1, "Bar shell state unknown.", SYS_STATUS.unknown, SYS_FIX.moderate,
      { alive: null, ageSec: null, uptimeSec: null });
  }
  const toolMissing = exitCode !== 0 && exitCode !== 1;
  if (p.ages.length === 0 && toolMissing) {
    return sysCode("bar", SYS_SUBJECTS.bar, 1, "Bar shell state unknown.", SYS_STATUS.unknown, SYS_FIX.moderate,
      { alive: null, ageSec: null, uptimeSec: p.uptimeSec });
  }
  if (p.ages.length === 0) {
    return sysCode("bar", SYS_SUBJECTS.bar, 2, "Bar shell is not running.", SYS_STATUS.severe, SYS_FIX.severe,
      { alive: false, ageSec: null, uptimeSec: p.uptimeSec });
  }
  // The youngest quickshell is the one whose age matters: a young process is
  // the restart. A process that has lived about as long as the session is a
  // boot start, not a fault.
  const age = Math.min.apply(null, p.ages);
  const sinceBoot = p.uptimeSec - age;
  const restarted = age < BAR_RESTART_WINDOW_SEC && sinceBoot > BAR_BOOT_MARGIN_SEC;
  if (!restarted) return null;
  const minutes = Math.max(1, Math.round(age / 60));
  return sysCode("bar", SYS_SUBJECTS.bar, 1,
    "Bar shell restarted " + minutes + (minutes === 1 ? " minute" : " minutes") + " ago.",
    SYS_STATUS.moderate, ackFix(SYS_FIX.moderate),
    { alive: true, ageSec: Math.round(age), uptimeSec: Math.round(p.uptimeSec),
      bootIso: sanitizeText(bootIso, 64) || null });
}

// --- KERNEL: new kernel fault lines since the last look ---------------------
//
// The first look of a session sets the baseline and counts nothing: "since
// the last look" means a look this monitor actually made. The cursor rides
// back to the caller; lines are counted only strictly after it, so a line
// that landed in the same second as the cursor cannot report twice.
function kernelSysCode(lines, readable, prevCursor) {
  if (!readable) {
    return {
      cursor: prevCursor === null || prevCursor === undefined ? null : prevCursor,
      entry: sysCode("kernel", SYS_SUBJECTS.kernel, 1, "Kernel log unreadable, faults unknown.", SYS_STATUS.unknown, SYS_FIX.moderate,
        { newLines: null, culprit: null, lines: [] }),
    };
  }
  const cursor = asNumber(prevCursor);
  const all = lines === null || lines === undefined ? [] : lines;
  let maxEpoch = cursor === null ? null : cursor;
  const fresh = [];
  for (const line of all) {
    if (maxEpoch === null || line.epoch > maxEpoch) maxEpoch = line.epoch;
    if (cursor === null) continue;
    if (line.epoch > cursor) fresh.push(line);
  }
  if (cursor === null || fresh.length === 0) {
    return { cursor: maxEpoch, entry: null };
  }
  const counts = {};
  for (const line of fresh) {
    const mod = kernelModuleOf(line.message);
    counts[mod] = (counts[mod] || 0) + 1;
  }
  // Most lines wins; the alphabetical tie-break keeps the row stable when a
  // poll splits evenly between two modules.
  let culprit = null;
  let best = 0;
  const mods = Object.keys(counts).sort();
  for (const mod of mods) {
    if (counts[mod] > best) { best = counts[mod]; culprit = mod; }
  }
  const recent = fresh.slice(-SYS_DETAIL_MAX_LINES).map(l => l.message);
  return {
    cursor: maxEpoch,
    entry: sysCode("kernel", SYS_SUBJECTS.kernel, 1,
      "Kernel faults: " + fresh.length + " new. Culprit: " + culprit + ".",
      SYS_STATUS.moderate, ackFix(SYS_FIX.moderate),
      { newLines: fresh.length, culprit: culprit, lines: recent, untilEpoch: maxEpoch }),
  };
}

// --- GPU: the driver-wedge fingerprint --------------------------------------
//
// The big red one. Present for the whole boot once the signature appears (the
// journal is this boot's, so a reboot clears it the way the copy says). The
// saturated count names the cap honestly. journalctl --grep exits 1 when
// nothing matches: that is a readable, clean log (no fingerprint, no code),
// the same line the bar probe draws for ps - exit 1 is no match, not a
// missing tool. Only an exit past that is an unreadable log.
function gpuSysCode(journalText, exitCode) {
  if (exitCode !== 0 && exitCode !== 1) {
    return sysCode("gpu", SYS_SUBJECTS.gpu, 1, "Kernel log unreadable, GPU state unknown.", SYS_STATUS.unknown, SYS_FIX.moderate,
      { wedgeLines: null, lines: [] });
  }
  const all = parseJournalLines(journalText);
  const wedge = [];
  for (const line of all) {
    for (const word of GPU_WEDGE_WORDS) {
      if (line.message.indexOf(word) >= 0) { wedge.push(line); break; }
    }
  }
  if (wedge.length === 0) return null;
  const saturated = wedge.length >= GPU_WEDGE_MAX_LINES;
  const count = saturated ? GPU_WEDGE_MAX_LINES + "+" : String(wedge.length);
  let untilEpoch = null;
  for (const line of wedge) {
    const e = asNumber(line.epoch);
    if (e !== null && (untilEpoch === null || e > untilEpoch)) untilEpoch = e;
  }
  return sysCode("gpu", SYS_SUBJECTS.gpu, 2,
    "GPU driver wedged: " + count + " NVRM faults in the log.",
    "severe, the driver is wedged. only a reboot clears it.",
    ackFix(SYS_FIX.severe + " a reboot clears it."),
    { wedgeLines: wedge.length, saturated: saturated, untilEpoch: untilEpoch,
      lines: wedge.slice(-SYS_DETAIL_MAX_LINES).map(l => l.message) });
}

// --- LAYER: a unit climbing its own restart count ---------------------------
//
// prev is the session memory: { seen: { id: lastCount }, climbing: { id: bool
// } }. A count that jumped two or more in one interval is climbing; a count
// that climbed one on each of two consecutive looks is climbing; one restart
// alone is not. A count that resets (the unit reactivated) moves the baseline
// quietly. Every climbing unit is its own entry minted from its own
// sys|layer:<unit> subject, the drive "hd|<key>" precedent: two units never
// share one code, and each row names its unit.
function layerSysCode(units, readable, prev) {
  const memory = prev && typeof prev === "object" ? prev : { seen: {}, climbing: {} };
  const nextSeen = Object.assign({}, memory.seen || {});
  const nextClimbing = Object.assign({}, memory.climbing || {});
  if (!readable) {
    return {
      next: { seen: nextSeen, climbing: nextClimbing },
      entries: [sysCode("layer", SYS_SUBJECTS.layer, 1, "Layer units unknown, systemd unreadable.", SYS_STATUS.unknown, SYS_FIX.moderate,
        { unit: null, restarts: null, climbedBy: null })],
    };
  }
  const entries = [];
  for (const u of units === null || units === undefined ? [] : units) {
    if (!u || !u.found || u.restarts === null || u.restarts === undefined) continue;
    const last = nextSeen[u.id];
    let delta = last === undefined || last === null ? 0 : u.restarts - last;
    nextSeen[u.id] = u.restarts;
    if (delta < 0) delta = 0;
    const climbing = delta >= 2 || (delta >= 1 && nextClimbing[u.id] === true);
    nextClimbing[u.id] = delta >= 1;
    if (!climbing) continue;
    entries.push(sysCode("layer", layerSubject(u.id), 1,
      "Layer unit " + u.id + " keeps restarting.",
      SYS_STATUS.moderate, ackFix(SYS_FIX.moderate),
      {
        unit: u.id,
        restarts: u.restarts,
        climbedBy: delta,
        restartPolicy: u.restartPolicy === "" ? null : u.restartPolicy,
      }));
  }
  return { next: { seen: nextSeen, climbing: nextClimbing }, entries };
}

// --- DISK: the root drive busy past a bar, score corroborating -------------
//
// prev is { amberRuns: int, runStartMs: number|null, sample: {device, atMs,
// ioTicksMs}|null }: the consecutive-poll run at or over the amber bar, the
// epoch the run started, and the last io_ticks sample. `drive` is
// rootDriveSample's answer for this poll: whether the physical drive behind /
// could be named at all, and how busy that drive itself was between the last
// two samples of its own busy time.
//
// The band needs BOTH halves, each at or over its own bar (the captain's
// 2026-12-11 rulings, and the reason C3998 was wrong the way it fired): the root
// drive's own busy percent past the drive bars AND the machine's IO stall score
// past the pressure bars. A score over the bar with the drive idle raises
// nothing - that is what a slow cloud, network or
// fuse mount looks like from the kernel's chair, and Quattro Dash ships no
// verified-down mount monitor that could honestly call it anything else. A drive
// pegged while the score stays low raises nothing either: a stall is waiting,
// and nobody is waiting. Red fires on one poll (avg60 is already a sustained
// window); amber needs DISK_SUSTAIN_POLLS consecutive polls. An unresolvable
// drive, an unreadable diskstats, a device no diskstats row names, or an
// unusable sample pair is the honest unknown row at the caution band, never a
// confident red. Swap stays the predictive gauge tripwire it is: this code reads
// /proc/pressure/io, /proc/diskstats, findmnt's root SOURCE and lsblk's device
// table, and it never touches the round-8 swap doctrine. runStartMs stays the
// code's occurrence identity (round 13): one sustained stall is one occurrence
// however long it holds, and a stall that releases and re-sustains is a new one.
// A missing clock (nowMs null) degrades to no identity, never to a false one.
function diskSysCode(psi, readable, drive, prev, nowMs) {
  const memory = prev && typeof prev === "object" && prev.amberRuns !== undefined
    ? { amberRuns: prev.amberRuns, runStartMs: asNumber(prev.runStartMs),
        sample: prev.sample === undefined || prev.sample === null ? null : prev.sample }
    : { amberRuns: 0, runStartMs: null, sample: null };
  const now = asNumber(nowMs);
  const d = drive && typeof drive === "object" ? drive : {};
  const label = rootDriveLabel(d.device);
  const device = isBlockDeviceName(d.device) ? d.device : null;
  // Whatever this poll decides, the io_ticks sample advances: a poll that could
  // not read a percent still measured the drive, and the next poll measures from
  // here. A poll that measured nothing keeps the last good sample, so a cycle
  // that failed for ten minutes is one honest long window, not a lost baseline.
  function carried() {
    return { amberRuns: memory.amberRuns, runStartMs: memory.runStartMs,
      sample: d.sample === undefined || d.sample === null ? memory.sample : d.sample };
  }
  const v = psi === null || psi === undefined || psi.someAvg60 === undefined || psi.someAvg60 === null
    ? null : asNumber(psi.someAvg60);
  const busy = asNumber(d.busyPct);
  // An unknown half is an unknown code: the caution band, SYS_STATUS.unknown,
  // the plain SYS_FIX with no clear promise (an unknown row is a sensor state,
  // not an occurrence, so codeOccurrenceOf names nothing and a right-click on
  // it says so). The record's device and source fields are machine data the
  // diagnosis fences and scrubs, never a sentence. The sustained run is held,
  // not wiped: a read that failed is not evidence a stall released.
  function unknownRow(issue, reason) {
    return {
      next: carried(),
      entry: sysCode("disk", SYS_SUBJECTS.disk, 1, issue, SYS_STATUS.unknown, SYS_FIX.moderate,
        { someAvg60: v, device: device, source: d.source === undefined ? null : d.source,
          busyPct: busy, reason: reason, pressureAmberAt: DISK_AMBER_AT, pressureRedAt: DISK_RED_AT,
          driveAmberAt: DISK_DRIVE_AMBER_AT, driveRedAt: DISK_DRIVE_RED_AT,
          amberRuns: null }),
    };
  }
  if (!readable || v === null)
    return unknownRow("IO pressure unknown, pressure file unreadable.", "pressure-unreadable");
  const reason = typeof d.reason === "string" ? d.reason : "drive-unknown";
  if (d.resolved !== true) {
    if (reason === "source-unreadable")
      return unknownRow(label + " unknown, the mount table could not be read.", reason);
    if (reason === "no-block-device")
      return unknownRow(label + " unknown, the root mount is not on a physical drive.", reason);
    return unknownRow(label + " unknown, its device could not be resolved.", reason);
  }
  if (reason === "diskstats-unreadable")
    return unknownRow(label + " busy unknown, diskstats unreadable.", reason);
  if (reason === "device-not-in-diskstats")
    return unknownRow(label + " busy unknown, diskstats names no such device.", reason);
  // The baseline sample of a fresh bar (or of a root just re-resolved onto a
  // different drive): there is a measurement and no delta yet, so there is
  // nothing to report and no unknown row to nag with.
  if (reason === "not-sampled-yet") return { next: carried(), entry: null };
  if (busy === null)
    return unknownRow(label + " busy unknown, the busy sample is unusable.", "busy-unusable");
  const overRed = busy >= DISK_DRIVE_RED_AT && v >= DISK_RED_AT;
  const overAmber = busy >= DISK_DRIVE_AMBER_AT && v >= DISK_AMBER_AT;
  if (overRed) {
    const runStartMs = memory.runStartMs !== null ? memory.runStartMs : now;
    return {
      next: { amberRuns: 0, runStartMs: runStartMs, sample: carried().sample },
      entry: sysCode("disk", SYS_SUBJECTS.disk, 2,
        label + " stalls: " + busy.toFixed(1) + "% busy, IO pressure " + v.toFixed(1) + " over the red bar.",
        SYS_STATUS.severe, ackFix(SYS_FIX.severe),
        { someAvg60: v, device: device, source: d.source === undefined ? null : d.source,
          busyPct: busy, pressureAmberAt: DISK_AMBER_AT, pressureRedAt: DISK_RED_AT,
          driveAmberAt: DISK_DRIVE_AMBER_AT, driveRedAt: DISK_DRIVE_RED_AT,
          amberRuns: memory.amberRuns, runStartMs: runStartMs }),
    };
  }
  if (overAmber) {
    const runs = memory.amberRuns + 1;
    const runStartMs = memory.runStartMs !== null ? memory.runStartMs : now;
    if (runs < DISK_SUSTAIN_POLLS)
      return { next: { amberRuns: runs, runStartMs: runStartMs, sample: carried().sample }, entry: null };
    return {
      next: { amberRuns: runs, runStartMs: runStartMs, sample: carried().sample },
      entry: sysCode("disk", SYS_SUBJECTS.disk, 1,
        label + " stalls: " + busy.toFixed(1) + "% busy, IO pressure " + v.toFixed(1) + " held " + runs + " polls.",
        SYS_STATUS.moderate, ackFix(SYS_FIX.moderate),
        { someAvg60: v, device: device, source: d.source === undefined ? null : d.source,
          busyPct: busy, pressureAmberAt: DISK_AMBER_AT, pressureRedAt: DISK_RED_AT,
          driveAmberAt: DISK_DRIVE_AMBER_AT, driveRedAt: DISK_DRIVE_RED_AT,
          amberRuns: runs, runStartMs: runStartMs }),
    };
  }
  // One half over the bar and the other not: the drive is busy with nobody
  // waiting on it, or the machine is stalled on something that is not this
  // drive - a cloud folder, a network mount, somebody else's disk. Neither is
  // a root-drive stall and neither is a code, and the run resets.
  return { next: { amberRuns: 0, runStartMs: null, sample: carried().sample }, entry: null };
}

// --- round 11: crash forensics ----------------------------------------------
//
// The captain's ruling after the 2026-11-20 wedge: "i should be able to go
// back into quattro dash after a crash and it should throw a code. it should
// be monitoring the logs that you're looking at." The round-9 codes are
// live-only; they die with the bar and a restart re-baselines them, so the
// night's evidence never reached the dash. This family reads the journal for
// the wedge signatures (current AND previous boot), latches one code per
// signature with the exact evidence lines, and the widget persists the latch
// to the state dir so it survives restarts. Measured on the rig before a
// line moved (docs/plans/2026-11-21-quattro-crash-forensics.md): the grep
// answers boot -1 in 158 ms, --grep exit 1 is a clean scan, and the unclean
// shutdown question is answered by wtmp, not the journal (journald is stopped
// before the final shutdown targets land).
//
// One code per signature, subject sys|crash:<sig>, the layer precedent. The
// kernel-text trust law holds: a journal line is data. Culprit names are
// extracted through sanitizeText into the terse visible row; the exact lines
// ride the diagnosis JSON, never a prompt sentence.

var CRASH_MAX_LINES = 80;

// The wedge alternation, one fixed PCRE for both journal greps. Case folded
// here and matched case-insensitively in the classifier, in step: --grep is
// case-sensitive without the (?i) prefix (measured). Kernel messages only
// (-k): the full journal matches userspace noise like a Discord heartbeat
// warning that says "blocked for more than 10 seconds".
var CRASH_GREP_PATTERN =
  "(?i)(soft lockup|softlockup|rcu.*(stall|starv)|blocked for more than|hung task|hung_task|watchdog: BUG|NVRM:.*(Xid|RmInitAdapter failed)|Out of memory: Killed process|oom-kill|invoked oom-killer|Memory cgroup out of memory)";

// Precedence order for the classifier and the codes column. The real wedge
// line "watchdog: BUG: soft lockup ..." is lockup evidence: first match wins,
// one line never lights two codes.
var CRASH_SIGS = ["lockup", "rcu", "hung", "watchdog", "nvrm", "oom", "power"];

// The wedge family is severe: a soft lockup, an RCU stall, a hung task, a
// watchdog BUG or an NVRM Xid is the machine wedging or the driver falling
// over. An oom kill is moderate evidence (a process died, the machine
// handled it). An unclean boundary is moderate evidence (a hard cycle or a
// power loss; the kernel signatures carry the severity).
var CRASH_BANDS = { lockup: 2, rcu: 2, hung: 2, watchdog: 2, nvrm: 2, oom: 1, power: 1 };

// Evidence kept per record: the newest lines, the same cap the diagnosis
// detail uses.
var CRASH_LINES_MAX = SYS_DETAIL_MAX_LINES;

function crashSubject(sig) {
  return SYS_SUBJECTS.crash + ":" + String(sig);
}

// --- argvs. Boot 0 rides the cursor (deltas only); the previous boot never
// --- changes during a session, so it is one bounded grep per session.
function crashWedgeArgs(cursor) {
  const args = ["journalctl", "-k", "-b", "--output=short-unix", "--no-pager",
    "--grep", CRASH_GREP_PATTERN, "-n", String(CRASH_MAX_LINES)];
  const c = asNumber(cursor);
  if (c !== null) args.push("--since=@" + c);
  return args;
}

function crashWedgePrevArgs() {
  return ["journalctl", "-k", "-b", "-1", "--output=short-unix", "--no-pager",
    "--grep", CRASH_GREP_PATTERN, "-n", String(CRASH_MAX_LINES)];
}

// The unclean-shutdown read: wtmp, world readable, no root. A clean boundary
// pairs reboot with shutdown; a hard cycle leaves no shutdown row.
function crashLastArgs() {
  return ["last", "-x", "--time-format=iso", "shutdown", "reboot"];
}

// --- classification. Case-folded indexOf in the same order as the grep's
// --- alternation, so a line journalctl matched is a line the classifier
// --- names, and first match wins.
function classifyCrashLine(message) {
  const m = String(message === undefined || message === null ? "" : message).toLowerCase();
  if (m.indexOf("soft lockup") >= 0 || m.indexOf("softlockup") >= 0) return "lockup";
  const rcuAt = m.indexOf("rcu");
  if (rcuAt >= 0 && (m.indexOf("stall", rcuAt) >= 0 || m.indexOf("starv", rcuAt) >= 0)) return "rcu";
  if (m.indexOf("blocked for more than") >= 0 || m.indexOf("hung task") >= 0 || m.indexOf("hung_task") >= 0) return "hung";
  if (m.indexOf("watchdog: bug") >= 0) return "watchdog";
  if (m.indexOf("nvrm:") >= 0 && (m.indexOf("xid") >= 0 || m.indexOf("rminitadapter failed") >= 0)) return "nvrm";
  if (m.indexOf("out of memory: killed process") >= 0 || m.indexOf("oom-kill") >= 0 || m.indexOf("invoked oom-killer") >= 0) return "oom";
  return null;
}

function crashScanBySig(lines) {
  const bySig = {};
  for (const line of lines === null || lines === undefined ? [] : lines) {
    const sig = classifyCrashLine(line.message);
    if (sig === null) continue;
    if (bySig[sig] === undefined) bySig[sig] = [];
    bySig[sig].push(line);
  }
  return bySig;
}

// --- wtmp. Rows of { kind, iso, raw }, newest first; every line that is not
// --- a reboot or shutdown row (user rows, the wtmp begins footer) is noise.
function parseLastBoots(text) {
  const rows = [];
  const lines = String(text === undefined || text === null ? "" : text).split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const parts = trimmed.split(/\s+/);
    const kind = parts[0] === "reboot" || parts[0] === "shutdown" ? parts[0] : null;
    if (kind === null || parts[1] !== "system") continue;
    const isoMatch = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:[+-]\d{2}:\d{2})?/.exec(trimmed.slice(trimmed.search(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)));
    if (isoMatch === null) continue;
    rows.push({ kind: kind, iso: isoMatch[0], raw: sanitizeText(trimmed, 200) });
  }
  return rows;
}

// The ordinal boundary rule: the newest row is the current boot; the first
// older row says how the previous boot ended. shutdown follows reboot on a
// clean boundary; reboot follows reboot when the previous boot never ended
// cleanly (the hard cycle: no shutdown row, the reboot row still says "still
// running"). No date parsing: the ISO timestamp stays text evidence.
// The current boot's start ISO, off the same wtmp rows the unclean-boundary
// rule reads: the newest row, which is the reboot this machine is running on.
// Round 13.1: the BAR occurrence carries this so a seen record from one boot
// can never suppress a restart in another - the epoch uptimeSec - ageSec is
// boot-relative, and the ledger crosses reboots.
function bootIsoFromLast(text) {
  const rows = parseLastBoots(text);
  if (rows.length === 0 || rows[0].kind !== "reboot") return null;
  const iso = sanitizeText(rows[0].iso, 64);
  return iso.length > 0 ? iso : null;
}

function uncleanShutdown(rows) {
  const list = rows === null || rows === undefined ? [] : rows;
  if (list.length < 2 || !list[0] || list[0].kind !== "reboot") return null;
  const prevRow = list[1];
  if (!prevRow) return null;
  if (prevRow.kind === "shutdown") return { unclean: false, iso: null, raw: null };
  if (prevRow.kind === "reboot") return { unclean: true, iso: prevRow.iso, raw: prevRow.raw };
  return null;
}

// --- the latch. Records carry facts only; the copy is derived at render.
// --- Counts are dedup-honest: only lines strictly past the record's
// --- lastEpoch add to the count, so the once-per-session prev scan and the
// --- per-cycle boot deltas never double-count the same line across restarts.
function crashMergeScan(latched, bySig, boot, scanSaturated) {
  const next = {};
  let changed = false;
  for (const k in latched) next[k] = latched[k];
  for (const sig in bySig) {
    const lines = bySig[sig];
    const base = latched[sig] && typeof latched[sig] === "object"
      ? latched[sig]
      : { sig: sig, boot: boot, firstEpoch: null, lastEpoch: null, count: 0, saturated: false, bootIso: null, lines: [] };
    const epochs = [];
    for (const l of lines) {
      const e = asNumber(l.epoch);
      if (e !== null) epochs.push(e);
    }
    const oldest = epochs.length === 0 ? null : Math.min.apply(null, epochs);
    const newest = epochs.length === 0 ? null : Math.max.apply(null, epochs);
    let added = 0;
    for (const l of lines) {
      const e = asNumber(l.epoch);
      if (e !== null && base.lastEpoch !== null && base.lastEpoch !== undefined && e <= base.lastEpoch) continue;
      added += 1;
    }
    const seen = {};
    const union = [];
    for (const l of (asList(base.lines) || []).concat(lines)) {
      const e = asNumber(l.epoch);
      const msg = sanitizeText(l.message, 200);
      const key = String(e) + "|" + msg;
      if (seen[key]) continue;
      seen[key] = true;
      union.push({ epoch: e, message: msg });
    }
    union.sort(function (a, b) { return (a.epoch === null ? 0 : a.epoch) - (b.epoch === null ? 0 : b.epoch); });
    const cand = {
      sig: sig,
      boot: base.boot === undefined ? boot : base.boot,
      firstEpoch: base.firstEpoch !== null && base.firstEpoch !== undefined && (oldest === null || base.firstEpoch <= oldest)
        ? base.firstEpoch : oldest,
      lastEpoch: newest !== null && (base.lastEpoch === null || base.lastEpoch === undefined || newest > base.lastEpoch)
        ? newest : base.lastEpoch,
      count: Math.max(1, (asNumber(base.count) || 0) + added),
      saturated: base.saturated === true || scanSaturated === true,
      bootIso: base.bootIso === undefined ? null : base.bootIso,
      lines: union.slice(-CRASH_LINES_MAX),
    };
    if (JSON.stringify(cand) === JSON.stringify(base)) continue;
    next[sig] = cand;
    changed = true;
  }
  return { next: next, changed: changed };
}

// The power latch freezes the freshest unclean boundary and its evidence. A
// clean boundary never clears it (persistence is the point); a second unclean
// boundary refreshes the evidence.
function crashMergePower(latched, boundary) {
  if (boundary === null || boundary.unclean !== true) return { next: latched, changed: false };
  const base = latched.power && typeof latched.power === "object"
    ? latched.power
    : { sig: "power", boot: -1, firstEpoch: null, lastEpoch: null, count: 0, saturated: false, bootIso: null, lines: [] };
  const cand = {
    sig: "power",
    boot: -1,
    firstEpoch: base.firstEpoch === undefined ? null : base.firstEpoch,
    lastEpoch: base.lastEpoch === undefined ? null : base.lastEpoch,
    count: (asNumber(base.count) || 0) + (base.bootIso === boundary.iso ? 0 : 1),
    saturated: base.saturated === true,
    bootIso: sanitizeText(boundary.iso, 64) || null,
    lines: boundary.raw === null ? [] : [{ epoch: null, message: sanitizeText(boundary.raw, 200) }],
  };
  if (JSON.stringify(cand) === JSON.stringify(base)) return { next: latched, changed: false };
  const next = {};
  for (const k in latched) next[k] = latched[k];
  next.power = cand;
  return { next: next, changed: true };
}

// The per-cycle decode. prev and last are { text, exit, done } (once per
// session, done only once they have answered readably); boot is { text, exit }
// (every cycle). Exit past 1 is an unreadable scan: the honest unknown row
// for the cycle, never a confident clean zero - and for prev/last, a lane
// that is not done and runs again.
function crashSysUpdate(prev, last, boot, cursor, latched) {
  let next = latched && typeof latched === "object" ? latched : {};
  let changed = false;
  let unknown = false;
  let maxEpoch = asNumber(cursor);

  const p = prev && typeof prev === "object" ? prev : {};
  const pExit = asNumber(p.exit);
  if (pExit === null || (pExit !== 0 && pExit !== 1)) unknown = true;
  else if (p.done === true) {
    const lines = parseJournalLines(p.text);
    const m = crashMergeScan(next, crashScanBySig(lines), -1, lines.length >= CRASH_MAX_LINES);
    if (m.changed) { next = m.next; changed = true; }
    for (const line of lines) {
      const e = asNumber(line.epoch);
      if (e !== null && (maxEpoch === null || e > maxEpoch)) maxEpoch = e;
    }
  }
  const l = last && typeof last === "object" ? last : {};
  const lExit = asNumber(l.exit);
  if (lExit === null || (lExit !== 0 && lExit !== 1)) unknown = true;
  else if (l.done === true) {
    const m = crashMergePower(next, uncleanShutdown(parseLastBoots(l.text)));
    if (m.changed) { next = m.next; changed = true; }
  }
  const b = boot && typeof boot === "object" ? boot : {};
  const bExit = asNumber(b.exit);
  if (bExit !== null && bExit !== 0 && bExit !== 1) unknown = true;
  else if (bExit !== null) {
    const lines = parseJournalLines(b.text);
    const m = crashMergeScan(next, crashScanBySig(lines), 0, lines.length >= CRASH_MAX_LINES);
    if (m.changed) { next = m.next; changed = true; }
    for (const line of lines) {
      const e = asNumber(line.epoch);
      if (e !== null && (maxEpoch === null || e > maxEpoch)) maxEpoch = e;
    }
  }

  const entries = crashSysCodes(next);
  if (unknown) entries.push(crashUnknownEntry());
  return { cursor: maxEpoch, latched: next, entries: entries, changed: changed };
}

function crashUnknownEntry() {
  return sysCode("crash", SYS_SUBJECTS.crash, 1,
    "Crash log unreadable, forensic state unknown.",
    SYS_STATUS.unknown, SYS_FIX.moderate, { readable: false });
}

function crashSysCodes(latched) {
  const map = latched && typeof latched === "object" ? latched : {};
  const out = [];
  for (const sig of CRASH_SIGS) {
    const r = map[sig];
    if (!r || typeof r !== "object") continue;
    if (CRASH_BANDS[sig] === undefined) continue;
    out.push(crashRecordEntry(r));
  }
  return out;
}

// The entry a latch renders. The issue line carries the terse count and the
// culprit the evidence names; the detail carries the facts for the diagnosis
// JSON and the tooltip.
function crashRecordEntry(record) {
  const r = record && typeof record === "object" ? record : {};
  const sig = sanitizeText(r.sig, 16);
  const band = CRASH_BANDS[sig] === undefined ? 1 : CRASH_BANDS[sig];
  const count = asNumber(r.count);
  const countText = count === null ? "some" : (r.saturated === true ? count + "+" : String(count));
  const issue = crashIssue(sig, countText, r);
  const status = band >= 2 ? SYS_STATUS.crashSevere : SYS_STATUS.crashModerate;
  return sysCode("crash", crashSubject(sig), band, issue, status, CRASH_FIX,
    {
      sig: sig,
      boot: asNumber(r.boot),
      firstEpoch: asNumber(r.firstEpoch),
      lastEpoch: asNumber(r.lastEpoch),
      count: count,
      saturated: r.saturated === true,
      bootIso: sanitizeText(r.bootIso, 64) || null,
      lines: asList(r.lines) || [],
    });
}

function crashIssue(sig, countText, r) {
  const hits = countText === "1" ? "1 hit" : countText + " hits";
  if (sig === "power") return "The last boot did not end cleanly.";
  if (sig === "nvrm") return "NVRM error: " + hits + " in the log.";
  if (sig === "oom") return "OOM kill: " + hits + ". Victim: " + crashCulprit(sig, r) + ".";
  if (sig === "rcu") return "RCU stall: " + hits + ". Culprit: " + crashCulprit(sig, r) + ".";
  if (sig === "lockup") return "Soft lockup: " + hits + ". Culprit: " + crashCulprit(sig, r) + ".";
  if (sig === "hung") return "Hung task: " + hits + ". Culprit: " + crashCulprit(sig, r) + ".";
  if (sig === "watchdog") return "Watchdog BUG: " + hits + ". Culprit: " + crashCulprit(sig, r) + ".";
  return "Crash signature " + sig + ": " + hits + ".";
}

// The culprit a signature's evidence names, newest line first, sanitized like
// every visible word: the bracketed task of a soft lockup, the task after
// "INFO: task ", the oom victim, the kernel module otherwise.
function crashCulprit(sig, r) {
  const lines = asList(r.lines) || [];
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const c = crashCulpritOf(sig, lines[i] && lines[i].message);
    if (c !== null) return c;
  }
  if (sig === "nvrm") return "NVRM";
  return "kernel";
}

function crashCulpritOf(sig, message) {
  const m = String(message === undefined || message === null ? "" : message);
  if (sig === "lockup") {
    const at = m.indexOf("[");
    const close = at >= 0 ? m.indexOf("]", at) : -1;
    if (at >= 0 && close > at) {
      const inner = m.slice(at + 1, close);
      const colon = inner.indexOf(":");
      const clean = sanitizeText(colon >= 0 ? inner.slice(0, colon) : inner, 24);
      if (clean.length > 0) return clean;
    }
    return null;
  }
  if (sig === "hung") {
    const at = m.indexOf("INFO: task ");
    if (at >= 0) {
      const rest = m.slice(at + "INFO: task ".length);
      let end = rest.length;
      const colon = rest.indexOf(":");
      const space = rest.indexOf(" ");
      if (colon >= 0) end = Math.min(end, colon);
      if (space >= 0) end = Math.min(end, space);
      const clean = sanitizeText(rest.slice(0, end).trim(), 24);
      if (clean.length > 0) return clean;
    }
    return null;
  }
  if (sig === "oom") {
    const k = /Killed process \d+ \(([^)]+)\)/.exec(m);
    if (k !== null) {
      const clean = sanitizeText(k[1], 24);
      if (clean.length > 0) return clean;
    }
    const t = /task=([^,]+)/.exec(m);
    if (t !== null) {
      const clean = sanitizeText(t[1], 24);
      if (clean.length > 0) return clean;
    }
    return null;
  }
  const mod = kernelModuleOf(m);
  return mod === "kernel" ? null : mod;
}

// Acknowledge: the map minus one signature, pure. The dash asks codeAckable
// before it offers the clear; the monitor performs it and writes the file.
function ackCrashRecord(latched, sig) {
  const map = latched && typeof latched === "object" ? latched : {};
  const s = sanitizeText(sig, 16);
  if (map[s] === undefined) return map;
  const next = {};
  for (const k in map) if (k !== s) next[k] = map[k];
  return next;
}

function crashSigOf(entry) {
  const e = entry || {};
  const a = e.alert || {};
  if (a.type !== "sys" || a.sys !== "crash") return null;
  const key = sanitizeText(a.key, 32);
  const prefix = SYS_SUBJECTS.crash + ":";
  if (key.indexOf(prefix) !== 0) return null;
  const sig = sanitizeText(key.slice(prefix.length), 16);
  return CRASH_BANDS[sig] === undefined ? null : sig;
}

// Round 13: what may be acknowledged. Every fault code is - the captain's
// C2192 right-click was a silent no-op before this rule, because the bar
// restart code is not a crash latch. What never is: the honest unknown rows
// and the dead-shell state (sensor states, not occurrences - hiding a broken
// sensor would lie), drive codes (they ride the band system, released by the
// condition itself), and junk.
function codeAckable(entry) {
  return codeOccurrenceOf(entry) !== null;
}

// --- round 13: the once-per-occurrence seen ledger ---------------------------
//
// The captain's 2026-11-23 ruling: "it keeps throwing the same engine codes
// even though I've already seen them. I'll click them and they will come to
// you. we need to make sure that the user is only notified once per engine
// code." The evidence had two roots. First, the crash latch survived bar
// restarts but the acknowledge did not: ackCrashRecord removes the signature
// and leaves no durable record of the removal, so the next session's
// once-per-session boot -1 scan re-merged the same journal lines over an
// empty base and re-raised every code the captain had already cleared - which
// is why the codes came back after every shell restart. Second, the live
// bar-restart code C2192 could not be cleared at all: codeAckable accepted
// crash entries only, and the row's issue text carries a changing age ("2
// minutes ago", then "3"), so a dismiss keyed on anything the row prints
// could never match twice - and a dismiss keyed on nothing never happened.
//
// The rule: an occurrence is identified by a STABLE signature, never by human
// text or an age. Per family:
//   crash:<sig>  the latch record's own evidence - firstEpoch/lastEpoch/count,
//                and the unclean boot's ISO for the power code
//   bar          the restart event itself: uptimeSec - ageSec, the moment the
//                restart landed counted from the system boot, PAIRED WITH the
//                current boot's ISO (bootIsoFromLast, off the wtmp read the
//                crash lane owns) - the moment is boot-relative and the
//                ledger crosses reboots, so a record from one boot must
//                never suppress a restart in another. Uptime and process age
//                grow one for one, so the value is constant across polls
//                (probe jitter is seconds), and a bar restart does not move
//                the system uptime, so the identity survives the restarts
//                that re-derive the code. A NEW restart is a later moment
//                within the same boot, so it is new evidence.
//   kernel/gpu   the batch's newest journal epoch (detail.untilEpoch)
//   layer:<unit> systemd's own NRestarts counter
//   disk         the sustained run's start epoch (runStartMs)
//   ram          the pressure window's start (aboveSinceMs)
// A seen occurrence is suppressed from the codes column and refused a second
// note. It re-raises only on genuinely new evidence: a later epoch, a
// different count (higher OR reset-and-climbing), or a new unclean boot.

// Epoch tolerance per family, in seconds: the probe jitter these identities
// legitimately carry. The bar probe rounds to whole seconds and lands on
// different poll clocks (measured: the same restart probed 2 s apart); the
// sustained windows restart from a poll clock of their own.
var CODE_SEEN_TOL_SEC = { bar: 30, ram: 60, disk: 60 };

// The occurrence an entry names, or null when the entry is not an occurrence
// (a sensor state, a drive code, junk). Everything the record carries is
// machine-measured, never text the row prints.
function codeOccurrenceOf(entry) {
  const e = entry && typeof entry === "object" ? entry : null;
  if (e === null) return null;
  const a = e.alert && typeof e.alert === "object" ? e.alert : {};
  if (a.type !== "sys") return null;
  const sys = sanitizeText(a.sys, 16);
  const key = sanitizeText(a.key, 96);
  if (key.length === 0) return null;
  const d = a.detail && typeof a.detail === "object" ? a.detail : {};
  if (sys === "crash") {
    if (crashSigOf(e) === null) return null;
    const iso = sanitizeText(d.bootIso, 64);
    return {
      key: key,
      epoch: asNumber(d.firstEpoch),
      count: asNumber(d.count),
      lastEpoch: asNumber(d.lastEpoch),
      bootIso: iso.length > 0 ? iso : null,
      tolSec: 0,
    };
  }
  if (sys === "bar") {
    const age = asNumber(d.ageSec);
    const up = asNumber(d.uptimeSec);
    if (age === null || up === null) return null;
    const iso = sanitizeText(d.bootIso, 64);
    return { key: key, epoch: up - age, count: null, lastEpoch: null,
      bootIso: iso.length > 0 ? iso : null, tolSec: CODE_SEEN_TOL_SEC.bar };
  }
  if (sys === "kernel" || sys === "gpu") {
    const until = asNumber(d.untilEpoch);
    if (until === null) return null;
    return { key: key, epoch: until, count: null, lastEpoch: null, bootIso: null, tolSec: 0 };
  }
  if (sys === "layer") {
    const restarts = asNumber(d.restarts);
    if (restarts === null) return null;
    return { key: key, epoch: null, count: restarts, lastEpoch: null, bootIso: null, tolSec: 0 };
  }
  if (sys === "disk") {
    const runStart = asNumber(d.runStartMs);
    if (runStart === null) return null;
    return { key: key, epoch: runStart / 1000, count: null, lastEpoch: null, bootIso: null,
      tolSec: CODE_SEEN_TOL_SEC.disk };
  }
  if (sys === "ram") {
    const above = asNumber(d.aboveSinceMs);
    if (above === null) return null;
    return { key: key, epoch: above / 1000, count: null, lastEpoch: null, bootIso: null,
      tolSec: CODE_SEEN_TOL_SEC.ram };
  }
  return null;
}

// Is this live occurrence the one the record says was seen? Same subject, no
// new evidence: the count is the same (a counter that reset and is climbing
// again is NOT the seen occurrence), the last epoch is not later, the epoch
// is not past the record's by more than the family tolerance, and the unclean
// boot is the same boundary.
function seenSuppressed(live, record) {
  const l = live && typeof live === "object" ? live : null;
  const r = record && typeof record === "object" ? record : null;
  if (l === null || r === null) return false;
  if (String(l.key) !== String(r.key)) return false;
  const lIso = l.bootIso === undefined || l.bootIso === null ? null : String(l.bootIso);
  const rIso = r.bootIso === undefined || r.bootIso === null ? null : String(r.bootIso);
  if (lIso !== rIso) return false;
  const lCount = asNumber(l.count);
  const rCount = asNumber(r.count);
  if (lCount !== null && rCount !== null && lCount !== rCount) return false;
  const lLast = asNumber(l.lastEpoch);
  const rLast = asNumber(r.lastEpoch);
  if (lLast !== null && rLast !== null && lLast > rLast) return false;
  const lEpoch = asNumber(l.epoch);
  const rEpoch = asNumber(r.epoch);
  const tol = asNumber(l.tolSec);
  if (lEpoch !== null && rEpoch !== null && lEpoch > rEpoch + (tol === null ? 0 : tol)) return false;
  return true;
}

// The codes column against the ledger: kept entries surface, suppressed ones
// were already seen and must not surface (nor light the emblem - the caller
// filters before anything renders). Entries with no occurrence always ride
// through: an unknown row is a sensor state, not a code to dismiss.
function seenFilter(entries, seen) {
  const map = seen && typeof seen === "object" ? seen : {};
  const kept = [];
  const suppressed = [];
  for (const entry of asList(entries) || []) {
    const occ = codeOccurrenceOf(entry);
    if (occ !== null && seenSuppressed(occ, map[occ.key])) {
      suppressed.push(entry);
      continue;
    }
    kept.push(entry);
  }
  return { kept: kept, suppressed: suppressed };
}

// Recording one occurrence: the ledger holds, per subject, the occurrence
// last seen - REPLACE, not max, because a counter that reset or an earlier
// epoch after a re-derivation is a different occurrence and must not be
// buried under a bigger old number.
function seenMerge(seen, occurrence) {
  const map = seen && typeof seen === "object" ? seen : {};
  const occ = occurrence && typeof occurrence === "object" ? occurrence : null;
  if (occ === null) return map;
  const key = sanitizeText(occ.key, 96);
  if (key.length === 0) return map;
  const next = {};
  for (const k in map) next[k] = map[k];
  next[key] = {
    key: key,
    epoch: asNumber(occ.epoch),
    count: asNumber(occ.count),
    lastEpoch: asNumber(occ.lastEpoch),
    bootIso: occ.bootIso === undefined || occ.bootIso === null ? null : sanitizeText(occ.bootIso, 64),
  };
  return next;
}

// Overlaying a whole map (the file over the session at load): per key the
// overlay wins, because the session's record is the fresher seeing.
function seenMergeMap(base, overlay) {
  const b = base && typeof base === "object" ? base : {};
  const o = overlay && typeof overlay === "object" ? overlay : {};
  const next = {};
  for (const k in b) next[k] = b[k];
  for (const k in o) next[k] = o[k];
  return next;
}

// The ledger's file shape, sanitized: junk keys and records drop, every
// number reads through asNumber, the boot ISO through sanitizeText. An old
// crash-codes.json with no seen map reads as empty - the migration is the
// load itself, and it is idempotent.
function normalizeSeenCodes(raw) {
  const map = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const k in map) {
    const key = sanitizeText(k, 96);
    if (key.length === 0) continue;
    const r = map[k];
    if (!r || typeof r !== "object") continue;
    const epoch = asNumber(r.epoch);
    const count = asNumber(r.count);
    const lastEpoch = asNumber(r.lastEpoch);
    const iso = sanitizeText(r.bootIso, 64);
    if (epoch === null && count === null && lastEpoch === null && iso.length === 0) continue;
    out[key] = { key: key, epoch: epoch, count: count, lastEpoch: lastEpoch,
      bootIso: iso.length > 0 ? iso : null };
  }
  return out;
}

// --- the bar emblem's truth (round 12) --------------------------------------
//
// The captain clicked the white engine icon and found the wedged boot's
// latched codes sitting underneath it. The latch is the machine's history,
// so the history lights the icon: amber at band 1 (oom, power), red at band
// 2 (lockup, rcu, hung, watchdog, nvrm) - CRASH_BANDS, no new thresholds -
// until the acknowledge clears the last one. The unknown row is not a latch
// and never lights anything; nor do the live round-9 codes or the drive
// entries, which are not latches. The live fault keeps the badge exactly as
// it always was: the history only ever RAISES the band, never downgrades it.
function crashBarEntry(sysEntries) {
  const list = asList(sysEntries) || [];
  let band = 0;
  for (const e of list) {
    if (!e || typeof e !== "object") continue;
    const sig = crashSigOf(e);
    if (sig === null) continue;
    const b = CRASH_BANDS[sig] === undefined ? 1 : CRASH_BANDS[sig];
    if (b > band) band = b;
  }
  return band === 0 ? null : { type: "crash", band: band, latched: true };
}

// The badge pick the widget renders: the live readings' most-severe entry
// (memory.js mostSevereForBar, passed through untouched) unless the latch
// outranks it, in which case the crash entry stands in the live one's place
// and RingKit's badgeParams turns the band into the same severity language.
function barBadgeWithCrash(liveEntry, sysEntries) {
  const crash = crashBarEntry(sysEntries);
  const live = liveEntry && typeof liveEntry === "object" ? liveEntry : null;
  let liveBand = 0;
  if (live !== null) {
    const b = asNumber(live.band);
    if (b !== null && b > liveBand) liveBand = Math.min(3, Math.floor(b));
  }
  return crash !== null && crash.band > liveBand ? crash : live;
}

// The latch file's shape, sanitized: unknown signatures and junk records drop,
// evidence lines clamp to the record cap and the text cap.
function normalizeCrashLatched(raw) {
  const map = raw && typeof raw === "object" ? raw : {};
  const codes = map.codes && typeof map.codes === "object" ? map.codes : {};
  const out = {};
  for (const sig of CRASH_SIGS) {
    const r = codes[sig];
    if (!r || typeof r !== "object") continue;
    const count = asNumber(r.count);
    const lines = [];
    const rawLines = asList(r.lines) || [];
    for (const l of rawLines) {
      if (!l || typeof l !== "object") continue;
      lines.push({ epoch: asNumber(l.epoch), message: sanitizeText(l.message, 200) });
      if (lines.length >= CRASH_LINES_MAX) break;
    }
    out[sig] = {
      sig: sig,
      boot: asNumber(r.boot),
      firstEpoch: asNumber(r.firstEpoch),
      lastEpoch: asNumber(r.lastEpoch),
      count: count === null ? 1 : Math.max(1, Math.floor(count)),
      saturated: r.saturated === true,
      bootIso: sanitizeText(r.bootIso, 64) || null,
      lines: lines,
    };
  }
  return { codes: out };
}

// Merging the file back over what this session already latched (or the other
// way around): the record with the newer lastEpoch wins; ties go to the
// overlay, so the fresh scan's power evidence beats the file's older copy.
function crashMergeLatched(base, overlay) {
  const b = normalizeCrashLatched({ codes: base && typeof base === "object" ? base : {} }).codes;
  const o = normalizeCrashLatched({ codes: overlay && typeof overlay === "object" ? overlay : {} }).codes;
  const out = {};
  for (const sig of CRASH_SIGS) {
    const br = b[sig];
    const or = o[sig];
    if (!br && !or) continue;
    if (!br) { out[sig] = or; continue; }
    if (!or) { out[sig] = br; continue; }
    const bl = asNumber(br.lastEpoch);
    const ol = asNumber(or.lastEpoch);
    if (bl === null && ol === null) out[sig] = or;
    else if (ol === null) out[sig] = br;
    else if (bl === null) out[sig] = or;
    else out[sig] = ol >= bl ? or : br;
  }
  return out;
}

// --- round 11: the sustained RAM-pressure code -------------------------------
//
// The captain's revision of the round-2 ruling: RAM high is still never a
// code, but pressure held over the red ceiling is. Pressure is stall time:
// the code reads PSI some avg10 and nothing else, so a single spike stays
// gauge-only and a cache-resident machine at PSI 0 cannot light it by any
// path. Red and amber are the alert ceilings the user already set
// (thresholdsFor(state, "ram")), not new numbers.

var PSI_CODE_SUSTAIN_SEC = 180;
var PSI_CODE_CLEAR_SEC = 300;
// A clock gap bigger than this (sleep, a suspended bar) restarts both
// windows instead of latching across the jump.
var PSI_CODE_GAP_MS = 120000;

function psiPressureSysCode(psi, thresholds, prev, nowMs, sustainSecOverride, quiet) {
  const pair = thresholds && typeof thresholds === "object" ? thresholds : {};
  const amberNum = asNumber(pair.amber);
  const redNum = asNumber(pair.red);
  const amber = amberNum === null ? PSI_AMBER_AT : amberNum;
  const red = redNum === null ? PSI_RED_AT : redNum;
  const override = asNumber(sustainSecOverride);
  const sustainMs = (override !== null && override > 0 ? override : PSI_CODE_SUSTAIN_SEC) * 1000;
  const clearMs = PSI_CODE_CLEAR_SEC * 1000;
  const memory = prev && typeof prev === "object" ? prev : {};
  const state = {
    aboveSinceMs: asNumber(memory.aboveSinceMs),
    belowSinceMs: asNumber(memory.belowSinceMs),
    latched: memory.latched === true,
    atMs: asNumber(memory.atMs),
  };
  const value = asNumber(psi);
  const now = asNumber(nowMs);

  // A calibration run (or its hot aftermath) induces the very pressure this
  // code watches: freeze, show a latch that predates the run, decide nothing.
  if (quiet === true) {
    return { next: state, entry: state.latched ? psiPressureEntry(value, state, now) : null };
  }
  if (value === null) {
    // An unreadable reading decides nothing: the state is kept, and a latch
    // that predates it stays visible until real calm clears it.
    return { next: state, entry: state.latched ? psiPressureEntry(null, state, now) : null };
  }

  if (state.atMs !== null && now - state.atMs > PSI_CODE_GAP_MS) {
    state.aboveSinceMs = null;
    state.belowSinceMs = null;
  }
  state.atMs = now;

  if (value >= red) {
    state.belowSinceMs = null;
    if (state.aboveSinceMs === null) state.aboveSinceMs = now;
    if (!state.latched && now - state.aboveSinceMs >= sustainMs) state.latched = true;
  } else if (value >= amber) {
    // Between the lines: the sustain window restarts, the clear window
    // restarts, the latch holds.
    state.aboveSinceMs = null;
    state.belowSinceMs = null;
  } else {
    state.aboveSinceMs = null;
    if (state.latched) {
      if (state.belowSinceMs === null) state.belowSinceMs = now;
      else if (now - state.belowSinceMs >= clearMs) {
        state.latched = false;
        state.belowSinceMs = null;
      }
    } else {
      state.belowSinceMs = null;
    }
  }
  return { next: state, entry: state.latched ? psiPressureEntry(value, state, now) : null };
}

function psiPressureEntry(value, state, nowMs) {
  const v = asNumber(value);
  const above = asNumber(state.aboveSinceMs);
  const now = asNumber(nowMs);
  const held = v !== null && above !== null && now !== null
    ? Math.max(1, Math.round((now - above) / 60000))
    : null;
  const issue = v === null
    ? "RAM pressure sustained: PSI unknown."
    : "RAM pressure sustained: " + v.toFixed(1) + " PSI held " +
      Math.max(1, held) + (held === 1 ? " minute." : " minutes.");
  return sysCode("ram", SYS_SUBJECTS.ram, 2, issue,
    SYS_STATUS.severe, above !== null ? ackFix(SYS_FIX.severe) : SYS_FIX.severe,
    { psiSomeAvg10: v, aboveSinceMs: above, atMs: asNumber(state.atMs) });
}

// The codes column, drives and system faults merged. One column, most
// critical at the top, code ascending inside the same band: the sort is the
// one codesFromReadings applies, now over both families.
function allCodes(driveCodes, systemCodes) {
  const out = [];
  const drive = driveCodes === null || driveCodes === undefined ? [] : driveCodes;
  const system = systemCodes === null || systemCodes === undefined ? [] : systemCodes;
  for (const c of drive) if (c) out.push(c);
  for (const c of system) if (c) out.push(c);
  out.sort(function (a, b) {
    if (a.sev !== b.sev) return a.sev === "r" ? -1 : 1;
    if (a.band !== b.band) return b.band - a.band;
    return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
  });
  return out;
}

// --- the system code diagnosis (round 9) ------------------------------------
//
// The click payload's full detail: exact journal lines, unit names, counts.
// Same trust law as the drive diagnosis: one line, every backtick and angle
// bracket scrubbed, so a kernel or unit string can never forge or close the
// fence.
function systemDiagnosisDoc(entry, detail) {
  const e = entry || {};
  const a = e.alert || {};
  return {
    code: e.code,
    severity: diagnosisSeverity(e),
    system: a.sys,
    cause: e.issue,
    detail: detail === undefined || detail === null ? {} : detail,
    recommendation: systemDiagnosisRecommendation(a.sys, e.sev),
  };
}

function systemDiagnosisJson(entry) {
  const a = (entry || {}).alert || {};
  return JSON.stringify(systemDiagnosisDoc(entry, a.detail || {})).replace(/[`<>]/g, " ");
}

// The note payload's diagnosis: the dash's own system diagnosis with every
// evidence-line array summarized to a count, so a note stays one bounded
// line - the full lines live in the journal and the latch, not in the wake.
function systemNoteDiagnosisJson(entry) {
  const d = ((entry || {}).alert || {}).detail || {};
  const detail = {};
  for (const k in d) {
    if (k === "lines") continue;
    detail[k] = d[k];
  }
  const lines = asList(d.lines);
  detail.evidenceLines = lines === null ? 0 : lines.length;
  return JSON.stringify(systemDiagnosisDoc(entry, detail)).replace(/[`<>]/g, " ");
}

// The engine-code click's note body (round 12): the fixed frame, the row's
// own issue line, then the dash's diagnosis as the data payload. One line,
// scrubbed exactly like the diagnosis JSON: control characters, bidi
// overrides and angle brackets cannot forge the frame or break the note.
function codeNotePayload(entry, rows) {
  const e = entry || {};
  const code = sanitizeText(e.code, 16);
  const issue = sanitizeText(e.issue, 160);
  const diagnosis = e.alert !== undefined && e.alert !== null && e.alert.type === "sys"
    ? systemNoteDiagnosisJson(e)
    : diagnosisJson(e, rows);
  return ("quattro engine code " + code + ": " + issue +
    " - diagnosis: " + diagnosis).replace(/[`<>]/g, " ");
}

// The fixed advice, in the dash's own words. The GPU wedge's words are law:
// there is no in-place GPU reset on this hardware, and the copy never
// pretends otherwise.
function systemDiagnosisRecommendation(sys, sev) {
  if (sys === "gpu") {
    return "the nvidia driver is wedged. there is no in-place reset on this hardware. a reboot clears it. save work first. propose nothing that claims to reset the gpu in place.";
  }
  if (sys === "layer") {
    return "report the unit's restart count and rate and name the cause. do not restart, stop, mask, or edit any unit yourself. propose the concrete change and wait for the user to confirm it.";
  }
  if (sys === "bar") {
    return "report when and why the shell last exited. do not restart the shell yourself.";
  }
  if (sys === "kernel") {
    return "identify the culprit module and whether the lines are still arriving. report first, propose second.";
  }
  if (sys === "disk") {
    return "this code is about the physical root drive named in the detail, never a cloud, network or fuse mount. read that drive's own busy percent beside the machine io stall score before proposing anything. name the processes behind the io stalls on that drive, ranked. do not kill, throttle, format or unmount anything yourself.";
  }
  if (sys === "crash") {
    return "report what wedged, which boot carried it, and the evidence lines. propose only what the user can confirm. do not reboot, format, unmount, or delete anything yourself.";
  }
  if (sys === "ram") {
    return "name the processes stalling the machine, ranked. pressure is stall time, not memory used. do not kill or throttle anything yourself.";
  }
  return sev === "r"
    ? "act now. report the fault and propose the fix."
    : "report the fault and propose the fix.";
}

// --- round 3: the hero tier phrase ------------------------------------------
//
// One overall tier for the machine, the worst thing the dashboard knows:
// 1 CRUISING ALONG (nothing over any line), 2 WARMING THOSE TIRES (amber
// somewhere), 3 WIDE OPEN THROTTLE (a severe band - drive band 2 or the red
// coolant light), 4 SLOW YOUR ROLL! (a critical-band drive), 5 HARD CRASH
// (the critical arm is live). Uncolored ink in the hero; the phrase is the
// whole message.
var TIERS = ["CRUISING ALONG", "WARMING THOSE TIRES", "WIDE OPEN THROTTLE", "SLOW YOUR ROLL!", "HARD CRASH"];

// Settings-driven, the form the dash calls: PSI is judged against the drawn
// psi pair and the reserve against the drawn batt pair, so the hero phrase,
// the emblem tint and the gauges beside them agree at every settings
// combination - a slider moves the bar, the light and the hero in one frame.
// A reservePct of 0 is a fully used swap (the battery blinks red); null means
// no swap is configured, which never drives the tier.
function tierFromStateWith(codes, coolant, psiSome, reservePct, armLive, psiPair, battPair) {
  if (armLive === true) return 5;
  let worst = 0;
  const list = codes === null || codes === undefined ? [] : codes;
  for (let i = 0; i < list.length; i += 1) {
    const b = asNumber(list[i] && list[i].band) || 0;
    if (b > worst) worst = b;
  }
  const cb = asNumber(coolant);
  if (cb !== null && cb > worst) worst = cb;
  const p = gaugePair("psi", psiPair);
  const psi = asNumber(psiSome);
  if (psi !== null) {
    if (psi >= p.red) { if (worst < 2) worst = 2; }
    else if (psi >= p.amber && worst < 1) worst = 1;
  }
  const b = gaugePair("batt", battPair);
  const r = asNumber(reservePct);
  if (r !== null) {
    if (r < b.red) { if (worst < 2) worst = 2; }
    else if (r < b.amber && worst < 1) worst = 1;
  }
  return 1 + Math.min(3, worst);
}

function tierFromState(codes, coolant, psiSome, reservePct, armLive) {
  return tierFromStateWith(codes, coolant, psiSome, reservePct, armLive,
    { amber: PSI_AMBER_AT, red: PSI_RED_AT }, { amber: LED_GREEN_AT, red: LED_YELLOW_AT });
}

function tierPhrase(tier) {
  const t = asNumber(tier);
  const i = t === null ? 0 : Math.max(0, Math.min(4, t - 1));
  return TIERS[i];
}

// --- round 3: the VRAM HEADROOM bar gauge -----------------------------------
//
// A horizontal reservoir that drains RIGHT-TO-LEFT: the FULL mark is the
// right end, and as headroom is lost the needle and the fill edge move LEFT.
// The needle position from the left is the headroom fraction (free / total);
// the red zone hugs the far left - almost nothing free - then amber, then
// open field. Zone edges are the coolant thresholds themselves (the settings
// pair's red and amber over total; the floor chain when no pair is stored), so
// the gauge and the light can never disagree.
function headroomFrac(freeMib, totalMib) {
  const free = asNumber(freeMib);
  const total = asNumber(totalMib);
  if (free === null || total === null || total <= 0) return null;
  return Math.max(0, Math.min(1, free / total));
}

// The pair-parameterized form (the gauge-threshold settings law): the dash
// draws the bar's zones from the monitor's settings pair, so a dragged slider
// moves the bar and the light in the same frame and the two can never
// disagree. The pair arrives already sanitized (coolantPairUnclamped keeps the
// junk fallback and the margin fallback, and never clamps a floor-chain pair
// onto the slider scale).
function headroomZonesWith(totalMib, redMib, amberMib) {
  const total = asNumber(totalMib);
  if (total === null || total <= 0) return [];
  const p = coolantPairUnclamped(redMib, amberMib);
  const redEnd = Math.min(1, p.red / total);
  const amberEnd = Math.min(1, p.amber / total);
  const zones = [];
  if (redEnd > 0) zones.push({ from: 0, to: redEnd, kind: "red" });
  if (amberEnd > redEnd) zones.push({ from: redEnd, to: amberEnd, kind: "amber" });
  return zones;
}

function codeTip(code) {
  const c = code || {};
  // Round 7 item 2: the code row's hover is one line too - the status line.
  // Round 11: a crash latch's hover is the detail the captain asked to view:
  // when it fired, the newest evidence line, and how to clear the code.
  // Round 13: every clearable fault code says how it clears.
  const rows = [
    { label: "Status:", text: c.status, cls: c.sev === "r" ? "st-r" : "st-a" },
  ];
  if (crashSigOf(c) !== null) {
    const d = (c.alert && c.alert.detail) || {};
    const seen = crashSeenText(d);
    if (seen !== null) rows.push({ label: "Seen:", text: seen, cls: "" });
    const evidence = crashEvidenceLine(d);
    if (evidence !== null) rows.push({ label: "Evidence:", text: evidence, cls: "" });
  }
  // The DISK row's hover names the drive the code is about and the two numbers
  // it needs, so a root-drive stall can be told from a cloud, network or fuse
  // wait without opening the note (the captain's 2026-12-11 ruling).
  if (c.alert && c.alert.sys === "disk") {
    const drive = diskTipRow(c.alert.detail);
    if (drive !== null) rows.push({ label: "Drive:", text: drive, cls: "" });
  }
  if (codeAckable(c)) {
    rows.push({ label: "Clear:", text: "right click clears the code. it stays cleared until new evidence arrives.", cls: "" });
  }
  return {
    header: c.code,
    sev: c.sev,
    rows: rows,
  };
}

// The DISK hover's Drive row: the validated device name, the drive's own busy
// percent and the machine stall score, or what is unknown about each. Unknown
// is said as unknown, never as zero.
function diskTipRow(d) {
  const dd = d && typeof d === "object" ? d : {};
  const device = isBlockDeviceName(dd.device) ? dd.device : null;
  const busy = asNumber(dd.busyPct);
  const avg = asNumber(dd.someAvg60);
  const parts = [];
  parts.push(device === null ? "root drive unknown" : "root drive " + device);
  parts.push(busy === null ? "busy unknown" : busy.toFixed(1) + "% busy");
  parts.push(avg === null ? "io pressure unknown" : "io pressure avg60 " + avg.toFixed(1));
  return parts.join(", ");
}

// The Seen row: ISO timestamps off the record's epochs, or the wtmp boot ISO
// for the power latch. Machine data, sanitized.
function crashSeenText(d) {
  const dd = d || {};
  const first = asNumber(dd.firstEpoch);
  const last = asNumber(dd.lastEpoch);
  if (first === null && last === null) {
    const iso = sanitizeText(dd.bootIso, 64);
    return iso.length > 0 ? "boot " + iso : null;
  }
  const parts = [];
  if (first !== null) parts.push(new Date(first * 1000).toISOString());
  if (last !== null && (first === null || last !== first)) parts.push("to " + new Date(last * 1000).toISOString());
  return parts.length === 0 ? null : parts.join(" ");
}

function crashEvidenceLine(d) {
  const lines = asList((d || {}).lines) || [];
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const msg = sanitizeText(lines[i] && lines[i].message, 80);
    if (msg.length > 0) return msg;
  }
  return null;
}

// --- the pre-computed diagnosis (round 2, the engine-code click) -------------
//
// The dash's own read on a code, sent with the click as a fenced JSON block
// in the agent prompt, so Hermes explains from the dashboard's numbers
// instead of re-diagnosing from scratch. The schema is the captain's: code,
// severity, cause, top consumers, recommendation.
//
// Trust law, because targets and device names are written by whoever
// formatted the filesystem: every device-controlled string passes through
// sanitizePath, the fence is emitted on ONE line (JSON.stringify never emits
// a raw newline, and a fence closes only at the start of a line, so a fence
// sequence inside a string can never close the block), and the final scrub
// replaces backticks and angle brackets wherever they survived. The header
// sentence and the fence itself live in memory.js promptWithDiagnosis.

function diagnosisSeverity(entry) {
  return (entry || {}).sev === "r" ? "severe" : "moderate";
}

// The recommendation is the band's fixed advice, in the dash's own words. A
// read-only mount has nothing to prune or compress there: only moving files
// off is possible, the same honest wording the prompts and the skills carry.
function diagnosisRecommendation(entry) {
  const e = entry || {};
  if (e.alert && e.alert.ro === true) {
    return "read-only. nothing can be pruned or compressed here. move files off.";
  }
  return e.sev === "r"
    ? "act now. move files off or prune before the drive fills."
    : "plan a cleanup. prune, compress, or move files off.";
}

// Top consumers at the granularity the dash actually has: the device's own
// mount-target rows, worst reading first, three at most. These are targets
// on ONE device, not processes; the JSON says so by carrying only what the
// monitor measured.
function diagnosisConsumers(entry, rows) {
  const list = rows === null || rows === undefined ? [] : rows;
  const key = (entry === null || entry === undefined) || entry.alert === undefined || entry.alert === null ? "" : String(entry.alert.key);
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const row = list[i];
    if (!row || String(row.key) !== key) continue;
    const pct = asNumber(row.pct);
    out.push({
      target: sanitizePath(row.target),
      pct: pct === null ? null : Math.round(pct),
      usedKb: asNumber(row.usedKb),
      availKb: asNumber(row.availKb),
    });
  }
  out.sort(function (a, b) { return ((b.pct === null ? 0 : b.pct) - (a.pct === null ? 0 : a.pct)); });
  return out.slice(0, 3);
}

function diagnosisJson(entry, rows) {
  const e = entry || {};
  const doc = {
    code: e.code,
    severity: diagnosisSeverity(e),
    cause: e.issue,
    topConsumers: diagnosisConsumers(e, rows),
    recommendation: diagnosisRecommendation(e),
  };
  return JSON.stringify(doc).replace(/[`<>]/g, " ");
}

// --- dispatch toast (the truthful copy, round 12) ---------------------------

// The plain click queues an inbox note to firstmate: it arrives on firstmate's
// next wake, so the toast says queued and wake, not processing now. The arm's
// started dispatch really is on its way, so its severe toast stays short.
function dispatchToast(code, severe) {
  return {
    mark: "\u2713",
    code: code,
    text: severe
      ? "to firstmate"
      : "queued to firstmate, processing on next wake",
  };
}

// The right-click acknowledge confirmation, the dispatch toasts' plain-word
// register. Clearing the code clears the row and records the occurrence as
// seen, durably; the journal and the machine keep their own evidence. The
// copy promises exactly what round 13 made true: the clear holds until new
// evidence arrives, not merely for the boot.
function codeAckToast(entry) {
  return "cleared " + String((entry || {}).code || "the code") + ". it stays cleared until new evidence arrives.";
}

// A severe code's click rides the arm, and the arm's gate can refuse it. The
// refusal is said in words, the way every other declined dispatch here is; the
// arm keys are shouldStartArm's own why tokens from memory.js, and
// no-firstmate-home is the note click's own gate - no firstmate home resolved,
// so no note exists to queue.
var REFUSALS = {
  "guard-off": "not sent. the guard is off.",
  "arm-live": "not sent. an agent is already on it.",
  "no-headroom": "not sent. no memory headroom.",
  "not-writer": "not sent. another screen owns the guard.",
  "no-firstmate-home": "not sent. no firstmate home found.",
  // Round 13: the once guard's refusal. A code whose occurrence was already
  // sent never queues a second note - the captain asked to be notified once.
  "already-seen": "not sent. this code was already sent.",
};

function dispatchRefused(code, why) {
  return {
    mark: "\u2717",
    code: code,
    text: REFUSALS[why] || "not sent.",
  };
}

// The settings row can ask for a red a user-set critical ceiling may not sit
// under: the ceiling store's own law (critical above red) refuses the write,
// and the refusal is said in words, the way every other declined action here
// is. The toast names the gauge and both numbers, so the fix (raise critical
// first) is one sentence away. A refusal with no critical in the record (not
// reachable through the drawn sliders, which clamp inside the store's range)
// still says what did not happen instead of nothing at all.
function ceilingBlockedToast(key, critical, red) {
  const c = asNumber(critical);
  const r = asNumber(red);
  const label = gaugeTitle(key);
  const tail = c !== null && c > 0
    ? "the " + label + " critical line at " + String(Math.round(c)) + " must sit above red " + String(Math.round(r)) + ". raise critical first."
    : "the " + label + " red line could not move to " + String(Math.round(r)) + ".";
  return {
    mark: "\u2717",
    code: "THRESHOLD",
    text: tail,
  };
}

// --- the reserved spares record (the approved footer, held back) -------------
//
// The captain's live-look ruling: future additions are not visible on the
// dashboard. The three reserved lanes (oil, thermometer, hazard triangle) are
// no longer drawn; this record is the note of what is held back, and the
// SYMBOLS artwork stays so the lanes can be lit for real when their data
// sources exist. Nothing here is user-visible.

var SPARES = {
  caption: "FUTURE LANES (RESERVED)",
  symbols: ["oil", "thermo", "tri"],
};

// --- symbols: the ISO artwork from the approved mockup -----------------------

var SYMBOLS = {
  temp: {
    viewBox: [0, 0, 200, 200],
    items: [
      {"stroke":true,"width":11,"d":"M100 46.891h42.77M100 94.454h42.77M100 70.673h42.77"},
      {"fill":true,"d":"m36.834 144.91c-1.971 0.01401-3.7808 0.30574-5.4473 0.74218v11.652c2.036-0.83323 3.7629-1.359 5.4629-1.3828 2.6385 0.05709 5.1369 1.0853 8.4082 2.5703 3.2971 1.4968 7.3897 3.4749 12.615 3.5156l0.0625 0.00196 0.0625-0.00196c5.3385-0.0799 9.5347-2.0588 12.852-3.5664 3.2891-1.495 5.6999-2.4862 8.084-2.5195 2.6385 0.05709 5.1369 1.0853 8.4082 2.5703 3.2971 1.4968 7.3897 3.4749 12.615 3.5156l0.062499 0.00196 0.0625-0.00196c5.3386-0.0799 9.5347-2.0588 12.852-3.5664 3.2891-1.495 5.7018-2.4862 8.0859-2.5195 2.6378 0.05749 5.1377 1.0856 8.4082 2.5703 3.2971 1.4968 7.3878 3.4769 12.613 3.5176h0.0625l0.0625-0.00196c5.3385-0.0798 9.5367-2.0588 12.854-3.5664 3.2891-1.495 5.6999-2.4862 8.084-2.5195 1.7996 0.03894 3.5508 0.55468 5.5098 1.334v-11.605c-1.6578-0.42054-3.4512-0.7076-5.4004-0.73828l-0.0625-0.00195h-0.0625c-5.2305 0.0372-9.3253 2.0195-12.621 3.5176-3.27 1.4864-5.7645 2.5153-8.4024 2.5703-2.3847-0.0349-4.7997-1.0279-8.0898-2.5215-3.3178-1.5062-7.5123-3.4805-12.846-3.5644l-0.0625-0.00195h-0.0625c-5.2306 0.0372-9.3253 2.0195-12.621 3.5176-3.27 1.4864-5.7645 2.5153-8.4023 2.5703-2.3847-0.0349-4.8017-1.0279-8.0918-2.5215-3.3179-1.5062-7.5103-3.4825-12.844-3.5664h-0.12695c-5.2305 0.0372-9.3253 2.0195-12.621 3.5176-3.27 1.4864-5.7625 2.5153-8.4004 2.5703-2.3847-0.0349-4.8017-1.0279-8.0918-2.5215-3.3179-1.5062-7.5123-3.4825-12.846-3.5664h-0.125z"},
      {"fill":true,"d":"m36.418 112.63-0.064453 0.00195c-7.2067 0.052-12.978 2.8462-17.967 5.1484-0.1665 0.07684-0.3176 0.14104-0.48242 0.21679v11.99c1.7869-0.7291 3.5056-1.4867 5.0918-2.2188 4.9848-2.3005 9.0605-4.0842 13.373-4.1328 4.6618 0.0909 8.8707 1.9195 13.838 4.209 4.9905 2.3002 10.759 5.0915 17.959 5.1484h0.12695c2.476-0.03761 4.7724-0.39446 6.9375-0.91407a25.576 25.576 0 0 1-0.80664-6.1582 25.576 25.576 0 0 1 0.60547-5.2266c-2.2674 0.76189-4.4954 1.2491-6.8398 1.293-4.312-0.0515-8.3925-1.8345-13.379-4.1328-5.0114-2.3099-10.929-5.1044-18.33-5.2227l-0.0625-0.00195zm127.27 0-0.06445 0.00195c-7.2067 0.052-12.978 2.8462-17.967 5.1484-4.966 2.2918-9.169 4.1202-13.832 4.207-2.2746-0.02717-4.4925-0.55349-6.8047-1.3652a25.576 25.576 0 0 1 0.56055 5.2988 25.576 25.576 0 0 1-0.80273 6.1406c2.1896 0.54756 4.5159 0.9118 7.0254 0.93164h0.12695c7.407-0.11248 13.326-2.9125 18.336-5.2246 4.9878-2.3019 9.0654-4.0843 13.381-4.1309 4.6585 0.0929 8.8638 1.9188 13.828 4.207 1.4607 0.67326 3.0144 1.3723 4.625 2.0488v-12.029c-0.00666-0.00307-0.01286-0.00474-0.01953-0.00781-5.0114-2.3099-10.929-5.1064-18.33-5.2246l-0.0625-0.00195z"},
      {"fill":true,"d":"M100 21.053h0a7.604 7.604 0 0 1 7.604 7.604v92.352a7.604 7.604 0 0 1 -7.604 7.604h0a7.604 7.604 0 0 1 -7.604 -7.604v-92.352a7.604 7.604 0 0 1 7.604 -7.604z"},
      {"fill":true,"d":"M86.783 125.92a13.217 13.217 0 1 0 26.434 0a13.217 13.217 0 1 0 -26.434 0z"},
    ],
  },
  fuel: {
    viewBox: [0, 0, 200, 200],
    items: [
      {"stroke":true,"fill":true,"width":10,"d":"M38.305 171.82v-138.16c0-2.3996 1.9318-4.3314 4.3314-4.3314h62.337c2.3996 0 4.3314 1.9318 4.3314 4.3314v138.16M38.305 84.414h71M26.559 171.82h94.492M157.64 55.626l9.4547 80.332c0.51043 4.2911-0.51199 8.6243-2.8865 12.235-4.4493 6.7648-12.811 9.8081-20.567 7.4859-7.7567-2.3222-13.07-9.4595-13.123-17.556l-0.0532-37.547c-0.0002 -8.9258-7.2356-16.161-16.161-16.161"},
      {"fill":true,"d":"m125.21 23.179v10.102c3.3851 1.4714 6.7715 2.9434 11.189 6.3945 4.418 3.4511 9.8683 8.8808 13.15 15.35 3.2821 6.4688 4.3957 13.976 5.5098 21.482l18.377-8.5a81.074 81.074 0 0 0-48.227-44.828z"},
    ],
  },
  battery: {
    viewBox: [0, 0, 200, 200],
    items: [
      {"stroke":true,"width":8,"d":"M36.726 96.362h31.568M131.71 96.362h31.568M147.49 112.15v-31.568"},
      {"stroke":true,"width":10,"d":"M20.763 61.377h158.47v88.983h-158.47z"},
      {"fill":true,"d":"M41.525 44.64h25.636v16.737h-25.636z"},
      {"fill":true,"d":"M132.84 44.64h25.636v16.737h-25.636z"},
    ],
  },
  // Round 3 iteration 4: the RAM PRESSURE dial wore the same thermometer-in-
  // liquid artwork as the VRAM light. The captain split them: RAM PRESSURE
  // carries the PLAIN ISO thermometer outline (stem, bulb, mercury column,
  // graduation ticks - a proper instrument-panel temperature mark), VRAM
  // keeps the in-liquid coolant telltale, and no two instruments share a
  // glyph. Original artwork, same fill/stroke conventions as the symbols
  // above, drawn in this file so the glyphs keep exactly one home.
  thermometer: {
    viewBox: [0, 0, 200, 200],
    items: [
      {"stroke":true,"width":10,"d":"M86 132 V60 C86 52.27 92.27 46 100 46 C107.73 46 114 52.27 114 60 V132"},
      {"stroke":true,"width":10,"d":"M126 152 C126 166.36 114.36 178 100 178 C85.64 178 74 166.36 74 152 C74 137.64 85.64 126 100 126 C114.36 126 126 137.64 126 152 Z"},
      {"fill":true,"d":"M95 64 H105 V152 H95 Z"},
      {"stroke":true,"width":6,"d":"M84 80 H116 M84 100 H116 M84 120 H116"},
    ],
  },
  mil: {
    viewBox: [0, 0, 79.55, 53.03],
    items: [
      {"fill":true,"d":"M21.33,3.23V0h27V3.24H40.73v3h1.18c2.28,0,4.56,0,6.84,0a5.44,5.44,0,0,1,5.74,5.1,8,8,0,0,0,.21,1.3,2.36,2.36,0,0,0,2.44,1.87l6.36,0a2.12,2.12,0,0,1,.32.17v6.1h3.31v-6.1a7.6,7.6,0,0,1,.8-.14c2.72,0,5.44,0,8.16,0a1,1,0,0,1,1.15.89c.58,2.49,1.27,5,1.84,7.44a15.64,15.64,0,0,1,.39,3.2c0,3.4-.11,6.8,0,10.2a32.26,32.26,0,0,1-1.45,10.38c-.31,1.12-.53,2.26-.87,3.36-.11.34-.49.84-.75.84-3,.06-6.07,0-9.24,0V44.62h-3.4c0,1.06,0,2.05,0,3A5.38,5.38,0,0,1,58.57,53c-9.56,0-19.12,0-28.68,0a6,6,0,0,1-4.2-2c-2.1-2.08-4.24-4.13-6.31-6.23a3.32,3.32,0,0,0-2.66-1.1c-1.11,0-2.24,0-3.36,0A5.37,5.37,0,0,1,8.1,38.18c0-3.4,0-6.8,0-10.29H3.76V40.42c-2.17-.3-2.55-.72-2.55-2.66,0-3.32,0-6.64,0-10,0-.41,0-1-.3-1.21-1-.77-.9-1.78-.9-2.82C0,21,0,18.25,0,15.49A3,3,0,0,1,.8,13.75c.8-.91,1.76-1.69,2.86-2.73V24.31H8.1V19.83c0-.84,0-1.68,0-2.52a5.48,5.48,0,0,1,5.3-5.56c.36,0,.72,0,1.08,0,2.23,0,2.38-.15,3.31-2.18A5.34,5.34,0,0,1,22.88,6.2c2,0,4.06,0,6.18,0v-3ZM60.48,17.85H57.69c-3.82,0-6-2-6.5-5.74-.23-2-.84-2.54-2.88-2.54H23.72c-2,0-2.34.25-3.13,2.11a5.29,5.29,0,0,1-4.68,3.4c-.71.06-1.44,0-2.16,0a2.18,2.18,0,0,0-2.3,2.37q0,10.2,0,20.39a2.13,2.13,0,0,0,2.27,2.38c1.08.06,2.16,0,3.24,0a6.07,6.07,0,0,1,4.62,1.91c2.13,2.15,4.32,4.25,6.46,6.4a3.51,3.51,0,0,0,2.66,1.1c9,0,18,0,27,0,2,0,2.76-.77,2.77-2.73V41.28H70.53v6.26c1.19,0,2.26,0,3.33,0a1,1,0,0,0,.7-.6c.63-2.83,1.75-5.55,1.65-8.55-.12-3.35-.16-6.72,0-10.07s-.79-6.48-1.6-9.64c-.08-.29-.38-.73-.6-.75-1.13-.07-2.27,0-3.54,0V24.1h-10Z"},
    ],
  },
  // The three reserved-lane telltales the approved footer shows, unlit. The
  // hazard triangle's mockup transform is baked into its moveto, and the
  // moveto's second pair stays an explicit RELATIVE lineto, the same way the
  // fuel nozzle's is.
  oil: {
    viewBox: [0, 0, 200, 200],
    items: [
      {"fill":true,"d":"m11.951 58.867-7.8086 29.146 37.898 14.066v31.008h87.648l41.787-50.451 8.5128-2.6846 4.5655 4.7681 5.6618-6.8803-8.6347-8.8313-19.051 8.0307-48.686 12.508-7.9551-7.957h-22.289v-10.064h11.26v-10h-32.52v10h11.26v10.064h-21.561v-7.8418zm6.8164 13.197 23.273 8.6367v10.713l-25.883-9.6074zm138.24 13.243-32.018 37.78h-72.947v-31.498h49.707l9.2441 9.2441z"},
      {"fill":true,"d":"m187.69 101.34c0.25907 2.5987 0.33343 5.3253 1.6038 7.6787 1.0182 1.9309 1.5768 4.2267 1.06 6.3859-0.50729 1.6344-1.8645 2.9226-3.3876 3.6356-1.207 0.46222-2.5574 0.39771-3.8147 0.21508-1.6372-0.43101-3.0079-1.677-3.798-3.1513-0.77169-1.6722-0.4754-3.6262 0.0322-5.331 0.58637-1.5982 1.5551-3.0653 1.815-4.7768 0.50649-2.3923 0.35025-4.8876 1.005-7.2505 0.29081-0.984 1.0024-2.0868 2.159-2.0582 0.60118-0.0108 1.5162-0.0935 2.1286 0.67862 0.84419 0.86479 1.0108 2.4669 1.1966 3.9738z"},
    ],
  },
  thermo: {
    viewBox: [0, 0, 100, 100],
    items: [
      {"fill":true,"d":"M42.046,70.668V27.449c0-0.672-0.543-1.216-1.215-1.216c-0.671,0-1.215,0.544-1.215,1.216v43.219c-3.95,0.588-6.992,3.996-6.992,8.105c0,4.527,3.681,8.211,8.206,8.211s8.209-3.684,8.209-8.211C49.038,74.664,45.996,71.26,42.046,70.668z"},
      {"fill":true,"d":"M50.346,63.922V12.79c0-2.873-1.008-5.276-2.917-6.951c-1.664-1.461-3.922-2.265-6.355-2.265 c-4.731,0-9.758,3.229-9.758,9.216v51.13c-5.031,3.23-8.134,8.855-8.134,14.857c0,9.73,7.917,17.648,17.65,17.648 c9.732,0,17.649-7.918,17.649-17.648C58.479,72.775,55.378,67.152,50.346,63.922z M40.831,93.994 c-8.392,0-15.219-6.826-15.219-15.217c0-5.381,2.888-10.416,7.535-13.141c0.02-0.01,0.034-0.025,0.052-0.037 c0.012-0.008,0.022-0.018,0.034-0.025c0.055-0.037,0.106-0.08,0.152-0.125c0.006-0.006,0.011-0.012,0.017-0.018 c0.049-0.051,0.094-0.105,0.132-0.16c0.006-0.008,0.009-0.018,0.014-0.025c0.037-0.057,0.07-0.115,0.097-0.178 c0.006-0.014,0.01-0.027,0.016-0.043c0.022-0.059,0.042-0.117,0.055-0.178c0.004-0.02,0.007-0.039,0.01-0.059 c0.009-0.061,0.017-0.119,0.018-0.18c0-0.008,0.002-0.016,0.002-0.025v-3.07h1.789c0.672,0,1.216-0.545,1.216-1.217 s-0.544-1.215-1.216-1.215h-1.789v-6.148h1.789c0.672,0,1.216-0.543,1.216-1.217c0-0.67-0.544-1.215-1.216-1.215h-1.789v-6.147 h1.789c0.672,0,1.216-0.544,1.216-1.216s-0.544-1.215-1.216-1.215h-1.789v-6.148h1.789c0.672,0,1.216-0.544,1.216-1.216 c0-0.671-0.544-1.216-1.216-1.216h-1.789v-6.147h1.789c0.672,0,1.216-0.544,1.216-1.215c0-0.672-0.544-1.217-1.216-1.217h-1.789 v-6.146h1.789c0.672,0,1.216-0.545,1.216-1.216c0-0.672-0.544-1.216-1.216-1.216h-1.789V12.79c0-4.454,3.687-6.785,7.328-6.785 c1.843,0,3.531,0.591,4.752,1.662c1.367,1.199,2.09,2.971,2.09,5.123v7.685h-1.96c-0.672,0-1.216,0.545-1.216,1.216 c0,0.672,0.544,1.216,1.216,1.216h1.96v6.146h-1.96c-0.672,0-1.216,0.545-1.216,1.217c0,0.671,0.544,1.216,1.216,1.216h1.96v6.146 h-1.96c-0.672,0-1.216,0.544-1.216,1.217c0,0.671,0.544,1.215,1.216,1.215h1.96v6.148h-1.96c-0.672,0-1.216,0.544-1.216,1.215 c0,0.672,0.544,1.216,1.216,1.216h1.96v6.148h-1.96c-0.672,0-1.216,0.543-1.216,1.215s0.544,1.217,1.216,1.217h1.96v7.361 c0,0.008,0.002,0.014,0.002,0.02c0.001,0.066,0.009,0.133,0.02,0.199c0.004,0.014,0.004,0.025,0.008,0.039 c0.014,0.068,0.034,0.135,0.061,0.199c0.003,0.008,0.006,0.016,0.009,0.023c0.029,0.068,0.064,0.133,0.106,0.195 c0.001,0.002,0.002,0.004,0.004,0.006c0.042,0.062,0.089,0.119,0.144,0.174c0.002,0.002,0.003,0.006,0.006,0.008 c0.049,0.047,0.104,0.092,0.162,0.133c0.008,0.006,0.016,0.012,0.023,0.018c0.02,0.014,0.035,0.027,0.055,0.039 c4.647,2.725,7.536,7.76,7.536,13.141C56.05,87.168,49.223,93.994,40.831,93.994z"},
      {"fill":true,"d":"M72.794,56.779c-0.957-0.848-1.861-1.646-2.528-2.729c-0.222-0.359-0.613-0.578-1.035-0.578s-0.813,0.219-1.034,0.576c-0.668,1.082-1.572,1.883-2.53,2.73c-1.887,1.67-4.025,3.562-4.025,7.736c0,4.186,3.405,7.59,7.59,7.59c4.184,0,7.589-3.404,7.589-7.59C76.819,60.344,74.681,58.449,72.794,56.779z M69.23,69.674c-2.844,0-5.159-2.314-5.159-5.158c0-3.078,1.415-4.33,3.208-5.916c0.658-0.582,1.329-1.176,1.951-1.883c0.621,0.707,1.293,1.301,1.952,1.885c1.791,1.584,3.206,2.836,3.206,5.914C74.389,67.359,72.074,69.674,69.23,69.674z"},
      {"fill":true,"d":"M61.984,54.289c4.185,0,7.59-3.404,7.59-7.589c0-4.174-2.14-6.066-4.026-7.736c-0.958-0.848-1.861-1.647-2.529-2.73c-0.442-0.719-1.626-0.718-2.07,0c-0.667,1.083-1.57,1.884-2.527,2.73c-1.887,1.67-4.025,3.563-4.025,7.736C54.396,50.885,57.8,54.289,61.984,54.289z M60.032,40.785c0.658-0.584,1.331-1.179,1.952-1.885c0.621,0.706,1.294,1.301,1.951,1.884c1.793,1.586,3.207,2.838,3.207,5.916c0,2.844-2.314,5.157-5.158,5.157s-5.158-2.313-5.158-5.157C56.826,43.622,58.241,42.37,60.032,40.785z"},
    ],
  },
  tri: {
    viewBox: [0, 0, 80, 80],
    items: [
      {"stroke":true,"width":5.5,"d":"M40 9.9999995l17.320507,29.9999997 17.320508,30.000001 -34.641016,-1e-6 -34.641016,-1e-6 17.320508,-29.999999 zM40 25.0000002l10.825317,18.75 10.825317,18.75 -21.650635,0 -21.650635,-1e-6 10.825318,-18.749999 z"},
    ],
  },
};

// ===========================================================================
// ROUND 10: the stress-calibration button.
//
// The twin of the reset: reset says use the fleet's numbers, calibration says
// measure this machine. A short graded memory ladder runs under a transient
// systemd user unit (the kernel-enforced rails live on the unit, never in this
// code trusting itself), the dash records the machine's own stall curve per
// grade, and the proposal derives amber/red from the observed wall and knee.
//
// Every decision is here: the plan builder, the grade clock, the abort
// conditions, the quiet window (which alert families a deliberate stress may
// hold and which it must never), the proposal math, the unit argv and the
// copy. The widget runs what this says; the dash only renders it.
// ===========================================================================

// --- the bounds -------------------------------------------------------------

var CALIB_GRADE_SECS = 20;            // each grade holds about twenty seconds
var CALIB_GRADE_STEPS = 8;            // the ladder climbs in this many equal steps
var CALIB_TOP_HEADROOM_MIB = 1536;    // the climb stops this far short of exhaustion
var CALIB_GRADE_FLOOR_MIB = 256;      // cumulative-target floor
var CALIB_GRADE_MAX_MIB = 32768;      // per-grade bound: the helper's own MAX_GRADE_MIB; oversized steps split, never shrink
var CALIB_CAP_PHYS_FRAC = 0.8;        // cumulative-target cap: this fraction of physical RAM
var CALIB_MIN_HEADROOM_KB = 1024 * 1024;   // refuse to start under 1 GiB available
var CALIB_CAP_SEC = 180;              // the widget's own hard watchdog
var CALIB_UNIT_RUNTIME_SEC = 200;     // systemd's cap: bounds an orphaned unit even if the shell dies
var CALIB_STOP_GRACE_SEC = 5;         // TimeoutStopSec: cancel lands in seconds, not at the 90 s default
var CALIB_CEILING_MARGIN_MIB = 512;   // MemoryMax sits this far above the ladder's top
var CALIB_CEILING_RESERVE_KB = 1024 * 1024;  // and never within 1 GiB of physical RAM
var CALIB_PSI_WALL = 40.0;            // the wall class: sustained some avg10 at or over this
var CALIB_PSI_AVG60_WALL = 25.0;      // the sustained bar: two consecutive some avg60 readings at or over this are the wall too
var CALIB_PSI_AVG60_WINDOW_SECS = 60.0;  // the kernel's own avg60 window length: the sustained bar arms only once the run is this old
var CALIB_KNEE_PSI = 5.0;             // the knee: the first grade with measurable sustained stalls
var CALIB_SWAP_WALL_KB_PER_MIN = 3 * 1024 * 1024;  // twice the round-8 climb telltale's own rate
var CALIB_SWAP_MAX_GAP_MS = 20000;    // a wider sample gap is a gap, not a rate
var CALIB_SWAP_MOVE_PCT = 10;         // a reserve that moved less says nothing about itself
var CALIB_PSI_AMBER_FRAC = 0.35;      // amber = 35 percent of the anchored wall (class or observed)
var CALIB_PSI_RED_FRAC = 0.65;        // red = 65 percent of it
var CALIB_SETTLE_MS = 90 * 1000;      // the aftermath window after a run ends
// The stall floor the settle window reads PSI against. Mirrors memory.js's
// PSI_STALL_FLOOR: the modules never import each other, so the number is
// written here too and the conformance tests hold the two together.
var CALIB_SETTLE_PSI_FLOOR = 1.0;
// The one unit name, and the only unit this feature will ever touch.
var CALIB_UNIT = "quattrodash-calib";

// --- the plan ---------------------------------------------------------------
//
// Bounded and honest on any machine, from the sample the widget already holds.
// The ladder RETAINS (each grade keeps its allocation), so the grades are the
// DELTAS between consecutive targets. The ruling that replaced the round-10
// fraction curve: the climb tops just above exhaustion - the machine holds
// everything but CALIB_TOP_HEADROOM_MIB of what is free - so the ladder always
// ends where reclaim and swap actually engage, and it never stops early at a
// fixed fraction while the PSI curve is still flat and memory remains to
// claim. The rails stay binding: never a target the ceiling cannot wall off,
// and never a cgroup ceiling left at or above physical RAM, which is not a
// wall but an invitation to the global oom killer.
//
// One step may outgrow the helper's own per-grade bound on a huge rig. The
// step then SPLITS into consecutive sub-grades that together hold the same
// memory in the same seconds - the ladder keeps its top and its clock, and
// every grade the plan ships is a grade the helper's parser accepts.
function calibPlan(meminfo) {
  const info = meminfo || {};
  const totalKb = asNumber(info.MemTotal);
  const availKb = asNumber(info.MemAvailable);
  const swapKb = asNumber(info.SwapTotal);
  if (totalKb === null || availKb === null || availKb < CALIB_MIN_HEADROOM_KB) {
    return { ok: false, why: "headroom" };
  }
  const availMib = Math.floor(availKb / 1024);
  const physicalMib = Math.floor((totalKb - CALIB_CEILING_RESERVE_KB) / 1024);
  // The rails survive the new climb: on a small or well-populated machine
  // free-minus-headroom would ask for more than the ceiling can wall off, so
  // the target still clamps under 80 percent of physical and below the
  // ceiling's own margin. The global oom killer is never invited.
  const targetCap = Math.min(
    Math.floor(CALIB_CAP_PHYS_FRAC * physicalMib),
    physicalMib - CALIB_CEILING_MARGIN_MIB,
  );
  if (targetCap < CALIB_GRADE_FLOOR_MIB) {
    return { ok: false, why: "headroom" };
  }
  const clampTarget = (v) =>
    Math.max(CALIB_GRADE_FLOOR_MIB, Math.min(targetCap, Math.round(v)));
  const top = clampTarget(availMib - CALIB_TOP_HEADROOM_MIB);
  let prev = 0;
  const grades = [];
  for (let step = 1; step <= CALIB_GRADE_STEPS; step++) {
    const target = Math.round((top / CALIB_GRADE_STEPS) * step);
    const delta = target - prev;
    prev = target;
    if (delta <= 0) continue;
    const parts = Math.ceil(delta / CALIB_GRADE_MAX_MIB);
    const secs = Math.max(1, Math.floor(CALIB_GRADE_SECS / parts));
    const base = Math.ceil(delta / parts);
    let held = 0;
    for (let k = 0; k < parts; k++) {
      const piece = k === parts - 1 ? delta - held : base;
      held += piece;
      const subSecs = k === parts - 1 ? CALIB_GRADE_SECS - secs * (parts - 1) : secs;
      grades.push({ mib: piece, secs: subSecs });
    }
  }
  const totalMib = prev;
  return {
    ok: true,
    grades: grades,
    totalMib: totalMib,
    capSec: CALIB_CAP_SEC,
    ceilingMib: Math.min(totalMib + CALIB_CEILING_MARGIN_MIB, physicalMib),
    swapMaxKiB: swapKb === null ? 0 : Math.floor(swapKb / 2),
  };
}

// The grade active at elapsedSec on the PLANNED clock. Display fallback only:
// real samples bin by the helper's own grade events, because a slow-to-touch
// rig grades on the helper's clock, not this one.
function gradeAt(plan, elapsedSec) {
  const t = asNumber(elapsedSec);
  const grades = plan && plan.grades ? plan.grades : [];
  if (t === null || t < 0) return grades.length > 0 ? 0 : null;
  let acc = 0;
  for (let i = 0; i < grades.length; i++) {
    acc += grades[i].secs;
    if (t < acc) return i;
  }
  return null;
}

// --- the runner -------------------------------------------------------------
//
// One transient user unit owns the stressor for the whole run; the widget is a
// client, not the owner of the child. --pipe is what connects the unit's
// stdout to the starting process (without it the helper's progress lines go to
// the journal and the widget is blind). MemoryMax is the kernel wall above the
// ladder, clamped below physical by calibPlan; MemorySwapMax deliberately
// bounds the reserve exposure at half; RuntimeMaxSec is the machine-level time
// cap that holds even if the shell dies; TimeoutStopSec is what makes cancel
// honest against a thrashing helper.
function calibUnitArgv(helperPath, plan) {
  const p = plan || {};
  return [
    "systemd-run",
    "--user",
    "--pipe",
    "--wait",
    "--collect",
    "--unit=" + CALIB_UNIT,
    "--property=MemoryMax=" + p.ceilingMib + "M",
    // systemd's parse_size takes K, not KiB: the IEC spelling is refused with
    // "Failed to parse MemorySwapMax= value ... Invalid argument" and the unit
    // never starts (verified live against systemd 262). The value is the same
    // kibibytes the plan speaks, only the suffix systemd reads.
    "--property=MemorySwapMax=" + p.swapMaxKiB + "K",
    "--property=RuntimeMaxSec=" + CALIB_UNIT_RUNTIME_SEC,
    "--property=TimeoutStopSec=" + CALIB_STOP_GRACE_SEC,
    "python3",
    asString(helperPath) || "",
    "--plan",
    JSON.stringify(asList(p.grades) || []),
  ];
}

// Cancel, the hard-cap watchdog and the orphan sweep all run this one command:
// a cgroup-wide stop that lands within TimeoutStopSec whatever the helper is
// doing.
function calibStopArgv() {
  return ["systemctl", "--user", "stop", CALIB_UNIT + ".service"];
}

function calibProbeArgv() {
  return ["systemctl", "--user", "is-active", CALIB_UNIT];
}

// The two cheap preflight reads (typed argv, no shell): the runner exists and
// is reachable, and the helper's interpreter exists. Either missing refuses
// honestly instead of falling back to an unbounded child - the bound child is
// the design, not a preference.
function calibPreflightArgvs() {
  return [["systemd-run", "--version"], ["python3", "-V"]];
}

// --- the abort conditions ---------------------------------------------------
//
// Evaluated per 2 s sample during a run; first fire wins and the widget stops
// the unit immediately. Samples are the widget's own readings, oldest first:
// { atMs, elapsedSec, psiSome10, psiSome60, swapUsedKb, dirtyKb }.
// The psi wall needs THREE consecutive avg10 readings at or over the wall
// class, or TWO consecutive avg60 readings at or over the sustained bar: a
// one- or two-sample transient is fault-in reclaim (the live probe caught a
// micro-storm touch the class twice inside a grade whose deeper ladders never
// saw sustained PSI), it lands in the record's psiSome10Max and never aborts.
// Each bar stops the run under its own kind (psi-wall, psi-sustained), and the
// proposal's wall scan recognizes both signs, so a stop always has a wall to
// show. The avg60 bar arms only once the latest sample is
// CALIB_PSI_AVG60_WINDOW_SECS into the run: avg60 is the kernel's own 60 s
// window, so a younger run's readings still carry the minute before the run,
// and pre-run PSI carryover never stops a fresh run.
// Dirty pages and the swap rate are RECORDED, never abort triggers - on
// zram-backed swap a high rate is compression throughput, not danger (the
// probe measured 16 GB/min of swap-in at PSI 1.4), and PSI is the universal
// danger signal; the rate still feeds the proposal's wall-grade detection
// and band math.
function calibAbortFor(samples, plan) {
  const none = { abort: false, why: null, grade: null };
  const list = [];
  const raw = asList(samples) || [];
  for (const s of raw) {
    if (s && asNumber(s.atMs) !== null && asNumber(s.psiSome10) !== null && asNumber(s.swapUsedKb) !== null) {
      list.push(s);
    }
  }
  if (list.length < 2 || !plan) return none;
  const a = list[list.length - 1];
  const b = list[list.length - 2];
  const c = list.length >= 3 ? list[list.length - 3] : null;
  const grade = gradeAt(plan, a.elapsedSec);
  if (
    c !== null &&
    asNumber(a.psiSome10) >= CALIB_PSI_WALL &&
    asNumber(b.psiSome10) >= CALIB_PSI_WALL &&
    asNumber(c.psiSome10) >= CALIB_PSI_WALL
  ) {
    return { abort: true, why: "psi-wall", grade: grade };
  }
  const a60 = asNumber(a.psiSome60);
  const b60 = asNumber(b.psiSome60);
  const runAgeSec = asNumber(a.elapsedSec);
  if (
    runAgeSec !== null && runAgeSec >= CALIB_PSI_AVG60_WINDOW_SECS &&
    a60 !== null && b60 !== null && a60 >= CALIB_PSI_AVG60_WALL && b60 >= CALIB_PSI_AVG60_WALL
  ) {
    return { abort: true, why: "psi-sustained", grade: grade };
  }
  return none;
}

// --- the quiet window -------------------------------------------------------
//
// A deliberate stress must not page the captain about itself. The gauges keep
// showing the honest live bands; what is held is the alerting, and only for
// the code families a memory ladder can actually cause.
//
// KERNEL and DISK are held: a cgroup OOM line lands in the journal, and
// reclaim/swap IO moves the io PSI average. BAR, GPU and LAYER pass through:
// a calibration never restarts the bar, never touches the GPU, never changes
// a unit, so a fault there during a run is genuine.
function calibQuietFor(state, nowMs, ioSomeAvg60, psiSome10) {
  if (!state || typeof state !== "object") return false;
  if (state.phase === "running") return true;
  const endedAtMs = asNumber(state.endedAtMs);
  if (endedAtMs === null) return false;
  if (asNumber(nowMs) === null || nowMs - endedAtMs > CALIB_SETTLE_MS) return false;
  const io = asNumber(ioSomeAvg60);
  const psi = asNumber(psiSome10);
  const hot = (io !== null && io >= DISK_AMBER_AT) || (psi !== null && psi >= CALIB_SETTLE_PSI_FLOOR);
  return hot;
}

// Decode-and-hold. The decoders run exactly as always; the session state they
// carry (kernel cursor, layer climb memory, disk amber run) ALWAYS advances -
// quiet or not - because a frozen cursor would replay calibration-era journal
// lines after the run and forge a KERNEL code out of the ladder's own OOM
// line. While quiet, kernel and disk entries are dropped; bar, gpu and layer
// ride through.
function sysCodesQuiet(bar, kernel, gpu, layer, disk, quiet) {
  const k = kernel && typeof kernel === "object" ? kernel : {};
  const l = layer && typeof layer === "object" ? layer : {};
  const d = disk && typeof disk === "object" ? disk : {};
  const entries = [];
  if (bar) entries.push(bar);
  if (!quiet && k.entry) entries.push(k.entry);
  if (gpu) entries.push(gpu);
  const layerEntries = asList(l.entries) || [];
  for (const e of layerEntries) if (e) entries.push(e);
  if (!quiet && d.entry) entries.push(d.entry);
  return {
    cursor: k.cursor === undefined ? null : k.cursor,
    layerNext: l.next === undefined ? null : l.next,
    diskNext: d.next === undefined ? null : d.next,
    entries: entries,
  };
}

// --- the curve records ------------------------------------------------------
//
// The widget summarizes its own 2 s samples per grade through this, binned by
// the helper's grade events where they have arrived. `samples` is that grade's
// slice of { atMs, elapsedSec, psiSome10, psiSome60, swapPct, dirtyKb }; nulls
// are readings the cycle failed to take and are skipped, never read as zero.
function calibSampleRecord(grade, targetMib, samples) {
  const list = [];
  const raw = asList(samples) || [];
  for (const s of raw) {
    if (s && typeof s === "object") list.push(s);
  }
  const nums = (key) => {
    const out = [];
    for (const s of list) {
      const v = asNumber(s[key]);
      if (v !== null) out.push(v);
    }
    return out;
  };
  const mean = (arr) => (arr.length === 0 ? null : arr.reduce((a, b) => a + b, 0) / arr.length);
  const psi10 = nums("psiSome10");
  const dirty = nums("dirtyKb");
  const pct = nums("swapPct");
  // The sustained sign: the highest avg60 the grade took at post-gate run
  // age. A reading younger than CALIB_PSI_AVG60_WINDOW_SECS still carries the
  // minute before the run, so it never marks a young grade as the wall; the
  // highest, not the last, because samples keep landing for the seconds a
  // stop takes while the kernel's own 60 s window is already decaying.
  let sustained60 = null;
  for (const s of list) {
    const age = asNumber(s.elapsedSec);
    const v = asNumber(s.psiSome60);
    if (age !== null && age >= CALIB_PSI_AVG60_WINDOW_SECS && v !== null) {
      if (sustained60 === null || v > sustained60) sustained60 = v;
    }
  }
  // The biggest swap rate between two consecutive samples inside the grade.
  let rateMax = null;
  for (let i = 1; i < list.length; i++) {
    const a = asNumber(list[i].atMs);
    const b = asNumber(list[i - 1].atMs);
    const ua = asNumber(list[i].swapUsedKb);
    const ub = asNumber(list[i - 1].swapUsedKb);
    if (a === null || b === null || ua === null || ub === null) continue;
    const gap = a - b;
    if (gap <= 0 || gap > CALIB_SWAP_MAX_GAP_MS) continue;
    const rate = (ua - ub) / (gap / 60000);
    if (rateMax === null || rate > rateMax) rateMax = rate;
  }
  return {
    grade: grade,
    targetMib: targetMib,
    psiSome10Avg: mean(psi10),
    psiSome10Max: psi10.length === 0 ? null : Math.max.apply(null, psi10),
    psiSome60Max: sustained60,
    swapUsedPctEnd: pct.length === 0 ? null : pct[pct.length - 1],
    swapKbPerMinMax: rateMax,
    dirtyKbAvg: mean(dirty),
  };
}

// --- the proposal -----------------------------------------------------------
//
// PSI anchors on the greater of the observed wall average and the wall class
// (0.35 / 0.65 of that anchor): a MAX spike or a swap rate can be the sign
// that found the wall while the grade's own average still sits far below the
// class, and scaling off that average would propose a pair tighter than the
// fleet floor, the false-alert invite this block never ships. The reserve
// pair scales between knee and wall, never at the raw wall
// (a red at the observed 97 percent used would only fire at the wall the run
// just proved dangerous). No wall found floors at the fleet defaults: the
// machine proved stronger than the probe, so the fleet numbers are the honest
// floor, never a false-alert invite. A user-set critical that blocks the
// proposed red blocks APPLY and rewrites nothing - critical is never proposed,
// never clobbered. `stored` carries the pairs as they are right now:
// psi from the threshold store (with critical), batt from gaugeSettings.
function calibProposalFor(records, plan, stored) {
  const list = [];
  const raw = asList(records) || [];
  for (const r of raw) if (r && typeof r === "object") list.push(r);
  const storedPsi = stored && stored.psi && typeof stored.psi === "object" ? stored.psi : {};
  const clampPct = (v) => Math.max(GAUGE_PCT_MIN, Math.min(GAUGE_PCT_MAX, v));

  // Wall and knee grades. The MAX column counts as a wall sign: a spike or a
  // swap rate can mark where the machine gave out without a sustained abort
  // (transients never abort, and on zram the rate is compression throughput),
  // and the anchor below floors such a wall at the wall class so the
  // transient cannot talk the pair below it. The sustained avg60 sign is read
  // the same way, so a stop the sustained bar fires always has a wall here
  // too; its record keeps pre-gate readings out, so carryover never marks a
  // young grade.
  let wallGrade = null;
  let kneeGrade = null;
  for (let i = 0; i < list.length; i++) {
    const psiMax = asNumber(list[i].psiSome10Max);
    const psiAvg = asNumber(list[i].psiSome10Avg);
    const rate = asNumber(list[i].swapKbPerMinMax);
    const sustained = asNumber(list[i].psiSome60Max);
    if (
      wallGrade === null &&
      ((psiMax !== null && psiMax >= CALIB_PSI_WALL) ||
        (rate !== null && rate >= CALIB_SWAP_WALL_KB_PER_MIN) ||
        (sustained !== null && sustained >= CALIB_PSI_AVG60_WALL))
    ) {
      wallGrade = i;
    }
    if (kneeGrade === null && psiAvg !== null && psiAvg >= CALIB_KNEE_PSI) {
      kneeGrade = i;
    }
  }

  // The PSI pair.
  let psiAmber;
  let psiRed;
  let confidence;
  if (wallGrade !== null) {
    const wallAvg = asNumber(list[wallGrade].psiSome10Avg);
    // The pair anchors on the greater of the wall grade's average and the wall
    // class itself: a MAX spike (one ugly 10-second stall window), a swap
    // rate, or a sustained avg60 reading can be the sign that found the wall
    // while the grade's 20-second average sits far below the class, and
    // scaling off that average would propose amber and red tighter than the
    // fleet floor, the false-alert invite the doctrine forbids. A rig that
    // sustained above the class keeps its own average.
    const base = Math.max(wallAvg === null ? CALIB_PSI_WALL : wallAvg, CALIB_PSI_WALL);
    psiAmber = clampPct(Math.round(base * CALIB_PSI_AMBER_FRAC));
    psiRed = clampPct(Math.round(base * CALIB_PSI_RED_FRAC));
    confidence = "wall";
  } else {
    psiAmber = GAUGE_DEFAULTS.psi.amber;
    psiRed = GAUGE_DEFAULTS.psi.red;
    confidence = "floor";
  }
  if (psiRed <= psiAmber) psiRed = clampPct(psiAmber + 1);

  // The reserve pair, in USED percent. No reserve, a reserve the ladder never
  // exercised, or too few readings: no proposal, the stored pair stays.
  let batt = null;
  const swapReadings = [];
  for (const r of list) {
    const v = asNumber(r.swapUsedPctEnd);
    if (v !== null) swapReadings.push(v);
  }
  if (swapReadings.length >= 2) {
    const moved = swapReadings[swapReadings.length - 1] - swapReadings[0];
    if (moved >= CALIB_SWAP_MOVE_PCT) {
      if (wallGrade === null) {
        // The fleet floor speaks free percent in GAUGE_DEFAULTS; the proposal
        // speaks used, the unit reserveThresholds judges.
        batt = {
          amber: 100 - GAUGE_DEFAULTS.batt.amber,
          red: 100 - GAUGE_DEFAULTS.batt.red,
        };
      } else {
        const kneePct =
          kneeGrade !== null && asNumber(list[kneeGrade].swapUsedPctEnd) !== null
            ? asNumber(list[kneeGrade].swapUsedPctEnd)
            : swapReadings[0];
        const wallPct = asNumber(list[wallGrade].swapUsedPctEnd);
        if (wallPct !== null) {
          const knee = Math.min(kneePct, wallPct);
          batt = {
            amber: clampPct(Math.round(knee + CALIB_PSI_AMBER_FRAC * (wallPct - knee))),
            red: clampPct(Math.round(knee + CALIB_PSI_RED_FRAC * (wallPct - knee))),
          };
        }
      }
      if (batt !== null && batt.red <= batt.amber) batt.red = clampPct(batt.amber + 1);
    }
  }

  // A user-set critical above the proposed red blocks the apply. The effective
  // pair is the stored one: the proposal never silently rewrites a critical.
  const critical = asNumber(storedPsi.critical);
  const blocked = critical !== null && psiRed >= critical;
  const psi = blocked
    ? { amber: asNumber(storedPsi.amber), red: asNumber(storedPsi.red) }
    : { amber: psiAmber, red: psiRed };

  return {
    psi: psi,
    batt: batt,
    wallGrade: wallGrade,
    kneeGrade: kneeGrade,
    confidence: confidence,
    blocked: blocked,
  };
}

// --- the reserve pair crosses into the store's own unit --------------------
//
// The proposal speaks USED percent, the unit the band machinery judges and the
// curve was measured in. The gauge settings store keeps FREE percent (and
// shows gigabytes on machines that have swap) - this is the one conversion,
// here and nowhere else, so the panel's used-percent numbers and the stored
// pair can never drift apart by half an inversion.
function calibBattToStored(pair) {
  const p = pair || {};
  const amber = asNumber(p.amber);
  const red = asNumber(p.red);
  if (amber === null || red === null) return null;
  return { amber: clamp(100 - amber), red: clamp(100 - red) };
  function clamp(v) { return Math.max(GAUGE_PCT_MIN, Math.min(GAUGE_PCT_MAX, v)); }
}

// --- the copy ---------------------------------------------------------------
//
// The language rule holds here too: no em dashes, no en dashes, no semicolons.
// The warning is the captain's sentence, plain as he said it.
var CALIB = {
  title: "STRESS CALIBRATION",
  confirm: {
    heading: "ABOUT TO STRESS THIS MACHINE",
    body:
      "About three minutes of graded memory pressure. Only RAM and the swap reserve are measured. " +
      "Your machine may stutter for a few minutes - save your work, and cancel anytime.",
    start: "START",
    dontRun: "DON'T RUN",
  },
  running: {
    heading: "MEASURING THIS MACHINE",
    cancel: "CANCEL",
    cancelNote: "cancel stops the run in seconds",
  },
  gradeLabel: function (grade, total) {
    const g = asNumber(grade) === null ? 1 : grade + 1;
    const t = asNumber(total) === null ? g : total;
    return "GRADE " + g + " OF " + t;
  },
  propose: {
    heading: "PROPOSED FROM YOUR MACHINE",
    apply: "APPLY",
    keep: "KEEP DEFAULTS",
    note: "Measured from this run. Apply writes the numbers like any setting, keep changes nothing.",
    blockedNote: "Your critical line blocks the proposed red. Raise it or set it aside, then run again.",
  },
  // Internal walls propose with APPLY: the partial curve is real data. External
  // aborts are DISMISS only: a watchdog or a cancel says nothing about where
  // this machine's wall is.
  reasons: {
    psiWall: function (grade) {
      const g = asNumber(grade) === null ? "" : " in grade " + (grade + 1);
      return "Memory stalls hit the wall class" + g + ". Stopped early. The wall it found is real: review the proposal.";
    },
    psiSustained: function (grade) {
      const g = asNumber(grade) === null ? "" : " in grade " + (grade + 1);
      return "Memory pressure held at the sustained bar" + g + ". Stopped early. The wall it found is real: review the proposal.";
    },
    ceiling: "The stressor hit its own memory ceiling. Stopped early.",
    died: function (code) {
      return "The stressor stopped at its ceiling or failed early (exit " + code + ").";
    },
    cap: "The three minute cap ended the run.",
    cancelled: "Cancelled. Nothing was applied.",
  },
  refused: {
    headroom: "Not enough headroom right now. Close something and try again.",
    systemd: "systemd-run is unavailable, so the runner cannot be bounded. Calibration refused.",
    python: "python3 is unavailable, so the stressor cannot run. Calibration refused.",
    running: "A calibration is already running.",
    instance: "The primary instance runs the calibration.",
  },
};

// --- the panel's words for numbers ------------------------------------------
//
// The proposal screen shows the raw curve beside the proposed numbers, so the
// captain sees WHY. These are the line builders, here so the dash renders and
// decides nothing; the language rule holds on their output too.
//
// The curve line is a five-column matrix row inside the popup card, so it is
// built tight on purpose (the captain's 2026-11-18 ruling: the matrix clipped
// its DIRTY column on the rig). The card's inner width fits about 58 mono
// caption characters (contentWidth space(380) minus popup padding space(14)
// twice, at 6 design px a character), and the widest row the builder can emit
// stays inside that budget: two-space columns, G<n> for the grade, TGT for the
// target. Full words would overflow; no column is dropped instead.
function calibCurveLine(record) {
  const r = record || {};
  const grade = asNumber(r.grade) === null ? 0 : r.grade;
  const target = asNumber(r.targetMib);
  const psi = asNumber(r.psiSome10Avg);
  const swap = asNumber(r.swapUsedPctEnd);
  const dirty = asNumber(r.dirtyKbAvg);
  const parts = [
    "G" + (grade + 1),
    "TGT " + (target === null ? "?" : target) + " MiB",
    "PSI " + (psi === null ? "-" : psi.toFixed(1)),
    "SWAP " + (swap === null ? "-" : Math.round(swap) + "%"),
    "DIRTY " + (dirty === null ? "-" : Math.round(dirty / 1024) + " MB"),
  ];
  return parts.join("  ");
}

function calibProposalLines(proposal, stored) {
  const p = proposal || {};
  const s = stored || {};
  const storedPsi = s.psi || {};
  const storedBatt = s.batt || {};
  const out = [];
  out.push(
    "RAM PRESSURE AMBER " + p.psi.amber + " PSI (WAS " + storedPsi.amber + "), RED " +
    p.psi.red + " PSI (WAS " + storedPsi.red + ")"
  );
  if (p.batt === null || p.batt === undefined) {
    out.push("SWAP RESERVE UNTOUCHED. THE RUN DID NOT EXERCISE IT");
  } else {
    // The stored pair keeps free percent; the proposal speaks used percent, so
    // the "was" numbers are inverted into the same unit the proposal uses.
    const wasAmber = asNumber(storedBatt.amber) === null ? "?" : 100 - asNumber(storedBatt.amber);
    const wasRed = asNumber(storedBatt.red) === null ? "?" : 100 - asNumber(storedBatt.red);
    out.push(
      "SWAP RESERVE AMBER " + p.batt.amber + "% USED (WAS " + wasAmber + "), RED " +
      p.batt.red + "% USED (WAS " + wasRed + ")"
    );
  }
  if (p.confidence === "floor") {
    out.push("NO WALL FOUND. THE FLEET DEFAULTS ARE THE FLOOR");
  }
  return out;
}
