import {LeafletMap, TileLayer, Marker, Circle, CircleMarker, Polygon, Polyline, DivIcon, SVG} from 'leaflet';

// ===== SETTINGS: change these to tweak the game =====
const SETTINGS = {
    basemap: 'labels',        // which map to start on: 'labels' | 'plain'

    // Jet range. The take-off airport and the range circle are shown from the start of every round.
    rangeMode: 'random',      // 'random' = random range each round | 'nearest' = range just reaches the closest airports
    radiusRange: [3000000, 5000000], // random mode: range is picked between these (metres, capped at 5,000 km)
    minCandidates: 10,        // random mode: the circle always holds at least this many possible destinations
    nearestCount: 8,          // nearest mode: the destination is one of about this many closest airports
    minDistance: 300000,      // destination is at least this far from the start (metres)

    // Look and guessing
    shadeOpacity: 0.45,       // how dark the "impossible" area is (all red areas share this, so overlaps never get darker)
    previewOpacity: 0.35,     // how strong the two colours are while you drag a line
    guessMode: 'airports',    // 'airports' = pick from airport dots | 'free' = click anywhere on the map
    dotRadius: [3, 9],        // airport dot size: [smallest when zoomed out, largest when zoomed in] (pixels)
    snapPx: 24,               // clicking within this many pixels of an airport picks the nearest one

    // Clues and scoring
    minClues: 0,              // clues you must use before you can submit (0 = you can guess straight away)
    maxScore: 5000,           // points for a perfect guess, before clue costs
    scoreScaleKm: 3500,       // how fast guess points fall with distance (bigger = more forgiving)
    clueCardMs: 1000,         // how long a clue answer stays in the middle of the screen before flying to the side
    shareLink: '',            // optional web address added to the end of the shared result

    // Flights after you submit
    lineStartColour: '#ffffff', // colour of a flight line while the plane is still flying
    lineRevealAt: 0.9,        // how far along each flight (0 to 1) the line stays that colour before it turns red or green
                              // (0 = show red/green straight away, 1 = only at the very end)
    guessFlightMs: 1800,      // the plane flying to your guess
    flightMs: 2200,           // the plane flying to the real destination (only if your guess was wrong)

    // Other
    howToPlay: 'first',       // 'first' = popup only on the first visit | 'always' = every page load
    majorAirportsOnly: true,  // start and destination come from the major airports list below
    debug: false,             // true = logs the start and the answer to the console, for testing only
    animationSpeed: 1,        // multiplies animation times: 1 normal, 0.5 twice as fast, 2 twice as slow, 0 = no animation
    arcCurve: 0.2,            // how bowed the flight lines are (0 = straight)
    rangeAnimMs: 1200,        // range circle expanding
};

// Ranks, from lowest to highest. A final score earns the highest rank whose `min` it reaches.
// Change the names, emoji, colours or score thresholds to anything you like (keep them in order).
const RANKS = [
    { min: 0,    name: 'Lost Luggage',    emoji: '🧳', colour: '#8f9bb8' },
    { min: 1000, name: 'Economy',         emoji: '💺', colour: '#7aa7ff' },
    { min: 2000, name: 'Premium Economy', emoji: '🥤', colour: '#4dd0e1' },
    { min: 3000, name: 'Business Class',  emoji: '🍷', colour: '#3ddc97' },
    { min: 4000, name: 'First Class',     emoji: '🥂', colour: '#ffc857' },
    { min: 4600, name: 'Private Jet',     emoji: '🛩️', colour: '#ff7ad9' },
];

function rankFor(score) {
    let index = 0;
    RANKS.forEach((r, i) => { if (score >= r.min) index = i; });
    return { rank: RANKS[index], index };
}

// The range circle is drawn with maths that breaks down when it gets huge, so it is capped here
const MAX_SAFE_RADIUS = 5000000;

// Major airports (IATA codes), grouped by region so they're easy to add to or prune.
// Only used when SETTINGS.majorAirportsOnly is true. If a code isn't in your airports.csv the console
// lists it as a warning and it simply never appears.
const MAJOR_AIRPORTS_BY_REGION = {
    'North America and Caribbean': `
        ATL LAX ORD DFW DEN JFK SFO SEA LAS MCO MIA PHX IAH BOS EWR MSP DTW PHL CLT LGA FLL BWI SLC SAN IAD DCA
        TPA PDX HNL ANC YYZ YVR YUL YYC YOW YEG MEX CUN GDL PTY HAV SJU
        AUS BNA STL MCI RDU SMF SJC MSY PIT CLE CMH IND CVG MKE SAT OGG ABQ BOI BUF FAI
        YWG YHZ YQB YYT YZF YXY MTY TIJ SJD PVR MID SJO SAL GUA MGA BZE SDQ PUJ KIN NAS BGI POS MBJ CUR AUA GCM BDA GOH`,
    'South America': `
        BOG MDE LIM SCL GRU GIG EZE BSB MVD UIO CCS
        MAO FOR REC SSA CWB POA CNF CLO CTG GYE LPB VVI ASU COR MDZ USH PUQ CUZ PBM GEO`,
    'Europe and Russia': `
        LHR LGW MAN EDI DUB CDG ORY NCE LYS AMS FRA MUC BER DUS HAM ZRH GVA VIE BRU CPH ARN OSL HEL KEF MAD BCN
        LIS OPO FCO MXP VCE ATH IST SAW WAW PRG BUD OTP SVO DME LED KBP
        BHX GLA BFS STN SNN ORK MRS TLS BOD NTE BSL STR CGN LEJ NAP BLQ FLR PMO CTA CAG TRN AGP PMI VLC SVQ BIO
        LPA TFS FAO FNC PDL SKG HER BEG ZAG SOF SKP TIA SJJ LJU RIX TLL VNO BGO TRD TOS GOT KRK GDN MSQ KIV
        VKO SVX OVB VVO KGD AER KZN MLA LUX LCA`,
    'Middle East and Central Asia': `
        DXB AUH DOH RUH JED KWI BAH MCT AMM TLV BEY ALA TAS
        SHJ DMM MED IKA MHD BGW EBL KBL NQZ FRU DYU ASB TBS EVN GYD`,
    'Africa': `
        CAI CMN ALG TUN LOS ABV ACC ADD NBO JNB CPT DUR DAR EBB KGL LUN HRE MRU TNR
        DSS ABJ DLA OUA BKO FIH LBV MPM SEZ JRO ZNZ WDH VFA RAK TIP KRT SSH HRG RUN ORN CKY NSI LLW GBE MGQ JIB ASM`,
    'South Asia': `
        DEL BOM BLR MAA CCU HYD CMB DAC KTM ISB KHI LHE
        AMD COK GOI JAI LKO PNQ TRV GAU ATQ PEW CGP MLE`,
    'East Asia': `
        PEK PKX PVG SHA CAN SZX CTU HKG TPE ICN GMP NRT HND KIX FUK CTS OKA
        XIY CKG KMG HGH NKG WUH TAO XMN TSN URC HAK SYX LXA CSX CGO SHE DLC HRB MFM KHH UBN
        NGO ITM HIJ SDJ KOJ PUS CJU`,
    'Southeast Asia': `
        MNL CEB BKK DMK HKT SGN HAN KUL SIN CGK DPS SUB RGN VTE
        KTI SAI CNX KBV USM DAD CXR PQC PEN BKI KCH LGK BWN UPG KNO LOP DVO CRK LPQ MDL`,
    'Oceania': `
        SYD MEL BNE PER ADL AKL WLG CHC NAN PPT NOU
        CNS OOL CBR DRW HBA ZQN POM APW VLI GUM RAR`,
};
const MAJOR_AIRPORT_CODES = new Set(Object.values(MAJOR_AIRPORTS_BY_REGION).join(' ').trim().split(/\s+/));

// Country (ISO 2-letter code) to continent, used by the continent clues
const CONTINENT_CODES = {
    'Africa': 'DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW RE YT EH SH',
    'Asia': 'AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA SA SG KR LK SY TW TJ TH TL TM AE UZ VN YE TR',
    'Europe': 'AL AD AT BY BE BA BG HR CZ DK EE FO FI FR DE GI GR HU IS IE IM IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB VA AX GG JE',
    'North America': 'AG BS BB BZ CA CR CU DM DO SV GD GT HT HN JM MX NI PA KN LC VC TT US PR VI AW CW BM KY GL TC VG AI MS SX MQ GP BL MF PM BQ',
    'South America': 'AR BO BR CL CO EC FK GF GY PY PE SR UY VE',
    'Oceania': 'AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU NC PF GU MP AS CK NU TK WF PN',
};
const CONTINENT_BY_COUNTRY = {};
for (const [continent, codes] of Object.entries(CONTINENT_CODES)) {
    codes.split(' ').forEach((code) => { CONTINENT_BY_COUNTRY[code] = continent; });
}
function continentOf(a) {
    // A few countries stretch over two continents, so use the airport's position
    if (a.country === 'RU') return a.lon > 60 ? 'Asia' : 'Europe';
    if (a.country === 'TR') return a.lon < 29 ? 'Europe' : 'Asia';
    if (a.country === 'US' && a.lat < 30 && a.lon < -140) return 'Oceania'; // Hawaii
    return CONTINENT_BY_COUNTRY[a.country] ?? 'Unknown';
}

// Animations are skipped for people who ask their device for reduced motion
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SPEED = REDUCED_MOTION ? 0 : SETTINGS.animationSpeed;

