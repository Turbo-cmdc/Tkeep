export type UriMatch = "host" | "base_domain" | "starts_with" | "exact" | "never";

export interface VaultUri {
  uri: string;
  match: UriMatch;
}

export interface CustomField {
  id: string;
  label: string;
  type: "text" | "hidden";
  value: string;
}

export interface VaultItem {
  id: string;
  name: string;
  folderId: string | null;
  username: string;
  password: string;
  totpSecret: string;
  uris: VaultUri[];
  notes: string;
  reprompt: boolean;
  customFields: CustomField[];
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface VaultFolder {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface VaultData {
  items: VaultItem[];
  folders: VaultFolder[];
}

export interface KdfParameters {
  type: "argon2id";
  salt_b64: string;
  time: number;
  memory: number;
  parallelism: number;
  hash_length: number;
}

export interface CipherParameters {
  type: "aes-256-gcm";
  nonce_b64: string;
}

export interface VaultFile {
  format: "tkeep";
  schema_version: 2;
  kdf: KdfParameters;
  cipher: CipherParameters;
  ciphertext_b64: string;
}
