// 纯函数：把生成的 schedule.js 和手动 schedule.json 合成页面要用的列表。
// 生成器每天会重写 schedule.js，所以去重和补字段都放在渲染时做。

const TBA = /待公布|TBA|TBD/i;

// 页面上的“今天 / 上次检查 / NEW”一律按北京时间，不跟浏览器所在时区走。
export const SITE_TZ = "Asia/Shanghai";

export function zonedParts(input, timeZone = SITE_TZ) {
  const date = input instanceof Date ? input : new Date(input);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const out = { year: "0000", month: "01", day: "01", hour: "00", minute: "00" };
  for (const part of fmt.formatToParts(date)) {
    if (part.type in out) out[part.type] = part.value;
  }
  if (out.hour === "24") out.hour = "00";
  return out;
}

export function formatInZone(input, timeZone = SITE_TZ) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  const parts = zonedParts(date, timeZone);
  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
}

export function dateKeyInZone(input = new Date(), timeZone = SITE_TZ) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  const parts = zonedParts(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const TZ_LABELS = {
  "Asia/Tokyo": "JST",
  "Asia/Seoul": "KST",
  "Asia/Shanghai": "CST",
  "Asia/Taipei": "GMT+8",
  "Asia/Macau": "GMT+8",
  "Asia/Hong_Kong": "HKT",
  "Asia/Bangkok": "ICT",
  "Asia/Singapore": "SGT",
};

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

export function safeUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.href;
  } catch {
    return "";
  }
}

function first(obj, keys) {
  if (!obj) return "";
  for (const key of keys) {
    const value = obj[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}

function clock(value, timeZone) {
  const raw = String(value ?? "").trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match) {
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour > 23 || minute > 59) return "";
    return `${String(hour).padStart(2, "0")}:${match[2]}`;
  }
  // 完整时间戳按演出当地时区取出钟点，避免被浏览器时区改掉。
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return "";
    const parts = zonedParts(date, timeZone || SITE_TZ);
    return `${parts.hour}:${parts.minute}`;
  }
  return "";
}

export function eventFields(event) {
  const tz = first(event, ["tz", "timezone"]);
  return {
    venue: first(event, ["venue", "place", "location"]),
    start: clock(first(event, ["start", "startTime", "time"]), tz),
    open: clock(first(event, ["open", "openTime", "doors"]), tz),
    end: clock(first(event, ["end", "endTime"]), tz),
    tz,
    tzLabel: first(event, ["tzLabel", "timezoneLabel", "tzName"]) || TZ_LABELS[tz] || "",
    source: safeUrl(first(event, ["source", "sourceUrl", "url", "link"])),
    ticket: safeUrl(first(event, ["ticket", "ticketUrl"])),
    ticketLabel: first(event, ["ticketLabel"]),
  };
}

// 详情里的补充链接。和卡片上的 source 相同的地址不再重复。
export function extraSources(event) {
  const primary = safeUrl(first(event, ["source", "sourceUrl", "url", "link"]));
  const raw = event.sources || event.moreSources;
  if (!Array.isArray(raw)) return [];
  const seen = new Set(primary ? [primary] : []);
  const out = [];
  for (const item of raw) {
    const url = safeUrl(typeof item === "string" ? item : item?.url || item?.href || "");
    const label = (typeof item === "object" && item ? String(item.label || "").trim() : "") || "官方来源";
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ url, label });
  }
  return out;
}

// 标题末尾的长括号是说明，不是名字。短标题给卡片，括号里的话留给「详情」。
export function conciseTitle(title) {
  const text = String(title ?? "").trim();
  const match = text.match(/^(.*?)（([^）]{16,})）\s*$/);
  if (!match || !match[1].trim()) return { title: text, aside: "" };
  return { title: match[1].trim(), aside: `（${match[2]}）` };
}

// 一两句的备注直接显示。多句或很长的说明默认收起。
export function isLongDetail(text) {
  const value = String(text ?? "").trim();
  if (!value) return false;
  if (value.length >= 48) return true;
  return (value.match(/。/g) || []).length >= 2;
}

