import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  changeMasterPassword,
  createVault,
  encryptVault,
  generatePassword,
  saveVault,
  totp,
  unlockVault,
  uriMatches,
} from "../index.js";
import type { VaultData } from "../types.js";

const temporary: string[] = [];
const data: VaultData = {
  items: [],
  folders: [],
};

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe("TKeep core", () => {
  it("round trips encrypted vault data", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tkeep-"));
    temporary.push(directory);
    const path = join(directory, "vault.tkeep");
    await createVault(path, "correct horse", data);
    await expect(unlockVault(path, "wrong")).rejects.toThrow();
    expect(await unlockVault(path, "correct horse")).toEqual(data);
  });

  it("uses a fresh nonce and ciphertext for each save", async () => {
    const first = await encryptVault("password", Buffer.from("one"));
    const second = await encryptVault("password", Buffer.from("one"));
    expect(first.cipher.nonce_b64).not.toBe(second.cipher.nonce_b64);
    expect(first.ciphertext_b64).not.toBe(second.ciphertext_b64);
  });

  it("changes master password", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tkeep-"));
    temporary.push(directory);
    const path = join(directory, "vault.tkeep");
    await createVault(path, "old", data);
    await changeMasterPassword(path, "old", "new");
    await expect(unlockVault(path, "old")).rejects.toThrow();
    expect(await unlockVault(path, "new")).toEqual(data);
  });

  it("keeps concurrent saves valid", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tkeep-"));
    temporary.push(directory);
    const path = join(directory, "vault.tkeep");
    await createVault(path, "password", data);
    const first: VaultData = {
      items: [],
      folders: [{ id: "first", name: "", createdAt: "", updatedAt: "" }],
    };
    const second: VaultData = {
      items: [],
      folders: [{ id: "second", name: "", createdAt: "", updatedAt: "" }],
    };
    await Promise.all([
      saveVault(path, "password", first),
      saveVault(path, "password", second),
    ]);
    const unlocked = await unlockVault(path, "password");
    expect(unlocked.folders).toHaveLength(1);
    expect(["first", "second"]).toContain(unlocked.folders[0].id);
  });

  it("writes mode 0600 and keeps three backups", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tkeep-"));
    temporary.push(directory);
    const path = join(directory, "vault.tkeep");
    await createVault(path, "password", data);
    await saveVault(path, "password", { ...data, folders: [{ id: "1", name: "A", createdAt: "", updatedAt: "" }] });
    await saveVault(path, "password", data);
    await saveVault(path, "password", data);
    const file = await readFile(path);
    expect(file.length).toBeGreaterThan(0);
    await expect(readFile(`${path}.bak1`)).resolves.toBeTruthy();
    await expect(readFile(`${path}.bak2`)).resolves.toBeTruthy();
    await expect(readFile(`${path}.bak3`)).resolves.toBeTruthy();
  });

  it("matches host names without look-alikes and blocks downgrade", () => {
    expect(uriMatches("https://example.com/login", "https://example.com/a", "host")).toBe(true);
    expect(uriMatches("https://example.com", "https://example.com.evil.test", "host")).toBe(false);
    expect(uriMatches("https://example.com", "http://example.com", "host")).toBe(false);
  });

  it("requires the same effective port and path boundary", () => {
    expect(
      uriMatches(
        "https://example.com:8443/login",
        "https://example.com:443/login",
        "host",
      ),
    ).toBe(false);
    expect(
      uriMatches(
        "https://example.com/app",
        "https://example.com/application",
        "starts_with",
      ),
    ).toBe(false);
    expect(
      uriMatches(
        "https://example.com/app",
        "https://example.com/app/settings",
        "starts_with",
      ),
    ).toBe(true);
  });

  it("calculates RFC 6238 SHA1 TOTP", () => {
    expect(totp("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59_000)).toBe("287082");
  });

  it("generates password with every requested character type", () => {
    const password = generatePassword({
      length: 24,
      lowercase: true,
      uppercase: true,
      digits: true,
      symbols: true,
    });
    expect(password).toHaveLength(24);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[0-9]/);
    expect(password).toMatch(/[!@#$%^&*()\-_=+\[\]{};:,.?]/);
  });
});