// Fingers need a bigger target than a mouse pointer
const SNAP_PX = window.matchMedia('(pointer: coarse)').matches ? SETTINGS.snapPx + 10 : SETTINGS.snapPx;

// Reads the colours from the CSS in index.html so you only edit them in one place
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const ACCENT = css('--accent') || '#ff5a5f';
const CORRECT = css('--correct') || '#3ddc97';
const START = css('--start') || '#7aa7ff';
const SIDE_A = css('--side-a') || '#4da3ff';
const SIDE_B = css('--side-b') || '#ff9f43';

// ===== Small helpers =====
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms * SPEED));
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const kmText = (metres) => Math.round(metres / 1000).toLocaleString();

// Escapes text from the CSV before it goes into popups
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// "US" -> "United States"
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
function countryName(code) {
    try { return regionNames.of(code) || code; } catch { return code; }
}

// ----- Time zones: always standard time (no daylight saving), so the clue is the same for everyone all year -----
function parseOffsetMinutes(name) { // "GMT+5:30" | "GMT-6" | "GMT"
    if (name === 'GMT') return 0;
    const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name || '');
    if (!m) return null;
    const mins = Number(m[2]) * 60 + Number(m[3] || 0);
    return m[1] === '-' ? -mins : mins;
}
const offsetCache = new Map();
function standardOffsetMinutes(tz) {
    if (!tz) return null;
    if (offsetCache.has(tz)) return offsetCache.get(tz);
    let result = null;
    try {
        const fmt = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' });
        // Fixed dates in winter and summer: the smaller offset is standard time
        const offsets = [Date.UTC(2024, 0, 15, 12), Date.UTC(2024, 6, 15, 12)].map((t) =>
            parseOffsetMinutes(fmt.formatToParts(new Date(t)).find((p) => p.type === 'timeZoneName')?.value)
        );
        if (offsets.every((o) => o !== null)) result = Math.min(...offsets);
    } catch {
        result = null;
    }
    offsetCache.set(tz, result);
    return result;
}
function offsetLabel(mins) {
    const sign = mins < 0 ? '-' : '+';
    const h = Math.floor(Math.abs(mins) / 60);
    const m = Math.abs(mins) % 60;
    return `UTC${sign}${h}${m ? ':' + String(m).padStart(2, '0') : ''}`;
}

// Runs onFrame(t) for t = 0 to 1 over `ms` milliseconds. Returns a promise that resolves when done.
function animate(ms, onFrame) {
    const duration = ms * SPEED;
    if (duration <= 0) {
        onFrame(1);
        return Promise.resolve();
    }
    return new Promise((resolve) => {
        const t0 = performance.now();
        function frame(now) {
            const t = Math.min(1, (now - t0) / duration);
            onFrame(t);
            if (t < 1) requestAnimationFrame(frame);
            else resolve();
        }
        requestAnimationFrame(frame);
    });
}

// Great-circle distance in metres (haversine). Used for picking the destination AND scoring.
function distanceM(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLon = (lon2 - lon1) * toRad;
    const a = Math.sin(dLat / 2) ** 2 +
              Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

// Initial compass bearing from one point to another, in degrees (0 = north)
function bearingDeg(lat1, lon1, lat2, lon2) {
    const t = Math.PI / 180;
    const y = Math.sin((lon2 - lon1) * t) * Math.cos(lat2 * t);
    const x = Math.cos(lat1 * t) * Math.sin(lat2 * t) -
              Math.sin(lat1 * t) * Math.cos(lat2 * t) * Math.cos((lon2 - lon1) * t);
    return (Math.atan2(y, x) / t + 360) % 360;
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

// Shifts a longitude by multiples of 360 so it's the nearest copy to refLng (keeps lines on the short side of the map)
function unwrapLng(refLng, lng) {
    return refLng + ((((lng - refLng + 540) % 360) + 360) % 360) - 180;
}

// The point you reach by travelling distM metres from (lat, lon) on a compass bearing
function destinationPoint(lat, lon, bearing, distM) {
    const R = 6371000;
    const t = Math.PI / 180;
    const d = distM / R;
    const b = bearing * t;
    const la = lat * t;
    const lo = lon * t;
    const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    return [la2 / t, unwrapLng(lon, lo2 / t)];
}

// Which side of a meridian a longitude is on: true = the east side (the 180 degrees heading east from the line)
const isEastOf = (lon, meridian) => ((((lon - meridian) % 360) + 360) % 360) < 180;

// Latitude/longitude names for the line picker and the clue answers (one decimal place)
const n1 = (x) => String(Math.round(x * 10) / 10);
const normLng = (v) => ((((v + 180) % 360) + 360) % 360) - 180; // always between -180 and 180
function lonShort(v) {
    const n = normLng(v);
    if (n === 0) return '0°';
    if (Math.abs(n) === 180) return '180°';
    return `${n1(Math.abs(n))}°${n < 0 ? 'W' : 'E'}`;
}
const fmtLng = (v) => lonShort(v) + (normLng(v) === 0 ? ' (Greenwich)' : '');
const fmtLat = (v) => (v === 0 ? 'the equator (0°)' : `${n1(Math.abs(v))}°${v > 0 ? 'N' : 'S'}`);

// Rough lat/lng box around a circle, used to zoom the map to fit the range
function rangeBounds(center, radiusM) {
    const [lat, lng] = center;
    const latR = (radiusM / 6371000) * (180 / Math.PI);
    const lngR = Math.min(170, latR / Math.max(0.2, Math.cos(lat * Math.PI / 180)));
    return [
        [Math.max(-85, lat - latR), lng - lngR],
        [Math.min(85, lat + latR), lng + lngR],
    ];
}

// Padding so the map keeps things clear of the side panel and bottom bar (works on phones too)
function viewPadding() {
    const left = document.getElementById('left-col');
    const bottom = document.getElementById('bottom-bar').offsetHeight + 56;
    if (window.innerWidth <= 600) {
        const top = Math.min(left.offsetHeight + 24, window.innerHeight * 0.45);
        return { paddingTopLeft: [24, top], paddingBottomRight: [24, bottom], maxZoom: 6 };
    }
    return { paddingTopLeft: [left.offsetWidth + 40, 90], paddingBottomRight: [40, bottom], maxZoom: 6 };
}

// Popups pan the map so they open clear of the side panel and the bottom bar
function popupOptions() {
    const phone = window.innerWidth <= 600;
    const left = document.getElementById('left-col').offsetWidth;
    const bottom = document.getElementById('bottom-bar').offsetHeight + 40;
    return {
        autoPanPaddingTopLeft: phone ? [16, 70] : [left + 30, 70],
        autoPanPaddingBottomRight: [20, bottom],
    };
}

// Curved line between two [lat, lng] points (a quadratic curve that bows northwards)
function arcPoints(from, to, steps = 64) {
    const [lat1, lng1] = from;
    const [lat2, lng2] = to;
    const dLat = lat2 - lat1;
    const dLng = lng2 - lng1;
    const len = Math.hypot(dLat, dLng);
    if (len < 1e-6) return [from, to];

    let px = -dLng / len;
    let py = dLat / len;
    if (px < 0) { px = -px; py = -py; } // always bow towards the north

    const off = len * SETTINGS.arcCurve;
    const cLat = Math.max(-80, Math.min(80, (lat1 + lat2) / 2 + px * off));
    const cLng = (lng1 + lng2) / 2 + py * off;

    const pts = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const u = 1 - t;
        pts.push([
            u * u * lat1 + 2 * u * t * cLat + t * t * lat2,
            u * u * lng1 + 2 * u * t * cLng + t * t * lng2,
        ]);
    }
    return pts;
}

// Inverted circle: outside is shaded, inside is clear. Uses only public Leaflet APIs.
// The shading uses SHADE_STYLE (defined once the map exists), so it joins the shared red layer.
function createInvertedCircle(map, center, radiusM, options = {}) {
  const [lat, lng] = center;
  const d = Math.PI / 180;
  const EARTH_R = 6371000; // same value Leaflet's Circle uses
  let currentRadius = radiusM;

  const shade = new Polygon([], { ...SHADE_STYLE, ...options }).addTo(map);

  function redraw() {
    // Same maths as Leaflet's Circle, so the hole matches the outline exactly
    const latR = (currentRadius / EARTH_R) / d;
    const top = map.project([lat + latR, lng]);
    const bottom = map.project([lat - latR, lng]);
    const p = top.add(bottom).divideBy(2);
    const lat2 = map.unproject(p).lat;
    const lngR = Math.acos(
      (Math.cos(latR * d) - Math.sin(lat * d) * Math.sin(lat2 * d)) /
      (Math.cos(lat * d) * Math.cos(lat2 * d))
    ) / d;

    const rx = isNaN(lngR) ? 0 : p.x - map.project([lat2, lng - lngR]).x;
    const ry = p.y - top.y;

    // Hole: ellipse in pixel space, converted back to lat/lng
    const hole = [];
    const steps = 128;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * 2 * Math.PI;
      hole.push(map.unproject([p.x + rx * Math.cos(a), p.y + ry * Math.sin(a)]));
    }

    // Outer rectangle: the visible area plus one extra screen in every direction
    const b = map.getPixelBounds();
    const w = b.max.x - b.min.x;
    const h = b.max.y - b.min.y;
    const outer = [
      map.unproject([b.min.x - w, b.min.y - h]),
      map.unproject([b.max.x + w, b.min.y - h]),
      map.unproject([b.max.x + w, b.max.y + h]),
      map.unproject([b.min.x - w, b.max.y + h])
    ];

    shade.setLatLngs([outer, hole]);
  }

  map.on('move zoomend', redraw);
  redraw();

  // Used by the range animation
  shade.setRadius = (r) => {
    currentRadius = r;
    redraw();
  };

  // Call this to clean up between rounds
  shade.removeInverted = () => {
    map.off('move zoomend', redraw);
    shade.remove();
  };
  return shade;
}

