// The desktop sidebar can fold down to an icon rail. The choice is kept per browser.
// The look is driven by `data-sidebar="collapsed"` on <html> (see globals.css), which a tiny script in
// the root layout sets before the first paint, so a collapsed sidebar never flashes open on load.

export const SIDEBAR_KEY = "cobunk:sidebar";

/** Runs in <head> before anything draws: copy the saved choice onto <html>. */
export function sidebarScript(): string {
  return `(function(){try{if(localStorage.getItem(${JSON.stringify(SIDEBAR_KEY)})==="collapsed")document.documentElement.setAttribute("data-sidebar","collapsed");}catch(e){}})();`;
}

export function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "collapsed";
  } catch {
    return false; // private window or storage blocked
  }
}

/** Draw the sidebar folded or open (globals.css reads the attribute). */
export function applySidebarCollapsed(collapsed: boolean) {
  if (collapsed) document.documentElement.setAttribute("data-sidebar", "collapsed");
  else document.documentElement.removeAttribute("data-sidebar");
}

export function saveSidebarCollapsed(collapsed: boolean) {
  applySidebarCollapsed(collapsed);
  try {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? "collapsed" : "expanded");
  } catch { /* private window: it still works until the page is reloaded */ }
}

/** True when a key press belongs to whatever the person is typing in, so "[" shouldn't fold the sidebar. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return !!target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='textbox'], [role='combobox']");
}
