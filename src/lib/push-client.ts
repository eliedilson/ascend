/** What a browser needs to turn push on for this device. Used by Profile and by the first-screen prompt. */

export function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const device = /iphone/i.test(ua) ? "iPhone" : /ipad/i.test(ua) ? "iPad" : /android/i.test(ua) ? "Android" : /mac/i.test(ua) ? "Mac" : /windows/i.test(ua) ? "Windows" : "Device";
  const browser = /edg\//i.test(ua) ? "Edge" : /firefox/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "browser";
  return `${device} · ${browser}`;
}

export const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/**
 * The person's own choice on this device, kept on the device: "off" once they turn push
 * off in Profile, "later" once they answer "Not now". Either one stops ASCEND from turning
 * push on, or asking again, by itself.
 */
const CHOICE = "ascend-push-choice";
export function pushChoice(): "off" | "later" | null {
  try {
    const v = localStorage.getItem(CHOICE);
    return v === "off" || v === "later" ? v : null;
  } catch {
    return null;
  }
}
export function rememberPushChoice(choice: "off" | "later" | null) {
  try {
    if (choice) localStorage.setItem(CHOICE, choice);
    else localStorage.removeItem(CHOICE);
  } catch {
    // Private windows may refuse; the choice then lasts for this visit only.
  }
}
