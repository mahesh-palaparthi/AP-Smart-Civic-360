import { useEffect, useRef, useState } from "react";
import { Activity, ArrowRight, CheckCircle2, Clock, FileText, MapPin, Mic, MicOff, Pencil, Plus, Upload } from "lucide-react";
import { ComplaintTimeline } from "../../components/ComplaintTimeline";
import { Layout } from "../../components/Layout";
import { PhotoCompare } from "../../components/PhotoCompare";
import { PriorityBadge, StatusBadge } from "../../components/StatusBadge";
import { useApp } from "../../context/AppContext";
import { formatElapsed, t, tDept, tPriority, tStatus } from "../../utils/i18n";

export function CitizenPortal() {
  const {
    lang,
    profile,
    complaints,
    districts,
    departments,
    categories,
    submitComplaint,
    submitFeedback,
    logout,
  } = useApp();

  const [tab, setTab] = useState("dashboard"); // dashboard | submit | submitted | list | detail
  const [tabHistory, setTabHistory] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [lastCreated, setLastCreated] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Form state
  const [entryMode, setEntryMode] = useState("text"); // "text" | "voice"
  const [recording, setRecording] = useState(false);
  const [voiceInterim, setVoiceInterim] = useState("");
  const recognitionRef = useRef(null);
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id || "");
  const [districtId, setDistrictId] = useState(districts[0]?.id || "");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!categories.length) return;
    if (!categoryId) {
      setCategoryId(categories[0].id);
    } else if (!categories.some((c) => c.id === categoryId)) {
      setCategoryId("");
    }
  }, [categories, categoryId]);

  useEffect(() => {
    if (!districts.length) return;
    if (!districtId) {
      setDistrictId(districts[0].id);
    } else if (!districts.some((d) => d.id === districtId)) {
      setDistrictId("");
    }
  }, [districts, districtId]);

  // Feedback state
  const [fbRemarks, setFbRemarks] = useState("");

  const myComplaints = complaints.filter((c) => c.citizen_id === profile?.id || !c.citizen_id);
  const deptName = (id) => {
    const d = departments.find((item) => item.id === id);
    return d ? tDept(lang, d.name) : t(lang, "pendingAssignment");
  };
  const districtName = (id) => districts.find((d) => d.id === id)?.name || "";

  function navigateTab(nextTab) {
    setNotice("");
    setErr("");
    if (nextTab === tab) return;
    setTabHistory((prev) => [...prev, tab]);
    setTab(nextTab);
    window.history.pushState({ portalTab: nextTab }, "");
  }

  function handleBack() {
    setNotice("");
    setErr("");
    if (tabHistory.length > 0) {
      const prev = tabHistory[tabHistory.length - 1];
      setTabHistory((h) => h.slice(0, -1));
      setTab(prev);
      return;
    }
    if (tab !== "dashboard") {
      setTab("dashboard");
      return;
    }
    logout();
  }

  useEffect(() => {
    function onPopState() {
      if (tab !== "dashboard") {
        handleBack();
      }
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  });

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore stop errors on unmount
      }
    };
  }, []);

  const filtered = myComplaints.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (search && !`${c.public_id} ${c.title}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const selected = myComplaints.find((c) => c.id === selectedId) || null;

  function stopVoiceRecording() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
    }
    setRecording(false);
    setVoiceInterim("");
  }

  function toggleVoiceRecording() {
    if (recording) {
      stopVoiceRecording();
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErr(t(lang, "voiceUnsupported"));
      return;
    }
    setErr("");
    setVoiceInterim("");
    const rec = new SpeechRec();
    rec.lang = lang === "te" ? "te-IN" : "en-IN";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = () => setRecording(true);
    rec.onend = () => {
      recognitionRef.current = null;
      setRecording(false);
      setVoiceInterim("");
    };
    rec.onerror = (ev) => {
      const code = ev?.error;
      if (code === "not-allowed" || code === "service-not-allowed") {
        setErr(t(lang, "voiceMicDenied"));
      } else if (code === "no-speech") {
        setErr(t(lang, "voiceNoSpeech"));
      } else if (code === "network") {
        setErr(t(lang, "voiceNetworkError"));
      } else if (code !== "aborted") {
        setErr(t(lang, "voiceFailed"));
      }
      setRecording(false);
      setVoiceInterim("");
    };
    rec.onresult = (ev) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const piece = ev.results[i]?.[0]?.transcript || "";
        if (ev.results[i].isFinal) {
          finalChunk += piece;
        } else {
          interimChunk += piece;
        }
      }
      setVoiceInterim(interimChunk.trim());
      if (finalChunk.trim()) {
        setDescription((prev) => {
          const cleanPrev = prev.trimEnd();
          return cleanPrev ? `${cleanPrev} ${finalChunk.trim()}` : finalChunk.trim();
        });
      }
    };
    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      recognitionRef.current = null;
      setRecording(false);
      setErr(t(lang, "voiceFailed"));
    }
  }

  function fillCurrentLocation() {
    if (!navigator.geolocation) {
      setLocation("MG Road, Vijayawada (Sample Landmark)");
      setNotice(t(lang, "geoUnsupported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation(`Lat ${pos.coords.latitude.toFixed(4)}, Lng ${pos.coords.longitude.toFixed(4)} (Andhra Pradesh)`);
      },
      () => {
        setLocation("Near Municipal Office, Vijayawada");
        setNotice(t(lang, "geoUnsupported"));
      }
    );
  }

  async function handleCreate(e) {
    e.preventDefault();
    setSubmitting(true);
    setErr("");
    setNotice("");
    try {
      const created = await submitComplaint(
        {
          title,
          category_id: categoryId || null,
          district_id: districtId || null,
          location,
          description,
          language: lang,
        },
        files
      );
      setTitle("");
      setLocation("");
      setDescription("");
      setFiles([]);
      setSelectedId(created.id);
      setLastCreated(created);
      setTab("submitted");
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFeedback(satisfactory) {
    if (!selected) return;
    await submitFeedback(selected.id, { satisfactory, remarks: fbRemarks || null });
    setFbRemarks("");
    setNotice(satisfactory ? "Thank you! Your feedback has been recorded." : "Reopen request submitted for action.");
  }

  const navItems = [
    { id: "dashboard", label: t(lang, "dashboard") },
    { id: "list", label: t(lang, "myComplaints") },
    { id: "submit", label: t(lang, "submitComplaint") },
  ];

  const resolvedCount = myComplaints.filter((c) => c.status === "Closed").length;
  const inProgressCount = myComplaints.filter((c) => ["In Progress", "Resolution Submitted", "Forwarded / Reassigned"].includes(c.status)).length;
  const pendingCount = myComplaints.filter((c) => ["Submitted", "Under Review", "Assigned", "Reopened"].includes(c.status)).length;

  return (
    <Layout
      portalLabel={t(lang, "citizenPortal").toUpperCase()}
      navItems={navItems}
      activeTab={tab === "detail" ? "list" : tab === "submitted" ? "submit" : tab}
      onTabChange={navigateTab}
      onBack={handleBack}
    >
      {notice && <div className="alert alert-success">{notice}</div>}
      {err && <div className="alert alert-error">{err}</div>}

      {tab === "dashboard" && (
        <div>
          <section className="hero-banner">
            <div>
              <div className="hero-eyebrow">{t(lang, "citizenPortal").toUpperCase()}</div>
              <h2 className="hero-title">{t(lang, "welcomeUser")}, {profile?.full_name?.split(" ")[0] || t(lang, "citizenRole")}</h2>
              <p className="hero-sub">{t(lang, "citizenHeroSub")}</p>
            </div>
            <button className="btn btn-white" onClick={() => navigateTab("submit")}>
              <Plus size={16} />
              <span>{t(lang, "submitComplaintFull")}</span>
            </button>
          </section>

          <div className="grid-4" style={{ marginBottom: 18 }}>
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{myComplaints.length}</div>
                <div className="metric-icon mint"><FileText size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "totalComplaints")}</div>
            </div>
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{resolvedCount}</div>
                <div className="metric-icon mint"><CheckCircle2 size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "resolvedComplaints")}</div>
            </div>
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{pendingCount}</div>
                <div className="metric-icon amber"><Clock size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "pendingComplaints")}</div>
            </div>
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{inProgressCount}</div>
                <div className="metric-icon sky"><Activity size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "inProgressComplaints")}</div>
            </div>
          </div>

          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0, color: "var(--text)" }}>{t(lang, "recentComplaints")}</h3>
              <button
                className="btn btn-outline"
                style={{ borderColor: "transparent", color: "var(--emerald)", padding: "4px 8px" }}
                onClick={() => navigateTab("list")}
              >
                {t(lang, "viewAllComplaints")} <ArrowRight size={14} />
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t(lang, "complaintId")}</th>
                    <th>{t(lang, "title")}</th>
                    <th>{t(lang, "department")}</th>
                    <th>{t(lang, "submittedAt")}</th>
                    <th>{t(lang, "status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {myComplaints.slice(0, 5).map((c) => (
                    <tr key={c.id} style={{ cursor: "pointer" }} onClick={() => { setSelectedId(c.id); navigateTab("detail"); }}>
                      <td style={{ color: "var(--emerald)", fontWeight: 700 }}>{c.public_id}</td>
                      <td style={{ fontWeight: 600 }}>{c.title}</td>
                      <td style={{ color: "var(--text-muted)" }}>{deptName(c.assigned_department_id)}</td>
                      <td style={{ color: "var(--text-muted)" }}>{new Date(c.submitted_at).toLocaleDateString()}</td>
                      <td><StatusBadge status={c.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="alert alert-info" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8 }}>
            <Activity size={16} color="var(--emerald)" />
            <span>
              <strong style={{ color: "var(--emerald)" }}>{t(lang, "howTrackingWorks")}</strong> {t(lang, "howTrackingFlow")}
            </span>
          </div>
        </div>
      )}

      {tab === "submit" && (
        <div>
          <div className="hero-eyebrow" style={{ color: "var(--emerald)" }}>{t(lang, "citizenPortal").toUpperCase()} / {t(lang, "submitComplaint").toUpperCase()}</div>
          <h2 style={{ margin: "0 0 4px", fontSize: "1.8rem", color: "var(--text)" }}>{t(lang, "submitComplaintFull")}</h2>
          <p style={{ margin: "0 0 18px", color: "var(--text-muted)", fontSize: "0.9rem" }}>
            {t(lang, "submitComplaintSub")}
          </p>

          <div className="submit-layout">
            <form className="card" onSubmit={handleCreate}>
              <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                <button
                  type="button"
                  className={`btn ${entryMode === "text" ? "btn-primary" : "btn-outline"}`}
                  onClick={() => {
                    stopVoiceRecording();
                    setEntryMode("text");
                  }}
                >
                  <Pencil size={14} /> {t(lang, "writeComplaint")}
                </button>
                <button
                  type="button"
                  className={`btn ${entryMode === "voice" ? "btn-primary" : "btn-outline"}`}
                  onClick={() => setEntryMode("voice")}
                >
                  <Mic size={14} /> {t(lang, "useVoice")}
                </button>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label htmlFor="cmp-title">{t(lang, "title")} *</label>
                  <input id="cmp-title" className="input" required minLength={3} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t(lang, "titlePlaceholder")} />
                </div>
                <div className="field">
                  <label htmlFor="cmp-cat">{t(lang, "category")} *</label>
                  <select id="cmp-cat" className="select" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="" disabled>{t(lang, "selectCategory")}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{lang === "te" && c.name_te ? c.name_te : c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="cmp-dist">{t(lang, "district")} *</label>
                <select id="cmp-dist" className="select" required value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
                  <option value="" disabled>{t(lang, "selectDistrict")}</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>

              {entryMode === "voice" && (
                <div className="alert alert-info" style={{ marginBottom: 12 }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{t(lang, "voiceTitle")} ({lang === "te" ? "తెలుగు" : "English"})</div>
                  <p style={{ margin: "0 0 8px", fontSize: "0.82rem", color: "var(--text-muted)" }}>
                    {t(lang, "voiceSub")}
                  </p>
                  <button
                    type="button"
                    className={`btn ${recording ? "btn-danger" : "btn-primary"}`}
                    onClick={toggleVoiceRecording}
                  >
                    {recording ? <><MicOff size={15} /> {t(lang, "stopRecording")}</> : <><Mic size={15} /> {t(lang, "startRecording")}</>}
                  </button>
                  {recording && (
                    <div style={{ marginTop: 8, fontSize: "0.82rem", color: "var(--emerald)", fontWeight: 600 }}>
                      {t(lang, "listeningSpeakNow")}{voiceInterim ? `: "${voiceInterim}"` : ""}
                    </div>
                  )}
                </div>
              )}

              <div className="field">
                <label htmlFor="cmp-desc">{t(lang, "description")} *</label>
                <textarea id="cmp-desc" className="textarea" rows={4} required minLength={10} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t(lang, "descPlaceholder")} />
              </div>

              <div className="field">
                <label htmlFor="cmp-photos">{t(lang, "beforePhotosLabel")}</label>
                <label className="upload-drop" htmlFor="cmp-photos">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Upload size={18} color="var(--emerald)" />
                    <div>
                      <div style={{ fontWeight: 600, color: "var(--emerald)", fontSize: "0.86rem" }}>
                        {files.length ? `${files.length} ${t(lang, "photosSelected")}` : t(lang, "uploadPhotos")}
                      </div>
                      <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>{t(lang, "photoLimitHint")}</div>
                    </div>
                  </div>
                  <input id="cmp-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple style={{ display: "none" }} onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} />
                </label>
              </div>

              <div className="field">
                <label htmlFor="cmp-loc">{t(lang, "location")} *</label>
                <input id="cmp-loc" className="input" required minLength={3} value={location} onChange={(e) => setLocation(e.target.value)} placeholder={t(lang, "locationPlaceholder")} />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" className="btn btn-outline" onClick={handleBack}>{t(lang, "cancel")}</button>
                <button className="btn btn-primary" disabled={submitting}>
                  {submitting ? t(lang, "submitting") : `${t(lang, "submit")} →`}
                </button>
              </div>
            </form>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="card" style={{ background: "var(--mint)", borderColor: "#b8dcc5" }}>
                <h3 style={{ margin: "0 0 12px", color: "var(--text)" }}>{t(lang, "tipsTitle")}</h3>
                <div style={{ marginBottom: 10 }}>
                  <strong style={{ color: "var(--emerald)", fontSize: "0.85rem" }}>{t(lang, "tip1Title")}</strong>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{t(lang, "tip1Desc")}</div>
                </div>
                <div style={{ marginBottom: 10 }}>
                  <strong style={{ color: "var(--emerald)", fontSize: "0.85rem" }}>{t(lang, "tip2Title")}</strong>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{t(lang, "tip2Desc")}</div>
                </div>
                <div>
                  <strong style={{ color: "var(--emerald)", fontSize: "0.85rem" }}>{t(lang, "tip3Title")}</strong>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>{t(lang, "tip3Desc")}</div>
                </div>
              </div>

              <div className="card">
                <h4 style={{ margin: "0 0 6px" }}>{t(lang, "locationOptions")}</h4>
                <p style={{ margin: "0 0 10px", fontSize: "0.82rem", color: "var(--text-muted)" }}>
                  {t(lang, "locationOptionsSub")}
                </p>
                <button type="button" className="btn btn-outline" onClick={fillCurrentLocation}>
                  <MapPin size={15} color="var(--emerald)" /> {t(lang, "useMyLocation")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "submitted" && lastCreated && (
        <div className="card" style={{ maxWidth: 640, margin: "12px auto", textAlign: "center", padding: "32px 28px" }}>
          <div className="metric-icon mint" style={{ width: 56, height: 56, borderRadius: 99, margin: "0 auto 14px" }}>
            <CheckCircle2 size={30} />
          </div>
          <h2 style={{ margin: "0 0 6px" }}>{t(lang, "complaintSubmittedTitle")}</h2>
          <p style={{ margin: "0 0 18px", color: "var(--text-muted)" }}>{t(lang, "complaintSubmittedSub")}</p>

          <div style={{ background: "var(--bg-muted)", border: "1px solid var(--border)", borderRadius: 10, padding: 16, marginBottom: 18 }}>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 700 }}>
              {t(lang, "complaintId")}
            </div>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--emerald)", margin: "4px 0 8px" }}>
              {lastCreated.public_id}
            </div>
            <div style={{ fontSize: "0.88rem", fontWeight: 600 }}>{lastCreated.title}</div>
            <div style={{ fontSize: "0.82rem", color: "var(--text-muted)", marginTop: 4 }}>
              {lastCreated.location} · {t(lang, "status")}: <strong>{tStatus(lang, lastCreated.status)}</strong>
            </div>
            {lastCreated.ai_category && (
              <div style={{ fontSize: "0.8rem", color: "var(--emerald)", marginTop: 6 }}>
                {t(lang, "aiAdvisoryPrefix")}: {lastCreated.ai_category} ({tPriority(lang, lastCreated.ai_priority)} — {t(lang, "suggestedAdminReview")})
              </div>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={() => { setSelectedId(lastCreated.id); navigateTab("detail"); }}>
              {t(lang, "trackComplaint")}
            </button>
            <button className="btn btn-outline" onClick={() => navigateTab("dashboard")}>
              {t(lang, "backToDashboard")}
            </button>
          </div>
        </div>
      )}

      {tab === "list" && (
        <div className="card">
          <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", justifyContent: "space-between" }}>
            <h3 style={{ margin: 0 }}>{t(lang, "myComplaints")}</h3>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input id="cit-search" name="search" className="input" style={{ width: 240 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t(lang, "searchPlaceholder")} />
              <select id="cit-status-filter" name="statusFilter" className="select" style={{ width: 180 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">{t(lang, "allStatuses")}</option>
                {["Submitted", "Under Review", "Assigned", "In Progress", "Resolution Submitted", "Reopened", "Closed", "Rejected"].map((s) => (
                  <option key={s} value={s}>{tStatus(lang, s)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t(lang, "complaintId")}</th>
                  <th>{t(lang, "title")}</th>
                  <th>{t(lang, "department")}</th>
                  <th>{t(lang, "submittedAt")}</th>
                  <th>{t(lang, "elapsedTime")}</th>
                  <th>{t(lang, "status")}</th>
                  <th>{t(lang, "action")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr key={c.id}>
                    <td style={{ color: "var(--emerald)", fontWeight: 700 }}>{c.public_id}</td>
                    <td style={{ fontWeight: 600 }}>{c.title}</td>
                    <td>{deptName(c.assigned_department_id)}</td>
                    <td>{new Date(c.submitted_at).toLocaleDateString()}</td>
                    <td>{formatElapsed(c.submitted_at)}</td>
                    <td><StatusBadge status={c.status} /></td>
                    <td>
                      <button className="btn btn-outline" style={{ padding: "5px 10px" }} onClick={() => { setSelectedId(c.id); navigateTab("detail"); }}>
                        {t(lang, "view")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "detail" && selected && (
        <div className="card">
          <button className="btn btn-outline" style={{ marginBottom: 12 }} onClick={handleBack}>
            ← {t(lang, "back")}
          </button>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--emerald)" }}>{selected.public_id}</div>
              <h2 style={{ margin: "2px 0 6px" }}>{selected.title}</h2>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <PriorityBadge priority={selected.approved_priority} />
              <StatusBadge status={selected.status} />
            </div>
          </div>

          <p>{selected.description}</p>
          <div style={{ fontSize: "0.85rem", color: "var(--text-muted)", display: "flex", gap: 16, flexWrap: "wrap" }}>
            {districtName(selected.district_id) && <span><strong>{t(lang, "district")}:</strong> {districtName(selected.district_id)}</span>}
            <span><strong>{t(lang, "location")}:</strong> {selected.location}</span>
            <span><strong>{t(lang, "department")}:</strong> {deptName(selected.assigned_department_id)}</span>
            <span><strong>{t(lang, "elapsedTime")}:</strong> {formatElapsed(selected.submitted_at)}</span>
            {selected.target_date && <span><strong>{t(lang, "targetDate")}:</strong> {new Date(selected.target_date).toLocaleDateString()}</span>}
          </div>

          {selected.resolution_remarks && (
            <div className="alert alert-info" style={{ marginTop: 12 }}>
              <strong>{t(lang, "officerRemarksLabel")}</strong> {selected.resolution_remarks}
            </div>
          )}

          {selected.rejection_reason && (
            <div className="alert alert-error" style={{ marginTop: 12 }}>
              <strong>{t(lang, "rejectionReasonLabel")}</strong> {selected.rejection_reason}
            </div>
          )}

          <PhotoCompare complaint={selected} />

          {selected.status === "Resolution Submitted" && (
            <div className="card" style={{ marginTop: 16, background: "var(--mint)" }}>
              <h4 style={{ margin: "0 0 8px" }}>{t(lang, "citizenFeedback")}</h4>
              <p style={{ margin: "0 0 10px", fontSize: "0.85rem" }}>
                {t(lang, "feedbackReviewHint")}
              </p>
              <div className="field">
                <label htmlFor="fb-comments">{t(lang, "feedbackCommentsLabel")}</label>
                <textarea id="fb-comments" className="textarea" rows={2} value={fbRemarks} onChange={(e) => setFbRemarks(e.target.value)} />
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button className="btn btn-primary" onClick={() => handleFeedback(true)}>{t(lang, "satisfactory")}</button>
                <button className="btn btn-danger" onClick={() => handleFeedback(false)}>{t(lang, "unsatisfactory")}</button>
              </div>
            </div>
          )}

          <ComplaintTimeline complaint={selected} />
        </div>
      )}
    </Layout>
  );
}
