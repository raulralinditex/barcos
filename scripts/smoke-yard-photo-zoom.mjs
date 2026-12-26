import { chromium } from "playwright";

/**
 * Browser smoke for S228-F: the port painting opens whole on a click.
 *
 * The player asked for it (verbatim): "la imagen de cada astillero en el bat de astillero de la
 * pantalla de astillero, si le clecla el raton se hace grande". The zoom was wired to the hull's
 * photo only, so the port's painting was the one picture of the screen that could not be opened.
 *
 * The smoke opens the shipyard on the "astillero" tab, finds the port painting, and measures the
 * three things the rule says: a click opens it (the figure takes `is-zoomed` and the image is drawn
 * larger than its frame), another click closes it, and Escape closes it too.
 */

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, locale: "es-AR" });

const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

await page.addInitScript(() => {
  localStorage.setItem("barcos:lang:v1", "es");
});

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

await page.goto("http://localhost:8765/index.html#astillero:puerto-casa", { waitUntil: "networkidle" });
await page.waitForTimeout(900);

// The room of the yard's own panel, and the painting in it.
const figure = page.locator("#fort-figure");
const photo = page.locator("#fort-photo");

const visible = await figure.isVisible().catch(() => false);
check(visible, "S228-F: the yard's panel must show her painting (a port with a painting assigned)");

if (visible) {
  const zoomed = () => figure.evaluate((node) => node.classList.contains("is-zoomed"));
  const size = async () => photo.boundingBox();

  const before = await size();
  check(!(await zoomed()), "S228-F: the painting must start closed");

  await photo.click();
  await page.waitForTimeout(300);
  check(await zoomed(), "S228-F: a click on the painting must open it");
  const opened = await size();
  check(
    Boolean(opened) && Boolean(before) && opened.height > before.height,
    `S228-F: opened it must be drawn bigger (${JSON.stringify(before)} -> ${JSON.stringify(opened)})`,
  );

  await photo.click();
  await page.waitForTimeout(300);
  check(!(await zoomed()), "S228-F: another click must close it");

  await photo.click();
  await page.waitForTimeout(200);
  check(await zoomed(), "S228-F: the painting must open again");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);
  check(!(await zoomed()), "S228-F: Escape must close it");
}

console.log(JSON.stringify({ failures, errors }, null, 2));
if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-yard-photo-zoom: all checks passed");

await browser.close();
