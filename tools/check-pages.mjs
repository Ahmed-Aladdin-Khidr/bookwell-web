// Exercise actual Pages rewrites/headers using the pinned Wrangler runtime, not a routing imitation.
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:9440";
try {
  await fetch(origin, { signal: AbortSignal.timeout(500) });
  throw Error("Owned hosting-test port is busy; do not stop another listener");
} catch (error) {
  if (error.message?.includes("port is busy")) throw error;
}
assert.ok(
  fs.existsSync("dist/index.html"),
  "Build the site before hosting acceptance",
);
const processHandle = spawn(
  process.execPath,
  [
    "node_modules/wrangler/bin/wrangler.js",
    "pages",
    "dev",
    "dist",
    "--ip",
    "127.0.0.1",
    "--port",
    "9440",
    "--log-level",
    "error",
  ],
  {
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let logs = "";
for (const stream of [processHandle.stdout, processHandle.stderr])
  stream.on("data", (value) => {
    logs = (logs + value.toString()).slice(-4000);
  });
const exited = once(processHandle, "exit");
try {
  const deadline = Date.now() + 45000;
  while (true) {
    if (processHandle.exitCode !== null)
      throw Error("Owned Pages runtime exited: " + logs);
    try {
      const ready = await fetch(origin + "/app/", {
        signal: AbortSignal.timeout(500),
      });
      if (ready.ok) break;
    } catch {}
    if (Date.now() > deadline)
      throw Error("Owned Pages runtime did not become ready: " + logs);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  for(const step of ['01-open-safari','02-more-menu','03-share','04-view-more','05-add-to-home-screen','06-confirm-add']) {
    const response=await fetch(origin+'/app/install/iphone/'+step+'.webp');
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type')||'',/image\/webp/);
    const bytes=new Uint8Array(await response.arrayBuffer());
    assert.equal(new TextDecoder().decode(bytes.slice(0,4)),'RIFF');
    assert.equal(new TextDecoder().decode(bytes.slice(8,12)),'WEBP');
  }
  const appHtml=await (await fetch(origin+'/app/')).text();
  const manifestHref=/rel="manifest" href="([^"]+)"/.exec(appHtml)?.[1];
  assert.ok(manifestHref,'App manifest must be linked from built HTML');
  const manifestResponse=await fetch(origin+manifestHref);
  assert.match(manifestResponse.headers.get('content-type')||'',/json|manifest/);
  const manifest=await manifestResponse.json();
  assert.equal(manifest.id,'/app/');assert.equal(manifest.start_url,'/app/');assert.equal(manifest.scope,'/');assert.equal(manifest.display,'standalone');
  for(const size of [192,512]){
    const icon=manifest.icons.find(item=>item.sizes===`${size}x${size}`);assert.ok(icon);
    const response=await fetch(origin+icon.src);assert.equal(response.status,200);
    const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size);
  }
  const sw=await fetch(origin+'/service-worker.js');assert.equal(sw.status,200);assert.match(sw.headers.get('content-type')||'',/javascript/);assert.equal(sw.headers.get('service-worker-allowed'),'/');assert.match(sw.headers.get('cache-control')||'',/no-store/);
  const offline=await fetch(origin+'/offline.html');assert.equal(offline.status,200);assert.ok((await offline.text()).includes('data-bookwell-public-offline="1"'));
  for (const path of [
    "/app/",
    "/app/clinics/",
    "/app/platform/",
    "/ar/app/",
    "/ar/app/clinics/",
    "/ar/app/platform/",
  ]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 200, path);
    assert.match(
      response.headers.get("content-type") || "",
      /text\/html/,
      path,
    );
    assert.match(response.headers.get("cache-control") || "", /no-store/, path);
    assert.match(response.headers.get("x-robots-tag") || "", /noindex/, path);
    const html = await response.text();
    assert.ok(html.includes('id="root"'), path);
    assert.ok(!html.includes("__test="), path);
  }
  for (const path of ["/", "/app", "/ar/app"]) {
    const response = await fetch(origin + path, { redirect: "manual" });
    assert.equal(response.status, 302, path);
    assert.ok(
      response.headers
        .get("location")
        ?.endsWith(path === "/" ? "/app/" : path + "/"),
      path,
    );
  }
  const html = fs.readFileSync("dist/index.html", "utf8"),
    assets = [...html.matchAll(/(?:src|href)="(\/app\/assets\/[^\"]+)"/g)].map(
      (match) => match[1],
    );
  assert.ok(assets.some((path) => path.endsWith(".js")));
  assert.ok(assets.some((path) => path.endsWith(".css")));
  for (const path of assets) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.ok(
      !response.headers.get("content-type")?.includes("text/html"),
      path,
    );
    assert.equal(
      await response.text(),
      fs.readFileSync("dist/" + path.slice("/app/".length), "utf8"),
      path,
    );
  }
  for (const file of [
    "bookwell.svg",
    "favicon.svg",
    "icon-512.png",
    "icon-192.png",
    "apple-touch-icon.png",
    "manifest.json",
  ]) {
    const response = await fetch(origin + "/app/brand/" + file);
    assert.equal(response.status, 200, file);
    assert.ok(
      !response.headers.get("content-type")?.includes("text/html"),
      file,
    );
    assert.deepEqual(
      Buffer.from(await response.arrayBuffer()),
      fs.readFileSync("dist/brand/" + file),
      file,
    );
  }
  console.log(
    "Actual Pages runtime: EN/AR deep links, private headers, redirects, JS/CSS and brand assets passed. No identity/API requests.",
  );
} finally {
  if (processHandle.exitCode === null) processHandle.kill("SIGTERM");
  await Promise.race([
    exited,
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  if (processHandle.exitCode === null) {
    processHandle.kill("SIGKILL");
    await exited;
  }
}
