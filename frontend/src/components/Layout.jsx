import { useState } from "react";
import { ArrowLeft, Bell, LogOut, MapPin, UserCog } from "lucide-react";
import { useApp } from "../context/AppContext";
import { t, tRole } from "../utils/i18n";

export function Layout({ portalLabel, navItems, activeTab, onTabChange, onBack, children }) {
  const { lang, setLang, mode, profile, notifications, switchDemoRole, logout, markAllRead, updateMyProfile } = useApp();
  const [showNotifs, setShowNotifs] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [editName, setEditName] = useState(profile?.full_name || "");
  const [editMobile, setEditMobile] = useState(profile?.mobile_number || "");
  const [editLang, setEditLang] = useState(lang);
  const [savedMsg, setSavedMsg] = useState("");

  const unread = notifications.filter((n) => !n.read_status).length;

  function openProfileModal() {
    setEditName(profile?.full_name || "");
    setEditMobile(profile?.mobile_number || "");
    setEditLang(lang);
    setSavedMsg("");
    setShowProfile(true);
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    await updateMyProfile({
      full_name: editName.trim() || profile.full_name,
      mobile_number: editMobile.trim() || null,
      preferred_language: editLang,
    });
    setSavedMsg("Profile updated.");
  }

  return (
    <div className="portal-shell">
      {mode === "demo" && (
        <div className="banner-demo">
          <span>{t(lang, "demoBanner")}</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {["citizen", "officer", "administrator"].map((r) => (
              <button
                key={r}
                className={`btn ${profile?.role === r ? "btn-primary" : "btn-outline"}`}
                style={{ padding: "4px 10px", fontSize: "0.76rem" }}
                onClick={() => switchDemoRole(r)}
              >
                {tRole(lang, r)}
              </button>
            ))}
          </div>
        </div>
      )}

      <header className="top-header">
        <div className="brand-lockup">
          <div className="brand-badge">
            <MapPin size={20} />
          </div>
          <div>
            <h1 className="brand-title">{t(lang, "appName")}</h1>
            <div className="brand-sub">{portalLabel}</div>
          </div>
        </div>

        <div className="header-controls">
          {onBack && (
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: "6px 10px" }}
              onClick={onBack}
              title={t(lang, "back")}
            >
              <ArrowLeft size={15} />
              <span>{t(lang, "back")}</span>
            </button>
          )}
          <nav className="nav-pills">
            {navItems.map((item) => (
              <button
                key={item.id}
                className={`nav-pill ${activeTab === item.id ? "active" : ""}`}
                onClick={() => onTabChange(item.id)}
              >
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <div className="lang-switcher" role="group" aria-label="Language switcher">
            <button
              className={`lang-btn ${lang === "en" ? "active" : ""}`}
              onClick={() => setLang("en")}
            >
              English
            </button>
            <button
              className={`lang-btn ${lang === "te" ? "active" : ""}`}
              onClick={() => setLang("te")}
            >
              తెలుగు
            </button>
          </div>

          <button
            className="btn btn-outline"
            style={{ padding: "6px 10px" }}
            onClick={openProfileModal}
            title={t(lang, "profileSettings")}
            aria-label={t(lang, "profileSettings")}
          >
            <UserCog size={16} />
          </button>

          <div style={{ position: "relative" }}>
            <button
              className="btn btn-outline"
              style={{ padding: "6px 10px" }}
              onClick={() => setShowNotifs((s) => !s)}
              aria-label="Notifications"
            >
              <Bell size={16} />
              {unread > 0 && <span className="badge badge-reopened">{unread}</span>}
            </button>

            {showNotifs && (
              <div
                className="card"
                style={{
                  position: "absolute",
                  right: 0,
                  top: 42,
                  width: 300,
                  zIndex: 50,
                  maxHeight: 300,
                  overflowY: "auto",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <strong>{t(lang, "notifications")}</strong>
                  <button className="btn btn-outline" style={{ padding: "3px 8px", fontSize: "0.74rem" }} onClick={markAllRead}>
                    {t(lang, "markRead")}
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p style={{ fontSize: "0.84rem", color: "var(--text-muted)", margin: 0 }}>{t(lang, "noNotifications")}</p>
                ) : (
                  notifications.map((n) => (
                    <div key={n.id} style={{ padding: "6px 0", borderBottom: "1px solid var(--border)", fontSize: "0.82rem", opacity: n.read_status ? 0.6 : 1 }}>
                      {n.message}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          <button className="btn btn-outline" style={{ padding: "6px 11px" }} onClick={logout} title={t(lang, "logout")}>
            <LogOut size={15} />
            <span>{t(lang, "logout")}</span>
          </button>
        </div>
      </header>

      <main className="main-container">{children}</main>

      {showProfile && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(16,61,50,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 60,
          }}
        >
          <form className="card" style={{ width: "100%", maxWidth: 420 }} onSubmit={handleSaveProfile}>
            <h3 style={{ margin: "0 0 12px" }}>{t(lang, "profileSettings")}</h3>
            {savedMsg && <div className="alert alert-success">{savedMsg}</div>}
            <div style={{ fontSize: "0.82rem", color: "var(--text-muted)", marginBottom: 12 }}>
              {t(lang, "roleLabel")}: <strong>{tRole(lang, profile?.role)}</strong>
              {profile?.employee_code ? ` · ID: ${profile.employee_code}` : ""}
            </div>
            <div className="field">
              <label htmlFor="prof-name">{t(lang, "fullNameLabel")}</label>
              <input id="prof-name" className="input" value={editName} onChange={(e) => setEditName(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="prof-mobile">{t(lang, "mobileLabel")}</label>
              <input id="prof-mobile" className="input" value={editMobile} onChange={(e) => setEditMobile(e.target.value)} placeholder="+91..." />
            </div>
            <div className="field">
              <label htmlFor="prof-lang">{t(lang, "preferredLanguage")}</label>
              <select id="prof-lang" className="select" value={editLang} onChange={(e) => setEditLang(e.target.value)}>
                <option value="en">English</option>
                <option value="te">తెలుగు</option>
              </select>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-outline" onClick={() => setShowProfile(false)}>{t(lang, "close")}</button>
              <button className="btn btn-primary">{t(lang, "saveProfile")}</button>
            </div>
          </form>
        </div>
      )}

      <footer className="portal-footer">
        <span>{t(lang, "appName")}</span>
        <span>{t(lang, "footerTag")}</span>
      </footer>
    </div>
  );
}
