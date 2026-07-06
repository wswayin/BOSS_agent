const { app } = require("electron");

app.whenReady().then(() => {
  let nodeSqlite = "available";

  try {
    require("node:sqlite");
  } catch (error) {
    nodeSqlite = error && error.code ? error.code : String(error && error.message ? error.message : error);
  }

  console.log(
    JSON.stringify({
      electron: process.versions.electron,
      node: process.versions.node,
      nodeSqlite
    })
  );

  app.quit();
});