async function loadAirports() {
    const response = await fetch('./airports.csv');
    const csvText = await response.text();
    // Check if the file accidentally contains HTML instead of raw CSV data
    if (csvText.trim().startsWith('<')) {
      console.error('airports.csv contains HTML, not raw CSV! Download it directly from ://githubusercontent.com.');
      return new Array();
    }
    const lines = csvText.trim().split(/\r?\n/);
    const airports = new Array();
    const seen = new Set(); // skip repeated airport codes so there are no stacked duplicate dots
    for (let i = 1; i < lines.length; i++) {
        const cols = lines.at(i).split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);

        const iata = cols.at(1)?.replaceAll('"', '').trim();
        const name = cols.at(2)?.replaceAll('"', '').trim();
        const city = cols.at(3)?.replaceAll('"', '').trim();
        const country = cols.at(5)?.replaceAll('"', '').trim();
        const elevation = Number.parseInt(cols.at(6)?.replaceAll('"', ''), 10); // feet
        const lat = parseFloat(cols.at(7)?.replaceAll('"', ''));
        const lon = parseFloat(cols.at(8)?.replaceAll('"', ''));
        const tz = cols.at(9)?.replaceAll('"', '').trim();

        if (iata && !seen.has(iata) && !Number.isNaN(lat) && !Number.isNaN(lon)) {
            seen.add(iata);
            airports.push({ iata, name, city, country, lat, lon, tz, elevation: Number.isNaN(elevation) ? null : elevation });
        }
    }
    return airports;
}
const airports = await loadAirports();

let roundOver = false;

// The airports the game is allowed to use (major ones only, unless switched off in SETTINGS)
let pool = airports;
if (SETTINGS.majorAirportsOnly) {
    const major = airports.filter((a) => MAJOR_AIRPORT_CODES.has(a.iata));
    if (major.length >= 20) {
        pool = major;
        // Tell you about any airport on the major list that your CSV doesn't contain
        const found = new Set(major.map((a) => a.iata));
        const missing = [...MAJOR_AIRPORT_CODES].filter((code) => !found.has(code));
        if (missing.length) {
            console.warn(`These airports are on the major list but not in airports.csv, so they never appear: ${missing.join(' ')}`);
        }
    } else {
        console.warn(`Only ${major.length} major airports matched your CSV, so all airports are being used.`);
    }
}

// Airports that are still possible destinations as clues rule things out
const remaining = new Set(pool);

// Airports the jet could have landed at: within range, and not right next door
function candidatesFor(start, radiusM) {
    return pool.filter((a) => {
        if (a.iata === start.iata) return false;
        const dist = distanceM(start.lat, start.lon, a.lat, a.lon);
        return dist >= SETTINGS.minDistance && dist <= radiusM;
    });
}

// Picks this round's take-off airport and jet range together, so there are always enough possible destinations
function pickRound() {
    const [minR, maxR0] = SETTINGS.radiusRange;
    const maxR = Math.min(maxR0, MAX_SAFE_RADIUS);

    for (let i = 0; i < 300; i++) {
        const s = pool.at(Math.floor(Math.random() * pool.length));
        let r;

        if (SETTINGS.rangeMode === 'nearest') {
            // Range just reaches the Nth closest airport (that is at least minDistance away)
            const dists = pool
                .filter((a) => a.iata !== s.iata)
                .map((a) => distanceM(s.lat, s.lon, a.lat, a.lon))
                .filter((d) => d >= SETTINGS.minDistance)
                .sort((x, y) => x - y);
            if (dists.length < SETTINGS.nearestCount) continue;
            r = Math.ceil((dists[SETTINGS.nearestCount - 1] + 25000) / 50000) * 50000; // round up to 50 km
            if (r > maxR) continue; // too remote, try another start
        } else {
            r = Math.round((minR + Math.random() * (maxR - minR)) / 100000) * 100000; // nearest 100 km
        }

        const needed = SETTINGS.rangeMode === 'nearest' ? SETTINGS.nearestCount : SETTINGS.minCandidates;
        if (candidatesFor(s, r).length >= needed) return { start: s, radius: r };
    }
    return { start: pool.at(0), radius: maxR };
}
const { start: randomAirport, radius } = pickRound();

// The airport the jet actually landed at
const candidates = candidatesFor(randomAirport, radius);
const destinationAirport = candidates.length
    ? candidates.at(Math.floor(Math.random() * candidates.length))
    : pool.find((a) => a.iata !== randomAirport.iata);
const candidateSet = new Set([...candidates, destinationAirport]);

if (SETTINGS.debug) {
    console.log('Start:', randomAirport.iata, randomAirport.city, `range ${radius / 1000} km`);
    console.log('Destination:', destinationAirport.iata, destinationAirport.city);
}


// Make the map
// 1. Define the edges of a single world map
const singleWorldBounds = new Array(
    { lat: -85.0511, lng: -280 },
    { lat: 85.0511, lng: 280 }
  );

// 2. Lock the map to those bounds. It opens on the take-off airport, then zooms to fit the range circle.
const map = new LeafletMap('map', {
    center: [randomAirport.lat, randomAirport.lon],
    zoom: 3,
    minZoom: 2, // Prevents zooming out so far that grey margins appear around the map
    maxBounds: singleWorldBounds,
    maxBoundsViscosity: 1.0, // 1.0 creates a hard wall so the user cannot drag past the edge
    renderer: new SVG({ padding: 1 }) // draws one extra screen in every direction, so no gaps while dragging
});

// Move the zoom buttons out of the way of the title panel
map.zoomControl.setPosition('bottomright');

// 3. Base maps. Add more here later and they'll work with setBasemap().
const BASEMAPS = {
    labels: {
        url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        maxZoom: 19,
        darken: true,   // applies the dark CSS filter
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    },
    plain: {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        maxZoom: 16,
        darken: false,  // already dark
        attribution: 'Tiles &copy; Esri'
    }
};

const tileLayers = {};
for (const [key, b] of Object.entries(BASEMAPS)) {
    tileLayers[key] = new TileLayer(b.url, { maxZoom: b.maxZoom, attribution: b.attribution });
}

let currentBasemap = null;
function setBasemap(key) {
    if (currentBasemap) map.removeLayer(tileLayers[currentBasemap]);
    currentBasemap = key;

    const b = BASEMAPS[key];
    map.setMaxZoom(b.maxZoom);                       // Esri stops at 16, OSM goes to 19
    tileLayers[key].addTo(map);
    document.body.classList.toggle('dark-map', b.darken);

    document.querySelectorAll('#map-toggle button').forEach((btn) =>
        btn.classList.toggle('active', btn.dataset.map === key)
    );
}

document.querySelectorAll('#map-toggle button').forEach((btn) =>
    btn.addEventListener('click', () => setBasemap(btn.dataset.map))
);
setBasemap(SETTINGS.basemap);

// ===== SHADING LAYERS =====
// Every red "ruled out" area is drawn at full strength inside one shared layer, and the layer as a whole is made
// see-through. That way areas that overlap never get darker and never show seams. The layer sits under the airport
// dots and guide lines so those stay crisp.
map.createPane('shade');
const shadePane = map.getPane('shade');
shadePane.style.zIndex = '350';
shadePane.style.opacity = String(SETTINGS.shadeOpacity);
const shadeRenderer = new SVG({ pane: 'shade', padding: 1 });
const SHADE_STYLE = {
    stroke: false,
    fillColor: ACCENT,
    fillOpacity: 1,
    interactive: false, // lets clicks pass through to the map for guessing
    pane: 'shade',
    renderer: shadeRenderer,
};

// The two-colour tints shown while you drag a line get their own shared layer in the same way
map.createPane('preview');
const previewPane = map.getPane('preview');
previewPane.style.zIndex = '380';
previewPane.style.opacity = String(SETTINGS.previewOpacity);
const previewRenderer = new SVG({ pane: 'preview', padding: 1 });

// ===== POPUPS: how to play, clue menu =====
const HOWTO_KEY = 'mapmania_seen_howto';
const howto = document.getElementById('howto');
const clueMenu = document.getElementById('clue-menu');
const bottomBar = document.getElementById('bottom-bar');
const picker = document.getElementById('picker');
let cancelPicker = null;  // set while the line picker is open
let introPending = false; // true while the round's opening animation is waiting for the how-to popup to close

if (SETTINGS.guessMode === 'free') {
    document.getElementById('howto-pick').innerHTML =
        '<b>Click the map</b> to place your guess. You can move the pin as often as you like.';
}
document.getElementById('howto-ranks').textContent =
    RANKS.map((r) => `${r.emoji} ${r.name} (${r.min.toLocaleString()}+)`).join(' · ');

function hasSeenHowTo() {
    try { return localStorage.getItem(HOWTO_KEY) === '1'; } catch { return false; }
}
function openHowTo() {
    howto.hidden = false;
}
function closeHowTo() {
    howto.hidden = true;
    try { localStorage.setItem(HOWTO_KEY, '1'); } catch { /* storage unavailable, popup just shows again next time */ }
    if (introPending) {
        introPending = false;
        startRound();
    }
}
function closeClueMenu() {
    clueMenu.hidden = true;
}

