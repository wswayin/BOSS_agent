const { createHash } = require("node:crypto");
const { createReadStream, existsSync, openSync, readSync, closeSync, statSync } = require("node:fs");
const { writeFile } = require("node:fs/promises");
const { basename, resolve } = require("node:path");

const root = process.cwd();
const packageJson = require(resolve(root, "package.json"));
const installerPath =
  process.argv[2] || resolve(root, "out", `BOSS-Agent-Setup-${packageJson.version}.exe`);

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  if (process.platform !== "win32") {
    throw new Error("Windows installer artifact smoke requires a Windows runner; refusing to report a skipped release gate as success.");
  }

  if (!existsSync(installerPath)) {
    throw new Error(`Windows installer artifact smoke failed: installer not found at ${installerPath}`);
  }

  const stats = statSync(installerPath);
  if (stats.size < 10 * 1024 * 1024) {
    throw new Error(`Windows installer artifact smoke failed: installer is unexpectedly small (${stats.size} bytes).`);
  }

  assertPortableExecutable(installerPath);
  const sha256 = await sha256File(installerPath);
  const checksumPath = `${installerPath}.sha256`;
  await writeFile(checksumPath, `${sha256}  ${basename(installerPath)}\n`, "utf8");

  console.log(
    `Windows installer artifact smoke passed: ${JSON.stringify({
      installer: installerPath,
      bytes: stats.size,
      sha256Path: checksumPath
    })}`
  );
}

function assertPortableExecutable(filename) {
  const fd = openSync(filename, "r");
  try {
    const mz = Buffer.alloc(64);
    readSync(fd, mz, 0, mz.length, 0);
    if (mz[0] !== 0x4d || mz[1] !== 0x5a) {
      throw new Error("missing MZ header");
    }

    const peOffset = mz.readUInt32LE(0x3c);
    const pe = Buffer.alloc(4);
    readSync(fd, pe, 0, pe.length, peOffset);
    if (pe.toString("ascii") !== "PE\u0000\u0000") {
      throw new Error("missing PE header");
    }
  } catch (error) {
    throw new Error(
      `Windows installer artifact smoke failed: invalid PE executable at ${filename}. ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  } finally {
    closeSync(fd);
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
