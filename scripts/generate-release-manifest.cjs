const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { createReadStream, existsSync, readFileSync, statSync } = require("node:fs");
const { writeFile } = require("node:fs/promises");
const { basename, resolve, relative } = require("node:path");
const asar = require("@electron/asar");

const root = process.cwd();
const packageJson = require(resolve(root, "package.json"));
const outputDir = resolve(root, "out");
const productName = packageJson.build?.productName || packageJson.name;
const version = packageJson.version;

const manifestPath = process.argv[2] || resolve(outputDir, "release-manifest.json");
const installerPath = resolve(outputDir, installerFileName());
const installerBlockmapPath = `${installerPath}.blockmap`;
const installerChecksumPath = `${installerPath}.sha256`;
const unpackedExePath = resolve(outputDir, "win-unpacked", `${productName}.exe`);
const appAsarPath = resolve(outputDir, "win-unpacked", "resources", "app.asar");
const unpackedRuntimeProbePath = resolve(
  outputDir,
  "win-unpacked",
  "resources",
  "app.asar.unpacked",
  "dist-desktop-runtime",
  "orchestrator",
  "ceoOrchestrator.js"
);

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  const checksum = readInstallerChecksum();
  const installer = await artifact("windows-nsis-installer", installerPath);
  if (installer.sha256 !== checksum.sha256) {
    throw new Error(
      `Release manifest failed: installer checksum mismatch. Expected ${checksum.sha256}, computed ${installer.sha256}.`
    );
  }

  const requiredAsarEntries = assertRequiredAsarEntries();
  const artifacts = [
    installer,
    await artifact("windows-nsis-blockmap", installerBlockmapPath),
    await artifact("windows-nsis-installer-sha256", installerChecksumPath),
    await artifact("windows-unpacked-exe", unpackedExePath),
    await artifact("electron-app-asar", appAsarPath),
    await artifact("electron-unpacked-runtime-probe", unpackedRuntimeProbePath)
  ];

  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    package: {
      name: packageJson.name,
      productName,
      version,
      appId: packageJson.build?.appId || null,
      private: Boolean(packageJson.private)
    },
    build: {
      platform: "win32",
      arch: process.arch,
      electronMain: packageJson.main,
      asar: packageJson.build?.asar !== false,
      asarUnpack: packageJson.build?.asarUnpack || [],
      installerTarget: "nsis",
      signed: false
    },
    git: gitInfo(),
    verification: {
      smokeScripts: ["smoke:electron-packaged", "smoke:win-installer-artifact"],
      checksumSource: toRelative(installerChecksumPath),
      installerChecksumMatches: true,
      requiredAsarEntries
    },
    artifacts
  };

  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(
    `Release manifest written: ${JSON.stringify({
      manifest: manifestPath,
      artifacts: artifacts.length,
      installerSha256: installer.sha256
    })}`
  );
}

async function artifact(kind, filename) {
  if (!existsSync(filename)) {
    throw new Error(`Release manifest failed: required artifact not found at ${filename}`);
  }

  const stats = statSync(filename);
  return {
    kind,
    path: toRelative(filename),
    fileName: basename(filename),
    bytes: stats.size,
    sha256: await sha256File(filename)
  };
}

function readInstallerChecksum() {
  if (!existsSync(installerChecksumPath)) {
    throw new Error(`Release manifest failed: installer checksum file not found at ${installerChecksumPath}`);
  }

  const text = readFileSync(installerChecksumPath, "utf8").trim();
  const [sha256, fileName] = text.split(/\s+/);
  if (!/^[a-f0-9]{64}$/i.test(sha256)) {
    throw new Error(`Release manifest failed: invalid installer checksum in ${installerChecksumPath}`);
  }
  if (fileName !== basename(installerPath)) {
    throw new Error(
      `Release manifest failed: checksum file names ${fileName}, expected ${basename(installerPath)}.`
    );
  }

  return { sha256: sha256.toLowerCase(), fileName };
}

function installerFileName() {
  const template = packageJson.build?.win?.artifactName || `${productName}-Setup-${version}.exe`;
  return template
    .replace(/\$\{version\}/g, version)
    .replace(/\$\{ext\}/g, "exe")
    .replace(/\$\{name\}/g, packageJson.name)
    .replace(/\$\{productName\}/g, productName);
}

function assertRequiredAsarEntries() {
  if (!existsSync(appAsarPath)) {
    throw new Error(`Release manifest failed: app.asar not found at ${appAsarPath}`);
  }

  const requiredEntries = [
    "/assets/app-icon.ico",
    "/assets/app-icon.png",
    "/config/default-agents.json",
    "/dist/index.html",
    "/dist-electron/main.js",
    "/package.json"
  ];
  const appFiles = new Set(asar.listPackage(appAsarPath).map((entry) => entry.replace(/\\/g, "/")));
  const missing = requiredEntries.filter((entry) => !appFiles.has(entry));
  if (missing.length > 0) {
    throw new Error(`Release manifest failed: missing required app.asar entries: ${missing.join(", ")}`);
  }

  return requiredEntries;
}

function gitInfo() {
  const status = git(["status", "--porcelain"]);
  return {
    branch: git(["rev-parse", "--abbrev-ref", "HEAD"]),
    commit: git(["rev-parse", "HEAD"]),
    shortCommit: git(["rev-parse", "--short=12", "HEAD"]),
    dirty: Boolean(status),
    changedPathCount: status ? status.split(/\r?\n/).filter(Boolean).length : 0
  };
}

function git(args) {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim();
  } catch {
    return null;
  }
}

function sha256File(filename) {
  return new Promise((resolveHash, reject) => {
    const hash = createHash("sha256");
    const stream = createReadStream(filename);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolveHash(hash.digest("hex")));
  });
}

function toRelative(filename) {
  return relative(root, filename).replace(/\\/g, "/");
}
