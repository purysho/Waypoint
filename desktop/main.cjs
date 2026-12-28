// Waypoint desktop shell (Electron) — serves the static app from a private protocol.
// No network requests; localStorage data is kept in the Electron user-data profile.
const { app, BrowserWindow, protocol, net } = require("electron");
const path = require("path");
const { pathToFileURL } = require("url");

protocol.registerSchemesAsPrivileged([{ scheme: "waypoint-app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 360, minHeight: 600,
    title: "Waypoint",
    backgroundColor: "#F7F5EF",
    autoHideMenuBar: true,
    icon: path.join(__dirname, process.platform === "win32" ? "icon.ico" : "icon.png"),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadURL("waypoint-app://app/index.html");
  return win;
}

app.whenReady().then(() => {
  protocol.handle("waypoint-app", (req) => {
    const url = new URL(req.url);
    const rel = decodeURIComponent(url.pathname.replace(/^\//, "")) || "index.html";
    // Projector pairing uses a query token (?proj=…) — file resolution ignores the query, BroadcastChannel still works.
    const file = path.join(__dirname, "..", "public", rel === "" ? "index.html" : rel);
    if (!file.startsWith(path.join(__dirname, "..", "public"))) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(file).href);
  });
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
