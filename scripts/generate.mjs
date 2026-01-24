// Builds the profile images in dist/, in the cotoo.dev style, one SVG per theme.
// Usage: GITHUB_TOKEN=... [PROFILE_TOKEN=...] node scripts/generate.mjs [--date YYYY-MM-DD]
//
// Two kinds of image, both readable on a phone without a second version (GitHub rewrites the media of a themed <source>,
// so the README cannot pick one by width):
// - fluid(): as wide as the page with a fixed height. The README gives it width="100%" and a height in pixels
// - tile(): half of the page. Two fit side by side on a desktop, and on a phone they stack
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dress, loadModel, raster, seasonSkin } from "./tux.mjs";

const USER = "rouri404";
const TILE = 412;
// Room for the content of a tile on the left. The rest of it is the gutter, which the one on the right does not need
const INNER = 384;
const PAGE = TILE * 2;
const WEEKS = 24;

// Same colors as style.css and mascot.css on the site. "tux" goes by material: body, white, beak and feet, seasonal
const THEMES = {
  light: { text: "#1c1c1d", accent: "#1f7a3d", tux: ["#232326", "#b4b4ae", "#e08f00", "#b3261e"] },
  dark: { text: "#e6e6e3", accent: "#6fcf8a", tux: ["#66676e", "#ecece6", "#f7b91f", "#f0675c"] },
};

const root = new URL("..", import.meta.url);
const font = JSON.parse(readFileSync(new URL("assets/glyphs.json", root)));
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const flag = process.argv.indexOf("--date");
const now = flag > 0 ? new Date(`${process.argv[flag + 1]}T12:00:00`) : new Date();

// Text in Familjen Grotesk, as paths so it does not depend on the viewer's fonts. Each glyph is defined once per image
let used = new Map();
// Emoji and anything else the font does not have is left out
const known = (str) => [...str].filter((c) => font.weights[400].glyphs[c]).join("").replace(/\s+/g, " ").trim();

function layout(str, weight) {
  const { glyphs, kern } = font.weights[weight];
  const chars = [...str].map((c) => (glyphs[c] ? c : " "));
  let pen = 0;
  const placed = chars.map((c, i) => {
    const x = pen;
    pen += glyphs[c][0] + (kern[c + chars[i + 1]] ?? 0);
    return [c, x];
  });
  return { placed, width: pen };
}

const textWidth = (str, size, weight = 400) => layout(str, weight).width * (size / font.upm);

function text(str, x, y, size, fill, { weight = 400, anchor = "start", opacity = 1 } = {}) {
  const { placed, width } = layout(str, weight);
  const scale = size / font.upm;
  if (anchor === "middle") x -= (width * scale) / 2;
  if (anchor === "end") x -= width * scale;
  const glyphs = placed.map(([c, pen]) => {
    const d = font.weights[weight].glyphs[c][1];
    if (!d) return "";
    const id = `g${weight}-${c.codePointAt(0).toString(36)}`;
    used.set(id, d);
    return `<use href="#${id}" x="${pen}"/>`;
  });
  return `<g transform="translate(${+x.toFixed(1)} ${+y.toFixed(1)}) scale(${scale.toFixed(5)} ${-scale.toFixed(5)})" fill="${fill}"${opacity < 1 ? ` opacity="${opacity}"` : ""}>${glyphs.join("")}</g>`;
}

const dim = { opacity: 0.72 };
const rect = (x, y, w, h, fill, opacity = 1, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${opacity < 1 ? ` opacity="${opacity}"` : ""}${extra}/>`;

// Everything plays once and ends as drawn, so whatever does not animate shows the finished image. Only Tux keeps moving
const EASE = "cubic-bezier(.22,1,.36,1)";
const MOTION =
  `.rule{transform-box:fill-box;transform-origin:left;animation:rule 1.1s ${EASE} backwards}@keyframes rule{from{transform:scaleX(0)}}` +
  `.cell{animation:cell .35s ease-out backwards}@keyframes cell{from{fill-opacity:0}}`;
const STILL = "@media (prefers-reduced-motion:reduce){*{animation:none!important}}";

function svg(size, label, body, css = "") {
  const defs = [...used].map(([id, d]) => `<path id="${id}" d="${d}"/>`).join("");
  used = new Map();
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} role="img" aria-label="${esc(label)}"><style>${css}${MOTION}${STILL}</style><defs>${defs}</defs>${body}</svg>\n`;
}
const fluid = (height, label, body, css) => svg(`width="100%" height="${height}"`, label, body, css);
const tile = (height, label, body, css) => svg(`width="${TILE}" height="${height}" viewBox="0 0 ${TILE} ${height}"`, label, body, css);

