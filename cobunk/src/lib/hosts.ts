// The public site lives at cobunk.com and the app at app.cobunk.com. Both are the same deploy, so
// a tiny script in the root layout sends each address to the right half before the page draws.
// The public half: the home page, /privacy, /terms and /form/{orgId} (the website contact form).
// Any other address (localhost, cobunk-app.web.app, previews) is left alone.

export const SITE_HOSTS = ["cobunk.com", "www.cobunk.com"];
export const APP_HOST = "app.cobunk.com";

/**
 * Where to send this page, or null to stay. Self-contained (no imports or outer names) because
 * its source is inlined into the page as a script; `site` and `app` are SITE_HOSTS and APP_HOST.
 */
export function hostRedirect(host: string, path: string, rest: string, site: string[], app: string): string | null {
  host = host.toLowerCase();
  // Pages of the public site: the home page, the privacy policy and terms, and the website
  // contact form that companies embed on their own sites (it must not move, or the iframe breaks).
  const pub = /^\/(privacy|terms)\/?$/.test(path) || /^\/form(\/|$)/.test(path);
  // Everything else belongs to the app.
  if (site.indexOf(host) >= 0 && path !== "/" && !pub) return "https://" + app + path + rest;
  // The app has no home page of its own; Today sends signed-out people to sign-in.
  if (host === app && path === "/") return "/today" + rest;
  // Public pages opened on the app's address go to the public site.
  if (host === app && pub) return "https://" + site[0] + path + rest;
  return null;
}

/** The inline script: runs hostRedirect on the current address and moves there if needed. */
export function hostScript(): string {
  const args = `location.hostname,location.pathname,location.search+location.hash,${JSON.stringify(SITE_HOSTS)},${JSON.stringify(APP_HOST)}`;
  return `(function(){var to=(${hostRedirect.toString()})(${args});if(to)location.replace(to);})();`;
}
