export interface PasswordOptions {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  digits: boolean;
  symbols: boolean;
}

export interface UsernameOptions {
  words: number;
  separator: string;
  digits: number;
}

function randomIndex(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  if (bytes[0] >= limit) return randomIndex(max);
  return bytes[0] % max;
}

export function generatePassword(options: PasswordOptions): string {
  if (!Number.isInteger(options.length) || options.length < 8 || options.length > 128) {
    throw new Error("Password length must be between 8 and 128");
  }
  const pools = [
    options.lowercase ? "abcdefghijklmnopqrstuvwxyz" : "",
    options.uppercase ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : "",
    options.digits ? "0123456789" : "",
    options.symbols ? "!@#$%^&*()-_=+[]{};:,.?" : "",
  ].filter(Boolean);
  if (!pools.length) throw new Error("Select at least one character type");
  const all = pools.join("");
  const chars = pools.map((pool) => pool[randomIndex(pool.length)]);
  while (chars.length < options.length) chars.push(all[randomIndex(all.length)]);
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const other = randomIndex(index + 1);
    [chars[index], chars[other]] = [chars[other], chars[index]];
  }
  return chars.join("");
}

export function generateUsername(options: UsernameOptions): string {
  if (!Number.isInteger(options.words) || options.words < 1 || options.words > 5) {
    throw new Error("Username word count must be between 1 and 5");
  }
  if (!Number.isInteger(options.digits) || options.digits < 0 || options.digits > 6) {
    throw new Error("Username digits must be between 0 and 6");
  }
  const words = ["amber", "atlas", "birch", "cedar", "coral", "dawn", "ember", "fjord", "lunar", "maple", "nova", "orbit", "river", "solar", "willow"];
  const result = Array.from({ length: options.words }, () => words[randomIndex(words.length)]);
  if (options.digits > 0) {
    result.push(
      Array.from({ length: options.digits }, () => String(randomIndex(10))).join(""),
    );
  }
  return result.join(options.separator);
}