// Trims to the room available
const fit = (str, size, room, weight = 400) => {
  if (textWidth(str, size, weight) <= room) return str;
  while (str && textWidth(`${str}…`, size, weight) > room) str = str.slice(0, -1);
  return `${str.trimEnd()}…`;
};

function wrap(str, size, room, max) {
  const lines = [""];
  for (const word of str.split(" ")) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (textWidth(next, size) <= room) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  if (lines.length <= max) return lines;
  return [...lines.slice(0, max - 1), fit(lines.slice(max - 1).join(" "), size, room)];
}

// Section titles, with a thin rule after them
const TITLE = 16;
const EYEBROW = 40;
// The rule goes to the end of the row (or of the image, when that comes first)
const eyebrow = (c, title, end = PAGE) => {
  const x = Math.ceil(textWidth(title, TITLE, 600)) + 16;
  return text(title, 0, 26, TITLE, c.text, { weight: 600 }) + rect(x, 20, end - x, 1, c.text, 0.2, ' class="rule"');
};

// The site's line arrow, pointing out
const arrow = (x, y, size, color) =>
  `<path transform="translate(${x} ${y}) scale(${size / 24}) rotate(-45 12 12)" d="M4 12h16M13 5l7 7-7 7" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;

// Tux in ASCII. He looks at the fish, turns to whoever is reading, stays a while and turns back
const TURN = [-0.62, -0.5, -0.36, -0.2, -0.04, 0.1, 0.2];
const LOOP = 9;
const CW = 3, CH = 5;
const TONES = 6;

// The shades of a material, as tones() in mascot.js
const shade = (hex, tone) => {
  const t = Math.round(tone * (TONES - 1)) / (TONES - 1);
  const n = parseInt(hex.slice(1), 16);
  const rgb = [n >> 16, (n >> 8) & 255, n & 255];
  return `#${rgb.map((v) => Math.round(t < 0.6 ? v * (0.5 + (t / 0.6) * 0.5) : v + (255 - v) * ((t - 0.6) / 0.4) * 0.38).toString(16).padStart(2, "0")).join("")}`;
};

