// Builds the profile images in dist/, in the cotoo.dev style, one SVG per theme.
// Usage: GITHUB_TOKEN=... [PROFILE_TOKEN=...] node scripts/generate.mjs [--date YYYY-MM-DD]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dress, loadModel, raster, seasonSkin } from "./tux.mjs";

const USER = "rouri404";
const WIDTH = 830;

// Same colors as style.css and mascot.css on the site
const THEMES = {
  light: { text: "#1c2e1c", white: "#2e6b2a", accent: "#8f5000", red: "#b3261e" },
  dark: { text: "#8fbc8b", white: "#d4ecd0", accent: "#b7d96a", red: "#f0675c" },
};

const root = new URL("..", import.meta.url);
const font = JSON.parse(readFileSync(new URL("assets/glyphs.json", root)));
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const flag = process.argv.indexOf("--date");
const now = flag > 0 ? new Date(`${process.argv[flag + 1]}T12:00:00`) : new Date();

// Text in Tiny5, as paths so it does not depend on the viewer's fonts
function textWidth(str, size) {
  return [...str].reduce((w, c) => w + (font.glyphs[c] ?? font.glyphs[" "])[0], 0) * (size / font.upm);
}

function text(str, x, y, size, fill, { anchor = "start", opacity = 1 } = {}) {
  const scale = size / font.upm;
  if (anchor === "middle") x -= textWidth(str, size) / 2;
  if (anchor === "end") x -= textWidth(str, size);
  let pen = 0;
  const paths = [...str].map((c) => {
    const [advance, d] = font.glyphs[c] ?? font.glyphs[" "];
    const path = d ? `<path transform="translate(${pen} 0)" d="${d}"/>` : "";
    pen += advance;
    return path;
  });
  return `<g transform="translate(${x.toFixed(1)} ${y}) scale(${scale} ${-scale})" fill="${fill}" opacity="${opacity}">${paths.join("")}</g>`;
}

const svg = (height, label, body, width = WIDTH) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}">` +
  `${body}</svg>\n`;

// Tux sways from side to side: a few frames of ASCII, shown one at a time
function tux(theme, top) {
  const isDark = theme === "dark";
  const colors = [THEMES[theme].text, THEMES[theme].white, THEMES[theme].accent, THEMES[theme].red];
  const model = dress(loadModel(new URL("assets/tux.bin", root)), seasonSkin(now));
  const CW = 3.7, CH = 6, COLS = 84, ROWS = 54;
  const yaws = [-0.55, -0.47, -0.35, -0.2, -0.05, 0.07, 0.15];
  const frames = yaws.map((yaw) => raster(model, yaw, isDark, COLS, ROWS, (COLS * CW) / (ROWS * CH)));

  // Crop to the cells used by any frame
  let i0 = COLS, i1 = 0, j0 = ROWS, j1 = 0;
  for (const frame of frames) {
    frame.forEach((row, j) =>
      row.forEach((cell, i) => {
        if (!cell) return;
        i0 = Math.min(i0, i);
        i1 = Math.max(i1, i);
        j0 = Math.min(j0, j);
        j1 = Math.max(j1, j);
      }),
    );
  }
  if (i0 === 0 || j0 === 0 || i1 === COLS - 1 || j1 === ROWS - 1) console.warn("Tux touches the grid edge and may be clipped");
  const x = WIDTH - (i1 - i0 + 1) * CW - 8;

  // There and back: each frame is on screen for its slots of the loop
  const order = [...yaws.keys(), ...[...yaws.keys()].slice(1, -1).reverse()];
  const step = 100 / order.length;
  let css = "";
  const groups = frames.map((frame, f) => {
    const on = order.map((v, slot) => (v === f ? slot : -1)).filter((s) => s >= 0);
    const stops = order.map((_, slot) => `${(slot * step).toFixed(3)}%{opacity:${on.includes(slot) ? 1 : 0}}`).join("");
    css += `@keyframes f${f}{${stops}}.f${f}{opacity:${f === 2 ? 1 : 0};animation:f${f} 4.8s step-end infinite}`;
    const rows = frame.slice(j0, j1 + 1).map((row, j) => {
      // Runs of one material share a <text>, placed on the grid so any monospace font lines up
      const runs = [];
      row.slice(i0, i1 + 1).forEach((cell, i) => {
        if (!cell) return;
        const last = runs[runs.length - 1];
        if (last && last.material === cell[1] && last.end === i) {
          last.chars += cell[0];
          last.end++;
        } else runs.push({ material: cell[1], start: i, end: i + 1, chars: cell[0] });
      });
      return runs
        .map((r) => `<text x="${x + r.start * CW}" y="${top + (j + 1) * CH}" textLength="${r.chars.length * CW}" lengthAdjust="spacingAndGlyphs" fill="${colors[r.material]}">${r.chars}</text>`)
        .join("");
    });
    return `<g class="f${f}">${rows.join("")}</g>`;
  });
  css += "@media (prefers-reduced-motion:reduce){g{animation:none!important}}";
  return {
    height: (j1 - j0 + 1) * CH,
    body: `<style>${css}</style><g font-family="ui-monospace,'DejaVu Sans Mono',Menlo,Consolas,monospace" font-size="${CH}" font-weight="${isDark ? 400 : 700}" xml:space="preserve">${groups.join("")}</g>`,
  };
}