document.getElementById('howto-close').addEventListener('click', closeHowTo);
document.getElementById('help-btn').addEventListener('click', openHowTo);
document.getElementById('clue-menu-close').addEventListener('click', closeClueMenu);
howto.addEventListener('click', (e) => { if (e.target === howto) closeHowTo(); });            // click outside the box
clueMenu.addEventListener('click', (e) => { if (e.target === clueMenu) closeClueMenu(); });
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (cancelPicker) cancelPicker();
    else if (!clueMenu.hidden) closeClueMenu();
    else if (!howto.hidden) closeHowTo();
});

if (SETTINGS.howToPlay === 'always' || !hasSeenHowTo()) openHowTo();

// ===== PINS AND ICONS =====
// Pin icon factory: one shape, any colour. The wrapper div plays the drop animation.
function makePin(colour) {
    return new DivIcon({
      className: '', // Removes Leaflet's default white box
      html: `
        <div class="pin-drop">
          <svg width="20" height="30" viewBox="0 0 24 36" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 24 12 24s12-15 12-24c0-6.6-5.4-12-12-12z" fill="${colour}" stroke="#ffffff" stroke-width="2"/>
            <circle cx="12" cy="12" r="4.5" fill="#ffffff"/>
          </svg>
        </div>
      `,
      iconSize: new Array(20, 30),
      iconAnchor: new Array(10, 30),   // Points the bottom tip at the exact click spot
      popupAnchor: new Array(0, -30),  // Opens your popup cleanly above the pin
    });
}
const smallRedPin = makePin(ACCENT);
const correctPin = makePin(CORRECT);
const startPin = makePin(START);

// Plane icon, drawn pointing up. The script rotates the inner div to match the flight direction.
const planeIcon = new DivIcon({
    className: '',
    html: `
      <div class="plane">
        <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
          <path fill="#ffffff" stroke="#0b1020" stroke-width="0.8" d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/>
        </svg>
      </div>
    `,
    iconSize: new Array(28, 28),
    iconAnchor: new Array(14, 14),
});

// ===== START AIRPORT AND RANGE =====
let startMarker = null;

function revealStartMarker() {
    if (startMarker) return;
    startMarker = new Marker([randomAirport.lat, randomAirport.lon], { icon: startPin })
        .addTo(map)
        .bindPopup(
            `<b>${esc(randomAirport.name)}</b><br>${esc(randomAirport.city)}, ${esc(countryName(randomAirport.country))}` +
            `<br>Range: ${kmText(radius)} km`,
            popupOptions()
        );
}

let areaLayers = [];

// Shows the take-off airport and the range circle, with an expanding animation.
// fitView = zoom the map to the range first. Returns a promise that resolves when it finishes.
async function area(fitView = true){
    if (areaLayers.length) return;

    const center = [randomAirport.lat, randomAirport.lon];
    revealStartMarker();

    // Outline
    const outline = new Circle(center, {
        color: ACCENT,
        weight: 2,
        fillOpacity: 0,
        interactive: false,
        radius: 1
    }).addTo(map);

    // Filled outside, with the hole cut out
    const shade = createInvertedCircle(map, center, 1);

    areaLayers = [outline, shade];

    if (fitView) {
        const moved = new Promise((resolve) => map.once('moveend', resolve));
        map.fitBounds(rangeBounds(center, radius), viewPadding());
        await Promise.race([moved, wait(1500)]);
    }

    await animate(SETTINGS.rangeAnimMs, (t) => {
        const r = Math.max(1, radius * easeOutCubic(t));
        outline.setRadius(r);
        shade.setRadius(r);
    });

    if (fitView) startMarker.openPopup();
}

// ===== CLUES: shading and lines on the map =====
const clueLayers = [];

function shadeRect(south, west, north, east) {
    clueLayers.push(new Polygon([[south, west], [north, west], [north, east], [south, east]], { ...SHADE_STYLE }).addTo(map));
}
// Shades everything outside a band of longitudes (including the repeated copies of the world)
function shadeOutsideBand(west, east) {
    for (let k = -2; k <= 1; k++) shadeRect(-90, east + 360 * k, 90, west + 360 + 360 * k);
}
function drawGuideLine(points, dashed = false) {
    clueLayers.push(new Polyline(points, {
        color: '#ffffff',
        weight: 1.5,
        opacity: 0.7,
        interactive: false,
        ...(dashed ? { dashArray: '5 7' } : {})
    }).addTo(map));
}

// ===== LINE PICKER PREVIEW: temporary tints and lines while you decide =====
const previewLayers = [];
let previewColors = null; // airport -> colour while the picker is open
let picking = false;      // true while the line picker is open (guessing is paused)
let pickerClick = null;   // set while a line picker is open: clicking or dragging on the map moves the line

function previewRect(south, west, north, east, colour) {
    previewLayers.push(new Polygon([[south, west], [north, west], [north, east], [south, east]], {
        stroke: false,
        fillColor: colour,
        fillOpacity: 1, // the shared preview layer sets the see-through strength
        interactive: false,
        pane: 'preview',
        renderer: previewRenderer
    }).addTo(map));
}
function previewLine(points, dashed = false) {
    previewLayers.push(new Polyline(points, {
        color: '#ffffff',
        weight: 2.5,
        opacity: 0.95,
        interactive: false,
        ...(dashed ? { dashArray: '6 8' } : {})
    }).addTo(map));
}
function clearPreview() {
    previewLayers.splice(0).forEach((layer) => layer.remove());
}

// ===== GUESSING =====
let userPin = null;
let guessedAirport = null; // set when guessing by airport
const submitBtn = document.getElementById('submitBtn');

// Places or moves the guess pin
function placeGuess(latlng, airport = null) {
    if (roundOver || picking) return;
    guessedAirport = airport;

    const label = airport
        ? `<b>${esc(airport.name)}</b><br>${esc(airport.city)}`
        : 'Position Selected';

    if (userPin) {
        userPin.setLatLng(latlng);
        userPin.setPopupContent(label);
    } else {
        userPin = new Marker(latlng, { icon: smallRedPin })
            .addTo(map)
            .bindPopup(label, popupOptions());
    }

    userPin.openPopup();
    updateHint(); // a guess exists, so Submit may unlock
}

const dotFor = new Map(); // airport -> its dot on the map
let hoverAirport = null;  // the airport under the mouse
let lastAirport = null;   // set when only one airport is still possible

// Dot size grows as you zoom in: smallest at the world view, largest when zoomed right in
function dotRadius() {
    const [smallest, largest] = SETTINGS.dotRadius;
    return Math.min(largest, Math.max(smallest, smallest + (map.getZoom() - 2) * 1.4));
}

// Sets a dot's look from its state: ruled out (faded), previewed in a side colour, hovered, or the last one standing
function refreshDot(a) {
    const dot = dotFor.get(a);
    if (!dot) return;

    if (!remaining.has(a)) {
        dot.setStyle({ fillColor: '#ffffff', fillOpacity: 0.1, opacity: 0.15, color: '#0b1020', weight: 1.5 });
        dot.setRadius(dotRadius());
        return;
    }

    const last = a === lastAirport;
    dot.setStyle({
        fillColor: previewColors?.get(a) ?? (a === hoverAirport ? ACCENT : '#ffffff'),
        fillOpacity: 0.95,
        opacity: 1,
        color: last ? ACCENT : '#0b1020',
        weight: last ? 3 : 1.5
    });
    dot.setRadius(dotRadius() + (a === hoverAirport ? 2 : 0) + (last ? 3 : 0));
}

// Finds the nearest airport that is still possible, within SNAP_PX pixels of a point on screen
function nearestAirport(containerPoint) {
    let best = null;
    let bestDist = SNAP_PX;
    for (const a of remaining) {
        const d = map.latLngToContainerPoint([a.lat, a.lon]).distanceTo(containerPoint);
        if (d <= bestDist) {
            best = a;
            bestDist = d;
        }
    }
    return best;
}

function setHover(a) {
    if (a === hoverAirport) return;
    const previous = hoverAirport;
    hoverAirport = a;
    if (previous) {
        refreshDot(previous);
        dotFor.get(previous)?.closeTooltip();
    }
    if (a) {
        refreshDot(a);
        dotFor.get(a)?.openTooltip();
    }
    map.getContainer().style.cursor = a ? 'pointer' : '';
}

// Hover only reacts to a real mouse, not to a finger dragging the map
const isMouseEvent = (e) => !e.originalEvent?.pointerType || e.originalEvent.pointerType === 'mouse';

if (SETTINGS.guessMode === 'airports') {
    // Every airport in the pool is shown as a dot. The dots themselves aren't clickable: the map picks
    // the nearest one to wherever you click, so overlapping dots in busy areas can all be chosen.
    pool.forEach((a) => {
        const dot = new CircleMarker([a.lat, a.lon], {
            radius: dotRadius(),
            color: '#0b1020',
            weight: 1.5,
            fillColor: '#ffffff',
            fillOpacity: 0.9,
            interactive: false
        }).addTo(map);
        dot.bindTooltip(`${esc(a.city)} (${esc(a.iata)})`, { direction: 'top', offset: [0, -6] });
        dotFor.set(a, dot);
    });

    map.on('zoomend', () => dotFor.forEach((dot, a) => refreshDot(a)));

    // Mouse: highlight the airport you'd pick, with its name
    map.on('pointermove', (e) => {
        if (roundOver || picking || !isMouseEvent(e)) return;
        setHover(nearestAirport(e.containerPoint));
    });
    map.on('pointerout', () => setHover(null));

    // Click or tap: pick the nearest airport (or, while the line picker is open, move the line)
    map.on('click', (e) => {
        if (roundOver) return;
        if (picking) { pickerClick?.(e.latlng); return; }
        const a = nearestAirport(e.containerPoint);
        if (a) placeGuess([a.lat, a.lon], a);
    });
} else {
    map.on('click', (e) => {
        if (roundOver) return;
        if (picking) { pickerClick?.(e.latlng); return; }
        placeGuess(e.latlng);
    });
}