// Drawn with his feet on y = 0 and his middle on x = 0, and what the ice gives back under them
function tux(theme) {
  const model = dress(loadModel(new URL("assets/tux.bin", root)), seasonSkin(now));
  const COLS = 126, ROWS = 72;
  const frames = TURN.map((yaw) => raster(model, yaw, theme === "dark", COLS, ROWS, (COLS * CW) / (ROWS * CH)));
  let top = ROWS, bottom = 0, left = COLS, right = 0;
  for (const frame of frames)
    frame.forEach((row, j) =>
      row.forEach((cell, i) => {
        if (!cell) return;
        top = Math.min(top, j);
        bottom = Math.max(bottom, j);
        left = Math.min(left, i);
        right = Math.max(right, i);
      }),
    );
  if (!left || !top || right === COLS - 1 || bottom === ROWS - 1) console.warn("Tux touches the grid edge and may be clipped");

  const fills = new Map();
  const cls = (cell) => {
    const color = shade(THEMES[theme].tux[cell[1]], cell[2]);
    if (!fills.has(color)) fills.set(color, `t${fills.size.toString(36)}`);
    return fills.get(color);
  };
  // Runs of one color, each fitted to the grid so any monospace font lines up
  const line = (row, y, opacity) => {
    let out = "", last = null, end = -1, chars = "";
    const flush = () => chars && (out += `<text class="${last}" x="${(end - chars.length - COLS / 2) * CW}" y="${y}" textLength="${chars.length * CW}" lengthAdjust="spacingAndGlyphs">${esc(chars)}</text>`);
    row.forEach((cell, i) => {
      if (!cell) return;
      const name = cls(cell);
      if (name !== last || end !== i) {
        flush();
        chars = "";
        last = name;
      }
      chars += cell[0];
      end = i + 1;
    });
    flush();
    return opacity ? `<g opacity="${opacity}">${out}</g>` : out;
  };

  // Seconds at which each frame is on: held at both ends, quick in between
  const STEP = 0.09, HOLD = 3.4;
  const last = TURN.length - 1;
  const start = [0];
  const order = [0];
  for (let f = 1; f <= last; f++) (order.push(f), start.push(HOLD + (f - 1) * STEP));
  for (let f = last - 1; f > 0; f--) (order.push(f), start.push(LOOP - f * STEP));
  let css = "";
  const groups = frames.map((frame, f) => {
    let stops = "";
    order.forEach((v, slot) => (stops += `${((start[slot] / LOOP) * 100).toFixed(2)}%{opacity:${v === f ? 1 : 0}}`));
    css += `@keyframes f${f}{${stops}to{opacity:${f ? 0 : 1}}}.f${f}{opacity:${f === last ? 1 : 0};animation:f${f} ${LOOP}s step-end infinite}`;
    let rows = "";
    for (let j = top; j <= bottom; j++) rows += line(frame[j], (j - bottom) * CH);
    // The ice gives his feet back, every other row, less and less as it goes down
    for (let k = 1; k < 8; k += 2) rows += line(frame[bottom - k + 1], k * CH + 4, (0.36 * (1 - k / 9)).toFixed(2));
    return `<g class="f${f}">${rows}</g>`;
  });
  for (const [color, name] of fills) css += `.${name}{fill:${color}}`;
  return {
    css: css + `.tux{font:700 ${CH}px ui-monospace,"DejaVu Sans Mono",Menlo,Consolas,monospace}`,
    body: `<g class="tux">${groups.join("")}</g>`,
    height: (bottom - top + 1) * CH,
    left: (left - COLS / 2) * CW,
    right: (right + 1 - COLS / 2) * CW,
  };
}

// The fish of the south pole of the site. It leaps while Tux looks at it
const FISH = [",   _.-=-._", "|\\.'     o '.", "|/'._ (( _.-'", "'    '~~'"];
function fish(c, x) {
  const row = (str, y) => `<text x="${x}" y="${y}" textLength="${+(str.length * 6.9).toFixed(1)}" lengthAdjust="spacingAndGlyphs" xml:space="preserve">${esc(str)}</text>`;
  const art = FISH.map((str, i) => row(str, (i - FISH.length + 1) * 11.5 + 3)).join("");
  return {
    css:
      `.fish{fill:${c.accent};font:600 11.5px ui-monospace,"DejaVu Sans Mono",Menlo,Consolas,monospace}` +
      `.leap{animation:leap ${LOOP}s infinite}@keyframes leap{0%,9%,23%,to{transform:none;animation-timing-function:cubic-bezier(.2,.7,.4,1)}16%{transform:translateY(-26px);animation-timing-function:cubic-bezier(.6,0,.8,.3)}}` +
      `.glass{opacity:.16}`,
    body: `<g class="fish"><g class="leap">${art}</g><g class="glass" transform="translate(0 8) scale(1 -1)">${row(FISH[3], 3)}${row(FISH[2], -8.5)}</g></g>`,
  };
}

