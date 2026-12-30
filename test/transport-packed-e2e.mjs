// Packed production-only transport install: lifecycle scripts run, the optional
// private runtime is absent, and both public transport subpaths import.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const repoRoot = resolve(import.meta.dirname, "..");
const npm = (args, options) =>
  process.env.npm_execpath
    ? execFileAsync(process.execPath, [process.env.npm_execpath, ...args], options)
    : execFileAsync("npm", args, options);

const root = await mkdtemp(join(process.platform === "win32" ? tmpdir() : "/var/tmp", "piu-transport-packed-"));
try {
  const packDir = join(root, "pack");
  const installRoot = join(root, "install");
  await Promise.all([mkdir(packDir, { recursive: true }), mkdir(installRoot, { recursive: true })]);
  await npm(["run", "build:dist"], { cwd: repoRoot, timeout: 120_000 });
  const { stdout } = await npm(["pack", "--json", "--pack-destination", packDir], {
    cwd: repoRoot,
    timeout: 120_000,
    maxBuffer: 1024 * 1024,
  });
  const [{ filename }] = Object.values(JSON.parse(stdout));
  const tarball = join(packDir, filename);
  const tarballSpec = `file:${tarball}`;
  await writeFile(join(installRoot, "package.json"), `${JSON.stringify({
    name: "piu-transport-packed-consumer",
    private: true,
    type: "module",
    allowScripts: { [tarballSpec]: true },
  }, null, 2)}\n`);
  await npm([
    "install",
    "--omit=dev",
    "--no-audit",
    "--no-fund",
    tarballSpec,
  ], { cwd: installRoot, timeout: 300_000, maxBuffer: 16 * 1024 * 1024 });

  await assert.rejects(
    access(join(installRoot, "node_modules", "private-inquiry-subagents-runtime")),
    "transport-only install must not contain the optional private runtime",
  );
  const { stdout: imports } = await execFileAsync(process.execPath, ["--input-type=module", "--eval", `
import assert from "node:assert/strict";
const transport = await import("pi-extension-utils/transport");
const progress = await import("pi-extension-utils/transport/progress");
assert.equal(typeof transport.createRequestCompressionFetch, "function");
assert.equal(typeof transport.createEnvironmentProxyFetch, "function");
assert.equal(typeof transport.getWebSocketCompressionPolicy, "function");
assert.equal(transport.transportLabel("SSE", "gzip, br"), "SSE");
assert.equal(transport.directionalTransportLabel("SSE", { upload: "zstd", download: "gzip" }), "SSE ↑Zstd ↓gzip");
assert.equal(transport.directionalTransportLabel("WS/full", { bidirectional: "deflate" }), "WS/full ⇄DEFLATE");
assert.equal(typeof progress.createRequestProgress, "function");
assert.equal(typeof progress.observeRequestDispatch, "function");
console.log("transport-imports-ok");
`], { cwd: installRoot, timeout: 30_000 });
  assert.match(imports, /transport-imports-ok/);
  console.log(JSON.stringify({ ok: true, packed: filename }));
} finally {
  await rm(root, { recursive: true, force: true });
}