// Rules out every airport that doesn't match a clue. keep(a) says whether an airport is still possible.
function applyKeep(keep) {
    for (const a of [...remaining]) {
        if (a === destinationAirport) {
            // Safety net: a clue can never rule out the real answer
            if (SETTINGS.debug && !keep(a)) console.warn('A clue would have ruled out the answer:', a.iata);
            continue;
        }
        if (keep(a)) continue;

        remaining.delete(a);
        if (a === hoverAirport) hoverAirport = null;
        dotFor.get(a)?.closeTooltip();
        refreshDot(a);
    }

    // Draw attention to the last airport standing
    lastAirport = SETTINGS.guessMode === 'airports' && remaining.size === 1 ? [...remaining][0] : null;
    if (lastAirport) refreshDot(lastAirport);
}

// ===== LINE PICKER =====
// A panel where you drag a line on the map (or tap a continent), see both sides tinted and labelled with a
// count of the airports on each side, and then press Ask. Resolves with the chosen value, or null if cancelled.
//   mode 'line':  min, max, start, valueLabel(v), fromLatLng(latlng)
//   mode 'chips': options [{ label, value }]
//   all:          title, hint, cost, inA(airport, value), sideLabels(value) -> [labelA, labelB], draw(value)
//   on-map extras: axis ('lat' | 'lng'), mapLabels [textA, textB]
function placeOverlays(cfg, value) {
    const labels = document.getElementById('side-labels');
    const handles = document.getElementById('line-handles');
    if (!cfg.axis || value === null) {
        labels.hidden = true;
        handles.hidden = true;
        return;
    }
    labels.hidden = false;
    handles.hidden = false;

    const elA = document.getElementById('side-label-a');
    const elB = document.getElementById('side-label-b');
    elA.textContent = cfg.mapLabels[0];
    elB.textContent = cfg.mapLabels[1];

    const gripMain = document.getElementById('grip-main');
    const gripOpp = document.getElementById('grip-opposite');

    const size = map.getSize();
    const centre = map.getCenter();
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const reserve = picker.offsetHeight + 50; // keep labels clear of the picker panel
    const put = (el, x, y) => { el.style.left = `${x}px`; el.style.top = `${y}px`; };

    if (cfg.axis === 'lat') {
        // One label above the line (north) and one below it (south), and a handle on the line
        const y = map.latLngToContainerPoint([value, centre.lng]).y;
        const x = clamp(size.x * 0.62, 120, size.x - 120);
        const yA = clamp(y - 30, 70, size.y - reserve - 40);
        const yB = Math.max(clamp(y + 30, 110, size.y - reserve), yA + 44);
        put(elA, x, yA);
        put(elB, x, yB);

        gripMain.className = 'line-grip h';
        gripMain.style.cssText = `top:${y}px`;
        gripMain.firstElementChild.textContent = '⇕';
        gripMain.firstElementChild.style.left = `${clamp(size.x * 0.4, 130, size.x - 90)}px`;
        gripOpp.hidden = true;
    } else {
        // One label to the right of the line (east) and one to the left (west), and handles on both lines
        const x = map.latLngToContainerPoint([centre.lat, unwrapLng(centre.lng, value)]).x;
        const y = clamp(size.y * 0.4, 80, size.y - reserve - 20);
        const xA = clamp(x + 85, 90, size.x - 90);
        const xB = Math.min(clamp(x - 85, 90, size.x - 90), xA - 170);
        put(elA, xA, y);
        put(elB, xB, y);

        const pillY = clamp(size.y * 0.62, 120, size.y - reserve - 30);
        gripMain.className = 'line-grip v';
        gripMain.style.cssText = `left:${x}px`;
        gripMain.firstElementChild.textContent = '⇔';
        gripMain.firstElementChild.style.top = `${pillY}px`;

        const xOpp = map.latLngToContainerPoint([centre.lat, unwrapLng(centre.lng, value + 180)]).x;
        gripOpp.hidden = false;
        gripOpp.className = 'line-grip v';
        gripOpp.style.cssText = `left:${xOpp}px`;
        gripOpp.firstElementChild.textContent = '⇔';
        gripOpp.firstElementChild.style.top = `${pillY}px`;
    }
}

// Dragging a handle moves the line (the opposite line of a longitude pair is offset by 180 degrees)
function bindGrip(el, lngOffset = 0) {
    let dragging = false;
    el.addEventListener('pointerdown', (e) => {
        if (!pickerClick) return;
        dragging = true;
        el.setPointerCapture(e.pointerId);
        e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
        if (!dragging || !pickerClick) return;
        const r = map.getContainer().getBoundingClientRect();
        const ll = map.containerPointToLatLng([e.clientX - r.left, e.clientY - r.top]);
        pickerClick({ lat: ll.lat, lng: ll.lng - lngOffset });
    });
    const stop = (e) => {
        dragging = false;
        if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
    };
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
}
bindGrip(document.getElementById('grip-main'));
bindGrip(document.getElementById('grip-opposite'), 180);

function openPicker(cfg) {
    return new Promise((resolve) => {
        const $ = (id) => document.getElementById(id);
        const chips = $('picker-chips');
        const askBtn = $('picker-ask');

        picking = true;
        setHover(null);
        map.closePopup();
        if (map.getZoom() > 3) map.setZoom(3); // zoom out so both sides of the line are easy to see
        bottomBar.hidden = true;
        picker.hidden = false;

        $('picker-title').textContent = cfg.title;
        $('picker-hint').textContent = cfg.hint || '';
        $('picker-hint').hidden = !cfg.hint;
        askBtn.textContent = `Ask (−${cfg.cost} pts)`;

        let value = cfg.mode === 'line' ? cfg.start : null;
        const relayout = () => placeOverlays(cfg, value);
        map.on('move zoom', relayout);

        function finish(result) {
            map.off('move zoom', relayout);
            $('side-labels').hidden = true;
            $('line-handles').hidden = true;
            clearPreview();
            previewColors = null;
            dotFor.forEach((dot, a) => refreshDot(a));
            picking = false;
            pickerClick = null;
            cancelPicker = null;
            picker.hidden = true;
            bottomBar.hidden = false;
            resolve(result);
        }

        function update() {
            if (!picking) return;
            clearPreview();

            if (value === null) {
                // Nothing chosen yet (continents)
                previewColors = null;
                $('picker-a-label').textContent = '';
                $('picker-a-count').textContent = '';
                $('picker-b-label').textContent = '';
                $('picker-b-count').textContent = '';
                $('picker-bar-a').style.width = '0%';
                $('picker-bar-b').style.width = '0%';
                $('picker-note').textContent = 'Tap an option to see how it splits the airports that are still possible.';
                askBtn.disabled = true;
                dotFor.forEach((dot, a) => refreshDot(a));
                placeOverlays(cfg, null);
                return;
            }

            cfg.draw?.(value);

            // Colour each remaining airport by side, only touching the dots whose side changed
            const before = previewColors;
            const after = new Map();
            let countA = 0;
            let countB = 0;
            for (const a of remaining) {
                if (cfg.inA(a, value)) { after.set(a, SIDE_A); countA++; }
                else { after.set(a, SIDE_B); countB++; }
            }
            previewColors = after;
            for (const a of remaining) {
                if (before?.get(a) !== after.get(a)) refreshDot(a);
            }

            const [labelA, labelB] = cfg.sideLabels(value);
            const total = Math.max(1, countA + countB);
            const plural = (n) => `${n} airport${n === 1 ? '' : 's'}`;

            if (cfg.mode === 'line') $('picker-value').textContent = cfg.valueLabel(value);
            $('picker-a-label').textContent = labelA;
            $('picker-a-count').textContent = plural(countA);
            $('picker-b-label').textContent = labelB;
            $('picker-b-count').textContent = plural(countB);
            $('picker-bar-a').style.width = `${(countA / total) * 100}%`;
            $('picker-bar-b').style.width = `${(countB / total) * 100}%`;

            $('picker-note').textContent = (countA === 0 || countB === 0)
                ? 'Every remaining airport is on the same side, so this would rule nothing out.'
                : `If the airport is "${labelA}" you rule out ${plural(countB)}. If it is "${labelB}" you rule out ${plural(countA)}.`;
            askBtn.disabled = false;
            placeOverlays(cfg, value);
        }

        // Dragging fires lots of events, so redraw at most once per frame
        let queued = false;
        const scheduleUpdate = () => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; update(); });
        };

        if (cfg.mode === 'line') {
            $('picker-line').hidden = false;
            chips.hidden = true;
            // Clicking the map or dragging a handle moves the line
            pickerClick = (latlng) => {
                value = Math.max(cfg.min, Math.min(cfg.max, cfg.fromLatLng(latlng)));
                scheduleUpdate();
            };
        } else {
            $('picker-line').hidden = true;
            chips.hidden = false;
            chips.replaceChildren();
            cfg.options.forEach((option) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'chip';
                b.textContent = option.label;
                b.addEventListener('click', () => {
                    value = option.value;
                    chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('selected', c === b));
                    update();
                });
                chips.append(b);
            });
        }

        askBtn.onclick = () => { if (value !== null) finish(value); };
        $('picker-cancel').onclick = () => finish(null);
        cancelPicker = () => finish(null);
        update();
    });
}