// The thought bubble, a pixel-art cloud with a trail of dots towards (vx, vy), seen from its middle. Ported from mascot.js
function bubble(c, str, x, y, vx, vy) {
  const CELL = 2, size = 13.5;
  const even = (v) => Math.ceil(v / CELL) * CELL;
  const lines = str.split("\n");
  const bw = even(Math.max(...lines.map((l) => textWidth(l, size))) * 1.32 + 16);
  const bh = even(lines.length * 17 * 1.5 + 14);
  const rx = bw / CELL / 2, ry = bh / CELL / 2;
  const r = Math.max(3, Math.round(ry * 0.52));
  const A = rx - r, B = ry - r;
  const n = Math.max(8, Math.round((2 * Math.PI * Math.sqrt((A * A + B * B) / 2)) / (r * 1.25)));
  const bumps = Array.from({ length: n }, (_, k) => [A * Math.cos((2 * Math.PI * k) / n), B * Math.sin((2 * Math.PI * k) / n)]);
  const shapes = [(i, j) => Math.hypot(i / (rx - r * 0.8), j / (ry - r * 0.8)) <= 1 || bumps.some(([bx, by]) => Math.hypot(i - bx, j - by) <= r)];
  const len = Math.hypot(vx, vy);
  const rim = 1 / Math.hypot(vx / len / (bw / 2), vy / len / (bh / 2)) - 2;
  for (const [d, rc] of [[10, 4.5], [27, 3.2], [40, 2]]) shapes.push((i, j) => Math.hypot(i - ((vx / len) * (rim + d)) / CELL, j - ((vy / len) * (rim + d)) / CELL) <= rc);
  let d = "";
  const reach = Math.ceil(rx + 30);
  for (const inside of shapes)
    for (let j = -reach; j <= reach; j++)
      for (let i = -reach; i <= reach; i++) {
        const at = (a, b) => inside(a + 0.5, b + 0.5);
        if (at(i, j) && !(at(i - 1, j) && at(i + 1, j) && at(i, j - 1) && at(i, j + 1))) d += `M${i * CELL} ${j * CELL}h${CELL}v${CELL}h-${CELL}z`;
      }
  const words = lines.map((l, i) => text(l, 0, (i - (lines.length - 1) / 2) * 17 + 5, size, c.text, { anchor: "middle" })).join("");
  return `<g transform="translate(${x} ${y})"><path d="${d}" fill="${c.text}" shape-rendering="crispEdges"/>${words}</g>`;
}

const HERO = 300;
function hero(theme) {
  const c = THEMES[theme];
  const ice = HERO - 44;
  const t = tux(theme);
  const middle = -t.right - 52;
  const f = fish(c, middle + t.left - 118);
  if (t.height > ice) console.warn("Tux is taller than the hero and may be clipped");
  // Laid out from the right edge. On a phone the scene shrinks towards that corner and the name goes above it
  const css =
    t.css + f.css +
    `.say{animation:say .5s ${EASE} .5s backwards}@keyframes say{from{opacity:0}}` +
    `@media (max-width:640px){.say,.south,.glass{display:none}.name{transform:translate(0,-64px) scale(.8)}.scene{transform:translate(30px,0) scale(.7)}}`;
  const body =
    `<g class="name">${text("Gabriel Couto", -2, 130, 54, c.text, { weight: 500 })}${text("Architecture and Software Developer", 0, 164, 20, c.text)}</g>` +
    `<svg x="100%" y="${ice}" width="1" height="1" overflow="visible"><g class="scene"><g transform="translate(${middle} 0)">${t.body}</g>${f.body}` +
    `<g class="say">${bubble(c, "make yourself\nat home :)", middle - 150, -t.height + 36, 100, 22)}</g></g></svg>` +
    `<rect class="rule" y="${ice}" width="100%" height="1" fill="${c.text}" opacity=".2"/>` +
    text("cotoo.dev", 0, ice + 26, 15, c.text, dim) + arrow(textWidth("cotoo.dev", 15) + 5, ice + 15, 12, c.accent) +
    `<svg class="south" x="100%" width="1" height="${HERO}" overflow="visible">${text("90° S", 0, ice + 26, 15, c.text, { anchor: "end", ...dim })}</svg>`;
  return fluid(HERO, "Gabriel Couto, Architecture and Software Developer. cotoo.dev", body, css);
}

