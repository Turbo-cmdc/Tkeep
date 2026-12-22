# TKeep

TKeep is a local-first, offline password vault for Windows. It uses Electron,
React, TypeScript, Tailwind CSS, Framer Motion, and Vite. There is no account,
cloud service, HTTP server, localhost port, remote script, or remote font.

## Security model

- The Electron main process owns all vault file access and cryptography.
- The renderer is sandboxed, has no Node integration, and uses context isolation.
- The preload exposes only a small `window.tkeep` IPC API.
- The renderer loads from a local file with a strict Content Security Policy.
- Vault data is encrypted with Argon2id and AES-256-GCM.
- The master password remains in the main process.
- Sensitive actions require the master password again in the main process.
- Clipboard secrets are cleared after 25 seconds only if the clipboard is unchanged.
- The vault auto-locks after five minutes of system idle time.
- Vault writes are atomic, mode `0600`, fsync-backed, and rotate three backups.

The vault file is stored at `~/.tkeep/vault.tkeep`.

## Commands

Use Node.js 20 or newer.

```powershell
npm install --legacy-peer-deps
npm run build
npm test
npm run electron
```

`npm run dev` performs the build and launches Electron. It does not start a
development server or open a localhost port.

To package the Windows installer:

```powershell
npm run package
```

Packaging needs the Visual Studio 2022 Build Tools C++ workload because the
`argon2` native module is rebuilt for Electron. The installer appears in
`release/`.

## Audit map

- `src/core/crypto.ts` — Argon2id, AES-GCM, parameter checks, canonical AAD.
- `src/core/vault.ts` — vault parsing, atomic writes, backups, password changes.
- `src/core/totp.ts` — RFC 6238 SHA1 TOTP.
- `src/core/uri-match.ts` — URI matching and downgrade protection.
- `src/main/main.ts` — Electron lifecycle, IPC validation, clipboard, idle lock.
- `src/main/preload.ts` — minimal context-isolated API.
- `src/renderer/src/App.tsx` — vault UI and interaction logic.
- `src/renderer/src/styles.css` — color tokens, responsive layout, motion states.

## Desktop stage

The desktop stage includes create/unlock, search, folders, favorites, trash,
health counts, login editing, URI match modes, custom fields, TOTP countdown,
password and username generation, re-prompt, clipboard copy, theme switching,
command palette, encrypted import/export, and master-password change.

## Validation status

- TypeScript renderer and main-process checks pass.
- Vite production renderer build passes.
- Core tests pass.
- Production dependency audit reports no vulnerabilities.
- Electron startup was attempted in the current headless Windows environment,
  but Chromium exited with a native status before the window appeared.
- Windows packaging was attempted; it reached native `argon2` rebuilding but
  the environment has no Visual Studio C++ toolchain.

## License

TKeep is licensed under the [MIT License](./LICENSE).
