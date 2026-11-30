import { chromium } from "playwright";

// S46: purchases stay in the shipyard; sailing uses the fleet as saved.
const browser = await chromium.launch();
const failures = [];
const errors = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const expectations = {
  es: { add: "Añadir a la flota", sail: "Zarpar", notice: "Golden Hind añadida a la flota." },
  en: { add: "Add to fleet", sail: "Set sail", notice: "Golden Hind added to the fleet." },
};

try {
  for (const [language, width] of [["es", 1400], ["en", 1500]]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 }, locale: language });
    page.on("pageerror", (error) => errors.push(`${language}: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(`${language}: ${message.text()}`);
    });
    await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
    await page.evaluate((lang) => {
      localStorage.clear();
      localStorage.setItem("barcos:lang:v1", lang);
      localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 40000 }));
    }, language);
    await page.reload({ waitUntil: "networkidle" });

    const add = page.locator("#launch-btn");
    // S98/S105: the footer shows only what the room needs, and "Zarpar" belongs to the Flota
    // room. The screen opens on Comprar, where the button exists but is hidden — reading it
    // from here was reading a control the player cannot see.
    await page.click('.screen-tab[data-screen="flota"]');
    await page.waitForTimeout(150);
    const sail = page.locator("#set-sail-btn");
    check((await add.textContent())?.trim() === expectations[language].add, `${language}: add button label`);
    const hasSail = (await sail.count()) === 1 && (await sail.isVisible());
    check(hasSail, `${language}: set-sail button is not on screen in the fleet room`);
    check(await page.locator("#sail-dialog").count() === 0, `${language}: launch dialog must be removed`);
    if (hasSail) {
      check((await sail.textContent())?.trim() === expectations[language].sail, `${language}: sail button label`);
      check(await sail.isDisabled(), `${language}: empty fleet must not sail`);
      check(await sail.evaluate((el) => !!el.closest(".footer .launch")), `${language}: sail button belongs in the footer actions`);
      check(await sail.evaluate((el) => !el.closest(".fleet-bar")), `${language}: sail button must leave the fleet panel`);
      check(await sail.evaluate((el) => el.parentElement === document.querySelector("#launch-btn")?.parentElement), `${language}: sail shares the add action`);
      // "Reiniciar" lives in the top bar, next to the language picker (it left the footer).
      check(await page.evaluate(() => document.querySelector("#erase-btn")?.parentElement === document.querySelector("#lang-select")?.closest(".topbar-actions")), `${language}: restart sits next to the language picker`);
      check((await page.locator("#erase-btn").textContent())?.trim() === (language === "es" ? "Reiniciar" : "Restart"), `${language}: restart button label`);
    }

    const layout = await page.evaluate(() => {
      const bar = document.querySelector(".topbar");
      const children = [...bar.children].map((el) => el.getBoundingClientRect());
      return { overflow: children.some((rect) => rect.left < 0 || rect.right > innerWidth),
        overlap: children.some((rect, i) => children.slice(i + 1).some((other) =>
          rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top)) };
    });
    check(!layout.overflow && !layout.overlap, `${language}: topbar layout at ${width}px`);

    // The name field and the add button live in the Comprar room, so the visit to the fleet
    // room ends here: the scenario buys from where the player buys.
    await page.click('.screen-tab[data-screen="comprar"]');
    await page.waitForTimeout(150);
    await page.fill("#ship-name", "Golden Hind");
    const price = await page.evaluate(() => Number(document.querySelector("#price-total").textContent.replace(/\D/g, "")));
    check(!(await add.isDisabled()), `${language}: affordable ship can be added`);
    await add.focus();
    check(await add.evaluate((el) => document.activeElement === el), `${language}: add button is keyboard reachable`);
    await page.keyboard.press("Enter");
    const saved = await page.evaluate(() => ({
      fleet: JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null"),
      game: JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null"),
      openDialogs: document.querySelectorAll("dialog[open]").length,
      notice: document.querySelector('[role="status"]')?.textContent.trim(),
    }));
    check(page.url().endsWith("/index.html"), `${language}: purchase stays in shipyard`);
    check(saved.openDialogs === 0, `${language}: purchase opens no dialog`);
    check(saved.notice === expectations[language].notice, `${language}: named purchase notice`);
    const otherLanguage = language === "es" ? "en" : "es";
    await page.selectOption("#lang-select", otherLanguage);
    check((await page.locator("#purchase-notice").textContent()).trim() === expectations[otherLanguage].notice, `${language}: purchase notice follows language changes`);
    await page.selectOption("#lang-select", language);
    check(saved.fleet?.ships.length === 1 && saved.fleet.ships[0].name === "Golden Hind" && saved.fleet.captainId === saved.fleet.ships[0].id, `${language}: purchase saves captain`);
    check(Math.round(saved.fleet?.ships[0]?.paidGold) === price && Math.abs(saved.game?.gold - (40000 - saved.fleet?.ships[0]?.paidGold)) < 1e-8, `${language}: purchase charges exact price`);

    if (hasSail) {
      // Sailing is the Flota room's action now (S105): the buy room hides it on purpose.
      await page.click('.screen-tab[data-screen="flota"]');
      await page.waitForTimeout(150);
      check(!(await sail.isDisabled()), `${language}: first purchase enables sailing`);
      await page.reload({ waitUntil: "networkidle" });
      await page.click('.screen-tab[data-screen="flota"]');
      await page.waitForTimeout(150);
      check(!(await sail.isDisabled()), `${language}: saved fleet enables sailing on reload`);
      await sail.focus();
      check(await sail.evaluate((el) => document.activeElement === el), `${language}: sail button is keyboard reachable`);
      await Promise.all([page.waitForURL("**/sea.html"), page.keyboard.press("Enter")]);
      check((await page.locator("#hud-ship-name").textContent()).startsWith("Golden Hind"), `${language}: sea uses saved captain`);
    }
    await page.close();
  }

  // A purchase must revalidate the remaining purse before another click.
  const poor = await browser.newPage();
  await poor.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
  await poor.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 12000 }));
  });
  await poor.reload({ waitUntil: "networkidle" });
  // Buying lives in the Comprar tab (S99): without a fleet the yard opens there, which
  // this page already is; the click below is the purchase itself.
  await poor.click("#launch-btn");
  const beforeRetry = await poor.evaluate(() => [localStorage.getItem("barcos:fleet:v1"), localStorage.getItem("barcos:game:v1")]);
  // After a purchase the player lands on the fleet (S98): the buy button is out of the
  // room, so the revalidation is observed by going back to buying, where the purse left
  // must leave the button disabled.
  // A stray repeat click is refused by the purse check at launch (S99): no debt, no
  // second hull. The button's own disabled state is the buy room's business, observed
  // when the player returns to buying.
  await poor.locator("#launch-btn").evaluate((button) => button.click());
  await poor.locator("#launch-btn").evaluate((button) => button.click());
  const afterRetry = await poor.evaluate(() => [localStorage.getItem("barcos:fleet:v1"), localStorage.getItem("barcos:game:v1")]);
  check(JSON.stringify(beforeRetry) === JSON.stringify(afterRetry), "rejected repeat purchase must not change fleet or purse");
  await poor.click('.screen-tab[data-screen="comprar"]');
  check(await poor.locator("#launch-btn").isDisabled(), "remaining purse must disable an unaffordable repeat purchase");
  await poor.close();

  // The footer sail button must respect the fleet panel and captain selection.
  const fleetPage = await browser.newPage();
  await fleetPage.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
  await fleetPage.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 40000 }));
  });
  await fleetPage.reload({ waitUntil: "networkidle" });
  // Buying lives in the Comprar tab (S99), and the fleet now lives in the Flota tab (S97).
  await fleetPage.click('.screen-tab[data-screen="comprar"]');
  await fleetPage.fill("#ship-name", "Golden Hind");
  await fleetPage.click("#launch-btn");
  await fleetPage.click('.screen-tab[data-screen="comprar"]');
  await fleetPage.fill("#ship-name", "Avispa");
  await fleetPage.click("#launch-btn");
  // S179: one captain per yard. A hull bought where a captain already commands is added to
  // her, it does not take the yard's command: "se suma a la capitana del astillero".
  const captains = await fleetPage.locator(".fleet-item.is-captain .fleet-name").allTextContents();
  check(
    captains.length === 1 && captains[0] === "Golden Hind",
    `the yard must keep one captain, Golden Hind, got ${JSON.stringify(captains)}`,
  );
  const bought = await fleetPage.evaluate(() =>
    JSON.parse(localStorage.getItem("barcos:fleet:v1")).ships.map((ship) => [ship.name, ship.commandId]),
  );
  check(
    bought.length === 2 && bought[0][1] === bought[1][1],
    `the second purchase must join the yard's captain, fleet reads ${JSON.stringify(bought)}`,
  );
  // The fleet strip lives in the Flota room (S105).
  await fleetPage.click('.screen-tab[data-screen="flota"]');
  await fleetPage.waitForTimeout(150);
  // The captain's own check is `disabled` ("the captain always sails"), so the hull whose
  // sailing can be turned off is the one that is not the captain. `.first()` picked the
  // captain and waited 30 s on a control that cannot be clicked.
  await fleetPage.locator(".fleet-item:not(.is-captain)").first().locator(".fleet-check").uncheck();
  const selected = await fleetPage.evaluate(() => JSON.parse(localStorage.getItem("barcos:fleet:v1")));
  // S179: the yard's captain is the one who commands herself, whichever order she sits in the
  // array. The check that was turned off belongs to the hull that is not her, and the captain
  // does not change because a hull was left ashore.
  const commanded = selected.ships.find((ship) => ship.commandId === ship.id);
  const ashore = selected.ships.filter((ship) => ship.commandId !== ship.id);
  check(
    selected.captainId === commanded?.id,
    `the fleet's captain must be the one who commands herself, got ${selected.captainId}`,
  );
  check(
    ashore.length === 1 && ashore[0].sails === false,
    `the hull left ashore must be the one that is not the captain, got ${JSON.stringify(ashore)}`,
  );
  await fleetPage.click('.screen-tab[data-screen="flota"]');
  await Promise.all([fleetPage.waitForURL("**/sea.html"), fleetPage.click("#set-sail-btn")]);
  // S179/S183: the hull that sails is the yard's captain, which after this purchase is Golden
  // Hind (the first one bought there). Avispa is hers and stays ashore with the check off.
  const sailing = (await fleetPage.locator("#hud-ship-name").textContent())?.trim() ?? "";
  check(
    sailing.startsWith("Golden Hind"),
    `the yard's captain must be the one that sails, the sea reads "${sailing}"`,
  );
  const world = await fleetPage.evaluate(() => {
    window.dispatchEvent(new Event("beforeunload"));
    return JSON.parse(JSON.parse(localStorage.getItem("barcos:game:v1")).world);
  });
  check(!(world.escorts ?? []).some((escort) => escort.id === selected.ships[0].id), "unchecked hull stays ashore");
  await fleetPage.close();
} finally {
  await browser.close();
}

if (errors.length) failures.push(`browser errors: ${errors.join(" | ")}`);
if (failures.length) {
  console.error(`SMOKE FAILED:\n- ${failures.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log("SMOKE OK: S46 shipyard buttons, purchase, reload and sailing (es/en)");
}