// The projects that lead the list on the site, in its order and words. The README links and describes each one too
const PROJECTS = [
  {
    slug: "devdeck",
    name: "devdeck",
    url: "https://devdeck.cotoo.dev",
    desc: "Your GitHub becomes a card, with live card battles against other devs",
    proof: "the card is ready at once and a challenge is just a link",
    tags: ["TypeScript", "Next.js", "React", "PostgreSQL", "Redis"],
  },
  {
    slug: "dorsal",
    name: "Dorsal",
    url: "https://dorsal.cotoo.dev",
    desc: "Attack Shark X85 Pro configurator for Linux, with its HID protocol rebuilt from scratch",
    proof: "keys, lighting and screen with no Windows and no driver",
    tags: ["TypeScript", "React", "Three.js", "WebHID", "Electron"],
  },
  {
    slug: "sorteco",
    name: "Sorteco",
    url: "https://sorteco.cotoo.dev",
    desc: "Discord bot that splits the people in a voice channel into teams",
    proof: "no database and no always-on server",
    tags: ["TypeScript", "Node.js", "Discord API", "Vercel"],
  },
  {
    slug: "oedla",
    name: "OEDLA (Unicamp)",
    url: "https://oedla.ifch.unicamp.br",
    desc: "Academic news portal with edge caching on Vercel",
    proof: "R$ 0 a month, about 93% served from cache",
    tags: ["Flask", "React", "MongoDB", "Redis", "Cloudinary"],
  },
  {
    slug: "protech",
    name: "Protech The Future",
    award: "1st place, FIAP GS 2025",
    url: "https://gs2025.cotoo.dev",
    desc: "Real-time flood telemetry and detection (Edge/IoT)",
    proof: "< R$ 300 per unit, against about R$ 15k",
    tags: ["Django", "Fiware", "ESP32", "Leaflet", "Docker"],
  },
  {
    slug: "moskitto",
    name: "Moskitto Radar",
    url: "https://gs2026.cotoo.dev",
    desc: "App and AI model that show the risk of robbery by place and time across Greater São Paulo",
    proof: "239 thousand real robberies, 129 places, 8 subjects in one product",
    tags: ["Python", "scikit-learn", "React Native", "TypeScript"],
  },
];

const BODY = 16, LEADING = 23;
const paragraph = (lines, y, c, options) => lines.map((line, i) => text(line, 0, y + i * LEADING, BODY, c.text, options)).join("");

function project(theme, p, up, height, room) {
  const c = THEMES[theme];
  const desc = wrap(p.desc, BODY, room, 2);
  const proof = wrap(p.proof, BODY, room, 2);
  let body = text(p.name, 0, 22, 19, c.text, { weight: 600 });
  if (p.award) body += text(p.award, textWidth(p.name, 19, 600) + 12, 22, 15, c.accent, { weight: 500 });
  let y = 48;
  body += paragraph(desc, y, c, dim);
  y += desc.length * LEADING + 2;
  body += paragraph(proof, y, c);
  y += proof.length * LEADING - 9;
  const status = up ? "live" : "down";
  const end = room - textWidth(status, 13.5) - 24;
  let x = 0;
  for (const tag of p.tags) {
    const w = Math.round(textWidth(tag, 13.5) + 14);
    if (x + w > end) break;
    body += rect(x, y, w, 22, c.text, 0.09, ' rx="4"') + text(tag, x + 7, y + 15.5, 13.5, c.text);
    x += w + 6;
  }
  // A site that does not answer gets a hollow dot
  body += up ? `<circle cx="${x + 8}" cy="${y + 11}" r="3.5" fill="${c.accent}"/>` : `<circle cx="${x + 8}" cy="${y + 11}" r="3" fill="none" stroke="${c.accent}"/>`;
  body += text(status, x + 17, y + 15.5, 13.5, c.text, { opacity: 0.85 });
  return { bottom: y + 22, image: tile(height, `${p.name}${p.award ? ` (${p.award})` : ""}: ${p.desc}. ${p.proof}. ${up ? "Live" : "Down"}`, body) };
}

const STACK = [
  ["Systems & Low Latency", "Java, QuickFIX/J, Linux Internals, HID/WebHID, Reverse Engineering, Concurrency"],
  ["Networking & Infrastructure", "Sockets (TCP/UDP), FIX Protocol, MQTT, Docker, Kubernetes, AWS, Cloudflare"],
  ["Back-end & Data", "Redis (In-Memory), PostgreSQL, Python, scikit-learn, Node.js, TypeScript, GraphQL, Prisma"],
  ["Automation", "GitHub Actions, Shell Scripting"],
  ["Front-end & Interfaces", "React, Tailwind CSS, Expo, Plain Canvas"],
];
// The stack and the posts sit side by side
const COLUMN = 424;