export function metaLine(event) {
  const fields = eventFields(event);
  const parts = [];
  if (fields.start) {
    const range = fields.end ? `${fields.start}–${fields.end}` : fields.start;
    parts.push(fields.tzLabel ? `${range} ${fields.tzLabel}` : range);
  } else if (fields.end) {
    parts.push(fields.tzLabel ? `截止 ${fields.end} ${fields.tzLabel}` : `截止 ${fields.end}`);
  }
  if (fields.open) parts.push(`开场 ${fields.open}`);
  if (fields.venue) parts.push(fields.venue);
  return parts.join(" · ");
}

// note 里如果只是把场馆和时间再写一遍，就不再单独显示。
export function extraNote(event) {
  const note = String(event?.note ?? "").trim();
  const meta = metaLine(event);
  if (!note) return "";
  if (!meta) return note;
  const fields = eventFields(event);
  let rest = note;
  for (const bit of [fields.venue, fields.start, fields.end, fields.open, fields.tzLabel, "开场", "开演", "重播"]) {
    if (bit) rest = rest.split(bit).join("");
  }
  rest = rest.replace(/[\s:：.。,，/／·・\-–—]+/g, "");
  return rest ? note : "";
}

function normTitle(title) {
  return String(title ?? "")
    .toLowerCase()
    .replace(/[〈〉<>「」『』【】[\]"'“”]/g, "")
    .replace(/[·・.\s]/g, "");
}

function isJxCore(title) {
  return /jx/i.test(title || "") && /core/i.test(title || "");
}

export function sameShow(a, b) {
  if (!a || !b || a.date !== b.date) return false;
  if (isJxCore(a.title) && isJxCore(b.title)) return true;
  const left = normTitle(a.title);
  const right = normTitle(b.title);
  if (!left || !right) return false;
  if (left === right) return true;
  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  return shorter.length >= 8 && longer.includes(shorter);
}

function richness(event) {
  const fields = eventFields(event);
  let score = 0;
  if (fields.venue) score += 5;
  if (fields.start) score += 4;
  if (fields.source) score += 2;
  if (fields.tz || fields.tzLabel) score += 1;
  if (/[·・]/.test(event.title || "")) score += 3;
  const note = event.note || "";
  if (note && !TBA.test(note)) score += 2;
  if (TBA.test(note)) score -= 3;
  return score;
}

function mergePair(a, b) {
  const primary = richness(a) >= richness(b) ? a : b;
  const secondary = primary === a ? b : a;
  const merged = { ...secondary };
  for (const [key, value] of Object.entries(primary)) {
    if (value !== undefined && value !== null && String(value).trim() !== "") merged[key] = value;
  }
  const cityTitle = [a.title, b.title]
    .filter((title) => title && /[·・]/.test(title))
    .sort((x, y) => y.length - x.length)[0];
  if (cityTitle) merged.title = cityTitle;
  const notes = [a.note, b.note].filter((note) => note && !TBA.test(note));
  if (notes.length) merged.note = notes.sort((x, y) => y.length - x.length)[0];
  if ([a.type, b.type].includes("rerun") && [a.type, b.type].includes("concert")) merged.type = "rerun";
  return merged;
}

const RERUN_TITLE = /衛星劇場|卫星剧场|CS放送|CS卫星/;

// 卫星剧场播出的是录播/重播，抓取脚本经常把它标成 concert。按标题改回 rerun，
// 这样再生之后就算 schedule.js 又写成演唱会，页面也不会把它当成现场。
export function classifyEvent(event) {
  if (!event || !RERUN_TITLE.test(event.title || "")) return event;
  if (event.type === "rerun") return event;
  if (!event.type || event.type === "concert" || event.type === "broadcast" || event.type === "event") {
    return { ...event, type: "rerun" };
  }
  return event;
}

export function mergeSchedules(generated, manual) {
  const items = (generated || []).map((event) => ({ ...event }));
  for (const event of manual || []) {
    const index = items.findIndex((item) => sameShow(item, event));
    if (index === -1) items.push({ ...event });
    else items[index] = mergePair(items[index], event);
  }
  const deduped = [];
  for (const event of items) {
    const index = deduped.findIndex((item) => sameShow(item, event));
    if (index === -1) deduped.push(event);
    else deduped[index] = mergePair(deduped[index], event);
  }
  deduped.sort((a, b) => a.date.localeCompare(b.date) || String(a.title).localeCompare(String(b.title)));
  return deduped;
}
