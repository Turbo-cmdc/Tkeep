import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  CircleGauge,
  Clock3,
  Copy,
  Download,
  Eye,
  Folder,
  HeartPulse,
  KeyRound,
  LockKeyhole,
  LogOut,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Upload,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import {
  FormEvent,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type {
  CustomField,
  VaultData,
  VaultItem,
  VaultUri,
} from "../../core/types";
import logoUrl from "../assets/tkeep-logo.svg";

type View = "all" | "favorites" | "trash" | "health" | "folder";
type Theme = "light" | "dark";

interface PendingCopy {
  id: string;
  field: "username" | "password" | "totp";
}

function isReused(items: VaultItem[], item: VaultItem): boolean {
  return Boolean(item.password) && items.filter((entry) => entry.password === item.password).length > 1;
}

function isOld(item: VaultItem): boolean {
  return Date.now() - new Date(item.updatedAt).getTime() > 180 * 86400000;
}

function nowIso(): string {
  return new Date().toISOString();
}

async function makeItem(): Promise<VaultItem> {
  const stamp = nowIso();
  return {
    id: await window.tkeep.newId(),
    name: "",
    folderId: null,
    username: "",
    password: "",
    totpSecret: "",
    uris: [],
    notes: "",
    reprompt: false,
    customFields: [],
    favorite: false,
    createdAt: stamp,
    updatedAt: stamp,
    deletedAt: null,
  };
}

function passwordStrength(password: string): number {
  if (!password) return 0;
  let score = Math.min(3, Math.floor(password.length / 4));
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(5, score);
}

function isWeak(item: VaultItem): boolean {
  return passwordStrength(item.password) < 4 || item.password.length < 12;
}

function App() {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem("tkeep-theme") as Theme | null) ?? "light",
  );
  const [status, setStatus] = useState<{ exists: boolean; locked: boolean } | null>(
    null,
  );
  const [data, setData] = useState<VaultData | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<View>("all");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorItem, setEditorItem] = useState<VaultItem | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importPassword, setImportPassword] = useState("");
  const [repromptOpen, setRepromptOpen] = useState(false);
  const [repromptPassword, setRepromptPassword] = useState("");
  const [pendingSave, setPendingSave] = useState<VaultData | null>(null);
  const [copyPending, setCopyPending] = useState<PendingCopy | null>(null);
  const [copyPassword, setCopyPassword] = useState("");
  const [copyFeedback, setCopyFeedback] = useState("");
  const [revealed, setRevealed] = useState<{ id: string; password: string } | null>(
    null,
  );
  const [revealOpen, setRevealOpen] = useState(false);
  const [revealPassword, setRevealPassword] = useState("");
  const [totp, setTotp] = useState<{ code: string; remaining: number } | null>(null);
  const [newFolder, setNewFolder] = useState("");
  const [folderAdding, setFolderAdding] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("tkeep-theme", theme);
  }, [theme]);

  useEffect(() => {
    window.tkeep.status().then(setStatus).catch(() => setStatus({ exists: false, locked: true }));
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
      }
      if (event.key === "Escape") {
        setCommandOpen(false);
        setEditorOpen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    const selected = data?.items.find((item) => item.id === selectedId);
    if (!selected?.totpSecret) {
      setTotp(null);
      return;
    }
    let active = true;
    const update = () =>
      window.tkeep.totp(selected.totpSecret).then((value) => {
        if (active) setTotp(value);
      });
    update();
    const timer = setInterval(update, 1_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [data, selectedId]);

  const activeItems = useMemo(
    () => data?.items.filter((item) => item.deletedAt === null) ?? [],
    [data],
  );

  const filtered = useMemo(() => {
    let items = activeItems;
    if (view === "favorites") items = items.filter((item) => item.favorite);
    if (view === "trash") items = data?.items.filter((item) => item.deletedAt) ?? [];
    if (view === "folder") items = items.filter((item) => item.folderId === folderId);
    if (view === "health") {
      items = items.filter(
        (item) => isWeak(item) || isReused(activeItems, item) || isOld(item),
      );
    }
    const query = search.trim().toLowerCase();
    if (query) {
      items = items.filter((item) =>
        [item.name, item.username, item.notes, ...item.uris.map((uri) => uri.uri)]
          .join(" ")
          .toLowerCase()
          .includes(query),
      );
    }
    return items;
  }, [activeItems, data, folderId, search, view]);

  const selected = data?.items.find((item) => item.id === selectedId) ?? null;

  async function unlockVault() {
    setBusy(true);
    setAuthError("");
    try {
      const result = await window.tkeep.unlock(password);
      setData(result);
      setStatus({ exists: true, locked: false });
    } catch {
      setAuthError("That master password does not unlock this vault.");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  async function createVault() {
    if (password.length < 8) {
      setAuthError("Use at least 8 characters for your master password.");
      setPassword("");
      setConfirmPassword("");
      return;
    }
    if (password !== confirmPassword) {
      setAuthError("The passwords do not match.");
      setPassword("");
      setConfirmPassword("");
      return;
    }
    setBusy(true);
    setAuthError("");
    try {
      const result = await window.tkeep.create(password);
      setData(result);
      setStatus({ exists: true, locked: false });
    } catch {
      setAuthError("The vault could not be created.");
    } finally {
      setPassword("");
      setConfirmPassword("");
      setBusy(false);
    }
  }

  async function saveData(next: VaultData, master?: string) {
    const result = await window.tkeep.save(next, master);
    setData(result);
  }

  function requestSave(next: VaultData) {
    const oldItems = data?.items ?? [];
    const changed = next.items.some((item) => {
      const old = oldItems.find((entry) => entry.id === item.id);
      return old?.reprompt && JSON.stringify(old) !== JSON.stringify(item);
    });
    const deleted = oldItems.some(
      (item) => item.reprompt && !next.items.find((entry) => entry.id === item.id),
    );
    if (changed || deleted) {
      setPendingSave(next);
      setRepromptOpen(true);
      return;
    }
    saveData(next).catch(() => setAuthError("The vault could not be saved."));
  }

  async function submitReprompt() {
    if (!pendingSave) return;
    try {
      await saveData(pendingSave, repromptPassword);
      setPendingSave(null);
      setRepromptOpen(false);
      setRepromptPassword("");
    } catch {
      setAuthError("Master password is incorrect.");
    } finally {
      setRepromptPassword("");
    }
  }

  async function openEditor(item?: VaultItem) {
    setEditorItem(item ? { ...item } : await makeItem());
    setEditorOpen(true);
  }

  function saveItem(item: VaultItem) {
    if (!item.name.trim()) return;
    const stamp = nowIso();
    const nextItem = { ...item, name: item.name.trim(), updatedAt: stamp };
    const items = data?.items ?? [];
    const existing = items.find((entry) => entry.id === item.id);
    const next = {
      items: existing
        ? items.map((entry) => (entry.id === item.id ? nextItem : entry))
        : [...items, nextItem],
      folders: data?.folders ?? [],
    };
    requestSave(next);
    setEditorOpen(false);
    setSelectedId(item.id);
  }

  function softDelete(item: VaultItem) {
    if (!data) return;
    const next = {
      ...data,
      items: data.items.map((entry) =>
        entry.id === item.id ? { ...entry, deletedAt: nowIso() } : entry,
      ),
    };
    requestSave(next);
    setSelectedId(null);
  }

  function restore(item: VaultItem) {
    if (!data) return;
    requestSave({
      ...data,
      items: data.items.map((entry) =>
        entry.id === item.id ? { ...entry, deletedAt: null } : entry,
      ),
});
  }

  async function copySecret(item: VaultItem, field: "username" | "password" | "totp") {
    setCopyPending({ id: item.id, field });
  }

  async function submitCopy() {
    if (!copyPending) return;
    try {
      await window.tkeep.copy(copyPending.id, copyPending.field, copyPassword);
      setCopyFeedback("Copied — clears in 25 seconds");
      setCopyPending(null);
      setCopyPassword("");
      setTimeout(() => setCopyFeedback(""), 2_000);
    } catch {
      setAuthError("Master password is incorrect.");
    } finally {
      setCopyPassword("");
    }
  }

  async function submitReveal() {
    if (!selected) return;
    try {
      const value = await window.tkeep.reveal(selected.id, revealPassword);
      setRevealed({ id: selected.id, password: value.password });
      setRevealOpen(false);
      setRevealPassword("");
    } catch {
      setAuthError("Master password is incorrect.");
    } finally {
      setRevealPassword("");
    }
  }

  async function lock() {
    await window.tkeep.lock();
    setData(null);
    setStatus({ exists: true, locked: true });
    setSelectedId(null);
    setPassword("");
    setConfirmPassword("");
    setOldPassword("");
    setNewPassword("");
    setConfirmNewPassword("");
    setImportPassword("");
    setRepromptPassword("");
    setCopyPassword("");
    setRevealPassword("");
    setRevealed(null);
    setEditorItem(null);
    setEditorOpen(false);
    setPendingSave(null);
    setCopyPending(null);
    setRepromptOpen(false);
    setRevealOpen(false);
    setImportOpen(false);
    setChangePasswordOpen(false);
  }

  async function addFolder() {
    if (!data || !newFolder.trim()) return;
    const stamp = nowIso();
    const next = {
      ...data,
      folders: [
        ...data.folders,
        {
          id: await window.tkeep.newId(),
          name: newFolder.trim(),
          createdAt: stamp,
          updatedAt: stamp,
        },
      ],
    };
    await saveData(next);
    setNewFolder("");
    setFolderAdding(false);
  }

  async function importVault() {
    try {
      const result = await window.tkeep.importVault(importPassword);
      setData(result);
      setImportOpen(false);
      setImportPassword("");
    } catch {
      setAuthError("The encrypted vault could not be imported.");
    } finally {
      setImportPassword("");
    }
  }

  async function submitChangePassword() {
    if (newPassword !== confirmNewPassword) {
      setAuthError("The new passwords do not match.");
      setOldPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      return;
    }
    try {
      await window.tkeep.changePassword(oldPassword, newPassword);
      setChangePasswordOpen(false);
      setOldPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setCopyFeedback("Master password changed");
      setTimeout(() => setCopyFeedback(""), 2_000);
    } catch {
      setAuthError("The master password could not be changed.");
    } finally {
      setOldPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
    }
  }

  if (!status) {
    return (
      <div className="boot-screen">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="boot-mark">
          <ShieldCheck size={30} />
        </motion.div>
      </div>
    );
  }

  if (!data) {
    const creating = !status.exists;
    return (
      <main className="unlock-shell">
        <div className="unlock-orbit orbit-one" />
        <div className="unlock-orbit orbit-two" />
        <motion.section
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="unlock-card"
        >
          <div className="unlock-brand">
            <div className="brand-symbol"><img src={logoUrl} alt="" /></div>
            <span>TKeep</span>
          </div>
          <p className="eyebrow">{creating ? "NEW PRIVATE VAULT" : "WELCOME BACK"}</p>
          <h1>{creating ? "Create your quiet place." : "Unlock your vault."}</h1>
          <p className="unlock-copy">
            {creating
              ? "Your vault stays encrypted on this device. No accounts, servers, or cloud."
              : "Enter your master password to open the vault on this device."}
          </p>
          <form
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (creating) createVault();
              else unlockVault();
            }}
          >
            <label>
              Master password
              <div className="password-field">
                <LockKeyhole size={17} />
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoFocus
                  placeholder={creating ? "At least 8 characters" : "Enter password"}
                />
              </div>
            </label>
            {creating && (
              <label>
                Confirm password
                <div className="password-field">
                  <LockKeyhole size={17} />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Repeat password"
                  />
                </div>
              </label>
            )}
            {authError && <div className="auth-error">{authError}</div>}
            <button className="primary-button" disabled={busy} type="submit">
              {busy ? "Securing…" : creating ? "Create vault" : "Unlock vault"}
              <ChevronRight size={17} />
            </button>
          </form>
          <div className="local-note"><ShieldCheck size={14} /> Local-only · Encrypted · Offline</div>
        </motion.section>
      </main>
    );
  }

  const reused = activeItems.filter((item) => isReused(activeItems, item));
  const old = activeItems.filter(isOld);
  const weakCount = activeItems.filter(isWeak).length;
  const healthScore = Math.max(
    0,
    100 - weakCount * 12 - reused.length * 8 - old.length * 5,
  );
  const healthTip =
    weakCount > 0
      ? `Strengthen ${weakCount} weak ${weakCount === 1 ? "password" : "passwords"}`
      : reused.length > 0
        ? "Give reused passwords a unique replacement"
        : old.length > 0
          ? "Refresh the passwords that have aged"
          : "Your vault is calm — keep it that way";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="app-brand">
          <div className="brand-symbol"><img src={logoUrl} alt="" /></div>
          <span>TKeep</span>
          <button
            className="icon-button theme-toggle"
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            aria-label="Toggle theme"
          >
            {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
        <button className="new-login" onClick={() => openEditor()}>
          <Plus size={17} /> New login
        </button>
        <nav className="side-nav" aria-label="Vault navigation">
          <button className={view === "all" ? "active" : ""} onClick={() => setView("all")}>
            <KeyRound size={17} /> All logins <span>{activeItems.length}</span>
          </button>
          <button
            className={view === "favorites" ? "active" : ""}
            onClick={() => setView("favorites")}
          >
            <Star size={17} /> Favorites
          </button>
          <button className={view === "health" ? "active" : ""} onClick={() => setView("health")}>
            <HeartPulse size={17} /> Health <span>{activeItems.filter(isWeak).length}</span>
          </button>
          <button className={view === "trash" ? "active" : ""} onClick={() => setView("trash")}>
            <Trash2 size={17} /> Trash
          </button>
        </nav>
        <div className="folder-heading">
          <span>FOLDERS</span>
          <button onClick={() => setFolderAdding(!folderAdding)} aria-label="Add folder">
            <Plus size={15} />
          </button>
        </div>
        {folderAdding && (
          <form className="folder-form" onSubmit={(event) => { event.preventDefault(); addFolder(); }}>
            <input value={newFolder} onChange={(event) => setNewFolder(event.target.value)} autoFocus />
            <button type="submit"><Check size={14} /></button>
          </form>
        )}
        <div className="folder-list">
          {data.folders.map((folder) => (
            <button
              key={folder.id}
              className={view === "folder" && folderId === folder.id ? "active" : ""}
              onClick={() => { setFolderId(folder.id); setView("folder"); }}
            >
              <Folder size={16} /> {folder.name}
            </button>
          ))}
        </div>
        <div className="sidebar-bottom">
          <button onClick={() => setSettingsOpen(true)}><Settings size={16} /> Settings</button>
          <button onClick={lock}><LogOut size={16} /> Lock vault</button>
        </div>
      </aside>

      <section className="item-pane">
        <header className="pane-header">
          <div>
            <p>{view === "health" ? "OFFLINE SECURITY" : "PRIVATE VAULT"}</p>
            <h2>
              {view === "all" ? "All logins" :
                view === "favorites" ? "Favorites" :
                view === "trash" ? "Trash" :
                view === "health" ? "Health dashboard" :
                data.folders.find((folder) => folder.id === folderId)?.name ?? "Folder"}
            </h2>
          </div>
          <button className="icon-button" onClick={() => setCommandOpen(true)} aria-label="Command palette">
            <Zap size={17} />
          </button>
        </header>
        <div className="search-box">
          <Search size={17} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search vault…" />
          <kbd>⌘K</kbd>
        </div>
        {view === "health" && (
          <>
            <div className="health-summary">
              <div><AlertTriangle size={17} /><b>{weakCount}</b><span>Weak</span></div>
              <div><RefreshCw size={17} /><b>{reused.length}</b><span>Reused</span></div>
              <div><Clock3 size={17} /><b>{old.length}</b><span>Old</span></div>
            </div>
            <motion.div
              className="pulse-card"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div
                className="pulse-ring"
                style={{ "--score": `${healthScore * 3.6}deg` } as CSSProperties}
              >
                <span>{healthScore}</span>
              </div>
              <div>
                <small>VAULT PULSE</small>
                <b>{healthScore >= 90 ? "Beautifully secure" : healthScore >= 70 ? "Getting stronger" : "A little care needed"}</b>
                <p>{healthTip}</p>
              </div>
              <Sparkles size={16} />
            </motion.div>
          </>
        )}
        <div className="item-list">
          <AnimatePresence mode="popLayout">
            {filtered.map((item) => (
              <motion.button
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -12 }}
                key={item.id}
                className={`item-row ${selectedId === item.id ? "selected" : ""}`}
                onClick={() => setSelectedId(item.id)}
              >
                <span className="item-avatar">{item.name.charAt(0).toUpperCase()}</span>
                <span className="item-text">
                  <b>{item.name}</b>
                  <small>{item.username || item.uris[0]?.uri || "No username"}</small>
                </span>
                {item.favorite && <Star size={14} className="favorite-star" />}
              </motion.button>
            ))}
          </AnimatePresence>
          {filtered.length === 0 && (
            <div className="empty-list">
              <ShieldCheck size={28} />
              <b>{search ? "No matches" : "Nothing here"}</b>
              <span>{search ? "Try another search." : "Add a login to begin."}</span>
            </div>
          )}
        </div>
      </section>

      <main className="detail-pane">
        {selected ? (
          <motion.div key={selected.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="detail">
            <div className="detail-top">
              <span className="detail-avatar">{selected.name.charAt(0).toUpperCase()}</span>
              <div>
                <h1>{selected.name}</h1>
                <p>{selected.uris[0]?.uri || "No website"}</p>
              </div>
              <div className="detail-actions">
                <button
                  className="icon-button"
                  onClick={() => {
                    const next = { ...data, items: data.items.map((item) =>
                      item.id === selected.id ? { ...item, favorite: !item.favorite } : item,
                    ) };
                    requestSave(next);
                  }}
                  aria-label="Toggle favorite"
                >
                  <Star size={17} fill={selected.favorite ? "currentColor" : "none"} />
                </button>
                <button className="icon-button" onClick={() => openEditor(selected)} aria-label="Edit">
                  <Pencil size={17} />
                </button>
              </div>
            </div>
            {selected.deletedAt ? (
              <button className="restore-button" onClick={() => restore(selected)}>
                <RefreshCw size={16} /> Restore login
              </button>
            ) : (
              <>
                <DetailField label="Username" value={selected.username} icon={<UserRound size={16} />} onCopy={() => copySecret(selected, "username")} />
                <DetailField
                  label="Password"
                  value={revealed?.id === selected.id ? revealed.password : "••••••••••••••••"}
                  icon={<KeyRound size={16} />}
                  onCopy={() => copySecret(selected, "password")}
                  onReveal={() => setRevealOpen(true)}
                  mono
                />
                {selected.totpSecret && totp && (
                  <div className="totp-card">
                    <div className="totp-ring" style={{ "--progress": `${(totp.remaining / 30) * 100}%` } as CSSProperties}>
                      <span>{totp.remaining}</span>
                    </div>
                    <div><small>ONE-TIME CODE</small><b className="mono">{totp.code.slice(0, 3)} {totp.code.slice(3)}</b></div>
                    <button onClick={() => copySecret(selected, "totp")}><Copy size={15} /></button>
                  </div>
                )}
                {selected.uris.map((uri, index) => (
                  <DetailField key={`${uri.uri}-${index}`} label="Website" value={uri.uri} icon={<GlobeIcon />} />
                ))}
                {selected.notes && (
                  <div className="notes-card"><small>NOTES</small><p>{selected.notes}</p></div>
                )}
                {selected.customFields.map((field) => (
                  <DetailField key={field.id} label={field.label} value={field.type === "hidden" ? "••••••••" : field.value} icon={<KeyRound size={16} />} mono={field.type === "hidden"} />
                ))}
                <div className="detail-footer">
                  <span>Updated {new Date(selected.updatedAt).toLocaleDateString()}</span>
                  <button onClick={() => softDelete(selected)}><Trash2 size={15} /> Move to trash</button>
                </div>
              </>
            )}
          </motion.div>
        ) : (
          <div className="detail-empty">
            <div className="empty-shield"><ShieldCheck size={38} /></div>
            <h2>Select a login</h2>
            <p>Choose an item to see its details, or add a new login to your private vault.</p>
            <button onClick={() => openEditor()}><Plus size={16} /> Add login</button>
          </div>
        )}
      </main>

      <AnimatePresence>
        {editorOpen && editorItem && (
          <ItemEditor
            item={editorItem}
            folders={data.folders}
            onClose={() => setEditorOpen(false)}
            onSave={saveItem}
          />
        )}
        {commandOpen && (
          <CommandPalette
            onClose={() => setCommandOpen(false)}
            onAdd={() => { setCommandOpen(false); openEditor(); }}
            onFavorites={() => { setCommandOpen(false); setView("favorites"); }}
            onHealth={() => { setCommandOpen(false); setView("health"); }}
            onTrash={() => { setCommandOpen(false); setView("trash"); }}
            onLock={() => { setCommandOpen(false); lock(); }}
          />
        )}
        {settingsOpen && (
          <SettingsDialog
            onClose={() => setSettingsOpen(false)}
            onImport={() => { setSettingsOpen(false); setImportOpen(true); }}
            onExport={() => window.tkeep.exportVault()}
            onChangePassword={() => {
              setSettingsOpen(false);
              setChangePasswordOpen(true);
            }}
          />
        )}
        {repromptOpen && (
          <PasswordDialog
            title="Confirm master password"
            description="This login is protected by an additional re-prompt."
            value={repromptPassword}
            onChange={setRepromptPassword}
            onCancel={() => {
              setRepromptOpen(false);
              setPendingSave(null);
              setRepromptPassword("");
            }}
            onSubmit={submitReprompt}
          />
        )}
        {copyPending && (
          <PasswordDialog
            title="Confirm before copying"
            description="The clipboard will clear automatically after 25 seconds."
            value={copyPassword}
            onChange={setCopyPassword}
            onCancel={() => {
              setCopyPending(null);
              setCopyPassword("");
            }}
            onSubmit={submitCopy}
          />
        )}
        {revealOpen && (
          <PasswordDialog
            title="Reveal password"
            description="Confirm your master password to reveal this secret."
            value={revealPassword}
            onChange={setRevealPassword}
            onCancel={() => {
              setRevealOpen(false);
              setRevealPassword("");
            }}
            onSubmit={submitReveal}
          />
        )}
        {importOpen && (
          <PasswordDialog
            title="Import encrypted vault"
            description="Enter the master password of the vault file you choose."
            value={importPassword}
            onChange={setImportPassword}
            onCancel={() => {
              setImportOpen(false);
              setImportPassword("");
            }}
            onSubmit={importVault}
          />
        )}
        {changePasswordOpen && (
          <ChangePasswordDialog
            oldPassword={oldPassword}
            newPassword={newPassword}
            confirmPassword={confirmNewPassword}
            onOldChange={setOldPassword}
            onNewChange={setNewPassword}
            onConfirmChange={setConfirmNewPassword}
            onCancel={() => {
              setChangePasswordOpen(false);
              setOldPassword("");
              setNewPassword("");
              setConfirmNewPassword("");
            }}
            onSubmit={submitChangePassword}
          />
        )}
      </AnimatePresence>
      {copyFeedback && <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="toast"><Check size={15} /> {copyFeedback}</motion.div>}
      {authError && <div className="global-error" onClick={() => setAuthError("")}>{authError}</div>}
    </div>
  );
}

