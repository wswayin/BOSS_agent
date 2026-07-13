const { existsSync } = require("node:fs");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { dirname, join, resolve } = require("node:path");
const { spawn } = require("node:child_process");
const asar = require("@electron/asar");

const root = process.cwd();
const packagedExe = process.argv[2] || resolve(root, "out", "win-unpacked", "BOSS Agent.exe");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  if (process.platform !== "win32") {
    throw new Error("Packaged Electron smoke requires a Windows runner; refusing to report a skipped release gate as success.");
  }

  if (!existsSync(packagedExe)) {
    throw new Error(`Packaged Electron smoke failed: executable not found at ${packagedExe}`);
  }
  assertPackagedAsar();

  const userDataDir = await mkdtemp(join(tmpdir(), "boss-agent-packaged-smoke-"));

  try {
    const result = await runPackagedSmoke(userDataDir);
    if (result.code !== 0) {
      throw new Error(
        `Packaged Electron smoke failed with exit code ${result.code}.\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}`
      );
    }

    if (!result.stdout.includes("Packaged Electron smoke passed")) {
      throw new Error(
        `Packaged Electron smoke did not print the success marker.\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}`
      );
    }

    process.stdout.write(result.stdout);
    process.stderr.write(result.stderr);
  } finally {
    await rm(userDataDir, { recursive: true, force: true });
  }
}

function assertPackagedAsar() {
  const resourcesDir = join(dirname(packagedExe), "resources");
  const appAsarPath = join(resourcesDir, "app.asar");
  const unpackedRuntimeEntry = join(
    resourcesDir,
    "app.asar.unpacked",
    "dist-desktop-runtime",
    "orchestrator",
    "ceoOrchestrator.js"
  );

  if (!existsSync(appAsarPath)) {
    throw new Error(`Packaged Electron smoke failed: app.asar was not created at ${appAsarPath}`);
  }
  if (!existsSync(unpackedRuntimeEntry)) {
    throw new Error(`Packaged Electron smoke failed: desktop runtime was not unpacked at ${unpackedRuntimeEntry}`);
  }

  const appFiles = new Set(asar.listPackage(appAsarPath).map((entry) => entry.replace(/\\/g, "/")));
  for (const requiredFile of ["/assets/app-icon.ico", "/config/default-agents.json", "/dist/index.html"]) {
    if (!appFiles.has(requiredFile)) {
      throw new Error(`Packaged Electron smoke failed: ${requiredFile} was not packaged in app.asar.`);
    }
  }

  const icon = asar.extractFile(appAsarPath, "assets/app-icon.ico");
  assertIcoHeader(icon, "assets/app-icon.ico inside app.asar");
}

function assertIcoHeader(icon, label) {
  const reserved = icon.readUInt16LE(0);
  const type = icon.readUInt16LE(2);
  const count = icon.readUInt16LE(4);

  if (reserved !== 0 || type !== 1 || count < 1) {
    throw new Error(`Packaged Electron smoke failed: invalid ICO header in ${label}`);
  }
}

function runPackagedSmoke(userDataDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(packagedExe, ["--boss-agent-smoke-packaged"], {
      env: {
        ...process.env,
        BOSS_AGENT_SMOKE_USER_DATA_DIR: userDataDir,
        ELECTRON_ENABLE_LOGGING: "1"
      },
      windowsHide: true
    });

    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error(`Packaged Electron smoke timed out for ${packagedExe}`));
    }, 30_000);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      resolve({ code, stdout, stderr });
    });
  });
}
