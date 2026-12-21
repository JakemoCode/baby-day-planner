const NIGHT_KEY = "bdp.night";
const listeners = new Set<() => void>();

/** Read from <html>, so it is true before React hydrates. */
export function isNight(): boolean {
  return document.documentElement.getAttribute("data-theme") === "dark";
}

export function isNightOnServer(): boolean {
  return false;
}

export function subscribeNight(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Keeps the phone's status bar the same color as the page ground. */
export function syncStatusBar() {
  const ground = getComputedStyle(document.documentElement).getPropertyValue("--color-bg").trim();
  if (!ground) return;
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((tag) => tag.setAttribute("content", ground));
}

/** Remembered per device: the phone in the nursery can be dark while the other stays light. */
export function setNight(night: boolean) {
  const root = document.documentElement;
  if (night) root.setAttribute("data-theme", "dark");
  else root.removeAttribute("data-theme");
  try {
    localStorage.setItem(NIGHT_KEY, night ? "1" : "0");
  } catch {
    // Private browsing: the choice lasts for this page only.
  }
  syncStatusBar();
  listeners.forEach((listener) => listener());
}

/** Runs inline before first paint, so a saved night never flashes bright. */
export const NIGHT_BOOT_SCRIPT = `try{if(localStorage.getItem("${NIGHT_KEY}")==="1"){var d=document.documentElement;d.setAttribute("data-theme","dark");var m=document.querySelector('meta[name="theme-color"]'),c=getComputedStyle(d).getPropertyValue("--color-bg").trim();if(m&&c)m.setAttribute("content",c)}}catch(e){}`;