function GlobeIcon() {
  return <span className="globe-icon">◎</span>;
}

function DetailField({
  label,
  value,
  icon,
  onCopy,
  onReveal,
  mono = false,
}: {
  label: string;
  value: string;
  icon: ReactNode;
  onCopy?: () => void;
  onReveal?: () => void;
  mono?: boolean;
}) {
  return (
    <div className={`detail-field ${mono ? "mono" : ""}`}>
      <div className="field-icon">{icon}</div>
      <div><small>{label.toUpperCase()}</small><b>{value || "—"}</b></div>
      {onReveal && <button onClick={onReveal}><Eye size={15} /></button>}
      {onCopy && <button onClick={onCopy}><Copy size={15} /></button>}
    </div>
  );
}

function ItemEditor({
  item,
  folders,
  onClose,
  onSave,
}: {
  item: VaultItem;
  folders: VaultData["folders"];
  onClose: () => void;
  onSave: (item: VaultItem) => void;
}) {
  const [draft, setDraft] = useState(item);
  const [uriDraft, setUriDraft] = useState("");
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [generated, setGenerated] = useState("");

  async function generatePassword() {
    const value = await window.tkeep.generatePassword({
      length: 24,
      lowercase: true,
      uppercase: true,
      digits: true,
      symbols: true,
    });
    setGenerated(value);
  }

  async function generateUsername() {
    const value = await window.tkeep.generateUsername({
      words: 2,
      separator: ".",
      digits: 2,
    });
    setDraft({ ...draft, username: value });
  }

  function update<K extends keyof VaultItem>(key: K, value: VaultItem[K]) {
    setDraft({ ...draft, [key]: value });
  }

  function addUri() {
    if (!uriDraft.trim()) return;
    update("uris", [
      ...draft.uris,
      { uri: uriDraft.trim(), match: "host" as const },
    ]);
    setUriDraft("");
  }

  async function addCustomField() {
    update("customFields", [
      ...draft.customFields,
      { id: await window.tkeep.newId(), label: "Custom field", type: "text", value: "" },
    ]);
  }

  return (
    <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section
        className="editor-modal"
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
      >
        <header>
          <div><small>PRIVATE LOGIN</small><h2>{item.name ? "Edit login" : "New login"}</h2></div>
          <button onClick={onClose}><X size={18} /></button>
        </header>
        <form onSubmit={(event) => { event.preventDefault(); onSave(draft); }}>
          <div className="editor-grid">
            <label className="wide">Name *<input value={draft.name} onChange={(event) => update("name", event.target.value)} autoFocus required /></label>
            <label>Folder<select value={draft.folderId ?? ""} onChange={(event) => update("folderId", event.target.value || null)}><option value="">No folder</option>{folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
            <label>Username<div className="inline-input"><input value={draft.username} onChange={(event) => update("username", event.target.value)} /><button type="button" onClick={generateUsername}><Sparkles size={15} /></button></div></label>
            <label>Password<div className="inline-input"><input className="mono" type="text" value={draft.password} onChange={(event) => update("password", event.target.value)} /><button type="button" onClick={() => setGeneratorOpen(!generatorOpen)}><Sparkles size={15} /></button></div><PasswordMeter password={draft.password} /></label>
            {generatorOpen && (
              <div className="generator-panel wide">
                <span>24-character strong password</span>
                <button type="button" onClick={generatePassword}>Generate</button>
                {generated && <button className="mono" type="button" onClick={() => { update("password", generated); setGeneratorOpen(false); }}>{generated}</button>}
              </div>
            )}
            <label>TOTP secret<input value={draft.totpSecret} onChange={(event) => update("totpSecret", event.target.value)} placeholder="Base32 or otpauth:// URI" /></label>
            <label>Notes<textarea value={draft.notes} onChange={(event) => update("notes", event.target.value)} /></label>
            <div className="uri-editor wide">
              <span>Website URIs</span>
              {draft.uris.map((uri: VaultUri, index: number) => (
                <div key={`${uri.uri}-${index}`}>
                  <input value={uri.uri} onChange={(event) => update("uris", draft.uris.map((entry, entryIndex) => entryIndex === index ? { ...entry, uri: event.target.value } : entry))} />
                  <select value={uri.match} onChange={(event) => update("uris", draft.uris.map((entry, entryIndex) => entryIndex === index ? { ...entry, match: event.target.value as VaultUri["match"] } : entry))}>
                    <option value="host">Host</option><option value="base_domain">Base domain</option><option value="starts_with">Starts with</option><option value="exact">Exact</option><option value="never">Never</option>
                  </select>
                  <button type="button" onClick={() => update("uris", draft.uris.filter((_, entryIndex) => entryIndex !== index))}><X size={14} /></button>
                </div>
              ))}
              <div><input value={uriDraft} onChange={(event) => setUriDraft(event.target.value)} placeholder="https://example.com" /><button type="button" onClick={addUri}><Plus size={14} /> Add URI</button></div>
            </div>
            <div className="custom-fields wide">
              <span>Custom fields</span>
              {draft.customFields.map((field: CustomField, index: number) => (
                <div key={field.id}>
                  <input value={field.label} onChange={(event) => update("customFields", draft.customFields.map((entry, entryIndex) => entryIndex === index ? { ...entry, label: event.target.value } : entry))} />
                  <select value={field.type} onChange={(event) => update("customFields", draft.customFields.map((entry, entryIndex) => entryIndex === index ? { ...entry, type: event.target.value as CustomField["type"] } : entry))}><option value="text">Text</option><option value="hidden">Hidden</option></select>
                  <input value={field.value} onChange={(event) => update("customFields", draft.customFields.map((entry, entryIndex) => entryIndex === index ? { ...entry, value: event.target.value } : entry))} />
                  <button type="button" onClick={() => update("customFields", draft.customFields.filter((_, entryIndex) => entryIndex !== index))}><X size={14} /></button>
                </div>
              ))}
              <button type="button" onClick={addCustomField}><Plus size={14} /> Add custom field</button>
            </div>
            <label className="toggle-row wide"><input type="checkbox" checked={draft.reprompt} onChange={(event) => update("reprompt", event.target.checked)} /><span><b>Require master password</b><small>Ask again before revealing or changing this login.</small></span></label>
          </div>
          <footer><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button">Save login</button></footer>
        </form>
      </motion.section>
    </motion.div>
  );
}

function PasswordMeter({ password }: { password: string }) {
  const score = passwordStrength(password);
  return <div className="strength-meter"><span style={{ width: `${score * 20}%` }} /><small>{["Add a password", "Very weak", "Weak", "Fair", "Strong", "Excellent"][score]}</small></div>;
}

function CommandPalette({
  onClose,
  onAdd,
  onFavorites,
  onHealth,
  onTrash,
  onLock,
}: {
  onClose: () => void;
  onAdd: () => void;
  onFavorites: () => void;
  onHealth: () => void;
  onTrash: () => void;
  onLock: () => void;
}) {
  const commands = [
    { label: "New login", icon: <Plus size={16} />, action: onAdd },
    { label: "Favorites", icon: <Star size={16} />, action: onFavorites },
    { label: "Health dashboard", icon: <HeartPulse size={16} />, action: onHealth },
    { label: "Trash", icon: <Trash2 size={16} />, action: onTrash },
    { label: "Lock vault", icon: <LockKeyhole size={16} />, action: onLock },
  ];
  return (
    <motion.div className="command-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
      <motion.div className="command-palette" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} onMouseDown={(event) => event.stopPropagation()}>
        <div><Search size={18} /><input autoFocus placeholder="Type a command…" /></div>
        {commands.map((command) => <button key={command.label} onClick={command.action}>{command.icon}<span>{command.label}</span><ChevronRight size={15} /></button>)}
      </motion.div>
    </motion.div>
  );
}

