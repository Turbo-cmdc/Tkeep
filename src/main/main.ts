import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  powerMonitor,
  session,
} from "electron";
import { copyFile, stat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  changeMasterPassword,
  createVault,
  DEFAULT_VAULT_PATH,
  generatePassword,
  generateUsername,
  parseVaultData,
  saveVault,
  totp,
  totpRemaining,
  unlockVault,
} from "../core/index.js";
import type { VaultData, VaultItem } from "../core/types.js";

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
let mainWindow: BrowserWindow | null = null;
let vaultData: VaultData | null = null;
let masterPassword: string | null = null;
let clipboardTimer: NodeJS.Timeout | null = null;
let copiedValue: string | null = null;
let quitting = false;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringField(payload: unknown, key: string): string {
  if (!isRecord(payload) || typeof payload[key] !== "string") {
    throw new Error(`Invalid ${key}`);
  }
  return payload[key];
}

function passwordField(payload: unknown, key = "password"): string {
  const password = stringField(payload, key);
  if (password.length < 8 || password.length > 128) {
    throw new Error("Password must contain 8 to 128 characters");
  }
  return password;
}

function requireUnlocked(): VaultData {
  if (!vaultData || masterPassword === null) {
    throw new Error("Vault is locked");
  }
  return vaultData;
}

function requireMasterPassword(password: string): void {
  if (masterPassword === null || password !== masterPassword) {
    throw new Error("Master password is incorrect");
  }
}

function parseData(value: unknown): VaultData {
  return parseVaultData(Buffer.from(JSON.stringify(value), "utf8"));
}

function findItem(id: string): VaultItem {
  const item = requireUnlocked().items.find((entry) => entry.id === id);
  if (!item) throw new Error("Login was not found");
  return item;
}

