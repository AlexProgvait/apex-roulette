/* Рулетка оружия Apex для OBS.
   Список сверен 8 декабря 2026 с русской статьёй EA и вики.
   Новую пушку можно дописать в ROSTER. */

const ROSTER = [
  {
    id: "ar",
    name: "Винтовки",
    full: "Штурмовые винтовки",
    color: "#ff4b3a",
    weapons: [
      { id: "havoc", name: "Винтовка ХАОС" },
      { id: "flatline", name: "VK-47 «Флэтлайн»" },
      { id: "hemlok", name: "ШВ «Хемлок»" },
      { id: "r301", name: "Карабин R-301" },
      { id: "nemesis", name: "ШВ «Возмездие»" }
    ]
  },
  {
    id: "smg",
    name: "ПП",
    full: "Пистолеты-пулемёты",
    color: "#ffb000",
    weapons: [
      { id: "alternator", name: "ПП «Сменщик»" },
      { id: "prowler", name: "ПП «Ищейка»" },
      { id: "r99", name: "ПП R-99" },
      { id: "volt", name: "ПП «Вольт»" },
      { id: "car", name: "ПП C.A.R." }
    ]
  },
  {
    id: "lmg",
    name: "Пулемёты",
    full: "Ручные пулемёты",
    color: "#3ddc97",
    weapons: [
      { id: "devotion", name: "РП «Преданность»" },
      { id: "lstar", name: "ЭП L-STAR" },
      { id: "spitfire", name: "M600 «Спитфайр»" },
      { id: "rampage", name: "РП «Неистовство»" }
    ]
  },
  {
    id: "marksman",
    name: "Марксман",
    full: "Марксман",
    color: "#3aa0ff",
    weapons: [
      { id: "g7", name: "Разведчик G7" },
      { id: "tripletake", name: "«Тройной эффект»" },
      { id: "repeater", name: "Магазинная винтовка 30-30" },
      { id: "bocek", name: "«Боцек» 2.0" }
    ]
  },
  {
    id: "sniper",
    name: "Снайпер",
    full: "Снайперские винтовки",
    color: "#9b7bff",
    weapons: [
      { id: "charge", name: "Энерговинтовка" },
      { id: "longbow", name: "МВ «Длинный лук»" },
      { id: "kraber", name: "Крабер .50" },
      { id: "sentinel", name: "«Страж»" }
    ]
  },
  {
    id: "shotgun",
    name: "Дробовик",
    full: "Дробовики",
    color: "#ff6a2a",
    weapons: [
      { id: "eva", name: "EVA-8 Авто" },
      { id: "mastiff", name: "«Мастифф»" },
      { id: "mozambique", name: "Дробовик «Мозамбик»" },
      { id: "peacekeeper", name: "«Миротворец»" }
    ]
  },
  {
    id: "pistol",
    name: "Пистолет",
    full: "Пистолеты",
    color: "#f2d34a",
    weapons: [
      { id: "re45", name: "RE-45 Авто" },
      { id: "p2020", name: "P2020" },
      { id: "wingman", name: "Ведомый" }
    ]
  }
];

const TIMING = {
  intro: 560,
  classSpin: 4800,
  classHold: 1000,
  legendIn: 360,
  legendSpin: 5200,
  legendHold: 780,
  outro: 480
};

const VIEW_W = 1040;
const CARD_W = 280;
const GAP = 16;
const STEP = CARD_W + GAP;
const CENTER_X = (VIEW_W - CARD_W) / 2;
const STORAGE_KEY = "apex-weapon-roulette-v1";
const LEGACY_KEY = "apex-roulette-v1";
const WS_URL = "wss://eventsub.wss.twitch.tv/ws";

const $ = (id) => document.getElementById(id);

const state = {
  config: defaultConfig(),
  settingsOpen: false,
  busy: false,
  queue: [],
  gen: 0,
  ws: null,
  stop: false,
  ka: 0,
  reconnectTimer: 0,
  retry: 1000,
  broadcasterId: "",
  login: "",
  wedges: [],
  runId: 0,
  waiters: [],
  audio: null
};

const params = new URLSearchParams(location.search);

function defaultConfig() {
  return {
    clientId: "",
    redirectUri: "http://localhost",
    token: "",
    channel: "",
    rewardId: "",
    rewardTitle: "",
    daToken: "",
    minAmount: 50,
    daSocket: 0,
    volume: 40,
    hold: 7,
    excludedClasses: [],
    excludedWeapons: []
  };
}

function pageRedirectUri() {
  if (location.protocol === "file:") return "http://localhost";
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  return url.origin + url.pathname;
}

function isPanel() {
  return params.has("panel") || params.has("setup");
}

