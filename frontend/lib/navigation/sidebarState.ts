/** Where the desktop sidebar's open/closed choice is kept (this browser only). */
export const SIDEBAR_COLLAPSED_KEY = 'media_tool_sidebar_collapsed';

/**
 * Runs in <head>, before anything paints: marks <html data-sidebar="collapsed"> when the rail was
 * left closed. globals.css draws the rail at its closed width from the first frame (until React
 * takes over), so a closed sidebar never shows up open and then snaps shut on load.
 */
export const SIDEBAR_BOOT_SCRIPT = `(function(){try{if(localStorage.getItem("${SIDEBAR_COLLAPSED_KEY}")==="1")document.documentElement.setAttribute("data-sidebar","collapsed")}catch(e){}})()`;

/** Keeps the <html> mark in step with a change made on the page (for the next shell that mounts). */
export function markSidebarCollapsed(collapsed: boolean) {
  if (collapsed) document.documentElement.setAttribute('data-sidebar', 'collapsed');
  else document.documentElement.removeAttribute('data-sidebar');
}