function sensitiveChange(oldData: VaultData, newData: VaultData): boolean {
  return oldData.items.some((oldItem) => {
    if (!oldItem.reprompt) return false;
    const newItem = newData.items.find((item) => item.id === oldItem.id);
    return !newItem || JSON.stringify(oldItem) !== JSON.stringify(newItem);
  });
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

async function lockVault(): Promise<void> {
  vaultData = null;
  masterPassword = null;
  await clearCopiedSecret();
}

async function clearCopiedSecret(): Promise<void> {
  if (clipboardTimer) {
    clearTimeout(clipboardTimer);
    clipboardTimer = null;
  }
  if (copiedValue !== null && (await clipboard.readText()) === copiedValue) {
    await clipboard.writeText("");
  }
  copiedValue = null;
}

function registerIpc(): void {
  ipcMain.handle("tkeep:status", async () => ({
    exists: await exists(DEFAULT_VAULT_PATH),
    locked: vaultData === null,
  }));

  ipcMain.handle("tkeep:create", async (_event, payload: unknown) => {
    const password = passwordField(payload);
    await createVault(DEFAULT_VAULT_PATH, password, { items: [], folders: [] });
    masterPassword = password;
    vaultData = { items: [], folders: [] };
    return vaultData;
  });

  ipcMain.handle("tkeep:unlock", async (_event, payload: unknown) => {
    const password = passwordField(payload);
    const data = await unlockVault(DEFAULT_VAULT_PATH, password);
    masterPassword = password;
    vaultData = data;
    return data;
  });

  ipcMain.handle("tkeep:lock", async () => {
    await lockVault();
  });

  ipcMain.handle("tkeep:save", async (_event, payload: unknown) => {
    const oldData = requireUnlocked();
    if (!isRecord(payload)) throw new Error("Invalid save request");
    const data = parseData(payload.data);
    if (sensitiveChange(oldData, data)) {
      requireMasterPassword(passwordField(payload));
    }
    await saveVault(DEFAULT_VAULT_PATH, masterPassword!, data);
    vaultData = data;
    return data;
  });

  ipcMain.handle("tkeep:reveal", async (_event, payload: unknown) => {
    const id = stringField(payload, "id");
    const password = passwordField(payload);
    requireMasterPassword(password);
    const item = findItem(id);
    return { password: item.password, totpSecret: item.totpSecret };
  });

  ipcMain.handle("tkeep:copy", async (_event, payload: unknown) => {
    const id = stringField(payload, "id");
    const field = stringField(payload, "field");
    const password = passwordField(payload);
    requireMasterPassword(password);
    if (field !== "username" && field !== "password" && field !== "totp") {
      throw new Error("Unsupported clipboard field");
    }
    const item = findItem(id);
    const value = field === "totp" ? totp(item.totpSecret) : item[field];
    await clearCopiedSecret();
    await clipboard.writeText(value);
    copiedValue = value;
    clipboardTimer = setTimeout(() => {
      void clearCopiedSecret();
    }, 25_000);
  });

  ipcMain.handle("tkeep:generate-password", (_event, payload: unknown) => {
    if (!isRecord(payload)) throw new Error("Invalid generator options");
    return generatePassword({
      length: payload.length as number,
      lowercase: payload.lowercase as boolean,
      uppercase: payload.uppercase as boolean,
      digits: payload.digits as boolean,
      symbols: payload.symbols as boolean,
    });
  });

  ipcMain.handle("tkeep:new-id", () => randomUUID());

  ipcMain.handle("tkeep:generate-username", (_event, payload: unknown) => {
    if (!isRecord(payload)) throw new Error("Invalid generator options");
    return generateUsername({
      words: payload.words as number,
      separator: payload.separator as string,
      digits: payload.digits as number,
    });
  });

  ipcMain.handle("tkeep:totp", (_event, payload: unknown) => {
    const secret = stringField(payload, "secret");
    return { code: totp(secret), remaining: totpRemaining() };
  });

  ipcMain.handle("tkeep:change-password", async (_event, payload: unknown) => {
    const oldPassword = passwordField(payload, "oldPassword");
    const newPassword = passwordField(payload, "newPassword");
    requireMasterPassword(oldPassword);
    await changeMasterPassword(DEFAULT_VAULT_PATH, oldPassword, newPassword);
    masterPassword = newPassword;
  });

  ipcMain.handle("tkeep:export", async () => {
    requireUnlocked();
    const result = await dialog.showSaveDialog(mainWindow!, {
      title: "Export encrypted TKeep vault",
      defaultPath: "tkeep-export.tkeep",
      filters: [{ name: "TKeep Vault", extensions: ["tkeep"] }],
    });
    if (result.canceled || !result.filePath) return { ok: false };
    await copyFile(DEFAULT_VAULT_PATH, result.filePath);
    return { ok: true };
  });

  ipcMain.handle("tkeep:import", async (_event, payload: unknown) => {
    const password = passwordField(payload);
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: "Import encrypted TKeep vault",
      properties: ["openFile"],
      filters: [{ name: "TKeep Vault", extensions: ["tkeep"] }],
    });
    if (result.canceled || result.filePaths.length !== 1) {
      throw new Error("Import canceled");
    }
    const data = await unlockVault(result.filePaths[0], password);
    await saveVault(DEFAULT_VAULT_PATH, password, data);
    masterPassword = password;
    vaultData = data;
    return data;
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 980,
    minHeight: 650,
    backgroundColor: "#000000",
    icon: join(root, "assets", "tkeep-logo.ico"),
    hasShadow: true,
    titleBarStyle: "hiddenInset",
    show: false,
    webPreferences: {
      preload: join(root, "dist", "main", "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });
  mainWindow.loadFile(join(root, "dist-renderer", "index.html"));
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event) => event.preventDefault());
}

app.enableSandbox();
app.setAppUserModelId("com.tkeep.vault");

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) =>
    callback(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  registerIpc();
  createWindow();
  setInterval(() => {
    if (vaultData && powerMonitor.getSystemIdleTime() >= 300) void lockVault();
  }, 10_000);
});

app.on("window-all-closed", () => app.quit());
app.on("before-quit", (event) => {
  if (quitting) return;
  event.preventDefault();
  void clearCopiedSecret().finally(() => {
    quitting = true;
    app.quit();
  });
});