function roomId() {
  return (params.get("room") || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
}

function ensureRoom() {
  const current = roomId();
  if (current) return current;
  const fresh = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  params.set("room", fresh);
  const url = new URL(location.href);
  url.searchParams.set("room", fresh);
  try { history.replaceState(null, "", `${url.pathname}${url.search}`); } catch (err) { console.warn(err); }
  return fresh;
}

function topicFor(room) {
  return `apexrl-${room}`;
}

function overlayUrl() {
  const room = roomId();
  const url = new URL(pageRedirectUri());
  if (room) url.searchParams.set("room", room);
  return url.toString();
}

function panelUrl() {
  const url = new URL(overlayUrl());
  url.searchParams.set("panel", "1");
  return url.toString();
}

function listenForRemoteSpins() {
  const room = roomId();
  if (!room || isPanel()) return;
  const source = new EventSource(`https://ntfy.sh/${topicFor(room)}/sse`);
  source.onmessage = (event) => {
    let data;
    try { data = JSON.parse(event.data); } catch { return; }
    if (data.event !== "message" || !data.message) return;
    let payload;
    try { payload = JSON.parse(data.message); } catch { return; }
    if (payload.type === "stop") {
      stopRoulette();
      return;
    }
    if (payload.type !== "spin") return;
    const id = payload.id ? String(payload.id) : "";
    if (id) {
      state.seenDonations = state.seenDonations || new Set();
      if (state.seenDonations.has(id)) return;
      state.seenDonations.add(id);
    }
    enqueue({
      user_name: payload.name || "Тест",
      reward: {
        title: payload.title || "Тест",
        cost: Number(payload.cost) || 0,
        unit: payload.unit || ""
      }
    });
  };
  source.onerror = () => log("Нет связи с кнопкой теста в браузере, повторю сам");
}

async function sendRemoteSpin() {
  const room = ensureRoom();
  fillForm();
  status("Отправляю тест в OBS…", "info");
  try {
    const response = await fetch(`https://ntfy.sh/${topicFor(room)}`, {
      method: "POST",
      body: JSON.stringify({ type: "spin", name: "Тест из браузера" })
    });
    if (!response.ok) throw new Error("Сервис теста не ответил");
    status("Тест отправлен. Рулетка должна появиться в OBS.", "ok");
    log("Тест отправлен в OBS");
  } catch (err) {
    status("Не удалось отправить тест в OBS. Проверь интернет.", "err");
    log(err.message || "Сбой отправки теста");
  }
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      state.config = { ...defaultConfig(), ...JSON.parse(raw) };
    } else {
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        const old = JSON.parse(legacy);
        state.config = {
          ...defaultConfig(),
          clientId: old.clientId || "",
          redirectUri: old.redirectUri || "http://localhost",
          token: old.token || "",
          channel: old.channel || "",
          rewardId: old.rewardId || "",
          rewardTitle: old.rewardTitle || "",
          daToken: old.daToken || "",
          minAmount: old.minAmount ?? 50,
          daSocket: old.daSocket || 0,
          volume: old.volume ?? 40,
          hold: old.hold ?? 7
        };
        saveLocal(state.config);
      }
    }
  } catch (err) {
    console.warn(err);
  }
  const q = new URLSearchParams(location.search);
  const hadSecret = Boolean(q.get("client_id") || q.get("token") || q.get("da"));
  if (q.get("client_id")) state.config.clientId = q.get("client_id").trim();
  if (q.get("token")) state.config.token = extractToken(q.get("token"));
  if (q.get("channel")) state.config.channel = q.get("channel").trim();
  if (q.get("reward")) state.config.rewardTitle = q.get("reward").trim();
  if (q.get("reward_id")) state.config.rewardId = q.get("reward_id").trim();
  if (q.get("da")) state.config.daToken = parseDaToken(q.get("da"));
  if (q.get("min")) state.config.minAmount = Math.max(1, Number(q.get("min")) || 50);
  if (location.protocol !== "file:") {
    const redirect = pageRedirectUri();
    if (!state.config.redirectUri || state.config.redirectUri === "http://localhost") {
      state.config.redirectUri = redirect;
    }
  }
  if (hadSecret) {
    saveLocal(state.config);
    scrubAddressSecrets();
  }
}

function scrubAddressSecrets() {
  const url = new URL(location.href);
  let dirty = false;
  ["da", "token", "client_id"].forEach((key) => {
    if (!url.searchParams.has(key)) return;
    url.searchParams.delete(key);
    dirty = true;
  });
  if (!dirty) return;
  try { history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`); } catch (err) { console.warn(err); }
}

function absorbHashToken() {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  const token = hash.get("access_token");
  if (!token) return false;
  state.config.token = token;
  if (location.protocol !== "file:") state.config.redirectUri = pageRedirectUri();
  saveLocal(state.config);
  try { history.replaceState(null, "", location.pathname + location.search); } catch (err) { console.warn(err); }
  log("Токен Twitch сохранён в этом источнике");
  return true;
}

function saveLocal(config) {
  state.config = config;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

function twitchReady(config = state.config) {
  return Boolean(config.clientId && config.token && (config.rewardId || config.rewardTitle));
}

function configured() {
  return Boolean(state.config.daToken) || twitchReady();
}

function availableRoster() {
  const bannedClass = new Set(state.config.excludedClasses || []);
  const bannedGun = new Set(state.config.excludedWeapons || []);
  return ROSTER
    .filter((cls) => !bannedClass.has(cls.id))
    .map((cls) => ({
      ...cls,
      weapons: cls.weapons.filter((weapon) => !bannedGun.has(weapon.id))
    }))
    .filter((cls) => cls.weapons.length);
}

function cancelledError() {
  const error = new Error("stopped");
  error.name = "SpinCancelled";
  return error;
}

function sleep(ms) {
  return new Promise((resolve, reject) => {
    const runId = state.runId;
    const waiter = {};
    waiter.timer = setTimeout(() => {
      state.waiters = state.waiters.filter((item) => item !== waiter);
      if (state.runId !== runId) reject(cancelledError());
      else resolve();
    }, ms);
    waiter.cancel = () => {
      clearTimeout(waiter.timer);
      reject(cancelledError());
    };
    state.waiters.push(waiter);
  });
}

function stopRoulette() {
  state.runId += 1;
  state.queue = [];
  updateQueueBadge();
  const waiters = state.waiters.splice(0);
  waiters.forEach((waiter) => waiter.cancel());
  state.busy = false;
  const stage = $("stage");
  if (!stage) return;
  stage.classList.remove("show", "out");
  stage.classList.add("hidden");
}

function fit() {
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  $("align").style.transform = `translate(-50%, -50%) scale(${scale})`;
}

function setAccent(color) {
  const panel = $("panel");
  panel.style.setProperty("--accent", color);
  panel.style.setProperty("--accent-soft", hexAlpha(color, 0.34));
  document.documentElement.style.setProperty("--accent", color);
}

function hexAlpha(hex, alpha) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function setPhase(phase, slot) {
  $("panel").dataset.phase = phase;
  const index = phase === "result" ? 2 : slot === 2 ? 1 : 0;
  ["first", "second", "result"].forEach((name, i) => {
    const el = $(`step-${name}`);
    el.classList.toggle("on", i === index);
    el.classList.toggle("done", i < index);
  });
}

function updateQueueBadge() {
  const n = state.queue.length;
  $("queue-badge").textContent = n ? `В очереди: ${n}` : "";
}

function showStage() {
  const stage = $("stage");
  stage.classList.remove("hidden", "out");
  void stage.offsetWidth;
  stage.classList.add("show");
  fit();
  startBar();
}

function cycleMs() {
  return TIMING.classSpin + TIMING.classHold + TIMING.legendIn + TIMING.legendSpin + TIMING.legendHold;
}

function startBar() {
  const bar = $("bar").firstElementChild;
  const ms = TIMING.intro + cycleMs() * 2 + holdMs() + TIMING.outro;
  bar.style.transition = "none";
  bar.style.transform = "scaleX(1)";
  void bar.offsetWidth;
  bar.style.transition = `transform ${ms}ms linear`;
  bar.style.transform = "scaleX(0)";
}

function holdMs() {
  const hold = Number(state.config.hold);
  const sec = Number.isFinite(hold) ? Math.min(20, Math.max(4, hold)) : 7;
  return sec * 1000;
}

async function hideStage() {
  const stage = $("stage");
  stage.classList.remove("show");
  stage.classList.add("out");
  await sleep(TIMING.outro);
  stage.classList.add("hidden");
  stage.classList.remove("out");
}

function flash() {
  const el = $("flash");
  el.classList.remove("go");
  void el.offsetWidth;
  el.classList.add("go");
}

function shake() {
  const panel = $("panel");
  panel.classList.remove("shake");
  void panel.offsetWidth;
  panel.classList.add("shake");
}

function polar(cx, cy, r, deg) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function wedgePath(cx, cy, r, a0, a1) {
  const p0 = polar(cx, cy, r, a0);
  const p1 = polar(cx, cy, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${p0.x} ${p0.y} A ${r} ${r} 0 ${large} 1 ${p1.x} ${p1.y} Z`;
}

function buildWheel(roster) {
  const svg = $("wheel");
  const n = roster.length;
  const seg = 360 / n;
  const cx = 320;
  const cy = 320;
  svg.setAttribute("overflow", "hidden");
  svg.replaceChildren();

  const rotor = document.createElementNS("http://www.w3.org/2000/svg", "g");
  rotor.id = "wheel-rotor";

  const disk = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  disk.setAttribute("cx", cx);
  disk.setAttribute("cy", cy);
  disk.setAttribute("r", 268);
  disk.setAttribute("fill", "#07090d");
  rotor.appendChild(disk);

  state.wedges = roster.map((cls, i) => {
    const center = i * seg;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", wedgePath(cx, cy, 248, center - seg / 2 + 1.4, center + seg / 2 - 1.4));
    path.setAttribute("fill", cls.color);
    rotor.appendChild(path);

    const iconAt = polar(cx, cy, 198, center);
    const badge = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    badge.setAttribute("cx", iconAt.x);
    badge.setAttribute("cy", iconAt.y);
    badge.setAttribute("r", 32);
    badge.setAttribute("fill", "rgba(255,255,255,0.94)");
    rotor.appendChild(badge);
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "image");
    const iconSrc = `classes/${cls.id}.svg`;
    icon.setAttribute("href", iconSrc);
    icon.setAttributeNS("http://www.w3.org/1999/xlink", "href", iconSrc);
    icon.setAttribute("x", iconAt.x - 22);
    icon.setAttribute("y", iconAt.y - 22);
    icon.setAttribute("width", 44);
    icon.setAttribute("height", 44);
    icon.setAttribute("preserveAspectRatio", "xMidYMid meet");
    rotor.appendChild(icon);

    const pos = polar(cx, cy, 142, center);
    const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("x", pos.x);
    text.setAttribute("y", pos.y);
    text.setAttribute("text-anchor", "middle");
    text.setAttribute("dominant-baseline", "middle");
    text.setAttribute("transform", `rotate(${center} ${pos.x} ${pos.y})`);
    text.setAttribute("font-size", cls.name.length > 8 ? "12" : "15");
    text.textContent = cls.name.toUpperCase();
    rotor.appendChild(text);
    return path;
  });

  const cap = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  cap.setAttribute("cx", cx);
  cap.setAttribute("cy", cy);
  cap.setAttribute("r", 78);
  cap.setAttribute("fill", "#07090e");
  rotor.appendChild(cap);

  svg.appendChild(rotor);

  const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  ring.setAttribute("cx", cx);
  ring.setAttribute("cy", cy);
  ring.setAttribute("r", 274);
  ring.setAttribute("fill", "none");
  ring.setAttribute("stroke", "rgba(255,214,150,0.45)");
  ring.setAttribute("stroke-width", "8");
  svg.appendChild(ring);

  for (let i = 0; i < 24; i++) {
    const p = polar(cx, cy, 292, i * 15);
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("cx", p.x);
    dot.setAttribute("cy", p.y);
    dot.setAttribute("r", i % 2 ? 3 : 4.5);
    dot.setAttribute("fill", i % 2 ? "rgba(255,255,255,0.35)" : "#ffe1a8");
    svg.appendChild(dot);
  }
}