// ===== CLUES =====
// Each clue: id, label, category ('area' | 'facts'), cost (points), desc (shown in the menu), optional tag,
// and run(). run() returns { answer, keep } (keep says which airports are still possible), or null if the
// player cancelled, or { blocked: 'message' } if it can't be used right now.
// There is no randomness in any clue: the same question always gives the same truthful answer.
const startLL = [randomAirport.lat, randomAirport.lon];
const destLL = [destinationAirport.lat, destinationAirport.lon];
const destDistance = distanceM(...startLL, ...destLL);

// Distance that splits the possible destinations in half (so "near or far?" is a fair question)
const candidateDistances = candidates
    .map((a) => distanceM(...startLL, a.lat, a.lon))
    .sort((x, y) => x - y);
const nearFarThreshold = Math.max(
    50000,
    Math.round((candidateDistances[Math.floor(candidateDistances.length / 2)] ?? destDistance) / 50000) * 50000
);

const initial = (text) => text.charAt(0).toUpperCase();
const letterCount = (text) => text.replace(/[^\p{L}]/gu, '').length;

const COSTS = { latitude: 150, longitude: 150, isIn: 150 };
const CONTINENT_OPTIONS = Object.keys(CONTINENT_CODES).map((c) => ({ label: c, value: c }));

// Outline of the compass wedge that starts at the take-off airport (used by the direction clue).
// It reaches just past the range circle's edge; the area outside the circle is already shaded, so nothing shows.
function wedgeRing(sector) {
    const reach = radius * 1.04;
    const b1 = sector * 45 - 22.5;
    const b2 = sector * 45 + 22.5;
    const along = (bearing, i, n) => destinationPoint(startLL[0], startLL[1], bearing, (reach * i) / n);

    const ring = [];
    for (let i = 0; i <= 6; i++) ring.push(along(b1, i, 6));                                  // out along the first edge
    for (let i = 1; i <= 12; i++) ring.push(destinationPoint(startLL[0], startLL[1], b1 + ((b2 - b1) * i) / 12, reach)); // around the arc
    for (let i = 5; i >= 0; i--) ring.push(along(b2, i, 6));                                  // back along the second edge
    return ring;
}

const QUESTIONS = [
    // ===== area: where on the map =====
    {
        id: 'continent', label: 'Which continent?', category: 'area', cost: 400,
        desc: 'Tells you the continent the airport is on.',
        run: () => {
            const continent = continentOf(destinationAirport);
            return { answer: continent, keep: (a) => continentOf(a) === continent };
        },
    },
    {
        id: 'latitude', label: 'North or South?', category: 'area', cost: COSTS.latitude, tag: 'drag a line',
        desc: 'Drag a line of latitude across the map. The map colours the north and south sides so you can see what each would rule out, then you learn which side the airport is on.',
        run: async () => {
            const v = await openPicker({
                title: 'Is the airport north or south of the line? Drag the line on the map to choose it.',
                cost: COSTS.latitude,
                mode: 'line', min: -55, max: 70, start: Math.round(randomAirport.lat),
                valueLabel: fmtLat,
                fromLatLng: (ll) => Math.round(ll.lat * 10) / 10,
                sideLabels: () => ['North', 'South'],
                axis: 'lat',
                mapLabels: ['▲ NORTH', '▼ SOUTH'],
                inA: (a, line) => a.lat >= line,
                draw: (line) => {
                    previewRect(line, -540, 90, 540, SIDE_A);   // north of the line
                    previewRect(-90, -540, line, 540, SIDE_B);  // south of the line
                    previewLine([[line, -540], [line, 540]]);
                },
            });
            if (v === null) return null;

            const north = destinationAirport.lat >= v;
            if (north) shadeRect(-90, -540, v, 540);
            else shadeRect(v, -540, 90, 540);
            drawGuideLine([[v, -540], [v, 540]]);
            return {
                answer: `${north ? 'North' : 'South'} of ${fmtLat(v)}`,
                keep: (a) => (a.lat >= v) === north,
            };
        },
    },
    {
        id: 'longitude', label: 'East or West?', category: 'area', cost: COSTS.longitude, tag: 'drag a line',
        desc: 'Drag a line of longitude across the map. It splits the world into an east half and a west half, coloured on the map, so you can see what each would rule out.',
        run: async () => {
            const v = await openPicker({
                title: 'Is the airport in the east half or the west half? Drag the line on the map to choose it.',
                hint: 'East means everything within 180° going east from the solid line, up to the dashed line. West is the other half. You can drag either line.',
                cost: COSTS.longitude,
                mode: 'line', min: -180, max: 179.9, start: Math.round(normLng(randomAirport.lon)),
                valueLabel: fmtLng,
                fromLatLng: (ll) => Math.round(normLng(ll.lng) * 10) / 10,
                sideLabels: () => ['East half', 'West half'],
                axis: 'lng',
                mapLabels: ['EAST ▶', '◀ WEST'],
                inA: (a, line) => isEastOf(a.lon, line),
                draw: (line) => {
                    // The line and its opposite meridian cut the world in two halves
                    for (let k = -1; k <= 1; k++) {
                        previewRect(-90, line + 360 * k, 90, line + 180 + 360 * k, SIDE_A);        // east half
                        previewRect(-90, line + 180 + 360 * k, 90, line + 360 + 360 * k, SIDE_B);  // west half
                        previewLine([[-85, line + 360 * k], [85, line + 360 * k]]);
                        previewLine([[-85, line + 180 + 360 * k], [85, line + 180 + 360 * k]], true);
                    }
                },
            });
            if (v === null) return null;

            const east = isEastOf(destinationAirport.lon, v);
            // Shade the half of the world the airport is not in, including the repeated copies of the map
            const s = east ? v - 180 : v;
            for (let k = -1; k <= 1; k++) shadeRect(-90, s + 360 * k, 90, s + 180 + 360 * k);
            for (let k = -1; k <= 1; k++) {
                drawGuideLine([[-85, v + 360 * k], [85, v + 360 * k]]);
                drawGuideLine([[-85, v + 180 + 360 * k], [85, v + 180 + 360 * k]], true);
            }
            const lo = east ? v : v - 180;
            const hi = east ? v + 180 : v;
            return {
                answer: `${east ? 'East' : 'West'} of ${lonShort(v)} (the half from ${lonShort(lo)} to ${lonShort(hi)})`,
                keep: (a) => isEastOf(a.lon, v) === east,
            };
        },
    },
    {
        id: 'isIn', label: 'Is it in…?', category: 'area', cost: COSTS.isIn, tag: 'you choose',
        desc: 'Pick a continent and see how it splits the airports. You then learn yes or no.',
        run: async () => {
            const v = await openPicker({
                title: 'Choose a continent, then ask: is the airport in it?',
                cost: COSTS.isIn,
                mode: 'chips', options: CONTINENT_OPTIONS,
                sideLabels: (continent) => [`In ${continent}`, 'Elsewhere'],
                inA: (a, continent) => continentOf(a) === continent,
            });
            if (v === null) return null;

            const inside = continentOf(destinationAirport) === v;
            return {
                answer: `${inside ? 'Yes' : 'No'}, it is ${inside ? '' : 'not '}in ${v}`,
                keep: (a) => (continentOf(a) === v) === inside,
            };
        },
    },
    {
        id: 'direction', label: 'Which direction?', category: 'area', cost: 350,
        desc: 'Which of eight compass directions the airport is in from the take-off airport. The map shades everything outside that wedge.',
        run: () => {
            const sector = Math.round(bearingDeg(...startLL, ...destLL) / 45) % 8;
            const b1 = sector * 45 - 22.5;
            const b2 = sector * 45 + 22.5;

            // Shade everything except the wedge
            const outer = [[-90, -540], [90, -540], [90, 540], [-90, 540]];
            clueLayers.push(new Polygon([outer, wedgeRing(sector)], { ...SHADE_STYLE }).addTo(map));

            // Mark the two edges, ending exactly at the range circle
            const edge = (bearing) => Array.from({ length: 7 }, (_, i) =>
                destinationPoint(startLL[0], startLL[1], bearing, (radius * i) / 6));
            drawGuideLine(edge(b1), true);
            drawGuideLine(edge(b2), true);

            return {
                answer: `To the ${COMPASS[sector]} of the take-off airport`,
                keep: (a) => a !== randomAirport && Math.round(bearingDeg(...startLL, a.lat, a.lon) / 45) % 8 === sector,
            };
        },
    },
    {
        id: 'nearFar', label: 'Near or far?', category: 'area', cost: 200,
        desc: 'Whether the airport is nearer to or farther from the take-off airport than a halfway distance. The map draws that ring and shades the side that is ruled out.',
        run: () => {
            const farther = destDistance > nearFarThreshold;

            clueLayers.push(new Circle(startLL, {
                color: '#ffffff', weight: 2, dashArray: '6 6', fillOpacity: 0, interactive: false, radius: nearFarThreshold
            }).addTo(map));
            if (farther) {
                // The airport is outside the ring, so shade the inside
                clueLayers.push(new Circle(startLL, { ...SHADE_STYLE, radius: nearFarThreshold }).addTo(map));
            } else {
                // The airport is inside the ring, so shade the outside
                clueLayers.push(createInvertedCircle(map, startLL, nearFarThreshold));
            }

            return {
                answer: `${farther ? 'Farther' : 'Closer'} than ${kmText(nearFarThreshold)} km from take-off`,
                keep: (a) => (distanceM(...startLL, a.lat, a.lon) > nearFarThreshold) === farther,
            };
        },
    },

    // ===== facts: about the airport, country and city =====
    {
        id: 'domestic', label: 'Domestic or international?', category: 'facts', cost: 250,
        desc: 'Whether the airport is in the same country as the take-off airport (domestic) or in a different country (international).',
        run: () => {
            const domestic = destinationAirport.country === randomAirport.country;
            return {
                answer: domestic
                    ? `Domestic: in ${countryName(randomAirport.country)}, the same country as the take-off airport`
                    : 'International: in a different country from the take-off airport',
                keep: (a) => (a.country === randomAirport.country) === domestic,
            };
        },
    },
    {
        id: 'cityInitial', label: 'City initial', category: 'facts', cost: 500,
        desc: "The first letter of the city's name.",
        run: () => {
            const letter = initial(destinationAirport.city);
            return { answer: `Starts with "${letter}"`, keep: (a) => initial(a.city) === letter };
        },
    },
    {
        id: 'countryInitial', label: 'Country initial', category: 'facts', cost: 350,
        desc: "The first letter of the country's name.",
        run: () => {
            const letter = initial(countryName(destinationAirport.country));
            return {
                answer: `Starts with "${letter}"`,
                keep: (a) => initial(countryName(a.country)) === letter,
            };
        },
    },
    {
        id: 'timezone', label: 'Time zone', category: 'facts', cost: 350,
        desc: 'The standard-time UTC offset (ignoring daylight saving), and shades the rest of the map.',
        run: () => {
            const destOffset = standardOffsetMinutes(destinationAirport.tz);
            if (destOffset === null) return { answer: 'Unavailable', keep: () => true };

            const sameZone = (a) => standardOffsetMinutes(a.tz) === destOffset;

            // Shade everything outside the band of the map where this time zone is
            const centre = (destOffset / 60) * 15;
            let west = centre - 22.5;
            let east = centre + 22.5;
            for (const a of pool) {
                if (!sameZone(a)) continue;
                const l = unwrapLng(centre, a.lon);
                west = Math.min(west, l - 2);
                east = Math.max(east, l + 2);
            }
            shadeOutsideBand(west, east);

            return { answer: `Standard time is ${offsetLabel(destOffset)}`, keep: sameZone };
        },
    },
    {
        id: 'cityLength', label: 'City name length', category: 'facts', cost: 200,
        desc: 'How many letters are in the city name (spaces and hyphens are not counted).',
        run: () => {
            const n = letterCount(destinationAirport.city);
            return { answer: `${n} letters`, keep: (a) => letterCount(a.city) === n };
        },
    },
    {
        id: 'elevation', label: 'High or low?', category: 'facts', cost: 100,
        desc: 'Whether the airport is above or below 1,000 ft (about 300 m).',
        run: () => {
            if (destinationAirport.elevation === null) return { answer: 'Unknown', keep: () => true };
            const above = destinationAirport.elevation > 1000;
            return {
                answer: `${above ? 'Above' : 'Below'} 1,000 ft (about 300 m)`,
                keep: (a) => a.elevation === null || (a.elevation > 1000) === above,
            };
        },
    },
];

