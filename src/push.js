// Web Push subscription helpers (PWA notifications) for gc-buddy.
// The service worker (public/sw.js) handles incoming pushes; this module asks
// permission, subscribes, and registers the subscription with the push-subscribe
// Edge Function (which writes it to Supabase with the service role).

// Public VAPID key — matches the private key stored only in Supabase.
const VAPID_PUBLIC = "BEuGwIs2CzrIM2ojutMwcxA4RghB2SoO7PnYxa6OZ0MEUtYtX8pZAubJVoKrwN9A0j9AqMjj4pNFA_sPtzHkzDY";
const SUBSCRIBE_URL = "https://uxdrldreaockdloqvojs.functions.supabase.co/push-subscribe";
const APP = "gc-buddy";

export function pushSupported() {
  try {
    return typeof window !== "undefined" &&
      "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  } catch { return false; }
}

export function pushPermission() {
  try { return Notification.permission; } catch { return "default"; }
}

function urlB64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch { return null; }
}

// Ask permission, subscribe, and register with the backend. Returns { ok, reason? }.
export async function enablePush(rollNumber) {
  if (!pushSupported()) return { ok: false, reason: "unsupported" };
  let perm;
  try { perm = await Notification.requestPermission(); } catch { perm = "denied"; }
  if (perm !== "granted") return { ok: false, reason: perm === "denied" ? "denied" : "dismissed" };
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC),
      });
    }
    const res = await fetch(SUBSCRIBE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "subscribe",
        app: APP,
        roll_number: rollNumber || null,
        user_agent: (navigator.userAgent || "").slice(0, 300),
        subscription: sub.toJSON(),
      }),
    });
    return res.ok ? { ok: true } : { ok: false, reason: "save" };
  } catch {
    return { ok: false, reason: "error" };
  }
}

// Unsubscribe the device and remove its row.
export async function disablePush() {
  try {
    const sub = await currentSubscription();
    if (sub) {
      const endpoint = sub.endpoint;
      try { await sub.unsubscribe(); } catch { /* ignore */ }
      try {
        await fetch(SUBSCRIBE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "unsubscribe", endpoint }),
        });
      } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
  return { ok: true };
}
