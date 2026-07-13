const { existsSync, readFileSync } = require("node:fs");
const { cp, mkdir, rename, rm } = require("node:fs/promises");
const { join, resolve } = require("node:path");
const { spawn } = require("node:child_process");
const asar = require("@electron/asar");

const root = process.cwd();
const outputRoot = resolve(root, "out");
const appOut = join(outputRoot, "win-unpacked");
const appOutTmp = join(outputRoot, "win-unpacked.tmp");
const electronBuilderCli = require.resolve("electron-builder/out/cli/cli.js");
const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const buildInstaller = process.argv.includes("--installer");

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  const result = await run(process.execPath, electronBuilderArgs());
  if (result.code === 0) {
    return;
  }

  if (!isRenameEperm(result) || !existsSync(appOutTmp)) {
    process.exitCode = result.code || 1;
    return;
  }

  console.warn("electron-builder hit Windows EPERM during Electron directory rename; finishing unpacked dir fallback.");
  await finishUnpackedFallback();

  if (buildInstaller) {
    console.warn("Building Windows installer from finished prepackaged app fallback.");
    const installerResult = await run(process.execPath, [
      electronBuilderCli,
      "--win",
      "--prepackaged",
      appOut
    ]);
    if (installerResult.code !== 0) {
      process.exitCode = installerResult.code || 1;
    }
  }
}

function electronBuilderArgs() {
  return buildInstaller ? [electronBuilderCli, "--win"] : [electronBuilderCli, "--win", "--dir"];
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: process.env,
      shell: false,
      windowsHide: true
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      stdout += text;
      process.stdout.write(text);
    });
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr += text;
      process.stderr.write(text);
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function isRenameEperm(result) {
  const output = `${result.stdout}\n${result.stderr}`;
  return output.includes("EPERM: operation not permitted, rename") && output.includes("win-unpacked.tmp");
}

async function finishUnpackedFallback() {
  await removeInsideWorkspace(appOut);
  await retry(async () => {
    await rename(appOutTmp, appOut);
  }, "rename Electron unpacked tmp directory", 120, 500).catch(async (error) => {
    console.warn(
      `Could not rename Electron unpacked tmp directory after waiting; copying fallback instead. ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    await removeInsideWorkspace(appOut);
    await cp(appOutTmp, appOut, { recursive: true, force: true });
    await removeInsideWorkspace(appOutTmp).catch(() => undefined);
  });

  const resourcesApp = join(appOut, "resources", "app");
  const resourcesAppAsar = join(appOut, "resources", "app.asar");
  const resourcesAppAsarUnpacked = join(appOut, "resources", "app.asar.unpacked");

  await removeInsideWorkspace(resourcesApp);
  await removeInsideWorkspace(resourcesAppAsar);
  await removeInsideWorkspace(resourcesAppAsarUnpacked);

  if (isAsarEnabled()) {
    await finishAsarApp(resourcesAppAsar, resourcesAppAsarUnpacked);
  } else {
    await finishDirectoryApp(resourcesApp);
  }

  const electronExe = join(appOut, "electron.exe");
  const productExe = join(appOut, "BOSS Agent.exe");
  if (!existsSync(electronExe)) {
    throw new Error(`Cannot finish unpacked fallback because ${electronExe} is missing.`);
  }

  await removeInsideWorkspace(productExe);
  await rename(electronExe, productExe);
  console.log(`Finished unpacked Windows app fallback at ${productExe}`);
}

async function finishDirectoryApp(resourcesApp) {
  await mkdir(resourcesApp, { recursive: true });
  await copyAppSource(resourcesApp, { includeDesktopRuntime: true });
}

async function finishAsarApp(resourcesAppAsar, resourcesAppAsarUnpacked) {
  const appSource = join(outputRoot, "fallback-app-source");
  await removeInsideWorkspace(appSource);
  await mkdir(appSource, { recursive: true });

  try {
    await copyAppSource(appSource, { includeDesktopRuntime: false });
    await asar.createPackage(appSource, resourcesAppAsar);
    await mkdir(resourcesAppAsarUnpacked, { recursive: true });
    await cp(join(root, "dist-desktop-runtime"), join(resourcesAppAsarUnpacked, "dist-desktop-runtime"), {
      recursive: true
    });
  } finally {
    await removeInsideWorkspace(appSource);
  }
}

async function copyAppSource(target, options) {
  await cp(join(root, "package.json"), join(target, "package.json"));
  await cp(join(root, "assets"), join(target, "assets"), { recursive: true });
  await cp(join(root, "config"), join(target, "config"), { recursive: true });
  await cp(join(root, "dist"), join(target, "dist"), { recursive: true });
  await cp(join(root, "dist-electron"), join(target, "dist-electron"), { recursive: true });

  if (options.includeDesktopRuntime) {
    await cp(join(root, "dist-desktop-runtime"), join(target, "dist-desktop-runtime"), { recursive: true });
  }
}

function isAsarEnabled() {
  return packageJson.build?.asar !== false;
}

async function removeInsideWorkspace(target) {
  const full = resolve(target);
  if (!isInsideOutputRoot(full)) {
    throw new Error(`Refusing to remove anything except an explicit child of the output directory: ${full}`);
  }

  await rm(full, { recursive: true, force: true });
}

function isInsideOutputRoot(target) {
  return target !== outputRoot && (target.startsWith(`${outputRoot}\\`) || target.startsWith(`${outputRoot}/`));
}

async function retry(action, label, attempts = 20, delayMs = 250) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await action();
    } catch (error) {
      lastError = error;
      await delay(delayMs);
    }
  }

  throw new Error(`Failed to ${label}: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
