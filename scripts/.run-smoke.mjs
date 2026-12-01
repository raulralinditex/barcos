import { chromium } from "playwright";
const orig = chromium.launch.bind(chromium);
chromium.launch = (opts = {}) => orig({ channel: "chrome", ...opts });
await import(process.argv[2]);
