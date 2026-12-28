import { chromium, webkit, firefox, type Browser } from "playwright";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
export const engines = [
  "chromium",
  "firefox",
  "webkit",
  "chromiumPlain",
  "firefoxPlain",
] as const;
export type Engine = (typeof engines)[number];
export async function launch(name: Engine): Promise<Browser> {
  const timeout = 15000;
  if (name === "firefox" || name === "firefoxPlain") {
    const home = resolve(".work/r02-firefox");
    for (const folder of ["Application Support", "Caches"])
      await mkdir(resolve(home, "Library", folder, "Firefox"), {
        recursive: true,
      });
    return firefox.launch({
      timeout,
      firefoxUserPrefs:
        name === "firefox"
          ? {
              "media.peerconnection.ice.obfuscate_host_addresses": false,
              "media.peerconnection.ice.loopback": true,
            }
          : {},
      env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home },
    });
  }
  if (name === "webkit") return webkit.launch({ timeout });
  return chromium.launch({
    timeout,
    args:
      name === "chromium"
        ? ["--disable-features=WebRtcHideLocalIpsWithMdns"]
        : [],
  });
}
