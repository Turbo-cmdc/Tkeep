import type { VaultData, VaultItem } from "../../core/types";

export interface TKeepApi {
  status(): Promise<{ exists: boolean; locked: boolean }>;
  create(password: string): Promise<VaultData>;
  unlock(password: string): Promise<VaultData>;
  lock(): Promise<void>;
  save(data: VaultData, password?: string): Promise<VaultData>;
  reveal(id: string, password: string): Promise<{ password: string; totpSecret: string }>;
  copy(id: string, field: "username" | "password" | "totp", password: string): Promise<void>;
  newId(): Promise<string>;
  generatePassword(options: {
    length: number;
    lowercase: boolean;
    uppercase: boolean;
    digits: boolean;
    symbols: boolean;
  }): Promise<string>;
  generateUsername(options: {
    words: number;
    separator: string;
    digits: number;
  }): Promise<string>;
  totp(secret: string): Promise<{ code: string; remaining: number }>;
  changePassword(oldPassword: string, newPassword: string): Promise<void>;
  exportVault(): Promise<{ ok: boolean }>;
  importVault(password: string): Promise<VaultData>;
}

declare global {
  interface Window {
    tkeep: TKeepApi;
  }
}