function stack(theme) {
  const c = THEMES[theme];
  let body = eyebrow(c, "Tech stack", INNER);
  let y = 66;
  for (const [name, list] of STACK) {
    const lines = wrap(list, BODY, INNER, 3);
    body += text(name, 0, y, 17, c.text, { weight: 600 }) + paragraph(lines, y + 24, c, dim);
    y += 24 + lines.length * LEADING + 16;
  }
  return tile(COLUMN, `Tech stack. ${STACK.map(([name, list]) => `${name}: ${list}`).join(". ")}`, body);
}

function blog(theme, posts) {
  const c = THEMES[theme];
  let body = eyebrow(c, "Blog (in Portuguese)", TILE);
  if (!posts.length) body += text("feed unavailable right now", 0, 66, BODY, c.text, dim);
  let y = 66;
  for (const p of posts) {
    const date = p.date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: TZ });
    const title = wrap(known(p.title), 17, TILE - 24, 2);
    const lines = wrap(known(p.desc), BODY, TILE, 2);
    title.forEach((line, i) => (body += text(line, 0, y + i * 22, 17, c.text, { weight: 600 })));
    y += (title.length - 1) * 22;
    body += paragraph(lines, y + 24, c, dim);
    body += text(date, 0, y + 24 + lines.length * LEADING, 14, c.accent);
    y += 24 + lines.length * LEADING + 34;
  }
  return tile(COLUMN, `Latest posts, in Portuguese: ${posts.map((p) => p.title).join("; ")}`, body);
}

async function latestPosts() {
  try {
    const res = await fetch("https://cotoo.dev/blog/rss.xml", { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    const decode = (_, e) => (e[0] === "#" ? String.fromCodePoint(Number(e[1] === "x" ? `0${e.slice(1)}` : e.slice(1))) : entities[e]);
    const tag = (item, name) =>
      (item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] ?? "")
        .replace(/<!\[CDATA\[|\]\]>/g, "")
        .replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g, decode);
    return (await res.text())
      .split("<item>")
      .slice(1)
      .map((item) => ({ title: tag(item, "title"), desc: tag(item, "description"), date: new Date(tag(item, "pubDate")) }))
      .filter((post) => post.title && !Number.isNaN(post.date.getTime()))
      .slice(0, 3);
  } catch (error) {
    console.warn(`Blog feed unavailable: ${error.message}`);
    return [];
  }
}

const TZ = "America/Sao_Paulo";

async function github(path, init = {}, token = process.env.GITHUB_TOKEN) {
  const res = await fetch(`https://api.github.com/${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GitHub API error (${res.status}): ${JSON.stringify(json.errors ?? json.message)}`);
  return json;
}

// Markup and notebooks are measured in bytes too, and would bury the languages actually programmed in
const NOT_LANGUAGES = new Set(["HTML", "CSS", "SCSS", "Jupyter Notebook"]);

// Each repo splits my commits of the last 12 months by its own language mix. PROFILE_TOKEN, a read-only token
// of mine, also reaches private repos, so only the totals may leave this function, never a repository name
async function topLanguages(userId) {
  const since = new Date(now - 365 * 86400000).toISOString();
  const scores = {};
  for (let after = null; ; ) {
    const query = `query { user(login: "${USER}") { repositories(first: 40, after: ${JSON.stringify(after)}, ownerAffiliations: OWNER, isFork: false) {
      pageInfo { hasNextPage endCursor }
      nodes { languages(first: 20) { edges { size node { name } } }
        defaultBranchRef { target { ... on Commit { history(author: {id: "${userId}"}, since: "${since}") { totalCount } } } } } } } }`;
    const request = { method: "POST", body: JSON.stringify({ query }) };
    const { repositories } = (await github("graphql", request, process.env.PROFILE_TOKEN || process.env.GITHUB_TOKEN)).data.user;
    for (const repo of repositories.nodes) {
      const commits = repo.defaultBranchRef?.target.history.totalCount;
      if (!commits) continue;
      const edges = repo.languages.edges.filter((e) => !NOT_LANGUAGES.has(e.node.name));
      const size = edges.reduce((sum, e) => sum + e.size, 0);
      for (const e of edges) scores[e.node.name] = (scores[e.node.name] ?? 0) + commits * (e.size / size);
    }
    if (!repositories.pageInfo.hasNextPage) break;
    after = repositories.pageInfo.endCursor;
  }
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  return Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, score]) => [name, score / total]);
}