function setRotor(deg) {
  const rotor = $("wheel-rotor");
  if (rotor) rotor.setAttribute("transform", `rotate(${deg} 320 320)`);
}

function segmentAtTop(rotation, n) {
  const seg = 360 / n;
  let angle = -rotation;
  angle = ((angle % 360) + 360) % 360;
  if (angle > 180) angle -= 360;
  let index = Math.round(angle / seg);
  index = ((index % n) + n) % n;
  return index;
}

function setHub(cls) {
  const el = $("hub-label");
  const icon = $("hub-icon");
  const name = cls ? cls.name : "Класс";
  el.textContent = name;
  el.style.fontSize = name.length > 10 ? "11px" : name.length > 8 ? "13px" : "15px";
  if (!icon) return;
  if (!cls) {
    icon.hidden = true;
    icon.removeAttribute("src");
    return;
  }
  icon.src = `classes/${cls.id}.svg`;
  icon.hidden = false;
}

function highlightWedge(index) {
  state.wedges.forEach((path, i) => {
    path.style.filter = i === index ? "brightness(1.28)" : "brightness(0.42)";
  });
}

function spinWheel(winnerId, roster) {
  buildWheel(roster);
  const n = roster.length;
  const seg = 360 / n;
  const index = Math.max(0, roster.findIndex((cls) => cls.id === winnerId));
  const spins = 6 + Math.floor(Math.random() * 2);
  const jitter = (Math.random() - 0.5) * seg * 0.42;
  const final = -(spins * 360 + index * seg) + jitter;
  const start = -Math.random() * 360;
  const dur = TIMING.classSpin;
  setHub(roster[segmentAtTop(start, n)]);
  setRotor(start);

  return new Promise((resolve, reject) => {
    const runId = state.runId;
    const t0 = performance.now();
    let lastSeg = -1;
    let lastTick = 0;
    const frame = (now) => {
      if (state.runId !== runId) {
        reject(cancelledError());
        return;
      }
      const t = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - t, 3.4);
      const rot = start + (final - start) * eased;
      setRotor(rot);
      const segNow = segmentAtTop(rot, n);
      if (segNow !== lastSeg) {
        lastSeg = segNow;
        setHub(roster[segNow]);
        setAccent(roster[segNow].color);
        if (t > 0.04 && now - lastTick > 42) {
          lastTick = now;
          blip(640 + (1 - t) * 520, 0.035);
        }
      }
      if (t < 1) requestAnimationFrame(frame);
      else {
        setRotor(final);
        highlightWedge(index);
        setHub(roster[index]);
        setAccent(roster[index].color);
        lockSound(roster[index].color);
        flash();
        shake();
        resolve();
      }
    };
    requestAnimationFrame(frame);
  });
}

