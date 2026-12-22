import type { UriMatch } from "./types.js";

function parseHttpUrl(input: string): URL | null {
  try {
    const url = new URL(input);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

function registrableDomain(hostname: string): string {
  const labels = hostname.split(".");
  if (labels.length <= 2) return hostname;
  const secondLevel = labels.at(-2)?.toLowerCase();
  const commonTwoPart = new Set(["co", "com", "org", "net", "gov", "ac"]);
  return commonTwoPart.has(secondLevel ?? "") && labels.length >= 3
    ? labels.slice(-3).join(".")
    : labels.slice(-2).join(".");
}

function effectivePort(url: URL): string {
  if (url.port) return url.port;
  return url.protocol === "https:" ? "443" : "80";
}

function sameOrigin(first: URL, second: URL): boolean {
  return (
    first.protocol === second.protocol &&
    first.hostname === second.hostname &&
    effectivePort(first) === effectivePort(second)
  );
}

export function uriMatches(
  credentialUri: string,
  pageUri: string,
  match: UriMatch,
): boolean {
  if (match === "never") return false;
  const credential = parseHttpUrl(credentialUri);
  const page = parseHttpUrl(pageUri);
  if (!credential || !page) return false;
  if (page.protocol === "http:" && credential.protocol === "https:") return false;
  if (match === "exact") return credential.href === page.href;
  if (match === "starts_with") {
    if (!sameOrigin(credential, page) || !page.href.startsWith(credential.href)) {
      return false;
    }
    const nextCharacter = page.href[credential.href.length];
    return (
      nextCharacter === undefined ||
      nextCharacter === "/" ||
      nextCharacter === "?" ||
      nextCharacter === "#"
    );
  }
  if (match === "base_domain") {
    return registrableDomain(credential.hostname) === registrableDomain(page.hostname);
  }
  return sameOrigin(credential, page);
}
