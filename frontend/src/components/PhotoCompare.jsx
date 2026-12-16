import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { t } from "../utils/i18n";

export function PhotoCompare({ complaint }) {
  const { mode, token, lang } = useApp();
  const [attachments, setAttachments] = useState([]);
  const [urls, setUrls] = useState({});

  useEffect(() => {
    let active = true;
    const created = [];
    async function load() {
      if (!complaint) return;
      if (mode === "demo") {
        setAttachments(complaint.demoAttachments || []);
        return;
      }
      try {
        const list = await api.listAttachments(token, complaint.id);
        if (!active) return;
        setAttachments(list);
        const resolved = {};
        for (const item of list) {
          const objUrl = await api.fetchAttachmentBlobUrl(token, item.download_url);
          if (objUrl) {
            created.push(objUrl);
            resolved[item.id] = objUrl;
          }
        }
        if (active) setUrls(resolved);
      } catch {
        // leave empty on error
      }
    }
    load();
    return () => {
      active = false;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [complaint?.id, complaint?.demoAttachments?.length, mode, token]);

  const beforePhotos = attachments.filter((a) => a.kind === "before");
  const afterPhotos = attachments.filter((a) => a.kind === "after");
  const progressPhotos = attachments.filter((a) => a.kind === "progress");

  const getSrc = (item) => item.previewUrl || urls[item.id];

  return (
    <div style={{ marginTop: 14 }}>
      <div className="grid-2">
        <div className="card" style={{ background: "var(--bg-page)" }}>
          <h4 style={{ margin: "0 0 8px", color: "var(--navy)" }}>{t(lang, "beforePhoto")}</h4>
          {beforePhotos.length === 0 ? (
            <div style={{ color: "var(--text-muted)", fontSize: "0.86rem", padding: "24px 0", textAlign: "center" }}>
              <ImageOff size={22} /><br />{t(lang, "noBeforePhoto")}
            </div>
          ) : (
            beforePhotos.map((p) => (
              <div key={p.id} style={{ marginBottom: 8 }}>
                {getSrc(p) && (
                  <img
                    src={getSrc(p)}
                    alt={t(lang, "beforePhoto")}
                    style={{ width: "100%", maxHeight: 220, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }}
                  />
                )}
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4 }}>
                  {t(lang, "uploadedLabel")} {new Date(p.created_at).toLocaleString()}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="card" style={{ background: "var(--bg-page)" }}>
          <h4 style={{ margin: "0 0 8px", color: "var(--navy)" }}>{t(lang, "afterPhoto")}</h4>
          {afterPhotos.length === 0 ? (
            <div style={{ color: "var(--amber)", fontWeight: 600, fontSize: "0.88rem", padding: "24px 0", textAlign: "center" }}>
              <ImageOff size={22} /><br />
              {t(lang, "noAfterPhoto")}
            </div>
          ) : (
            afterPhotos.map((p) => (
              <div key={p.id} style={{ marginBottom: 8 }}>
                {getSrc(p) && (
                  <img
                    src={getSrc(p)}
                    alt={t(lang, "afterPhoto")}
                    style={{ width: "100%", maxHeight: 220, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }}
                  />
                )}
                <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: 4 }}>
                  {t(lang, "uploadedLabel")} {new Date(p.created_at).toLocaleString()}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {progressPhotos.length > 0 && (
        <div className="card" style={{ marginTop: 12, background: "var(--bg-page)" }}>
          <h4 style={{ margin: "0 0 8px", color: "var(--navy)" }}>{t(lang, "progressPhotos")}</h4>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {progressPhotos.map((p) =>
              getSrc(p) ? (
                <img
                  key={p.id}
                  src={getSrc(p)}
                  alt="Progress update"
                  style={{ width: 160, height: 110, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border)" }}
                />
              ) : null
            )}
          </div>
        </div>
      )}
    </div>
  );
}