function pickLegend(legends, avoidIds) {
  const blocked = new Set(avoidIds.filter(Boolean));
  let pool = legends.filter((legend) => !blocked.has(legend.id));
  if (!pool.length) pool = legends;
  return pool[Math.floor(Math.random() * pool.length)];
}

function makeStrip(legends, winnerId) {
  const winner = legends.find((legend) => legend.id === winnerId) || legends[0];
  const strip = [];
  while (strip.length < 36) {
    const previous = strip[strip.length - 1];
    strip.push(pickLegend(legends, [previous && previous.id]));
  }
  const landing = strip.length - 4;
  strip[landing] = winner;
  if (landing > 0 && strip[landing - 1].id === winner.id) {
    const before = strip[landing - 2];
    strip[landing - 1] = pickLegend(legends, [winner.id, before && before.id]);
  }
  if (strip[landing + 1] && strip[landing + 1].id === winner.id) {
    const after = strip[landing + 2];
    strip[landing + 1] = pickLegend(legends, [winner.id, after && after.id]);
  }
  for (let i = 1; i < strip.length; i++) {
    if (i === landing || strip[i].id !== strip[i - 1].id) continue;
    const next = strip[i + 1];
    strip[i] = pickLegend(legends, [strip[i - 1].id, next && next.id, i - 1 === landing || i + 1 === landing ? winner.id : null]);
  }
  return { strip, landing };
}

function cardHTML(weapon, cls) {
  const size = weapon.name.length > 24 ? 14 : weapon.name.length > 16 ? 16 : 18;
  return `<article class="weapon-card" style="--c:${cls.color}">
    <img class="card-art" src="weapons/${weapon.id}.svg" alt="">
    <div class="card-shade"></div>
    <div class="card-copy">
      <div class="card-en">${cls.full}</div>
      <div class="card-name" style="font-size:${size}px">${weapon.name}</div>
    </div>
  </article>`;
}

function spinLegend(cls, winnerId) {
  const { strip, landing } = makeStrip(cls.weapons, winnerId);
  const track = $("legend-track");
  track.innerHTML = strip.map((legend) => cardHTML(legend, cls)).join("");
  const cards = [...track.children];
  const jitter = (Math.random() - 0.5) * 52;
  const startX = CENTER_X - 1 * STEP;
  const endX = CENTER_X - landing * STEP + jitter;
  track.style.transform = `translate3d(${startX}px, 0, 0)`;
  $("selector").style.borderColor = cls.color;
  $("selector").style.boxShadow = `0 0 26px ${hexAlpha(cls.color, 0.45)}`;

  return new Promise((resolve, reject) => {
    const runId = state.runId;
    const t0 = performance.now();
    const dur = TIMING.legendSpin;
    let lastIndex = -1;
    let lastTick = 0;
    const frame = (now) => {
      if (state.runId !== runId) {
        reject(cancelledError());
        return;
      }
      const t = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - t, 3.6);
      const x = startX + (endX - startX) * eased;
      track.style.transform = `translate3d(${x}px, 0, 0)`;
      const exact = (CENTER_X - x) / STEP;
      cards.forEach((card, i) => {
        const dist = Math.abs(i - exact);
        const scale = Math.max(0.86, 1.05 - dist * 0.11);
        const opacity = Math.max(0.28, 1 - dist * 0.34);
        card.style.transform = `scale(${scale})`;
        card.style.opacity = String(opacity);
      });
      const nearest = Math.max(0, Math.min(cards.length - 1, Math.round(exact)));
      if (nearest !== lastIndex) {
        lastIndex = nearest;
        if (t > 0.02 && now - lastTick > 38) {
          lastTick = now;
          blip(520 + (1 - t) * 640, 0.03);
        }
      }
      if (t < 1) requestAnimationFrame(frame);
      else {
        track.style.transform = `translate3d(${endX}px, 0, 0)`;
        cards.forEach((card, i) => {
          const win = i === landing;
          card.style.transform = win ? "scale(1.06)" : "scale(0.9)";
          card.style.opacity = win ? "1" : "0.32";
        });
        lockSound(cls.color);
        flash();
        shake();
        resolve();
      }
    };
    requestAnimationFrame(frame);
  });
}

function burst(color) {
  const layer = $("burst");
  layer.replaceChildren();
  for (let i = 0; i < 26; i++) {
    const spark = document.createElement("i");
    const angle = (Math.PI * 2 * i) / 26 + Math.random() * 0.2;
    const dist = 140 + Math.random() * 230;
    spark.style.setProperty("--x", `${Math.cos(angle) * dist}px`);
    spark.style.setProperty("--y", `${Math.sin(angle) * dist}px`);
    spark.style.background = i % 3 === 0 ? "#fff4dd" : color;
    spark.style.animationDelay = `${Math.random() * 0.08}s`;
    layer.appendChild(spark);
  }
}

function gunPlate(pick, kicker) {
  const card = document.createElement("article");
  card.className = "result-gun";
  card.style.setProperty("--c", pick.cls.color);
  const art = document.createElement("img");
  art.className = "gun-art";
  art.src = `weapons/${pick.weapon.id}.svg`;
  art.alt = pick.weapon.name;
  const plate = document.createElement("div");
  plate.className = "gun-plate";
  plate.appendChild(art);
  const label = document.createElement("div");
  label.className = "result-kicker";
  label.textContent = kicker;
  const name = document.createElement("div");
  name.className = "gun-name";
  name.textContent = pick.weapon.name;
  name.style.fontSize = pick.weapon.name.length > 22 ? "26px" : pick.weapon.name.length > 16 ? "30px" : "36px";
  const klass = document.createElement("div");
  klass.className = "result-class";
  const icon = document.createElement("img");
  icon.src = `classes/${pick.cls.id}.svg`;
  icon.alt = "";
  klass.append(icon, document.createTextNode(pick.cls.full));
  card.append(plate, label, name, klass);
  return card;
}

function renderPair(first, second, redeem) {
  const pair = $("result-pair");
  const mark = document.createElement("div");
  mark.className = "pair-mark";
  mark.textContent = "+";
  pair.replaceChildren(gunPlate(first, "Первая"), mark, gunPlate(second, "Вторая"));
  const by = redeem.user_name ? `Запустил ${redeem.user_name}` : "";
  $("result-by").textContent = by;
  const avatar = $("avatar");
  avatar.hidden = true;
  avatar.removeAttribute("src");
  if (redeem._avatar) {
    avatar.src = redeem._avatar;
    avatar.hidden = false;
  }
  burst(first.cls.color);
}

