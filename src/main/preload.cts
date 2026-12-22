import { contextBridge, ipcRenderer } from "electron";

const invoke = <T,>(channel: string, payload?: unknown): Promise<T> =>
  ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld("tkeep", {
  status: () => invoke("tkeep:status"),
  create: (password: string) => invoke("tkeep:create", { password }),
  unlock: (password: string) => invoke("tkeep:unlock", { password }),
  lock: () => invoke("tkeep:lock"),
  save: (data: unknown, password?: string) =>
    invoke("tkeep:save", { data, password }),
  reveal: (id: string, password: string) =>
    invoke("tkeep:reveal", { id, password }),
  copy: (id: string, field: "username" | "password" | "totp", password: string) =>
    invoke("tkeep:copy", { id, field, password }),
  newId: () => invoke("tkeep:new-id"),
  generatePassword: (options: unknown) =>
    invoke("tkeep:generate-password", options),
  generateUsername: (options: unknown) =>
    invoke("tkeep:generate-username", options),
  totp: (secret: string) => invoke("tkeep:totp", { secret }),
  changePassword: (oldPassword: string, newPassword: string) =>
    invoke("tkeep:change-password", { oldPassword, newPassword }),
  exportVault: () => invoke("tkeep:export"),
  importVault: (password: string) => invoke("tkeep:import", { password }),
});
