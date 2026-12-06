// The CoBunk member app for iPhone and Android (Capacitor; see docs/MEMBER_APP.md).
//
// The installed app runs the same member screens as the website (/my), built into the app by
// `npm run build:mobile`. Everything that behaves differently inside the app checks isNativeApp():
// sign-in kept on the phone, no Google pop-up sign-in, Stripe opening in the phone's browser sheet,
// the public address in links, and push registration.
//
// The check reads Capacitor's own bridge (window.Capacitor), which only the installed app has, so a
// website build can never think it is the app, and the website never loads any Capacitor code.

import { useParams, useSearchParams } from "next/navigation";
import { nativePlugins } from "@/lib/native-plugins";

type CapacitorGlobal = { isNativePlatform?: () => boolean; getPlatform?: () => string };

function cap(): CapacitorGlobal | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
}

/** True only inside the installed iPhone / Android app. */
export function isNativeApp(): boolean {
  try {
    return !!cap()?.isNativePlatform?.();
  } catch {
    return false;
  }
}

export function nativePlatform(): "ios" | "android" | "web" {
  try {
    const p = cap()?.getPlatform?.();
    return p === "ios" || p === "android" ? p : "web";
  } catch {
    return "web";
  }
}

/** The app's public address: links in the app open here, and Stripe sends people back here. */
export const PUBLIC_APP_ORIGIN = "https://app.cobunk.com";

/** The member app's own link scheme (com.cobunk.member://open?to=/my/rent): pages in the browser sheet use it to come back. */
export const APP_SCHEME = "com.cobunk.member";

/**
 * Two apps are built from these screens (scripts/build-mobile.mjs): the member app (/my) and the
 * partner app for referral partners (/partner). The build says which; the website is neither.
 */
export type NativeAppKind = "member" | "partner";
export const NATIVE_APP_KIND: NativeAppKind = process.env.NEXT_PUBLIC_NATIVE_APP_KIND === "partner" ? "partner" : "member";

/** Each app's id, which is also its link scheme. */
export const APP_IDS: Record<NativeAppKind, string> = { member: APP_SCHEME, partner: "com.cobunk.partner" };

/** Each app's home screen. */
export const APP_HOME: Record<NativeAppKind, string> = { member: "/my", partner: "/partner" };

/** What Stripe hands back that the member screens read: ?paid= (rent paid) and ?card= (card saved). */
const BACK_PARAMS = ["paid", "card"] as const;

/** Where /back-to-app sends the member in the app: member app pages only, with Stripe's ?paid= / ?card= kept. */
export function backTarget(to: string | null, q: { get(name: string): string | null }): string {
  const path = to && /^\/my(\/[a-z-]+)*$/.test(to) ? to : "/my";
  const keep = new URLSearchParams();
  for (const k of BACK_PARAMS) {
    const v = q.get(k);
    if (v && /^[A-Za-z0-9_-]{1,200}$/.test(v)) keep.set(k, v);
  }
  const rest = keep.toString();
  return rest ? `${path}?${rest}` : path;
}

/** The address of a pay link's page: /pay/{token} on the website, /pay?token= in the app's built-in screens. */
export function payLinkHref(token: string): string {
  return isNativeApp() ? `/pay?token=${encodeURIComponent(token)}` : `/pay/${token}`;
}

/**
 * The address to hand the server for return links (Stripe). Inside the app the page's own origin is
 * capacitor://localhost or https://localhost, which the server rightly refuses, so the app uses the
 * public address.
 */
export function appOrigin(): string {
  return isNativeApp() ? PUBLIC_APP_ORIGIN : window.location.origin;
}

/**
 * Leaves for another site (Stripe Checkout). In the app it opens in the phone's secure browser
 * sheet, so the member never leaves the app; on the website it is a normal page change.
 */
export async function openExternal(url: string): Promise<void> {
  if (!isNativeApp()) {
    window.location.assign(url);
    return;
  }
  const plugins = await nativePlugins();
  if (plugins) await plugins.Browser.open({ url, presentationStyle: "popover" });
  else window.location.assign(url);
}

