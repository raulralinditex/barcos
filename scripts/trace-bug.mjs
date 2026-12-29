import { chromium } from "playwright";
import { appendFileSync, mkdirSync } from "node:fs";

/**
 * A headed browser for the player to reproduce a bug in, with everything instrumented.
 *
 * I cannot watch the screen. What I can do is record: every console message, every page error,
 * every navigation, every click and key press, a snapshot of the saves and of the yard's list every
 * two seconds, and a screenshot every three seconds. The player drives; this file is the record.
 *
 *   /tmp/barcos-trace/trace.log      one line per event, append-only
 *   /tmp/barcos-trace/shots/*.png    a screenshot every 3 s, numbered
 */

const DIR = "/tmp/barcos-trace";
const LOG = `${DIR}/trace.log`;
const SHOTS = `${DIR}/shots`;
mkdirSync(SHOTS, { recursive: true });

const log = (tag, data) => {
  const body = typeof data === "string" ? data : JSON.stringify(data);
  const line = `[${new Date().toISOString().slice(11, 23)}] ${tag} ${body}`;
  appendFileSync(LOG, `${line}\n`);
  console.log(line);
};

log("BOOT", { pid: process.pid, dir: DIR });

const ctx = await chromium.launchPersistentContext("/tmp/barcos-profile", {
  headless: false,
  viewport: { width: 1440, height: 900 },
  locale: "es-AR",
  args: ["--window-size=1460,960"],
});

const page = ctx.pages()[0] ?? (await ctx.newPage());

page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") log(`console.${m.type()}`, m.text());
});
page.on("pageerror", (e) => log("PAGEERROR", `${e.message}\n${(e.stack ?? "").split("\n").slice(0, 4).join(" | ")}`));
page.on("framenavigated", (f) => {
  if (f === page.mainFrame()) log("NAV", f.url());
});

/** What the page holds right now, in the terms the bugs are described in. */
const snapshot = () =>
  page.evaluate(() => {
    const read = (key) => {
      try {
        return JSON.parse(localStorage.getItem(key) ?? "null");
      } catch {
        return null;
      }
    };
    const game = read("barcos:game:v1");
    const fleet = read("barcos:fleet:v1");
    let world = null;
    try {
      world = game?.world ? JSON.parse(game.world) : null;
    } catch {
      world = null;
    }
    return {
      at: location.href.replace(location.origin, ""),
      activeId: world?.activeId ?? null,
      ship: world?.ship
        ? { id: world.ship.id ?? null, x: Math.round(world.ship.x), y: Math.round(world.ship.y) }
        : null,
      squadrons: (world?.squadrons ?? []).map((s) => s.id),
      captainId: fleet?.captainId ?? null,
      // What every captain is doing, which is where a mission that stops cycling shows up: the
      // phase, the pair and the waiting reason. Without this the log cannot tell "sailing home" from
      // "circling the yard for ever".
      missions: Object.fromEntries(
        Object.entries(game?.missions ?? {}).map(([id, m]) => [
          id.slice(-6),
          `${m?.kind ?? "trade"}:${m?.phase ?? "?"}:buy=${m?.buyYardId ?? "-"}:sell=${m?.sellYardId ?? "-"}:wait=${m?.waitingReason ?? "-"}:cargo=${m?.cargoKg ?? 0}`,
        ]),
      ),
      ships: (fleet?.ships ?? []).map(
        (s) => `${s.id}@${s.yardId === undefined ? "?" : s.yardId ?? "sea"}${s.stationYardId ? `|st:${s.stationYardId}` : ""}`,
      ),
      // What the yard on screen shows, and which row the player has picked.
      listed: [...document.querySelectorAll(".fleet-item")].map((n) => n.dataset.shipId),
      // Which yard the SCREEN thinks it is showing: the list is filtered by it, so a hull moored at
      // the yard in the URL and a list that is empty can only be explained by these two disagreeing.
      yardOnScreen: document.querySelector("#yard-select")?.value ?? null,
      brand: document.querySelector("#brand-yard")?.textContent?.trim() ?? null,
      screen: document.querySelector(".screen-tab.is-active")?.dataset.screen ?? null,
      picked: document.querySelector(".fleet-item.is-refitting")?.dataset.shipId ?? null,
      // S448/S449: the station is what "walking in is an arrival" reads, so a hull that keeps it
      // while afloat is the whole bug. It has to be visible in the log, not inferred.
      stations: Object.fromEntries(
        (fleet?.ships ?? [])
          .filter((s) => s.stationYardId)
          .map((s) => [s.id.slice(-6), s.stationYardId]),
      ),
      version: document.querySelector("#build-info")?.textContent?.trim() ?? null,
      events: (window.__trace ?? []).splice(0, 40),
    };
  });

page.on("domcontentloaded", () => log("DOMREADY", page.url()));

await page.addInitScript(() => {
  window.__trace = [];
  const push = (entry) => {
    window.__trace.push(entry);
    if (window.__trace.length > 200) window.__trace.shift();
  };
  document.addEventListener(
    "click",
    (event) => {
      const row = event.target.closest?.("[data-refit],[data-captain],[data-cancel-mission],#set-sail-btn,.screen-tab");
      push({
        e: "click",
        on: row ? (row.dataset.refit ?? row.dataset.captain ?? row.dataset.cancelMission ?? row.id ?? row.dataset.screen) : event.target.id || event.target.className,
      });
    },
    true,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key.length === 1 || event.key === "Escape") push({ e: "key", k: event.key });
    },
    true,
  );
});

let last = "";
setInterval(async () => {
  try {
    const snap = await snapshot();
    const body = JSON.stringify(snap);
    // Only log when something the bugs are about actually changed, plus always the events.
    const shape = JSON.stringify({ ...snap, events: undefined });
    if (body !== last && (shape !== last || (snap.events ?? []).length)) {
      last = body;
      log("SNAP", snap);
    }
  } catch {
    /* the page is between navigations */
  }
}, 2000);

let shot = 0;
setInterval(async () => {
  try {
    shot += 1;
    await page.screenshot({ path: `${SHOTS}/${String(shot).padStart(4, "0")}.png` });
    if (shot % 10 === 0) log("SHOT", { n: shot });
  } catch {
    /* nothing to paint */
  }
}, 3000);

await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
log("READY", "el navegador esta listo: reproduce el bug y avisame");

// Stay alive until the player or the parent closes it.
await new Promise(() => {});
