import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, firefox, webkit } from "playwright";

export const configs = [
  { engine: "chromium", mode: "default" },
  { engine: "chromium", mode: "lab" },
  { engine: "firefox", mode: "default" },
  { engine: "firefox", mode: "lab" },
  { engine: "webkit", mode: "default" },
] as const;
export type Config = (typeof configs)[number];

export async function launch({ engine, mode }: Config) {
  const timeout = 15000;
  if (engine === "firefox") {
    const profileHome = resolve(`.work/firefox-${mode}`);
    for (const folder of ["Application Support", "Caches"]) {
      await mkdir(resolve(profileHome, "Library", folder, "Firefox"), {
        recursive: true,
      });
    }
    return firefox.launch({
      timeout,
      env: {
        ...process.env,
        HOME: profileHome,
        CFFIXED_USER_HOME: profileHome,
      },
      firefoxUserPrefs:
        mode === "lab"
          ? {
              "media.peerconnection.ice.obfuscate_host_addresses": false,
              "media.peerconnection.ice.loopback": true,
            }
          : {},
    });
  }
  if (engine === "webkit") return webkit.launch({ timeout });
  return chromium.launch({
    timeout,
    args:
      mode === "lab" ? ["--disable-features=WebRtcHideLocalIpsWithMdns"] : [],
  });
}