const GROUPS = [
    { category: 'area', title: 'Where it is' },
    { category: 'facts', title: 'About the airport' },
];

// Clues the player has used this round
const cluesUsed = [];
const usedIds = new Set();
const totalCost = () => cluesUsed.reduce((sum, c) => sum + c.cost, 0);
let busy = false; // true while a clue is running (while a picker is open, or while the answer card is showing)

// Rebuilds the Clues panel. With pendingLast, the newest clue stays invisible until its card has flown in.
// Returns the newest clue's list item.
function renderClues(pendingLast = false) {
    const list = document.getElementById('clue-list');
    list.replaceChildren();

    // The free information every round starts with
    const given = document.createElement('li');
    given.className = 'given';
    const givenLabel = document.createElement('span');
    givenLabel.className = 'q';
    givenLabel.textContent = 'Given: ';
    const givenText = document.createElement('b');
    givenText.textContent = `Took off from ${randomAirport.city} (${randomAirport.iata}), range ${kmText(radius)} km`;
    given.append(givenLabel, givenText);
    list.append(given);

    let lastLi = null;
    cluesUsed.forEach((c, i) => {
        const li = document.createElement('li');
        if (pendingLast && i === cluesUsed.length - 1) li.className = 'pending';
        const q = document.createElement('span');
        q.className = 'q';
        q.textContent = `${c.label}: `;
        const a = document.createElement('b');
        a.textContent = c.answer;
        li.append(q, a);
        list.append(li);
        lastLi = li;
    });

    document.getElementById('clue-cost').textContent = totalCost() > 0 ? `−${totalCost().toLocaleString()} pts` : '';
    document.getElementById('clue-left').textContent = SETTINGS.guessMode === 'airports'
        ? `${remaining.size} airport${remaining.size === 1 ? '' : 's'} still possible`
        : '';
    document.getElementById('clues-panel').hidden = false;
    return lastLi;
}

// A clue's answer pops up in the middle of the screen, then shrinks and flies to its place in the Clues panel
async function showClueCard(clue, li) {
    if (SPEED <= 0 || roundOver) return;
    const pop = document.getElementById('clue-pop');
    pop.querySelector('.pop-label').textContent = clue.label;
    pop.querySelector('.pop-answer').textContent = clue.answer;
    pop.querySelector('.pop-cost').textContent = clue.cost ? `−${clue.cost} pts` : '';
    pop.hidden = false;

    const base = 'translate(-50%, -50%)';
    try {
        // Pop in
        await pop.animate(
            [{ transform: `${base} scale(0.7)`, opacity: 0 }, { transform: `${base} scale(1)`, opacity: 1 }],
            { duration: 280 * SPEED, easing: 'cubic-bezier(0.3, 1.4, 0.5, 1)', fill: 'forwards' }
        ).finished;

        // Hold for a moment (click the card to skip ahead)
        await new Promise((resolve) => {
            const timer = setTimeout(resolve, SETTINGS.clueCardMs * SPEED);
            pop.onclick = () => { clearTimeout(timer); resolve(); };
        });
        pop.onclick = null;

        // Fly to the clue's place in the side panel
        if (!roundOver) {
            const from = pop.getBoundingClientRect();
            const to = li.getBoundingClientRect();
            const dx = to.left + to.width / 2 - (from.left + from.width / 2);
            const dy = to.top + to.height / 2 - (from.top + from.height / 2);
            await pop.animate(
                [
                    { transform: `${base} scale(1)`, opacity: 1 },
                    { transform: `translate(${dx}px, ${dy}px) ${base} scale(0.2)`, opacity: 0 }
                ],
                { duration: 550 * SPEED, easing: 'ease-in', fill: 'forwards' }
            ).finished;
        }
    } catch { /* animation was cancelled, nothing to do */ }

    pop.onclick = null;
    pop.getAnimations().forEach((a) => a.cancel());
    pop.hidden = true;
}

// Updates the text under the buttons and unlocks Submit when the player is allowed to submit
let hintTimer = null;
function updateHint() {
    const need = [];
    if (cluesUsed.length < SETTINGS.minClues) {
        need.push(SETTINGS.minClues === 1 ? 'use a clue' : `use ${SETTINGS.minClues} clues`);
    }
    if (!userPin) need.push(SETTINGS.guessMode === 'airports' ? 'pick an airport' : 'place your guess');

    let text = need.length
        ? `To submit: ${need.join(' and ')}.`
        : `Best possible score right now: ${(SETTINGS.maxScore - totalCost()).toLocaleString()}. Each clue you buy lowers it.`;
    if (lastAirport) text += " Only one airport is still possible: the one that isn't faded.";

    document.getElementById('hint').textContent = text;
    submitBtn.disabled = need.length > 0 || roundOver || busy;
}

// Shows a message under the buttons for a moment
function flashHint(message) {
    document.getElementById('hint').textContent = message;
    clearTimeout(hintTimer);
    hintTimer = setTimeout(updateHint, 2500);
}

// Runs a clue and records its answer
async function useClue(q) {
    if (roundOver || busy || usedIds.has(q.id)) return;
    busy = true;
    try {
        const result = await q.run();
        if (!result) return;                                   // cancelled, nothing charged
        if (result.blocked) { flashHint(result.blocked); return; } // can't be used yet, nothing charged

        usedIds.add(q.id);
        if (result.keep) applyKeep(result.keep);
        const clue = { id: q.id, label: q.label, answer: result.answer, cost: q.cost };
        cluesUsed.push(clue);

        const li = renderClues(true);
        updateHint();
        li.scrollIntoView?.({ block: 'nearest' });
        await showClueCard(clue, li);
        li.classList.remove('pending');
        li.classList.add('flash');
    } catch (err) {
        console.error(err);
    } finally {
        busy = false;
        updateHint();
    }
}