function fillMeta(redeem) {
  const bits = [];
  if (redeem.user_name) bits.push(redeem.user_name);
  if (redeem.reward?.title) bits.push(redeem.reward.title);
  if (redeem.reward?.cost) {
    const unit = redeem.reward.unit;
    bits.push(unit ? `${redeem.reward.cost} ${unit}` : String(redeem.reward.cost));
  }
  $("meta").textContent = bits.join("  ·  ");
}

function rollWeapon(roster) {
  const cls = roster[Math.floor(Math.random() * roster.length)];
  const weapon = cls.weapons[Math.floor(Math.random() * cls.weapons.length)];
  return { cls, weapon };
}

async function runSlot(slot, pick, roster) {
  const which = slot === 1 ? "первой" : "второй";
  setPhase("class", slot);
  setAccent("#ffc46b");
  $("phase-label").textContent = `Класс ${which} пушки`;
  $("class-badge").textContent = "";
  if (slot === 1) await sleep(TIMING.intro);
  else {
    whoosh();
    await sleep(280);
  }
  await spinWheel(pick.cls.id, roster);
  $("phase-label").textContent = pick.cls.full;
  await sleep(TIMING.classHold);

  setPhase("weapon", slot);
  $("phase-label").textContent = slot === 1 ? "Первая пушка" : "Вторая пушка";
  $("class-badge").textContent = pick.cls.full;
  setAccent(pick.cls.color);
  await sleep(TIMING.legendIn);
  await spinLegend(pick.cls, pick.weapon.id);
  await sleep(TIMING.legendHold);
}

async function play(redeem) {
  const runId = state.runId;
  try {
    await runSpin(redeem);
  } catch (err) {
    if (err?.name === "SpinCancelled" || state.runId !== runId) return;
    throw err;
  }
}

async function runSpin(redeem) {
  const roster = availableRoster();
  if (!roster.length) {
    log("Все пушки выключены в настройках");
    return;
  }
  const first = rollWeapon(roster);
  const second = rollWeapon(roster);
  if (redeem.user_id) {
    profileOf(redeem.user_id).then((url) => {
      if (!url) return;
      redeem._avatar = url;
      const avatar = $("avatar");
      if ($("panel").dataset.phase === "result") {
        avatar.src = url;
        avatar.hidden = false;
      }
    });
  }

  hideSettings();
  await ensureAudio();
  whoosh();
  showStage();
  fillMeta(redeem);
  await runSlot(1, first, roster);
  await runSlot(2, second, roster);

  setPhase("result");
  setAccent("#ffc46b");
  $("phase-label").textContent = "Две пушки";
  renderPair(first, second, redeem);
  sting();
  await sleep(holdMs());
  await hideStage();
}

function enqueue(redeem) {
  if (state.queue.length >= 25) {
    log("Очередь полная, активация пропущена");
    return;
  }
  state.queue.push(redeem);
  updateQueueBadge();
  pump();
}

async function pump() {
  if (state.busy || !state.queue.length) return;
  if (document.hidden) return;
  state.busy = true;
  const runId = ++state.runId;
  const redeem = state.queue.shift();
  updateQueueBadge();
  try {
    await play(redeem);
  } catch (err) {
    if (err?.name !== "SpinCancelled") {
      console.error(err);
      log(err.message || "Сбой анимации");
      $("stage").classList.add("hidden");
    }
  } finally {
    if (state.runId === runId) {
      state.busy = false;
      if (isPanel() && !state.queue.length) {
        state.settingsOpen = true;
        applyChrome();
      }
      if (state.queue.length) pump();
    }
  }
}

function volume() {
  const value = Number(state.config.volume);
  return (Number.isFinite(value) ? value : 40) / 100;
}

async function ensureAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!state.audio) state.audio = new AC();
  if (state.audio.state === "suspended") {
    try { await state.audio.resume(); } catch (err) { console.warn(err); }
  }
}

function blip(freq, dur) {
  const ctx = state.audio;
  if (!ctx || volume() <= 0) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "square";
  osc.frequency.value = freq;
  const vol = 0.045 * volume();
  gain.gain.setValueAtTime(vol, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + dur);
}