function PasswordDialog({
  title,
  description,
  value,
  onChange,
  onCancel,
  onSubmit,
}: {
  title: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.form className="password-dialog" onSubmit={(event) => { event.preventDefault(); onSubmit(); }} initial={{ scale: 0.96, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>
        <div className="dialog-icon"><LockKeyhole size={22} /></div>
        <h2>{title}</h2><p>{description}</p>
        <input type="password" value={value} onChange={(event) => onChange(event.target.value)} autoFocus />
        <div><button type="button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Continue</button></div>
      </motion.form>
    </motion.div>
  );
}

function ChangePasswordDialog({
  oldPassword,
  newPassword,
  confirmPassword,
  onOldChange,
  onNewChange,
  onConfirmChange,
  onCancel,
  onSubmit,
}: {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
  onOldChange: (value: string) => void;
  onNewChange: (value: string) => void;
  onConfirmChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.form
        className="password-dialog change-password-dialog"
        onSubmit={(event) => { event.preventDefault(); onSubmit(); }}
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
      >
        <div className="dialog-icon"><KeyRound size={22} /></div>
        <h2>Change master password</h2>
        <p>Your vault will be re-encrypted locally with the new password.</p>
        <label>Current password<input type="password" value={oldPassword} onChange={(event) => onOldChange(event.target.value)} autoFocus /></label>
        <label>New password<input type="password" value={newPassword} onChange={(event) => onNewChange(event.target.value)} /></label>
        <label>Confirm new password<input type="password" value={confirmPassword} onChange={(event) => onConfirmChange(event.target.value)} /></label>
        <div><button type="button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button">Change password</button></div>
      </motion.form>
    </motion.div>
  );
}

function SettingsDialog({
  onClose,
  onImport,
  onExport,
  onChangePassword,
}: {
  onClose: () => void;
  onImport: () => void;
  onExport: () => void;
  onChangePassword: () => void;
}) {
  return (
    <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.section className="settings-modal" initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        <header><div><small>VAULT CONTROLS</small><h2>Settings</h2></div><button onClick={onClose}><X size={18} /></button></header>
        <button onClick={onImport}><Upload size={18} /><span><b>Import encrypted vault</b><small>Replace this vault with a .tkeep file</small></span><ChevronRight size={16} /></button>
        <button onClick={onExport}><Download size={18} /><span><b>Export encrypted vault</b><small>Save an encrypted backup</small></span><ChevronRight size={16} /></button>
        <button onClick={onChangePassword}><KeyRound size={18} /><span><b>Change master password</b><small>Re-encrypt the entire vault</small></span><ChevronRight size={16} /></button>
        <div className="settings-note"><CircleGauge size={18} /><span><b>Offline & local</b><small>No network connections. No cloud sync.</small></span></div>
      </motion.section>
    </motion.div>
  );
}

export default App;
