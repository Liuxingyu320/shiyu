import { readFileSync } from "node:fs";
import { BrowserPair } from "./guests.mjs";
import { incoming } from "./rehearsal.mjs";
import { avatar, waterside } from "../public/ui.mjs";
import { studioHeaders } from "../server.mjs";

// Both views use a reserved, synthetic origin, handled entirely in memory.
// The guest has no bridge, no hosted model, and cannot see the editable reply.
const origin = "https://practice.invalid";
const entry = { origin, url: origin + "/" };
export function practicePair() {
  const pair = new BrowserPair({ taqu: entry, muse: entry });
  for (const slot of [pair.taqu, pair.muse]) {
    const { store } = slot;
    const background = slot === pair.muse;
    store.protocol.handle("https", (request) => {
      const url = request.url;
      if (request.method !== "GET" || (url !== entry.url && url !== origin + "/sample.css"))
        return new Response(null, { status: 404 });
      if (background)
        return new Response("<!doctype html><title>Local fixture</title>", { headers: studioHeaders("text/html") });
      const css = url.endsWith(".css");
      const source = readFileSync(new URL(css ? "sample.css" : "sample.html", import.meta.url), "utf8");
      const content = css ? source : source
        .replaceAll("{{avatar}}", avatar({ avatar: 3 }, 42))
        .replace("{{incoming}}", incoming)
        .replace("{{landscape}}", waterside);
      return new Response(content, {
        headers: studioHeaders(css ? "text/css" : "text/html"),
      });
    });
    slot.view.webContents.once("destroyed", () => store.protocol.unhandle("https"));
  }
  return pair;
}
