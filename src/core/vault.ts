import {
  chmod,
  copyFile,
  mkdir,
  open,
  rename,
  unlink,
} from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { decryptVault, encryptVault } from "./crypto.js";
import type { VaultData, VaultFile } from "./types.js";

export const DEFAULT_VAULT_PATH = resolve(
  process.env.USERPROFILE ?? process.env.HOME ?? ".",
  ".tkeep",
  "vault.tkeep",
);

const writeQueues = new Map<string, Promise<void>>();

async function serializeWrite<T>(
  path: string,
  operation: () => Promise<T>,
): Promise<T> {
  const key = resolve(path);
  const previous = writeQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const tail = new Promise<void>((resolve) => {
    release = resolve;
  });
  writeQueues.set(key, tail);
  try {
    await previous;
    return await operation();
  } finally {
    release();
    if (writeQueues.get(key) === tail) writeQueues.delete(key);
  }
}

function parseVault(input: string): VaultFile {
  const parsed = JSON.parse(input) as VaultFile;
  if (
    parsed.format !== "tkeep" ||
    parsed.schema_version !== 2 ||
    typeof parsed.kdf !== "object" ||
    typeof parsed.cipher !== "object" ||
    typeof parsed.ciphertext_b64 !== "string"
  ) {
    throw new Error("Invalid vault file");
  }
  return parsed;
}

export function parseVaultData(input: Buffer): VaultData {
  const parsed = JSON.parse(input.toString("utf8")) as VaultData;
  if (!Array.isArray(parsed.items) || !Array.isArray(parsed.folders)) {
    throw new Error("Invalid vault data");
  }
  return parsed;
}

async function fsyncFile(path: string): Promise<void> {
  const handle = await open(path, "r+");
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function rotateBackups(path: string): Promise<void> {
  for (let index = 3; index >= 2; index -= 1) {
    try {
      await unlink(`${path}.bak${index}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    try {
      await rename(`${path}.bak${index - 1}`, `${path}.bak${index}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  try {
    await copyFile(path, `${path}.bak1`);
    await fsyncFile(`${path}.bak1`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function atomicWrite(path: string, content: string): Promise<void> {
  await serializeWrite(path, async () => {
    await mkdir(dirname(path), { recursive: true });
    const temp = `${path}.tmp-${process.pid}-${Date.now()}`;
    const handle = await open(temp, "wx", 0o600);
    try {
      await handle.writeFile(content, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    await chmod(temp, 0o600);
    await rotateBackups(path);
    await rename(temp, path);
    await fsyncFile(path);
  });
}

export async function createVault(
  path: string,
  password: string,
  data: VaultData,
): Promise<void> {
  const vault = await encryptVault(password, Buffer.from(JSON.stringify(data), "utf8"));
  await atomicWrite(path, JSON.stringify(vault));
}

export async function unlockVault(path: string, password: string): Promise<VaultData> {
  const input = await (await import("node:fs/promises")).readFile(path, "utf8");
  const plaintext = await decryptVault(password, parseVault(input));
  return parseVaultData(plaintext);
}

export async function saveVault(
  path: string,
  password: string,
  data: VaultData,
): Promise<void> {
  const vault = await encryptVault(password, Buffer.from(JSON.stringify(data), "utf8"));
  await atomicWrite(path, JSON.stringify(vault));
}

export async function changeMasterPassword(
  path: string,
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  const data = await unlockVault(path, oldPassword);
  await saveVault(path, newPassword, data);
}
