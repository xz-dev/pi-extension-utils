import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const patchManifest = JSON.parse(await readFile(join(packageRoot, "patches/pi-subagents-0.83.1/manifest.json"), "utf8"));
const spec = `private-inquiry-subagents-runtime@git+https://github.com/nicobailon/pi-subagents.git#${patchManifest.commit}`;
// npm is npm.cmd on Windows, which execFile cannot start; run npm's CLI through Node.
const npm = (args, options) =>
  process.env.npm_execpath
    ? execFileAsync(process.execPath, [process.env.npm_execpath, ...args], options)
    : execFileAsync("npm", args, options);

// The root package declares this runtime as an optional peer. Current npm can
// treat an explicit same-name install in that root as already satisfied even
// when it is absent, so build a small isolated consumer and copy the exact
// production closure into the development checkout.
const temp = await mkdtemp(join(process.platform === "win32" ? tmpdir() : "/var/tmp", "piu-private-runtime-setup-"));
try {
  await writeFile(join(temp, "package.json"), '{"name":"piu-private-runtime-setup","private":true,"type":"module"}\n');
  await npm([
    "install",
    "--omit=dev",
    "--no-save",
    "--no-package-lock",
    "--no-audit",
    "--no-fund",
    spec,
  ], { cwd: temp, timeout: 300_000, maxBuffer: 8 * 1024 * 1024 });

  const tempModules = join(temp, "node_modules");
  const source = join(tempModules, "private-inquiry-subagents-runtime");
  const target = join(packageRoot, "node_modules", "private-inquiry-subagents-runtime");
  await rm(target, { recursive: true, force: true });
  await mkdir(dirname(target), { recursive: true });
  await cp(source, target, { recursive: true });

  // Keep the runtime's production closure inside its own node_modules so the
  // copy cannot overwrite or weaken the repository's normal dependency tree.
  for (const entry of await readdir(tempModules)) {
    if (entry === "private-inquiry-subagents-runtime" || entry === ".bin" || entry.startsWith(".package-lock")) continue;
    await cp(join(tempModules, entry), join(target, "node_modules", entry), { recursive: true });
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}

await execFileAsync(process.execPath, [join(packageRoot, "scripts/prepare-private-runtime.mjs"), "--required"], {
  cwd: packageRoot,
  timeout: 30_000,
  maxBuffer: 1024 * 1024,
});
console.error(`Prepared optional private-inquiry runtime ${patchManifest.version} (${patchManifest.commit}).`);
