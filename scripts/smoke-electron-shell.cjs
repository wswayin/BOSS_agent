const { app, BrowserWindow } = require("electron");
const { mkdir, writeFile } = require("node:fs/promises");
const { resolve } = require("node:path");

const root = process.cwd();
const screenshotsDir = resolve(root, "docs/assets");
const rendererPath = resolve(root, "dist/index.html");

app.commandLine.appendSwitch("disable-gpu");

main().catch((error) => {
  console.error(error);
  app.quit();
  process.exitCode = 1;
});

async function main() {
  await app.whenReady();
  await mkdir(screenshotsDir, { recursive: true });

  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      offscreen: true
    }
  });
  const rendererMessages = [];
  window.webContents.on("console-message", (_event, level, message) => {
    rendererMessages.push({ level, message });
  });

  try {
    console.log("Electron shell smoke: loading renderer.");
    await withTimeout(window.loadFile(rendererPath), 10_000, "Renderer load timed out.");
    await waitForPaint();

    console.log("Electron shell smoke: checking desktop state.");
    const initial = await readPageState(window);
    const initialText = initial.text.toLowerCase();
    if (!initialText.includes("task plan")) {
      console.log(
        JSON.stringify(
          {
            initialText: initial.text.slice(0, 500),
            rootHtml: initial.rootHtml.slice(0, 500),
            rendererMessages
          },
          null,
          2
        )
      );
    }
    assert(initial.title === "BOSS Agent", "Electron shell should load the renderer title.");
    assert(initialText.includes("task plan"), "Electron shell should render the task plan.");
    assert(initialText.includes("approvals"), "Electron shell should render approvals.");
    assert(!initial.overflowX, "Desktop renderer should not have horizontal overflow.");

    await capture(window, resolve(screenshotsDir, "electron-shell-electron-desktop.png"));

    console.log("Electron shell smoke: checking language toggle.");
    await withTimeout(
      window.webContents.executeJavaScript(`
        document.querySelector('[data-testid="locale-zh"]').click();
      `),
      5_000,
      "Chinese locale switch timed out."
    );
    await waitForPaint();
    const chinese = await readPageState(window);
    assert(chinese.text.includes("任务计划"), "Chinese locale should render the task plan label.");
    assert(chinese.text.includes("审批"), "Chinese locale should render approvals.");
    assert(chinese.text.includes("模型服务"), "Chinese locale should render provider label.");
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-zh.png"));

    await withTimeout(
      window.webContents.executeJavaScript(`
        document.querySelector('[data-testid="locale-en"]').click();
      `),
      5_000,
      "English locale switch timed out."
    );
    await waitForPaint();

    console.log("Electron shell smoke: checking interactions.");
    await withTimeout(
      window.webContents.executeJavaScript(`
        (() => {
          const input = document.querySelector('[data-testid="command-input"]');
          const run = document.querySelector('[data-testid="run-command"]');
          const approve = document.querySelector('[data-testid="approve-approval-command"]');
          const provider = document.querySelector('[data-testid="panel-provider"]');
          const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
          setValue.call(input, "Verify Electron shell interaction from smoke test.");
          input.dispatchEvent(new Event("input", { bubbles: true }));
          run.click();
          approve.click();
          provider.click();
        })();
      `),
      5_000,
      "Interaction script timed out."
    );
    await waitForPaint();

    const interaction = await readPageState(window);
    const interactionText = interaction.text.toLowerCase();
    assert(interactionText.includes("boss.command.received"), "Run command should append an event.");
    assert(interactionText.includes("approval.resolved"), "Approve action should append an event.");
    assert(
      interactionText.includes("openai-compatible gateway"),
      "Provider panel should be visible after tab click."
    );
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-interaction.png"));

    console.log("Electron shell smoke: checking mobile state.");
    window.setSize(390, 844);
    await waitForPaint();
    const mobile = await readPageState(window);
    const mobileText = mobile.text.toLowerCase();
    assert(mobileText.includes("run"), "Mobile renderer should keep the Run control visible.");
    assert(mobileText.includes("approvals"), "Mobile renderer should keep approvals reachable.");
    assert(!mobile.overflowX, "Mobile renderer should not have horizontal overflow.");
    await capture(window, resolve(screenshotsDir, "electron-shell-electron-mobile.png"));

    console.log("Electron shell smoke passed.");
  } finally {
    window.close();
    app.quit();
  }
}

async function waitForPaint() {
  await new Promise((resolve) => {
    setTimeout(resolve, 250);
  });
}

async function readPageState(window) {
  return withTimeout(
    window.webContents.executeJavaScript(`
      ({
        title: document.title,
      text: document.body.innerText,
      rootHtml: document.querySelector("#root")?.innerHTML ?? "",
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        width: document.documentElement.clientWidth,
        height: document.documentElement.clientHeight
      });
    `),
    5_000,
    "Page state read timed out."
  );
}

async function capture(window, path) {
  const image = await withTimeout(
    window.webContents.capturePage(),
    10_000,
    `Capture timed out for ${path}.`
  );
  await writeFile(path, image.toPNG());
}

function withTimeout(promise, timeoutMs, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), timeoutMs);
    })
  ]);
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}
