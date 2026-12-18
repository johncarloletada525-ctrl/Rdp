const STORAGE_KEY = "flix-cloud-provider";
const CHANGE_EVENT = "flix-provider-selection";

export function subscribeToProviderSelection(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

export function getProviderSelection() {
  return window.localStorage.getItem(STORAGE_KEY) || "azure";
}

export function getServerProviderSelection() {
  return "azure";
}

export function setProviderSelection(providerId: string) {
  window.localStorage.setItem(STORAGE_KEY, providerId);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
