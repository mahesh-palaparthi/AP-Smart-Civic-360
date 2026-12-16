import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { t } from "../utils/i18n";

function formatActionLabel(action) {
  if (!action) return "";
  return action
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function ComplaintTimeline({ complaint }) {
  const { lang, mode, token } = useApp();
  const [history, setHistory] = useState([]);

  useEffect(() => {
    if (!complaint) return;
    if (mode === "demo") {
      setHistory(complaint.demoHistory || []);
      return;
    }
    api.getHistory(token, complaint.id).then(setHistory).catch(() => setHistory([]));
  }, [complaint?.id, complaint?.updated_at, mode, token]);

  return (
    <div style={{ marginTop: 14 }}>
      <h4 style={{ margin: "0 0 10px", color: "var(--navy)" }}>{t(lang, "statusTimeline")}</h4>
      {history.length === 0 ? (
        <p style={{ fontSize: "0.86rem", color: "var(--text-muted)" }}>No history entries recorded.</p>
      ) : (
        <div style={{ borderLeft: "2px solid var(--teal)", paddingLeft: 14 }}>
          {history.map((h) => (
            <div key={h.id} style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 600, fontSize: "0.88rem", color: "var(--navy)" }}>
                {h.from_status ? `${h.from_status} → ${h.to_status}` : h.to_status}{" "}
                <span style={{ fontWeight: 400, color: "var(--text-muted)" }}>· {formatActionLabel(h.action)}</span>
              </div>
              {h.details && <div style={{ fontSize: "0.84rem", marginTop: 2 }}>{h.details}</div>}
              <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                {new Date(h.created_at).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
