import React, { useEffect, useState } from "react";
import { pushSupported, pushPermission, currentSubscription, enablePush, disablePush } from "./push";

// Opt-in toggle for daily practice reminders (Web Push). Renders nothing where
// the browser can't do push (e.g. iOS before Add-to-Home-Screen).
export default function ReminderBell({ rollNumber }) {
  const [supported] = useState(() => pushSupported());
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!supported) return;
    currentSubscription().then((s) => setOn(!!s && pushPermission() === "granted"));
  }, [supported]);

  if (!supported) return null;

  async function toggle() {
    setBusy(true);
    setMsg("");
    if (on) {
      await disablePush();
      setOn(false);
      setMsg("Reminders off");
    } else {
      const r = await enablePush(rollNumber);
      if (r.ok) { setOn(true); setMsg("You'll get a daily practice reminder 🎉"); }
      else if (r.reason === "denied") setMsg("Notifications are blocked in your browser settings");
      else if (r.reason === "unsupported") setMsg("This device can't do notifications yet");
      else setMsg("Could not enable — please try again");
    }
    setBusy(false);
  }

  return (
    <div style={{ background: "#fff", borderRadius: 14, border: "1px solid #e8d5a3", padding: "12px 14px", marginBottom: 20, display: "flex", alignItems: "center", gap: 12, boxShadow: "0 2px 8px rgba(26,26,46,0.08)" }}>
      <div style={{ fontSize: 22, lineHeight: 1 }}>{on ? "🔔" : "🔕"}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "#0a2463" }}>Daily practice reminder</div>
        <div style={{ fontSize: 11, color: msg ? "#1e90ff" : "#6b7fa3", marginTop: 2 }}>
          {msg || (on ? "On — a gentle nudge once a day" : "Get a daily nudge to keep your streak alive")}
        </div>
      </div>
      <button onClick={toggle} disabled={busy}
        style={{ flexShrink: 0, padding: "7px 14px", borderRadius: 8, border: "none", cursor: busy ? "default" : "pointer", fontWeight: 700, fontSize: 12, background: on ? "#e8d5a3" : "#0a2463", color: on ? "#6b7fa3" : "#fff", opacity: busy ? 0.6 : 1 }}>
        {busy ? "…" : on ? "Turn off" : "Turn on"}
      </button>
    </div>
  );
}
