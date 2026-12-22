import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import * as argon2 from "argon2";
import { canonicalJson } from "./canonical-json.js";
import type { CipherParameters, KdfParameters, VaultFile } from "./types.js";

export const ARGON2_PARAMETERS = {
  time: 3,
  memory: 65536,
  parallelism: 4,
  hashLength: 32,
} as const;

export const MAX_ARGON2_MEMORY = 1024 * 1024;
export const MAX_ARGON2_TIME = 10;
export const MAX_ARGON2_PARALLELISM = 16;

export function validateKdf(parameters: KdfParameters): void {
  if (
    parameters.type !== "argon2id" ||
    !Number.isInteger(parameters.time) ||
    parameters.time < 1 ||
    parameters.time > MAX_ARGON2_TIME ||
    !Number.isInteger(parameters.memory) ||
    parameters.memory < 8 ||
    parameters.memory > MAX_ARGON2_MEMORY ||
    !Number.isInteger(parameters.parallelism) ||
    parameters.parallelism < 1 ||
    parameters.parallelism > MAX_ARGON2_PARALLELISM ||
    parameters.hash_length !== 32
  ) {
    throw new Error("Unsupported or unsafe Argon2 parameters");
  }
  const salt = Buffer.from(parameters.salt_b64, "base64");
  if (salt.length !== 16 || salt.toString("base64") !== parameters.salt_b64) {
    throw new Error("Argon2 salt must be exactly 16 bytes");
  }
}

export function validateCipher(parameters: CipherParameters): void {
  if (parameters.type !== "aes-256-gcm") {
    throw new Error("Unsupported cipher");
  }
  const nonce = Buffer.from(parameters.nonce_b64, "base64");
  if (nonce.length !== 12 || nonce.toString("base64") !== parameters.nonce_b64) {
    throw new Error("AES-GCM nonce must be exactly 12 bytes");
  }
}

export async function deriveKey(password: string, parameters: KdfParameters): Promise<Buffer> {
  validateKdf(parameters);
  return argon2.hash(password, {
    type: argon2.argon2id,
    raw: true,
    salt: Buffer.from(parameters.salt_b64, "base64"),
    timeCost: parameters.time,
    memoryCost: parameters.memory,
    parallelism: parameters.parallelism,
    hashLength: parameters.hash_length,
  });
}

export function aadFor(vault: VaultFile): Buffer {
  return Buffer.from(
    canonicalJson({
      format: vault.format,
      schema_version: vault.schema_version,
      kdf: vault.kdf,
      cipher: vault.cipher,
    }),
    "utf8",
  );
}

export async function encryptVault(
  password: string,
  plaintext: Uint8Array,
  parameters?: KdfParameters,
): Promise<VaultFile> {
  const kdf = parameters ?? {
    type: "argon2id",
    salt_b64: randomBytes(16).toString("base64"),
    time: ARGON2_PARAMETERS.time,
    memory: ARGON2_PARAMETERS.memory,
    parallelism: ARGON2_PARAMETERS.parallelism,
    hash_length: ARGON2_PARAMETERS.hashLength,
  };
  validateKdf(kdf);
  const cipher = {
    type: "aes-256-gcm" as const,
    nonce_b64: randomBytes(12).toString("base64"),
  };
  const vault: VaultFile = {
    format: "tkeep",
    schema_version: 2,
    kdf,
    cipher,
    ciphertext_b64: "",
  };
  const key = await deriveKey(password, kdf);
  const aes = createCipheriv("aes-256-gcm", key, Buffer.from(cipher.nonce_b64, "base64"));
  aes.setAAD(aadFor(vault));
  const ciphertext = Buffer.concat([aes.update(plaintext), aes.final(), aes.getAuthTag()]);
  vault.ciphertext_b64 = ciphertext.toString("base64");
  return vault;
}

export async function decryptVault(password: string, vault: VaultFile): Promise<Buffer> {
  validateKdf(vault.kdf);
  validateCipher(vault.cipher);
  if (vault.format !== "tkeep" || vault.schema_version !== 2) {
    throw new Error("Unsupported vault format");
  }
  const ciphertext = Buffer.from(vault.ciphertext_b64, "base64");
  if (ciphertext.length < 16 || ciphertext.toString("base64") !== vault.ciphertext_b64) {
    throw new Error("Invalid ciphertext");
  }
  const key = await deriveKey(password, vault.kdf);
  const aes = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(vault.cipher.nonce_b64, "base64"),
  );
  aes.setAAD(aadFor(vault));
  aes.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  return Buffer.concat([
    aes.update(ciphertext.subarray(0, ciphertext.length - 16)),
    aes.final(),
  ]);
}