function hero(theme) {
  const c = THEMES[theme];
  const art = tux(theme, 8);
  const height = art.height + 16;
  const mid = height / 2;
  const body =
    text("Gabriel Couto", 0, mid - 8, 64, c.text) +
    text("cotoo.dev", 0, mid + 30, 30, c.text, { opacity: 0.72 }) +
    text("back-end and infrastructure, now close to trading systems", 0, mid + 66, 20, c.text) +
    art.body;
  return svg(height, "Gabriel Couto, cotoo.dev. Back-end and infrastructure, now close to trading systems", body);
}

// Section titles, written like code comments. No background: they sit on GitHub's own page
function eyebrow(theme, title) {
  const c = THEMES[theme];
  const label = `// ${title}`;
  const end = textWidth(label, 28) + 14;
  return svg(40, label, text(label, 0, 30, 28, c.text) + `<rect x="${end}" y="20" width="${WIDTH - end}" height="2" fill="${c.text}" opacity="0.25"/>`);
}

const rect = (x, y, w, h, fill, opacity = 1, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" opacity="${opacity}"${extra}/>`;
const dim = { opacity: 0.72 };
const BLINK = ".blink{animation:blink 1s step-end infinite}@keyframes blink{50%{opacity:0}}";
const WAVE = ".wave{animation:wave 2.6s ease-in-out infinite}@keyframes wave{0%,30%,100%{opacity:1}15%{opacity:.3}}";
const STILL = "@media (prefers-reduced-motion:reduce){*{animation:none!important}.cursor{display:none}}";

// Trims to the room available, measured in the pixel font
const fit = (str, size, room) => {
  if (textWidth(str, size) <= room) return str;
  while (str && textWidth(`${str}...`, size) > room) str = str.slice(0, -1);
  return `${str.trimEnd()}...`;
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

// The README links and describes each card too: keep both in step with this list
const PROJECTS = [
  {
    slug: "protech",
    name: "Protech The Future",
    url: "https://gs2025.cotoo.dev",
    desc: "Real-time flood detection with Edge/IoT telemetry",
    tags: ["Django", "Fiware", "ESP32", "Leaflet", "Docker"],
    award: "1st place FIAP GS 2025",
    // A water sensor and the river rising around it
    art: [["    |o|      ", "    | |      ", "~^~^~^~^~^~^ ", " ~  ~  ~  ~  "], ["    |o|      ", "~^~^~^~^~^~^ ", "^~^~^~^~^~^~ ", "  ~  ~  ~  ~ "], ["^~^~^~^~^~^~ ", "~^~^~^~^~^~^ ", " ~  ~  ~  ~  ", "  ~  ~  ~  ~ "]],
  },
  {
    slug: "devdeck",
    name: "devdeck",
    url: "https://devdeck.cotoo.dev",
    desc: "Card game: your GitHub becomes a card, with live battles against other devs",
    tags: ["TypeScript", "Next.js", "PostgreSQL", "Redis"],
    art: [[" .---.      ", " |{ }|.---. ", " |   || ? | ", " '---'|   | ", "      '---' "], [" .---.      ", " | ? |.---. ", " |   ||{ }| ", " '---'|   | ", "      '---' "]],
  },
  {
    slug: "dorsal",
    name: "Dorsal",
    url: "https://dorsal.cotoo.dev",
    desc: "Attack Shark X85 Pro keyboard configurator for Linux",
    tags: ["TypeScript", "React", "WebHID", "Electron"],
    art: [["[#][ ][ ][ ]", " [ ][ ][ ][ ]", "  [ ][ ][ ]", "   [______]"], ["[ ][#][ ][ ]", " [ ][#][ ][ ]", "  [ ][ ][ ]", "   [______]"], ["[ ][ ][#][ ]", " [ ][ ][#][ ]", "  [ ][#][ ]", "   [______]"], ["[ ][ ][ ][#]", " [ ][ ][ ][#]", "  [ ][ ][#]", "   [######]"]],
  },
  {
    slug: "moskitto",
    name: "Moskitto Radar",
    url: "https://gs2026.cotoo.dev",
    desc: "Robbery risk by place and time in Greater São Paulo",
    tags: ["Python", "scikit-learn", "React Native"],
    art: [["  .-----.  ", " /   |   \\ ", "|    o    |", " \\       / ", "  '-----'  "], ["  .-----.  ", " /     / \\ ", "|    o    |", " \\     x / ", "  '-----'  "], ["  .-----.  ", " /       \\ ", "|    o----|", " \\     X / ", "  '-----'  "], ["  .-----.  ", " /       \\ ", "|    o    |", " \\   \\ x / ", "  '-----'  "]],
  },
  {
    slug: "oedla",
    name: "OEDLA",
    url: "https://oedla.ifch.unicamp.br",
    desc: "News portal for an academic observatory at Unicamp",
    tags: ["Flask", "React", "MongoDB", "Redis"],
    art: [[" _________ ", "| OEDLA   |", "| ===  -- |", "|         |", "|_________|"], [" _________ ", "| OEDLA   |", "| ===  -- |", "| --  === |", "|_________|"], [" _________ ", "| OEDLA   |", "| --  === |", "| ===  -- |", "|_________|"]],
  },
];

// Frames of ASCII shown one at a time, like Tux
function ascii(frames, fill, x, y) {
  const step = 100 / frames.length;
  let css = "";
  const groups = frames.map((rows, f) => {
    const stops = frames.map((_, slot) => `${(slot * step).toFixed(2)}%{opacity:${slot === f ? 1 : 0}}`).join("");
    css += `@keyframes a${f}{${stops}}.a${f}{opacity:${f ? 0 : 1};animation:a${f} ${frames.length * 0.6}s step-end infinite}`;
    const lines = rows.map((row, j) => `<text x="${x}" y="${y + j * 11}" textLength="${row.length * 6.4}" lengthAdjust="spacingAndGlyphs" xml:space="preserve">${esc(row)}</text>`);
    return `<g class="a${f}">${lines.join("")}</g>`;
  });
  return { css, body: `<g font-family="ui-monospace,'DejaVu Sans Mono',Menlo,Consolas,monospace" font-size="10" font-weight="700" fill="${fill}">${groups.join("")}</g>` };
}

const frame = (theme, width, height, x = 0) => rect(x + 1, 1, width - 2, height - 2, "none", 0.35, ` stroke="${THEMES[theme].text}" stroke-width="2"`);

// The awarded project takes a whole row, the others half of one. Each half keeps its side of the gutter inside
// the image, so the README can place them edge to edge and they still line up with the full-width one
const GUTTER = 10;
function projectCard(theme, p, online, side) {
  const c = THEMES[theme];
  const wide = Boolean(p.award);
  const width = wide ? WIDTH : WIDTH / 2;
  const height = wide ? 112 : 150;
  const inner = wide ? width : width - GUTTER / 2;
  const left = !wide && side === "right" ? GUTTER / 2 : 0;
  const color = online ? c.text : c.red;
  const name = fit(p.name, 24, inner - 190);
  let x = left + 14 + textWidth(name, 24) + 12;
  let body = frame(theme, inner, height, left) + text(name, left + 14, 30, 24, c.white) + rect(x, 19, 8, 8, color);
  x += 18;
  // Said in words too, so it does not depend on telling red from green
  if (!online) {
    body += text("offline", x, 28, 14, color);
    x += textWidth("offline", 14) + 12;
  }
  if (wide) body += rect(x + 4, 12, textWidth(p.award, 16) + 16, 22, c.accent, 0.18) + text(p.award, x + 12, 29, 16, c.accent);
  wrap(p.desc, 16, inner - (wide ? 150 : 128), 3).forEach((line, i) => (body += text(line, left + 14, 56 + i * 18, 16, c.text)));
  let pen = left + 14;
  for (const tag of p.tags) {
    const w = textWidth(tag, 13) + 12;
    body += rect(pen, height - 28, w, 18, c.text, 0.13) + text(tag, pen + 6, height - 15, 13, c.text);
    pen += w + 6;
  }
  const art = ascii(p.art, c.accent, left + inner - 98, wide ? 40 : 34);
  return svg(height, `${p.name}: ${p.desc}. ${online ? "Online" : "Offline"}`, `<style>${art.css}${STILL}</style>${body}${art.body}`, width);
}

// Latest posts, listed like a terminal
function blog(theme, posts) {
  const c = THEMES[theme];
  const height = 46 + Math.max(1, posts.length) * 28;
  const command = "$ ls ~/blog";
  let body = frame(theme, WIDTH, height) + text(command, 16, 28, 20, c.accent) + rect(16 + textWidth(command, 20) + 8, 14, 9, 16, c.text, 1, ' class="blink"');
  if (!posts.length) body += text("feed unavailable right now", 16, 58, 18, c.text, dim);
  posts.forEach((p, i) => {
    const y = 58 + i * 28;
    body += text(p.date.toISOString().slice(0, 10), 16, y, 18, c.accent) + text(fit(p.title, 18, 660), 140, y, 18, c.text);
  });
  return svg(height, `Latest posts: ${posts.map((p) => p.title).join("; ")}`, `<style>${BLINK}${STILL}</style>${body}`);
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
      .map((item) => ({ title: tag(item, "title"), date: new Date(tag(item, "pubDate")) }))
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
    weekly: weeks.slice(-12).map((w) => w.reduce((sum, d) => sum + d.contributionCount, 0)),
    ...(await repoTotals()),
    languages: await topLanguages(user.id),
    commit,
  };
}

const ROWS = 128;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function ago(date) {
  const minutes = Math.max(1, Math.round((Date.now() - date) / 60000));
  if (minutes < 60) return `${plural(minutes, "minute")} ago`;
  if (minutes < 1440) return `${plural(Math.floor(minutes / 60), "hour")} ago`;
  return `${plural(Math.floor(minutes / 1440), "day")} ago`;
}

// Activity in the look of the site's menu: big pixel numbers, square bullets and bars made of blocks
function panel(theme, data) {
  const c = THEMES[theme];
  const line = (y) => rect(0, y, WIDTH, 2, c.text, 0.25);
  const block = (x, y, w, h, filled, delay) => rect(x, y, w, h, c.text, filled ? 1 : 0.1, filled ? ` class="wave" style="animation-delay:${delay}ms"` : "");

  let body = text("last 12 months", 0, 14, 16, c.text, dim);
  const stats = [[data.total, "contributions"], [data.today, "today"], [data.current, "day streak"], [data.longest, "best streak"]];
  const breakdown = [[data.commits, "commits"], [data.pulls, "pull requests"], [data.issues, "issues"], [data.reviews, "reviews"]];
  const row = (items, y) => items.map(([value, label], i) => text(String(value), i * 220, y, 44, c.text) + text(label, i * 220, y + 20, 16, c.text, dim)).join("");
  const repos = [[data.stars, "stars"], [data.repos, "public repos"]];
  body += row(stats, 62) + row(breakdown, 126) + row(repos, 190);

  // Everything below the two stat rows moves down together
  body += `<g transform="translate(0,${ROWS})">`;
  body += line(96) + text("per week, this one on the right", 0, 118, 16, c.text, dim) + text("languages", 450, 118, 16, c.text, dim);
  const max = Math.max(1, ...data.weekly);
  data.weekly.forEach((count, week) => {
    const filled = count ? Math.max(1, Math.round((count / max) * 10)) : 0;
    const x = week * 32;
    for (let i = 0; i < 10; i++) body += block(x, 262 - i * 13, 26, 11, i < filled, i * 80 + week * 60);
    body += text(String(count), x + 13, 292, 13, c.text, { anchor: "middle", ...dim });
  });
  data.languages.forEach(([name, share], row) => {
    const y = 134 + row * 27;
    const filled = Math.max(1, Math.round(share * 10));
    body +=
      text(fit(name, 17, 110), 450, y + 11, 17, c.text) +
      Array.from({ length: 10 }, (_, i) => block(578 + i * 19, y, 14, 12, i < filled, i * 90 + row * 250)).join("") +
      text(`${Math.round(share * 100)}%`, WIDTH, y + 11, 16, c.text, { anchor: "end", ...dim });
  });

  let keyframes = "";
  const LOOP = 16;
  const commit = data.commit;
  if (commit) {
    const when = ago(commit.date);
    const repo = fit(commit.repo, 18, 150);
    const x = 20 + textWidth(repo, 18) + 12;
    const message = fit(commit.message, 18, WIDTH - x - textWidth(when, 16) - 34);
    const typed = textWidth(message, 18);
    body +=
      line(306) +
      rect(0, 324, 8, 8, c.text, 1, ' class="blink"') +
      text(repo, 20, 333, 18, c.text) +
      // The message is typed out once per loop, with a cursor ahead of it
      `<clipPath id="typed"><rect class="type" x="${x}" y="314" width="${typed}" height="28"/></clipPath>` +
      `<g clip-path="url(#typed)">${text(message, x, 333, 18, c.text, dim)}</g>` +
      `<g class="cursor"><rect class="blink" x="${x + 2}" y="320" width="8" height="15" fill="${c.text}"/></g>` +
      text(when, WIDTH, 333, 16, c.text, { anchor: "end", ...dim });
    keyframes += `@keyframes cursor{0%{transform:translateX(0)}25%,100%{transform:translateX(${typed}px)}}`;
  }

  body += "</g>";

  const style =
    "<style>" +
    keyframes +
    WAVE +
    BLINK +
    `.type{transform-box:fill-box;transform-origin:left;animation:type ${LOOP}s infinite;animation-timing-function:steps(40)}@keyframes type{0%{transform:scaleX(0)}25%,100%{transform:scaleX(1)}}` +
    `.cursor{animation:cursor ${LOOP}s infinite;animation-timing-function:steps(40)}` +
    // Starts with the message already typed, for anything that only captures the first frame
    `.type,.cursor{animation-delay:-${LOOP / 2}s}.cursor .blink{animation-delay:0s}` +
    STILL +
    "</style>";
  const label =
    `${data.total} contributions in the last 12 months. ` +
    `${plural(data.today, "contribution")} today, ${data.current} day streak, best ${data.longest} days. ` +
    `${plural(data.stars, "star")} received, ${plural(data.repos, "public repo")}. ` +
    `${plural(data.commits, "commit")}, ${plural(data.pulls, "pull request")}, ${plural(data.issues, "issue")}, ${plural(data.reviews, "review")}. ` +
    `Languages: ${data.languages.map(([name, share]) => `${name} ${Math.round(share * 100)}%`).join(", ")}.` +
    (commit ? ` Last public commit in ${commit.repo}, ${ago(commit.date)}: ${commit.message}` : "");
  return svg(342 + ROWS, label, style + body);
}

const data = await activityData();
const posts = await latestPosts();
const online = await Promise.all(PROJECTS.map((p) => fetch(p.url, { signal: AbortSignal.timeout(10000) }).then((res) => res.ok, () => false)));
const out = new URL("dist/", root);
mkdirSync(out, { recursive: true });
const sections = { projects: "projects", stack: "tech stack", activity: "github activity", posts: "latest posts" };
for (const theme of Object.keys(THEMES)) {
  writeFileSync(new URL(`hero-${theme}.svg`, out), hero(theme));
  writeFileSync(new URL(`panel-${theme}.svg`, out), panel(theme, data));
  writeFileSync(new URL(`blog-${theme}.svg`, out), blog(theme, posts));
  PROJECTS.forEach((p, i) => writeFileSync(new URL(`card-${p.slug}-${theme}.svg`, out), projectCard(theme, p, online[i], i % 2 ? "left" : "right")));
  for (const [file, title] of Object.entries(sections)) {
    writeFileSync(new URL(`${file}-${theme}.svg`, out), eyebrow(theme, title));
  }
}
console.log(`Done: streak ${data.current}/${data.longest}, today ${data.today}, skin "${seasonSkin(now) || "none"}"`);
