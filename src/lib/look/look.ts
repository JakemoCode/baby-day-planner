/** The looks on offer. "current" is the shipped palette and sets no attribute. */
export const LOOKS = [
  { id: "current", name: "Current" },
  { id: "oat", name: "Oat" },
  { id: "fog", name: "Fog" },
  { id: "heather", name: "Heather" },
  { id: "birch", name: "Birch" },
] as const;

export type LookId = (typeof LOOKS)[number]["id"];

const LOOK_KEY = "bdp.look";
const NIGHT_KEY = "bdp.night";
const listeners = new Set<() => void>();

/** `<look>:<day|night>`, read from <html> so it is true before React hydrates. */
export function getLookSnapshot(): string {
  const root = document.documentElement;
  const look = root.getAttribute("data-look") ?? "current";
  return `${look}:${root.getAttribute("data-theme") === "dark" ? "night" : "day"}`;
}

export function getServerLookSnapshot(): string {
  return "current:day";
}

export function subscribeLook(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function persist(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing: the choice lasts for this page only.
  }
}

/** Keeps the phone's status bar the same color as the page ground. */
export function syncStatusBar() {
  const ground = getComputedStyle(document.documentElement).getPropertyValue("--color-bg").trim();
  if (ground) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ground);
}

function changed() {
  syncStatusBar();
  listeners.forEach((listener) => listener());
}

export function setLook(look: LookId) {
  const root = document.documentElement;
  if (look === "current") root.removeAttribute("data-look");
  else root.setAttribute("data-look", look);
  persist(LOOK_KEY, look);
  changed();
}

export function setNight(night: boolean) {
  const root = document.documentElement;
  if (night) root.setAttribute("data-theme", "dark");
  else root.removeAttribute("data-theme");
  persist(NIGHT_KEY, night ? "1" : "0");
  changed();
}

const SAVED_LOOKS = LOOKS.filter((look) => look.id !== "current").map((look) => look.id);

/** Runs inline before first paint, so a saved night look never flashes bright. */
export const LOOK_BOOT_SCRIPT = `try{var d=document.documentElement,l=localStorage.getItem("${LOOK_KEY}");if(${JSON.stringify(SAVED_LOOKS)}.indexOf(l)>-1)d.setAttribute("data-look",l);if(localStorage.getItem("${NIGHT_KEY}")==="1")d.setAttribute("data-theme","dark");var m=document.querySelector('meta[name="theme-color"]'),c=getComputedStyle(d).getPropertyValue("--color-bg").trim();if(m&&c)m.setAttribute("content",c)}catch(e){}`;
