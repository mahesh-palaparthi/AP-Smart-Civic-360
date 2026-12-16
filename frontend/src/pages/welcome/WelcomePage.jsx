import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Briefcase, Eye, EyeOff, MapPin, Shield, User } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { api } from "../../services/api";
import { supabase } from "../../services/supabase";
import { t, tRole } from "../../utils/i18n";

export function WelcomePage() {
  const { lang, setLang, enterDemoMode, loadLiveSession, loading, error, setError } = useApp();
  const [step, setStep] = useState("welcome"); // "welcome" | "login"
  const [selectedRole, setSelectedRole] = useState("citizen");
  const [authTab, setAuthTab] = useState("login"); // "login" | "register" | "forgot"
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [fullName, setFullName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [message, setMessage] = useState("");

  function resetAuthForm(nextTab = "login") {
    setAuthTab(nextTab);
    setIdentifier("");
    setPassword("");
    setFullName("");
    setMobileNumber("");
    setShowPwd(false);
    setError("");
    setMessage("");
  }

  function openRoleLogin(roleKey) {
    setSelectedRole(roleKey);
    resetAuthForm("login");
    setStep("login");
    window.history.pushState({ authStep: "login", role: roleKey }, "");
  }

  function backToWelcome() {
    setStep("welcome");
    resetAuthForm("login");
  }

  useEffect(() => {
    function onPopState() {
      if (step === "login") {
        backToWelcome();
      }
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [step]);

  function switchAuthTab(nextTab) {
    setAuthTab(nextTab);
    setPassword("");
    setShowPwd(false);
    setError("");
    setMessage("");
  }

  function formatRoleLabel(roleKey) {
    return tRole(lang, roleKey);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (!supabase) {
      setError("Supabase client is not configured. Use Interactive Demo Mode below.");
      return;
    }
    try {
      if (authTab === "login") {
        if (!identifier.includes("@")) {
          // Officer ID / Admin ID / Mobile lookup handled server-side via /auth/login
          const tokens = await api.loginWithIdentifier(identifier, password);
          if (tokens?.access_token) {
            await supabase.auth.setSession({
              access_token: tokens.access_token,
              refresh_token: tokens.refresh_token,
            });
            await loadLiveSession(tokens.access_token, null, selectedRole);
            return;
          }
        }
        const { data, error: authErr } = await supabase.auth.signInWithPassword({ email: identifier, password });
        if (authErr) throw authErr;
        await loadLiveSession(data.session.access_token, null, selectedRole);
      } else if (authTab === "register") {
        const { data, error: signErr } = await supabase.auth.signUp({ email: identifier, password });
        if (signErr) throw signErr;
        if (data.session?.access_token) {
          await loadLiveSession(
            data.session.access_token,
            {
              fullName: fullName || "Citizen User",
              mobileNumber: mobileNumber || null,
            },
            "citizen"
          );
        } else {
          setMessage("Registration initiated. Check your email to confirm, then sign in.");
        }
      } else {
        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(identifier);
        if (resetErr) throw resetErr;
        setMessage("Password reset link sent to your email.");
      }
    } catch (err) {
      setError(err.message || "Authentication failed.");
    }
  }

  const roleMeta = {
    citizen: {
      num: "01",
      portal: t(lang, "citizenPortal").toUpperCase(),
      title:
        authTab === "register"
          ? t(lang, "register")
          : authTab === "forgot"
            ? t(lang, "forgotPassword")
            : t(lang, "citizenLoginTitle"),
      desc: t(lang, "citizenLoginDesc"),
      sub:
        authTab === "register"
          ? t(lang, "registerSub")
          : authTab === "forgot"
            ? t(lang, "forgotSub")
            : t(lang, "citizenLoginSub"),
      idLabel: authTab === "login" ? t(lang, "identifierCitizen") : t(lang, "emailLabel"),
      idPlaceholder: authTab === "login" ? "you@example.com or +91..." : "you@example.com",
      icon: User,
    },
    officer: {
      num: "02",
      portal: t(lang, "officerPortal").toUpperCase(),
      title: t(lang, "officerLoginTitle"),
      desc: t(lang, "officerLoginDesc"),
      sub: t(lang, "officerLoginSub"),
      idLabel: t(lang, "identifierOfficer"),
      idPlaceholder: "OFF-AP-ROADS-01 or officer@apcivic360.local",
      icon: Briefcase,
    },
    administrator: {
      num: "03",
      portal: t(lang, "adminPortal").toUpperCase(),
      title: t(lang, "adminLoginTitle"),
      desc: t(lang, "adminLoginDesc"),
      sub: t(lang, "adminLoginSub"),
      idLabel: t(lang, "identifierAdmin"),
      idPlaceholder: "ADM-AP-001 or admin@apcivic360.local",
      icon: Shield,
    },
  };

  const activeMeta = roleMeta[selectedRole];
  const ActiveIcon = activeMeta.icon;

  return (
    <div className="portal-shell">
      <header className="top-header">
        <div className="brand-lockup">
          <div className="brand-badge">
            <MapPin size={20} />
          </div>
          <div>
            <h1 className="brand-title">{t(lang, "appName")}</h1>
            <div className="brand-sub">{t(lang, "apPublicGrievances")}</div>
          </div>
        </div>

        <div className="header-controls">
          {step === "login" && (
            <button
              className="btn btn-outline"
              style={{ borderColor: "transparent", color: "var(--emerald)" }}
              onClick={backToWelcome}
            >
              <ArrowLeft size={15} />
              <span>{t(lang, "backToRoles")}</span>
            </button>
          )}
          <div className="lang-switcher" role="group" aria-label="Language switcher">
            <button className={`lang-btn ${lang === "en" ? "active" : ""}`} onClick={() => setLang("en")}>
              English
            </button>
            <button className={`lang-btn ${lang === "te" ? "active" : ""}`} onClick={() => setLang("te")}>
              తెలుగు
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {step === "welcome" ? (
          <>
            <section className="welcome-hero">
              <div style={{ padding: "36px 40px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 14 }}>
                <div className="hero-eyebrow">{t(lang, "apCivicServices")}</div>
                <h2 className="hero-title" style={{ fontSize: "2.85rem", lineHeight: 1.08 }}>
                  {t(lang, "tagline")}
                </h2>
                <p className="hero-sub" style={{ fontSize: "0.98rem", maxWidth: 460 }}>
                  {t(lang, "heroDesc")}
                </p>
              </div>
              <div style={{ position: "relative", minHeight: 280 }}>
                <img
                  src="/vijayawada-hero.png"
                  alt={t(lang, "vijayawadaLabel")}
                  style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
                <div
                  style={{
                    position: "absolute",
                    left: 14,
                    bottom: 14,
                    background: "var(--forest)",
                    color: "#fff",
                    padding: "5px 10px",
                    borderRadius: 6,
                    fontSize: "0.72rem",
                    fontWeight: 600,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <MapPin size={13} />
                  <span>{t(lang, "vijayawadaLabel")}</span>
                </div>
              </div>
            </section>

            <section>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.6rem", color: "var(--text)", letterSpacing: "-0.02em" }}>
                {t(lang, "choosePortal")}
              </h2>
              <p style={{ margin: "0 0 16px", fontSize: "0.9rem", color: "var(--text-muted)" }}>
                {t(lang, "choosePortalSub")}
              </p>

              <div className="grid-3">
                {["citizen", "officer", "administrator"].map((roleKey) => {
                  const m = roleMeta[roleKey];
                  const Icon = m.icon;
                  return (
                    <div
                      key={roleKey}
                      className="card"
                      style={{ display: "flex", flexDirection: "column", gap: 10, cursor: "pointer" }}
                      onClick={() => openRoleLogin(roleKey)}
                    >
                      <div className="metric-icon mint" style={{ width: 42, height: 42, borderRadius: 10 }}>
                        <Icon size={21} />
                      </div>
                      <div>
                        <h3 style={{ margin: "0 0 3px", fontSize: "1.08rem", color: "var(--text)" }}>{m.title}</h3>
                        <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-muted)" }}>{m.desc}</p>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "auto", paddingTop: 6 }}>
                        <span style={{ color: "var(--emerald)", fontWeight: 600, fontSize: "0.84rem", display: "inline-flex", alignItems: "center", gap: 5 }}>
                          {t(lang, "continue")} <ArrowRight size={14} />
                        </span>
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ padding: "4px 9px", fontSize: "0.75rem" }}
                          onClick={(e) => {
                            e.stopPropagation();
                            enterDemoMode(roleKey);
                          }}
                        >
                          {t(lang, "demoShort")}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 18, color: "var(--text-muted)", fontSize: "0.8rem" }}>
                <MapPin size={15} />
                <span>{t(lang, "apAvailable")}</span>
              </div>
            </section>
          </>
        ) : (
          <section className="login-split">
            <div
              style={{
                background: "var(--forest)",
                color: "#fff",
                padding: "36px 34px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                minHeight: 480,
              }}
            >
              <div>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: "rgba(255,255,255,0.12)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 20,
                  }}
                >
                  <ActiveIcon size={22} />
                </div>
                <div className="hero-eyebrow">{activeMeta.num} / {activeMeta.portal}</div>
                <h2 style={{ margin: "6px 0 12px", fontSize: "2.05rem", lineHeight: 1.15, fontWeight: 700, whiteSpace: "pre-line" }}>
                  {t(lang, "splitHeroHeading")}
                </h2>
                <p style={{ margin: 0, color: "var(--mint-text)", fontSize: "0.9rem" }}>{activeMeta.desc}</p>
              </div>

              <div>
                <div style={{ fontSize: "3.2rem", fontWeight: 800, color: "rgba(210,232,218,0.45)", letterSpacing: "-0.04em", lineHeight: 1 }}>
                  360°
                </div>
                <div style={{ fontSize: "0.68rem", letterSpacing: "0.1em", fontWeight: 700, color: "var(--mint-text)", marginTop: 6 }}>
                  {t(lang, "splitPlatformTag")}
                </div>
              </div>
            </div>

            <div style={{ padding: "36px 40px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 8 }}>
                <div style={{ fontSize: "0.7rem", fontWeight: 700, letterSpacing: "0.09em", color: "var(--emerald)" }}>
                  {t(lang, "accountAccess")}
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                  onClick={backToWelcome}
                >
                  <ArrowLeft size={13} />
                  <span>{t(lang, "back")}</span>
                </button>
              </div>
              <h2 style={{ margin: "0 0 4px", fontSize: "1.75rem", color: "var(--text)" }}>{activeMeta.title}</h2>
              <p style={{ margin: "0 0 18px", fontSize: "0.86rem", color: "var(--text-muted)" }}>{activeMeta.sub}</p>

              {error && <div className="alert alert-error">{error}</div>}
              {message && <div className="alert alert-success">{message}</div>}

              <form onSubmit={handleSubmit}>
                {authTab === "register" && (
                  <>
                    <div className="field">
                      <label htmlFor="auth-fullname">{t(lang, "fullNameLabel")}</label>
                      <input
                        id="auth-fullname"
                        name="fullName"
                        autoComplete="name"
                        className="input"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Ananya Rao"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="auth-mobile">{t(lang, "mobileLabel")}</label>
                      <input
                        id="auth-mobile"
                        name="mobile"
                        autoComplete="tel"
                        className="input"
                        value={mobileNumber}
                        onChange={(e) => setMobileNumber(e.target.value)}
                        placeholder="+91 98480 00000"
                      />
                    </div>
                  </>
                )}

                <div className="field">
                  <label htmlFor="auth-identifier">{activeMeta.idLabel}</label>
                  <input
                    id="auth-identifier"
                    name="identifier"
                    autoComplete="username"
                    className="input"
                    type={authTab === "login" ? "text" : "email"}
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={activeMeta.idPlaceholder}
                  />
                </div>

                {authTab !== "forgot" && (
                  <div className="field">
                    <label htmlFor="auth-password">{t(lang, "passwordLabel")}</label>
                    <div style={{ position: "relative" }}>
                      <input
                        id="auth-password"
                        name="password"
                        autoComplete={authTab === "register" ? "new-password" : "current-password"}
                        className="input"
                        type={showPwd ? "text" : "password"}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t(lang, "enterPasswordPlaceholder")}
                        style={{ paddingRight: 38 }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwd((v) => !v)}
                        aria-label="Toggle password visibility"
                        style={{
                          position: "absolute",
                          right: 10,
                          top: "50%",
                          transform: "translateY(-50%)",
                          background: "none",
                          border: "none",
                          color: "var(--text-muted)",
                          cursor: "pointer",
                        }}
                      >
                        {showPwd ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    </div>
                  </div>
                )}

                {authTab === "login" && (
                  <div style={{ textAlign: "right", marginBottom: 14 }}>
                    <button
                      type="button"
                      onClick={() => switchAuthTab("forgot")}
                      style={{ background: "none", border: "none", color: "var(--emerald)", fontWeight: 600, fontSize: "0.82rem", cursor: "pointer" }}
                    >
                      {t(lang, "forgotPassword")}
                    </button>
                  </div>
                )}

                <button className="btn btn-primary" style={{ width: "100%", padding: "11px 16px" }} disabled={loading}>
                  {loading
                    ? t(lang, "signingIn")
                    : authTab === "register"
                      ? t(lang, "register")
                      : authTab === "forgot"
                        ? t(lang, "sendResetEmail")
                        : `${t(lang, "login")} →`}
                </button>
              </form>

              <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ width: "100%" }}
                  onClick={() => enterDemoMode(selectedRole)}
                >
                  {t(lang, "demoTry")} ({formatRoleLabel(selectedRole)})
                </button>

                <div style={{ textAlign: "center", fontSize: "0.83rem", color: "var(--text-muted)" }}>
                  {selectedRole === "citizen" && authTab === "login" && (
                    <>
                      {t(lang, "newHere")}{" "}
                      <button
                        type="button"
                        onClick={() => switchAuthTab("register")}
                        style={{ background: "none", border: "none", color: "var(--emerald)", fontWeight: 600, cursor: "pointer" }}
                      >
                        {t(lang, "register")}
                      </button>
                    </>
                  )}
                  {authTab !== "login" && (
                    <button
                      type="button"
                      onClick={() => switchAuthTab("login")}
                      style={{ background: "none", border: "none", color: "var(--emerald)", fontWeight: 600, cursor: "pointer" }}
                    >
                      {t(lang, "backToLogin")}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="portal-footer">
        <span>{t(lang, "appName")} · {t(lang, "footerTag")}</span>
        <span style={{ color: "var(--emerald)", fontWeight: 700, letterSpacing: "0.08em", fontSize: "0.7rem" }}>
          {t(lang, "footerPortalBadge")}
        </span>
      </footer>
    </div>
  );
}
