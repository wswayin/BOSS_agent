const { app } = require("electron");

app.whenReady().then(() => {
  if (process.env.BOSS_TEST_FORCE_NODE_SQLITE_MISSING === "1") {
    const error = new Error("Forced node:sqlite failure for smoke-test validation.");
    error.code = "BOSS_FORCED_NODE_SQLITE_MISSING";
    throw error;
  }

  require("node:sqlite");

  console.log(
    JSON.stringify({
      electron: process.versions.electron,
      node: process.versions.node,
      nodeSqlite: "available"
    })
  );

  quitAfterReady(0);
}).catch((error) => {
  console.error(
    JSON.stringify({
      electron: process.versions.electron,
      node: process.versions.node,
      nodeSqlite: "unavailable",
      error: error && error.code ? error.code : String(error && error.message ? error.message : error)
    })
  );
  quitAfterReady(1);
});

function quitAfterReady(exitCode) {
  if (exitCode !== 0) {
    app.exit(exitCode);
    return;
  }
  process.exitCode = exitCode;
  setImmediate(() => app.quit());
}
