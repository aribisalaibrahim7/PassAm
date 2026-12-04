const SIDEBAR_STORAGE_KEY = "passam_sidebar_collapsed";
const SIDEBAR_EVENT = "sidebar-toggle";

export function subscribeToOnlineStatus(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function getOnlineStatusSnapshot(): boolean {
  return navigator.onLine;
}

export function getOnlineStatusServerSnapshot(): boolean {
  return true;
}

export function subscribeToSidebarState(callback: () => void): () => void {
  window.addEventListener(SIDEBAR_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(SIDEBAR_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function getSidebarStateSnapshot(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function getSidebarStateServerSnapshot(): boolean {
  return false;
}

export function setSidebarState(collapsed: boolean): void {
  window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
  document.documentElement.classList.toggle("sidebar-collapsed", collapsed);
  window.dispatchEvent(new CustomEvent(SIDEBAR_EVENT, { detail: collapsed }));
}
