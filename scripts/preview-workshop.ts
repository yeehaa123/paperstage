// Serve the packaged version, never arbitrary paths on the host.
import { workshop } from "../lib/workshop.js";
import { paperstageScript } from "../src/index";
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 8202,
  fetch(request) {
    const path = new URL(request.url).pathname;
    const send = (body: BodyInit, type: string) =>
      new Response(body, { headers: { "content-type": type } });
    if (path === "/paperstage/workshop")
      return send(workshop.html, "text/html; charset=utf-8");
    if (path === "/paperstage/workshop.js")
      return send(workshop.script, "text/javascript");
    if (path === "/paperstage/paperstage.js")
      return send(paperstageScript, "text/javascript");
    const key = path.match(/^\/paperstage\/art\/([\w-]+\.(?:svg|webp))$/)?.[1];
    if (key && Object.hasOwn(workshop.art, key))
      return send(
        Buffer.from(workshop.art[key]!, "base64"),
        key.endsWith(".svg") ? "image/svg+xml" : "image/webp",
      );
    return new Response("Not found", { status: 404 });
  },
});
console.log(new URL("/paperstage/workshop", server.url).href);