/**
 * The token of a pay or signing link. On the website it is the address's last part (/pay/{token});
 * in the app's built-in screens these pages have a fixed address and the token comes as ?token=.
 */
export function useLinkToken(): string {
  return useRouteParam("token");
}

/**
 * A part of the address a page reads, such as a client's id: /partner/clients/{id} on the website;
 * in the app's built-in screens the page has a fixed address and it comes as ?id= (appHref).
 */
export function useRouteParam(name: string): string {
  const params = useParams<Record<string, string | string[] | undefined>>();
  const search = useSearchParams();
  const v = params?.[name];
  return (typeof v === "string" && v ? decodeURIComponent(v) : "") || search.get(name) || "";
}

/**
 * The address to link to: as it is on the website; in the app, the app's own screen for it
 * (/pay/{token} becomes /pay?token=, /partner/clients/{id} becomes /partner/client?id=). Links the
 * app has no screen for stay as they are (NativeAppShell opens them in the browser sheet).
 */
export function appHref(href: string): string {
  if (!isNativeApp() || !href.startsWith("/") || href.startsWith("//")) return href;
  return inAppPathFor(`${PUBLIC_APP_ORIGIN}${href}`) ?? href;
}

/**
 * The app screen for a link that opened the app (or a link inside it), or null when it isn't one of
 * this app's screens.
 *   https://app.cobunk.com/my/...                 the same member screen (member app)
 *   https://app.cobunk.com/partner/...            the same partner screen (partner app)
 *   https://app.cobunk.com/partner/clients/{id}   a client  -> /partner/client?id={id}
 *   https://app.cobunk.com/pay/{token}            a pay link   -> /pay?token={token}
 *   https://app.cobunk.com/sign/{token}           a signing link -> /sign?token={token}
 *   https://app.cobunk.com/signin                 sign-in
 *   com.cobunk.member://open?to=/my/rent          back from Stripe (/back-to-app, member app)
 * The app's built-in pay, signing and client screens have one fixed address each, so the token or id
 * moves into the query (useRouteParam reads it); any other query (?paid=, ?packet=, ?h=) is kept.
 */
export function inAppPathFor(url: string, kind: NativeAppKind = NATIVE_APP_KIND): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol === `${APP_IDS[kind]}:`) {
    if (kind === "partner") return APP_HOME.partner;
    return u.hostname === "open" || u.pathname.replace(/^\/+/, "") === "open" ? openTarget(u.searchParams.get("to")) : "/my";
  }
  if (u.origin !== PUBLIC_APP_ORIGIN) return null;
  const path = u.pathname.replace(/\/+$/, "") || "/";
  const withQuery = (base: string, key: string, value: string) => {
    const q = new URLSearchParams(u.search);
    q.delete(key);
    const rest = q.toString();
    return `${base}?${key}=${value}${rest ? `&${rest}` : ""}`;
  };
  // Before the partner screens: /partner/clients/{id} would look like one.
  const client = kind === "partner" ? /^\/partner\/clients\/([A-Za-z0-9_-]{1,200})$/.exec(path) : null;
  if (client) return withQuery("/partner/client", "id", client[1]);
  const home = APP_HOME[kind];
  if (path === home || new RegExp(`^${home}/[a-z-]+(/[a-z-]+)*$`).test(path)) return `${path}${u.search}`;
  if (path === "/signin" || path === "/start" || path === "/") return path === "/" ? "/" : "/signin";
  const link = /^\/(pay|sign)\/([A-Za-z0-9_-]{8,200})$/.exec(path);
  if (link) return withQuery(`/${link[1]}`, "token", link[2]);
  // Already the app's own pay or signing screen (payLinkHref).
  if ((path === "/pay" || path === "/sign") && /^[A-Za-z0-9_-]{8,200}$/.test(u.searchParams.get("token") ?? "")) return `${path}${u.search}`;
  return null;
}

/** ?to= of an app link: a member app page (with its ?paid=), else Home. */
function openTarget(to: string | null): string {
  if (!to) return "/my";
  const [path, query = ""] = to.split("?");
  return backTarget(path, new URLSearchParams(query));
}