// ===== CLUE MENU =====
function buildClueMenu() {
    const list = document.getElementById('clue-menu-list');
    list.replaceChildren();

    for (const group of GROUPS) {
        const items = QUESTIONS.filter((q) => q.category === group.category);
        if (!items.length) continue;

        const section = document.createElement('div');
        section.className = 'clue-group';
        const heading = document.createElement('h3');
        heading.textContent = group.title;
        section.append(heading);

        items.forEach((q) => {
            const used = usedIds.has(q.id);

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'clue-item';
            btn.disabled = used || roundOver;

            const text = document.createElement('span');
            const name = document.createElement('span');
            name.className = 'name';
            name.textContent = q.label;
            if (q.tag) {
                const tag = document.createElement('span');
                tag.className = 'tag';
                tag.textContent = q.tag;
                name.append(tag);
            }
            const desc = document.createElement('span');
            desc.className = 'desc';
            desc.textContent = q.desc;
            text.append(name, desc);

            const cost = document.createElement('span');
            cost.className = 'cost';
            cost.textContent = used ? 'Used' : `−${q.cost} pts`;

            btn.append(text, cost);
            btn.addEventListener('click', () => {
                closeClueMenu();
                useClue(q);
            });
            section.append(btn);
        });

        list.append(section);
    }
}

document.getElementById('clueBtn').addEventListener('click', () => {
    if (roundOver || busy) return;
    buildClueMenu();
    clueMenu.hidden = false;
});

// ===== FLIGHTS =====
// A plane flies from `from` to `to`, drawing a line behind it. The line stays SETTINGS.lineStartColour until the
// plane is nearly there (SETTINGS.lineRevealAt), then changes to finalColour. Resolves when the plane has landed.
function drawFlight(from, to, finalColour, ms) {
    const pts = arcPoints(from, to);
    const line = new Polyline([pts[0]], {
        color: SETTINGS.lineStartColour,
        weight: 3,
        opacity: 0.95,
        interactive: false,
        className: 'flight-line'
    }).addTo(map);
    const plane = new Marker(pts[0], { icon: planeIcon, interactive: false, zIndexOffset: 1000 }).addTo(map);

    let revealed = SETTINGS.lineRevealAt <= 0;
    if (revealed) line.setStyle({ color: finalColour });

    return animate(ms, (t) => {
        const progress = easeInOut(t); // how far along the route the plane is (0 to 1)
        const f = progress * (pts.length - 1);
        const i = Math.min(Math.floor(f), pts.length - 2);
        const frac = f - i;
        const a = pts[i];
        const b = pts[i + 1];
        const tip = [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];

        line.setLatLngs([...pts.slice(0, i + 1), tip]);
        plane.setLatLng(tip);

        // Rotate to face the direction of travel (the icon points up, so add 90 degrees)
        const p1 = map.project(a);
        const p2 = map.project(b);
        const deg = Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180 / Math.PI + 90;
        const el = plane.getElement()?.firstElementChild;
        if (el) el.style.transform = `rotate(${deg}deg)`;

        // Nearly landed: reveal the real colour
        if (!revealed && progress >= SETTINGS.lineRevealAt) {
            revealed = true;
            line.setStyle({ color: finalColour });
        }
    }).then(() => {
        line.setLatLngs(pts);
        line.setStyle({ color: finalColour });
        plane.remove();
    });
}

// Zooms the map to fit some points, and waits until it has finished (or a moment has passed)
async function fitTo(points) {
    const moved = new Promise((resolve) => map.once('moveend', resolve));
    map.fitBounds(points, viewPadding());
    await Promise.race([moved, wait(1500)]);
}

// ===== SHARING =====
let lastResult = null;

function shareText(r) {
    const pips = RANKS.map((_, i) => (i <= r.index ? '🟩' : '⬜')).join('');
    return [
        `MapMania ✈️ ${r.rank.emoji} ${r.rank.name}`,
        `${r.score.toLocaleString()} / ${SETTINGS.maxScore.toLocaleString()} · ${r.clues} clue${r.clues === 1 ? '' : 's'} · ${r.exact ? 'found it!' : `${r.km.toLocaleString()} km off`}`,
        pips,
        SETTINGS.shareLink,
    ].filter(Boolean).join('\n');
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch { /* fall back below */ }
    try {
        const box = document.createElement('textarea');
        box.value = text;
        box.style.position = 'fixed';
        box.style.opacity = '0';
        document.body.append(box);
        box.select();
        const ok = document.execCommand('copy');
        box.remove();
        return ok;
    } catch {
        return false;
    }
}

document.getElementById('shareBtn').addEventListener('click', async () => {
    if (!lastResult) return;
    const btn = document.getElementById('shareBtn');
    const text = shareText(lastResult);

    // On phones, open the share sheet if there is one
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ text });
            return;
        } catch (err) {
            if (err.name === 'AbortError') return; // the person closed the share sheet
        }
    }

    const ok = await copyText(text);
    btn.textContent = ok ? 'Copied!' : 'Copy failed';
    setTimeout(() => { btn.textContent = 'Share'; }, 2000);
});

// Shows the rank badge and the ladder of pips on the result card
function showRank(rank, index) {
    const badge = document.getElementById('resultRank');
    badge.style.setProperty('--rank', rank.colour);
    badge.textContent = `${rank.emoji} ${rank.name}`;
    badge.classList.add('show');

    const pips = document.getElementById('resultPips');
    pips.replaceChildren(...RANKS.map((_, i) => {
        const pip = document.createElement('i');
        if (i <= index) pip.style.background = rank.colour;
        return pip;
    }));
}

// Submit the guess. The map first shows only the take-off airport and your guess, so the view doesn't hint at the
// answer. A plane flies to your guess; if you were wrong the map then widens and a second plane flies to the real airport.
async function submitGuess() {
    if (!userPin || roundOver || busy || cluesUsed.length < SETTINGS.minClues) return;
    roundOver = true;
    submitBtn.disabled = true;
    document.getElementById('clueBtn').disabled = true;
    dotFor.forEach((dot) => dot.remove()); // clear the dots so the flight lines are easy to see
    map.getContainer().style.cursor = '';

    const clicked = userPin.getLatLng();
    const metres = distanceM(clicked.lat, clicked.lng, destinationAirport.lat, destinationAirport.lon);
    const km = Math.round(metres / 1000);
    const exact = guessedAirport !== null && guessedAirport.iata === destinationAirport.iata;

    // Score: points for the guess, minus the cost of the clues, never below zero
    const guessPoints = exact
        ? SETTINGS.maxScore
        : Math.round(SETTINGS.maxScore * Math.exp(-(metres / 1000) / SETTINGS.scoreScaleKm));
    const cluePoints = totalCost();
    const finalScore = Math.max(0, guessPoints - cluePoints);
    const { rank, index } = rankFor(finalScore);
    lastResult = { rank, index, score: finalScore, km, exact, clues: cluesUsed.length };

    // Put everything on the same copy of the world so lines don't stretch across the whole map
    const start = [randomAirport.lat, randomAirport.lon];
    const guess = [clicked.lat, unwrapLng(start[1], clicked.lng)];
    const dest = [destinationAirport.lat, unwrapLng(start[1], destinationAirport.lon)];
    userPin.setLatLng(guess);
    map.closePopup();
    revealStartMarker(); // normally already showing

    // 1. Zoom in on the take-off airport and your guess only
    await fitTo([start, guess]);
    await wait(250);

    // 2. A plane flies to your guess. The line is white until it nearly lands, then turns green (right) or red (wrong)
    await drawFlight(start, guess, exact ? CORRECT : ACCENT, SETTINGS.guessFlightMs);

    // 3. Wrong guess: widen out to include the real airport, and a second plane flies there
    if (!exact) {
        await wait(400);
        await fitTo([start, guess, dest]);
        await wait(250);
        await drawFlight(start, dest, CORRECT, SETTINGS.flightMs);
    }

    // 4. Drop the destination pin
    const answerPin = new Marker(dest, { icon: correctPin })
      .addTo(map)
      .bindPopup(
          `<b>${esc(destinationAirport.name)}</b><br>${esc(destinationAirport.city)}, ${esc(countryName(destinationAirport.country))}`,
          popupOptions()
      );
    answerPin.openPopup();

    // 5. Swap the buttons for the result, count the score up, then reveal the rank
    document.getElementById('resultHeadline').innerHTML = exact
        ? '<span class="win">You found it!</span>'
        : `You were <span>${km.toLocaleString()} km</span> away`;
    document.getElementById('resultScore').innerHTML =
        `Score <b id="scoreNum">0</b> / ${SETTINGS.maxScore.toLocaleString()} ` +
        `<span>(guess ${guessPoints.toLocaleString()} − clues ${cluePoints.toLocaleString()})</span>`;
    document.getElementById('resultAirport').textContent =
        `${destinationAirport.name} (${destinationAirport.city}, ${countryName(destinationAirport.country)})`;
    document.getElementById('controls').hidden = true;
    document.getElementById('result').hidden = false;

    const scoreNum = document.getElementById('scoreNum');
    await animate(900, (t) => { scoreNum.textContent = Math.round(finalScore * easeOutCubic(t)).toLocaleString(); });
    showRank(rank, index);
}
window.submitGuess = submitGuess;

// Simplest possible "new round": reload the page, which picks new random airports
function newGame() {
    location.reload();
}
window.newGame = newGame;

// ===== START OF THE ROUND =====
// Shows the take-off airport and the range circle, and fades every airport the jet couldn't have reached.
function startRound() {
    applyKeep((a) => candidateSet.has(a));
    renderClues();
    updateHint();
    area();
}

if (howto.hidden) startRound();
else introPending = true; // starts as soon as the how-to popup is closed