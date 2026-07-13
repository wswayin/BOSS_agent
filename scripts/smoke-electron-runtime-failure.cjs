const { spawnSync } = require("node:child_process");
const { resolve } = require("node:path");
const electronPath = require("electron");

const result = spawnSync(electronPath, [resolve(__dirname, "smoke-electron-runtime.cjs")], {
  cwd: resolve(__dirname, ".."),
  env: {
    ...process.env,
    BOSS_TEST_FORCE_NODE_SQLITE_MISSING: "1"
  },
  encoding: "utf8",
  windowsHide: true
});

if (result.status === 0) {
  throw new Error(
    `Electron runtime smoke must fail when node:sqlite is forced unavailable.\nstdout: ${result.stdout}\nstderr: ${result.stderr}`
  );
}

if (!`${result.stderr}\n${result.stdout}`.includes("BOSS_FORCED_NODE_SQLITE_MISSING")) {
  throw new Error(
    `Electron runtime failure smoke did not report the forced node:sqlite error.\nstdout: ${result.stdout}\nstderr: ${result.stderr}`
  );
}

console.log("Electron runtime failure-path smoke passed.");