function whoosh() {
  const ctx = state.audio;
  if (!ctx || volume() <= 0) return;
  const dur = 0.42;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(280, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(2200, ctx.currentTime + dur);
  const gain = ctx.createGain();
  gain.gain.value = 0.12 * volume();
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  src.start();
}

function lockSound() {
  blip(196, 0.12);
  setTimeout(() => blip(392, 0.16), 70);
}

function sting() {
  [523, 659, 784, 1046].forEach((freq, i) => {
    setTimeout(() => tone(freq, 0.22, i === 3 ? 0.07 : 0.05), i * 80);
  });
}

function tone(freq, dur, amp) {
  const ctx = state.audio;
  if (!ctx || volume() <= 0) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(amp * volume(), ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + dur);
}

function status(text, kind) {
  const el = $("status");
  el.textContent = text;
  el.dataset.kind = kind || "info";
}

function log(line) {
  const el = $("log");
  const time = new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const next = `${time}  ${line}\n${el.textContent}`;
  el.textContent = next.split("\n").slice(0, 14).join("\n");
  console.log("[apex-roulette]", line);
}

function norm(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function parseDaToken(value) {
  const raw = String(value || "").trim();
  const match = raw.match(/[?&]token=([^&#\s]+)/i);
  return match ? decodeURIComponent(match[1]) : raw;
}

function extractToken(value) {
  const raw = value.trim();
  const match = raw.match(/access_token=([^&\s]+)/i);
  const token = match ? decodeURIComponent(match[1]) : raw;
  return token.replace(/^oauth:/i, "").trim();
}

function applyChrome() {
  $("settings").classList.toggle("hidden", !state.settingsOpen);
  document.body.classList.toggle("editing", state.settingsOpen && !state.busy);
}

function openSettings() {
  state.settingsOpen = true;
  applyChrome();
}

async function stopFromSettings() {
  stopRoulette();
  const room = roomId();
  if (!room) {
    status("Рулетка остановлена.", "ok");
    log("Рулетка остановлена");
    return;
  }
  try {
    const response = await fetch(`https://ntfy.sh/${topicFor(room)}`, {
      method: "POST",
      body: JSON.stringify({ type: "stop" })
    });
    if (!response.ok) throw new Error("Сервис теста не ответил");
    status("Рулетка остановлена в этом окне и в OBS.", "ok");
    log("Остановка отправлена в OBS");
  } catch (err) {
    status("В этом окне рулетка остановлена. До OBS команда не дошла.", "err");
    log(err.message || "Сбой остановки");
  }
}

function hideSettings() {
  state.settingsOpen = false;
  applyChrome();
}

function fillForm() {
  const c = state.config;
  $("clientId").value = c.clientId || "";
  $("redirectUri").value = c.redirectUri || pageRedirectUri();
  const obs = $("obs-url");
  if (obs) obs.textContent = location.protocol === "file:" ? "после публикации открой страницу по https-ссылке" : overlayUrl();
  const panel = $("panel-url");
  if (panel) panel.textContent = location.protocol === "file:" ? location.href : panelUrl();
  $("token").value = c.token || "";
  $("channel").value = c.channel || "";
  $("rewardTitle").value = c.rewardTitle || "";
  $("daToken").value = c.daToken || "";
  $("minAmount").value = c.minAmount ?? 50;
  $("volume").value = c.volume ?? 40;
  $("volume-val").textContent = String(c.volume ?? 40);
  $("hold").value = c.hold ?? 7;
  updateAuthLink();
  renderToggles();
}

function renderToggles() {
  const bannedClass = new Set(state.config.excludedClasses || []);
  const bannedGun = new Set(state.config.excludedWeapons || []);
  const root = $("legend-toggles");
  root.replaceChildren();
  ROSTER.forEach((cls) => {
    const group = document.createElement("div");
    group.className = "class-group";
    const title = document.createElement("label");
    title.className = "class-toggle";
    const classInput = document.createElement("input");
    classInput.type = "checkbox";
    classInput.dataset.classId = cls.id;
    classInput.checked = !bannedClass.has(cls.id);
    const heading = document.createElement("span");
    heading.textContent = cls.full;
    heading.style.color = cls.color;
    title.append(classInput, heading);
    const grid = document.createElement("div");
    grid.className = "checks";
    cls.weapons.forEach((weapon) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.weapon = weapon.id;
      input.checked = !bannedGun.has(weapon.id);
      label.append(input, document.createTextNode(weapon.name));
      grid.appendChild(label);
    });
    const paint = () => grid.classList.toggle("dim", !classInput.checked);
    classInput.addEventListener("change", paint);
    paint();
    group.append(title, grid);
    root.appendChild(group);
  });
}

function readForm() {
  const select = $("rewardSelect");
  const rewardId = select.options.length > 1 ? select.value : (state.config.rewardId || "");
  const selected = select.selectedOptions[0];
  const titleFromList = selected && selected.value ? selected.textContent.replace(/\s+\(\d+.*\)$/, "") : "";
  const excludedClasses = [...document.querySelectorAll("[data-class-id]")]
    .filter((el) => !el.checked)
    .map((el) => el.dataset.classId);
  const excludedWeapons = [...document.querySelectorAll("[data-weapon]")]
    .filter((el) => !el.checked)
    .map((el) => el.dataset.weapon);
  return {
    clientId: $("clientId").value.trim(),
    redirectUri: ($("redirectUri").value.trim() || "http://localhost"),
    token: extractToken($("token").value),
    channel: $("channel").value.trim().replace(/^#/, "").replace(/[^a-zA-Z0-9_]/g, ""),
    rewardTitle: $("rewardTitle").value.trim() || titleFromList,
    rewardId,
    daToken: parseDaToken($("daToken").value),
    minAmount: Math.max(1, Number($("minAmount").value) || 50),
    daSocket: state.config.daSocket || 0,
    volume: Number($("volume").value),
    hold: Number($("hold").value),
    excludedClasses,
    excludedWeapons
  };
}

function updateAuthLink() {
  const clientId = $("clientId").value.trim();
  const redirect = $("redirectUri").value.trim() || "http://localhost";
  const link = $("auth-link");
  if (!clientId) {
    link.href = "https://dev.twitch.tv/console/apps";
    return;
  }
  const url = new URL("https://id.twitch.tv/oauth2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirect);
  url.searchParams.set("response_type", "token");
  url.searchParams.set("scope", "channel:read:redemptions channel:manage:redemptions");
  url.searchParams.set("force_verify", "true");
  link.href = url.toString();
}

async function validateToken(token) {
  const res = await fetch("https://id.twitch.tv/oauth2/validate", {
    headers: { Authorization: `OAuth ${token}` }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Токен не принят");
  return data;
}

async function helix(path, options = {}) {
  const res = await fetch(`https://api.twitch.tv/helix${path}`, {
    method: options.method || "GET",
    headers: {
      "Client-Id": state.config.clientId,
      Authorization: `Bearer ${state.config.token}`,
      "Content-Type": "application/json"
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.message || res.statusText || "Ошибка Helix";
    const error = new Error(msg);
    error.status = res.status;
    throw error;
  }
  return data;
}

async function profileOf(userId) {
  try {
    const data = await helix(`/users?id=${encodeURIComponent(userId)}`);
    return data.data?.[0]?.profile_image_url || "";
  } catch {
    return "";
  }
}

async function resolveBroadcaster() {
  const channel = state.config.channel;
  if (!channel || channel.toLowerCase() === state.login.toLowerCase()) {
    const data = await validateToken(state.config.token);
    state.broadcasterId = data.user_id;
    state.login = data.login;
    return data;
  }
  const data = await helix(`/users?login=${encodeURIComponent(channel)}`);
  const user = data.data?.[0];
  if (!user) throw new Error("Канал не найден");
  state.broadcasterId = user.id;
  return user;
}

function fillRewards(list) {
  const select = $("rewardSelect");
  select.replaceChildren();
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = list.length ? "Любая награда с этим названием" : "Награды не найдены";
  select.appendChild(empty);
  list.forEach((reward) => {
    const option = document.createElement("option");
    option.value = reward.id;
    option.textContent = `${reward.title} (${reward.cost})`;
    if (reward.id === state.config.rewardId) option.selected = true;
    select.appendChild(option);
  });
}

async function loadRewards() {
  if (!state.config.token || !state.config.clientId) {
    status("Сначала сохрани токен и Client ID", "err");
    return;
  }
  status("Загружаю награды…", "info");
  try {
    await resolveBroadcaster();
    const data = await helix(`/channel_points/custom_rewards?broadcaster_id=${state.broadcasterId}&only_manageable_rewards=false`);
    fillRewards(data.data || []);
    status(`Наград: ${(data.data || []).length}. Выбери нужную и сохрани ещё раз.`, "ok");
    log(`Награды загружены: ${(data.data || []).length}`);
  } catch (err) {
    status(err.message, "err");
    log(`Награды: ${err.message}`);
  }
}

function armKeepalive(seconds) {
  clearTimeout(state.ka);
  state.ka = setTimeout(() => {
    log("Twitch замолчал, переподключаюсь");
    try { state.ws && state.ws.close(); } catch (err) { console.warn(err); }
  }, (seconds + 8) * 1000);
}

async function subscribe(gen) {
  const condition = { broadcaster_user_id: state.broadcasterId };
  if (state.config.rewardId) condition.reward_id = state.config.rewardId;
  const body = {
    type: "channel.channel_points_custom_reward_redemption.add",
    version: "1",
    condition,
    transport: { method: "websocket", session_id: state.sessionId }
  };
  try {
    const data = await helix("/eventsub/subscriptions", { method: "POST", body });
    if (gen !== state.gen) return;
    log(`Слушаю награду${state.config.rewardTitle ? `: ${state.config.rewardTitle}` : ""}`);
    status(`Подключено. Жду активацию${state.config.rewardTitle ? ` «${state.config.rewardTitle}»` : ""}.`, "ok");
    state.subId = data.data?.[0]?.id || "";
  } catch (err) {
    if (gen !== state.gen) return;
    status(`Подписка не создана: ${err.message}`, "err");
    log(err.message);
  }
}

function connect(url, migrated) {
  if (!configured()) return;
  const my = ++state.gen;
  state.stop = false;
  clearTimeout(state.reconnectTimer);
  if (state.ws && state.ws.readyState < 2) {
    state.ws.onclose = null;
    try { state.ws.close(); } catch (err) { console.warn(err); }
  }
  const ws = new WebSocket(url || WS_URL);
  state.ws = ws;
  ws.onopen = () => log(migrated ? "Сессия EventSub перенесена" : "Соединение с Twitch…");
  ws.onmessage = (ev) => {
    if (my !== state.gen) return;
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    const type = msg.metadata?.message_type;
    if (type === "session_welcome") {
      state.sessionId = msg.payload.session.id;
      const timeout = msg.payload.session.keepalive_timeout_seconds || 10;
      state.keepalive = timeout;
      state.retry = 1000;
      armKeepalive(timeout);
      if (!migrated) subscribe(my);
      else {
        status("Переподключено к Twitch.", "ok");
        log("Подписки сохранены");
      }
    } else if (type === "session_keepalive") {
      armKeepalive(state.keepalive || 10);
    } else if (type === "notification") {
      armKeepalive(state.keepalive || 10);
      onRedeem(msg.payload?.event);
    } else if (type === "session_reconnect") {
      const next = msg.payload?.session?.reconnect_url;
      log("Twitch просит новый адрес сокета");
      if (next) connect(next, true);
    } else if (type === "revocation") {
      status("Twitch отозвал подписку. Проверь токен и награду.", "err");
      log(`Отзыв: ${msg.payload?.subscription?.status || "revoked"}`);
    }
  };
  ws.onerror = () => log("Ошибка сокета Twitch");
  ws.onclose = () => {
    if (my !== state.gen || state.stop) return;
    log("Сокет закрыт, повтор через несколько секунд");
    status("Нет связи с Twitch, переподключаюсь…", "err");
    state.reconnectTimer = setTimeout(() => connect(WS_URL, false), state.retry);
    state.retry = Math.min(state.retry * 1.8, 20000);
  };
}

function onRedeem(event) {
  if (!event) return;
  const title = event.reward?.title || "";
  const id = event.reward?.id || "";
  const wanted = norm(state.config.rewardTitle || "");
  if (state.config.rewardId && id !== state.config.rewardId) return;
  if (!state.config.rewardId && wanted && norm(title) !== wanted) return;
  log(`Активация: ${event.user_name} · ${title}`);
  enqueue(event);
}

function closeDonations() {
  (state.daSockets || []).forEach((socket) => {
    try { socket.removeAllListeners(); } catch (err) { console.warn(err); }
    try { socket.disconnect(); } catch (err) { console.warn(err); }
  });
  state.daSockets = [];
}

function rememberDonationSocket(number) {
  if (state.config.daSocket === number) return;
  state.config.daSocket = number;
  saveLocal({ ...state.config, daSocket: number });
  (state.daSockets || []).forEach((socket) => {
    if (socket.io && String(socket.io.uri || "").includes(`socket${number}.`)) return;
    try { socket.disconnect(); } catch (err) { console.warn(err); }
  });
  log(`Донаты приходят с сервера ${number}`);
}

function onDonation(data, socketNo) {
  if (!data) return;
  const type = Number(data.alert_type || 1);
  if (type !== 1) return;
  if (data.is_shown === 1 || data.is_shown === "1" || data.is_shown === true) return;
  const id = data.id ? String(data.id) : "";
  state.seenDonations = state.seenDonations || new Set();
  if (id && state.seenDonations.has(id)) return;
  if (id) state.seenDonations.add(id);
  const amount = Number(data.amount_main ?? data.amount);
  const min = Number(state.config.minAmount) || 50;
  const name = data.username || "Аноним";
  const rawAmount = Number(data.amount);
  const currency = typeof data.currency === "string" ? data.currency.trim() : "";
  const unit = currency && Number.isFinite(rawAmount) && Math.abs(rawAmount - amount) < 0.05 ? currency : "";
  if (!Number.isFinite(amount) || amount + 0.001 < min) {
    log(`Донат ${name}: ${amount} — меньше порога ${min}`);
    return;
  }
  rememberDonationSocket(socketNo);
  log(`Донат ${name}: ${unit ? `${amount} ${unit}` : amount}`);
  const redeem = {
    donationId: id,
    user_name: name,
    reward: {
      title: "DonationAlerts",
      cost: Number.isInteger(amount) ? amount : Math.round(amount * 100) / 100,
      unit
    }
  };
  if (isPanel()) relaySpin(redeem);
  enqueue(redeem);
}

function relaySpin(redeem) {
  const room = ensureRoom();
  const payload = {
    type: "spin",
    name: redeem.user_name || "Донат",
    title: redeem.reward?.title || "DonationAlerts",
    cost: redeem.reward?.cost || 0,
    unit: redeem.reward?.unit || "",
    id: redeem.donationId || ""
  };
  fetch(`https://ntfy.sh/${topicFor(room)}`, {
    method: "POST",
    body: JSON.stringify(payload)
  }).catch((err) => log(err.message || "Не удалось отправить розыгрыш в OBS"));
}

function openDonationSocket(number, token) {
  if (typeof io !== "function") {
    status("Не загрузился клиент DonationAlerts. Проверь интернет у OBS.", "err");
    return;
  }
  const socket = io(`wss://socket${number}.donationalerts.ru`, {
    transports: ["websocket"],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
    timeout: 8000
  });
  const announce = () => {
    socket.emit("add-user", { token, type: "alert_widget", message_data: {} });
  };
  socket.on("connect", () => {
    announce();
    if (!state.daReady) {
      state.daReady = true;
      status(`DonationAlerts на связи. Донат от ${state.config.minAmount} в валюте аккаунта запускает рулетку.`, "ok");
      log("Сокет DonationAlerts открыт");
    }
  });
  socket.on("donation", (payload) => onDonation(payload, number));
  socket.on("connect_error", () => {
    if (Number(state.config.daSocket) === number) log(`Сервер ${number} не ответил`);
  });
  state.daSockets.push(socket);
}

function connectDonations() {
  const token = state.config.daToken;
  if (!token) return;
  closeDonations();
  state.daReady = false;
  state.seenDonations = new Set();
  const known = Number(state.config.daSocket) || 0;
  const numbers = known ? [known] : Array.from({ length: 12 }, (_, index) => index + 1);
  status(known ? `Подключаюсь к DonationAlerts, сервер ${known}…` : "Ищу сервер DonationAlerts…", "info");
  numbers.forEach((number) => openDonationSocket(number, token));
}

async function saveAndConnect() {
  const next = readForm();
  if (next.daToken !== state.config.daToken) next.daSocket = 0;
  if (!next.daToken && !twitchReady(next)) {
    status("Вставь токен DonationAlerts.", "err");
    return;
  }
  $("daToken").value = next.daToken;
  $("token").value = next.token;
  saveLocal(next);
  if (next.daToken) connectDonations();
  if (!twitchReady(next)) {
    if (next.daToken) return;
  }
  if (!next.clientId || !next.token) return;
  status("Проверяю токен…", "info");
  try {
    const info = await validateToken(next.token);
    state.login = info.login || "";
    state.broadcasterId = info.user_id || "";
    const scopes = (info.scopes || []).map((s) => s.toLowerCase());
    const canRead = scopes.includes("channel:read:redemptions") || scopes.includes("channel:manage:redemptions");
    if (!canRead) {
      status("У токена нет права channel:read:redemptions. Пройди авторизацию ещё раз.", "err");
      log(`Скоупы: ${scopes.join(", ") || "нет"}`);
      return;
    }
    if (next.channel && next.channel.toLowerCase() !== String(info.login || "").toLowerCase()) {
      log("Канал в поле не совпал с токеном. Для баллов нужен токен самого стримера.");
    }
    if (!next.channel && info.login) {
      next.channel = info.login;
      state.config.channel = info.login;
      $("channel").value = info.login;
      saveLocal(state.config);
    }
    const expiry = info.expires_in ? ` Токен ещё ${formatExpiry(info.expires_in)}.` : "";
    status(`Токен канала ${info.login}.${expiry}`, "ok");
    log(`Вход: ${info.login}`);
    connect(WS_URL, false);
  } catch (err) {
    status(err.message, "err");
    log(err.message);
  }
}

function formatExpiry(sec) {
  const days = Math.floor(sec / 86400);
  if (days >= 2) return `${days} дн.`;
  const hours = Math.max(1, Math.floor(sec / 3600));
  return `${hours} ч.`;
}

function testSpin() {
  const draft = readForm();
  state.config = { ...state.config, ...draft };
  hideSettings();
  enqueue({
    user_name: "TestViewer",
    user_id: "",
    reward: { title: state.config.rewardTitle || "Тестовый спин", cost: 0 }
  });
}

function onHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#/, ""));
  if (!raw.startsWith("spin")) return;
  const name = raw.split("=")[1] || "Зритель";
  try { history.replaceState(null, "", location.pathname + location.search); } catch (err) { console.warn(err); }
  enqueue({
    user_name: name,
    reward: { title: state.config.rewardTitle || "Баллы канала", cost: 0 }
  });
}

function bind() {
  $("clientId").addEventListener("input", updateAuthLink);
  $("redirectUri").addEventListener("input", updateAuthLink);
  $("volume").addEventListener("input", () => {
    $("volume-val").textContent = $("volume").value;
  });
  $("btnSave").addEventListener("click", saveAndConnect);
  $("btnRescan").addEventListener("click", () => {
    const next = readForm();
    next.daSocket = 0;
    if (!next.daToken) {
      status("Сначала вставь токен DonationAlerts.", "err");
      return;
    }
    saveLocal(next);
    connectDonations();
  });
  $("btnTest").addEventListener("click", () => {
    ensureAudio().then(testSpin);
  });
  $("btnRemote").addEventListener("click", sendRemoteSpin);
  $("btnStop").addEventListener("click", stopFromSettings);
  $("btnHide").addEventListener("click", hideSettings);
  $("btnRewards").addEventListener("click", async () => {
    const next = readForm();
    if (next.clientId && next.token) saveLocal(next);
    await loadRewards();
  });
  $("rewardSelect").addEventListener("change", () => {
    const option = $("rewardSelect").selectedOptions[0];
    if (option && option.value && !$("rewardTitle").value.trim()) {
      $("rewardTitle").value = option.textContent.replace(/\s+\(\d+.*\)$/, "");
    }
  });
  document.addEventListener("keydown", (ev) => {
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(ev.target.tagName);
    if (ev.key === "F2") {
      if (!isPanel()) return;
      ev.preventDefault();
      if (state.settingsOpen) hideSettings();
      else openSettings();
    }
    if (!typing && (ev.key === "t" || ev.key === "T" || ev.key === "е" || ev.key === "Е")) {
      ensureAudio().then(testSpin);
    }
    if (ev.key === "Escape" && state.settingsOpen) hideSettings();
  });
  document.addEventListener("click", () => { ensureAudio(); }, { once: false });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) pump();
  });
  window.addEventListener("resize", fit);
  window.addEventListener("hashchange", onHash);
}

function boot() {
  loadConfig();
  const justAuthorized = absorbHashToken();
  fillForm();
  bind();
  fit();
  if (isPanel()) ensureRoom();
  fillForm();
  state.settingsOpen = isPanel();
  applyChrome();
  if (state.config.daToken) connectDonations();
  if (twitchReady()) connect(WS_URL, false);
  listenForRemoteSpins();
  if (isPanel()) {
    status(justAuthorized
      ? "Токен Twitch сохранён. Для донатов вставь токен DonationAlerts."
      : "Это панель браузера. В OBS вставляй верхнюю ссылку: там настроек нет.", "info");
  }
  window.apexTest = () => ensureAudio().then(testSpin);
  if (params.has("demo")) {
    hideSettings();
    if (!params.has("hold")) setTimeout(testSpin, 500);
  }
  if (location.hash) onHash();
}

boot();