// Public repositories I own (forks left out) and the stars they have received
async function repoTotals() {
  let repos = 0, stars = 0;
  for (let after = null; ; ) {
    const query = `query { user(login: "${USER}") { repositories(first: 100, after: ${JSON.stringify(after)}, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
      pageInfo { hasNextPage endCursor } nodes { stargazerCount } } } }`;
    const { repositories } = (await github("graphql", { method: "POST", body: JSON.stringify({ query }) })).data.user;
    repos += repositories.nodes.length;
    stars += repositories.nodes.reduce((sum, n) => sum + n.stargazerCount, 0);
    if (!repositories.pageInfo.hasNextPage) break;
    after = repositories.pageInfo.endCursor;
  }
  return { repos, stars };
}

// Everything the activity panel shows. The calendar matches the one on the profile page, which a fine-grained
// token does not get. The last commit comes from public repositories only
async function activityData() {
  const query = `query { user(login: "${USER}") { id
    contributionsCollection {
      totalCommitContributions totalPullRequestContributions totalIssueContributions totalPullRequestReviewContributions
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } } } }`;
  const { user } = (await github("graphql", { method: "POST", body: JSON.stringify({ query }) })).data;
  const search = await github(`search/commits?q=author:${USER}+is:public&sort=author-date&order=desc&per_page=1`);

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
  const collection = user.contributionsCollection;
  const weeks = collection.contributionCalendar.weeks.map((w) => w.contributionDays.filter((d) => d.date <= today)).filter((w) => w.length);
  const days = weeks.flat();
  let longest = 0, run = 0;
  for (const d of days) {
    run = d.contributionCount ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  // A day that is still empty does not break the streak yet
  let current = 0;
  let i = days.length - 1;
  if (i >= 0 && !days[i].contributionCount) i--;
  while (i >= 0 && days[i--].contributionCount) current++;

  const item = search.items[0];
  const commit = item && {
    repo: item.repository.name,
    message: item.commit.message.split("\n")[0].replace(/[\u0000-\u001f]/g, " "),
    date: new Date(item.commit.author.date),
  };
  return {
    today: days.at(-1)?.contributionCount ?? 0,
    current,
    longest,
    total: collection.contributionCalendar.totalContributions,
    commits: collection.totalCommitContributions,
    pulls: collection.totalPullRequestContributions,
    issues: collection.totalIssueContributions,
    reviews: collection.totalPullRequestReviewContributions,
    weekly: weeks.slice(-WEEKS).map((w) => w.reduce((sum, d) => sum + d.contributionCount, 0)),
    ...(await repoTotals()),
    languages: await topLanguages(user.id),
    commit,
  };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function ago(date) {
  const minutes = Math.max(1, Math.round((Date.now() - date) / 60000));
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  if (minutes < 1440) return `${plural(Math.floor(minutes / 60), "hour")} ago`;
  return `${plural(Math.floor(minutes / 1440), "day")} ago`;
}

// The year in numbers and the last public commit
const PANEL = 336;
function numbers(theme, data) {
  const c = THEMES[theme];
  const total = data.total.toLocaleString("en-US");
  let body = text(total, -1, 40, 46, c.text, { weight: 500 }) + text("contributions in the last 12 months", 0, 66, BODY, c.text, dim);
  const rows = [
    [["today", data.today], ["commits", data.commits]],
    [["day streak", data.current], ["pull requests", data.pulls]],
    [["best streak", data.longest], ["reviews", data.reviews]],
    [["stars", data.stars], ["issues", data.issues]],
    [["public repos", data.repos]],
  ];
  const half = (INNER - 32) / 2;
  rows.forEach((row, j) =>
    row.forEach(([label, value], i) => {
      const x = i * (half + 32), y = 104 + j * 27;
      body += text(label, x, y, BODY, c.text, dim) + text(value.toLocaleString("en-US"), x + half, y, BODY, c.text, { weight: 600, anchor: "end" });
    }),
  );
  const commit = data.commit;
  if (commit) {
    const when = ago(commit.date);
    body += rect(0, 236, INNER, 1, c.text, 0.2, ' class="rule"') + text("Last public commit", 0, 264, 14, c.text, dim) + text(when, INNER, 264, 14, c.text, { anchor: "end", ...dim });
    body += text(fit(commit.repo, 17, INNER, 600), 0, 288, 17, c.text, { weight: 600 }) + text(fit(known(commit.message), BODY, INNER), 0, 311, BODY, c.text, dim);
  }
  const label =
    `${total} contributions in the last 12 months. ` +
    `${plural(data.today, "contribution")} today, ${data.current} day streak, best ${data.longest} days. ` +
    `${plural(data.commits, "commit")}, ${plural(data.pulls, "pull request")}, ${plural(data.reviews, "review")}, ${plural(data.issues, "issue")}. ` +
    `${plural(data.stars, "star")} received, ${plural(data.repos, "public repo")}.` +
    (commit ? ` Last public commit in ${commit.repo}, ${ago(commit.date)}: ${commit.message}` : "");
  return tile(PANEL, label, body);
}

// One column per week, in the squares of the site's heatmap, and the languages as the bands of its timeline
function rhythm(theme, data) {
  const c = THEMES[theme];
  const SQUARE = 14, PITCH = 17.3, LEVELS = 7;
  const max = Math.max(1, ...data.weekly);
  let body = "";
  data.weekly.forEach((count, week) => {
    const filled = count ? Math.max(1, Math.round((count / max) * LEVELS)) : 0;
    for (let i = 0; i < LEVELS; i++) {
      const on = i < filled;
      const opacity = on ? 0.4 + 0.6 * (filled / LEVELS) : 0.12;
      body += rect(+(week * PITCH).toFixed(1), 2 + (LEVELS - 1 - i) * 17, SQUARE, SQUARE, on ? c.accent : c.text, +opacity.toFixed(2), ` rx="3" class="cell" style="animation-delay:${week * 22 + i * 18}ms"`);
    }
  });
  body += text(`last ${WEEKS} weeks`, 0, 140, 14, c.text, dim) + text(`best week: ${max}`, TILE, 140, 14, c.text, { anchor: "end", ...dim });
  data.languages.forEach(([name, share], row) => {
    const y = 178 + row * 32;
    body +=
      text(name, 0, y, BODY, c.text, { weight: 500 }) + text(`${Math.round(share * 100)}%`, TILE, y, BODY, c.text, { anchor: "end", ...dim }) +
      rect(0, y + 8, TILE, 3, c.text, 0.16, ' rx="1.5"') + rect(0, y + 8, Math.max(3, Math.round(share * TILE)), 3, c.accent, 1, ` rx="1.5" class="rule" style="animation-delay:${row * 80}ms"`);
  });
  const label = `Contributions per week, last ${WEEKS} weeks: ${data.weekly.join(", ")}. Languages: ${data.languages.map(([name, share]) => `${name} ${Math.round(share * 100)}%`).join(", ")}.`;
  return tile(PANEL, label, body);
}

const [data, posts, online] = await Promise.all([
  activityData(),
  latestPosts(),
  Promise.all(PROJECTS.map((p) => fetch(p.url, { signal: AbortSignal.timeout(10000) }).then((res) => res.ok, () => false))),
]);
const out = new URL("dist/", root);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const theme of Object.keys(THEMES)) {
  const c = THEMES[theme];
  const save = (name, content) => writeFileSync(new URL(`${name}-${theme}.svg`, out), content);
  save("hero", hero(theme));
  save("projects", fluid(EYEBROW, "Projects", eyebrow(c, "Projects")));
  save("activity", fluid(EYEBROW, "GitHub activity", eyebrow(c, "GitHub activity")));
  save("stack", stack(theme));
  save("blog", blog(theme, posts));
  save("numbers", numbers(theme, data));
  save("rhythm", rhythm(theme, data));
  // Both projects of a row take the height of the taller one, so the rows line up
  for (let i = 0; i < PROJECTS.length; i += 2) {
    const row = (height) => [0, 1].map((k) => project(theme, PROJECTS[i + k], online[i + k], height, k ? TILE : INNER));
    const height = Math.max(...row(0).map((p) => p.bottom)) + 24;
    row(height).forEach((p, k) => save(`card-${PROJECTS[i + k].slug}`, p.image));
  }
}
console.log(`Done: streak ${data.current}/${data.longest}, today ${data.today}, skin "${seasonSkin(now) || "none"}"`);
