import { useEffect, useState } from "react";
import { Activity, ArrowRight, CheckCircle2, Clock, FileText, MapPin, Mic, MicOff, Pencil, Plus, Upload } from "lucide-react";
import { ComplaintTimeline } from "../../components/ComplaintTimeline";
import { Layout } from "../../components/Layout";
import { PhotoCompare } from "../../components/PhotoCompare";
import { PriorityBadge, StatusBadge } from "../../components/StatusBadge";
import { useApp } from "../../context/AppContext";
import { formatElapsed, t } from "../../utils/i18n";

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
  } = useApp();

  const [tab, setTab] = useState("dashboard"); // dashboard | submit | submitted | list | detail
  const [selectedId, setSelectedId] = useState(null);
  const [lastCreated, setLastCreated] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // Form state
  const [entryMode, setEntryMode] = useState("text"); // "text" | "voice"
  const [recording, setRecording] = useState(false);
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
  const deptName = (id) => departments.find((d) => d.id === id)?.name || "Pending assignment";

  const filtered = myComplaints.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (search && !`${c.public_id} ${c.title}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const selected = myComplaints.find((c) => c.id === selectedId) || null;

  function toggleVoiceRecording() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErr("Browser speech recognition is not supported here. Please type your description.");
      return;
    }
    if (recording) return;
    setErr("");
    const rec = new SpeechRec();
    rec.lang = lang === "te" ? "te-IN" : "en-IN";
    rec.interimResults = false;
    rec.onstart = () => setRecording(true);
    rec.onend = () => setRecording(false);
    rec.onerror = () => setRecording(false);
    rec.onresult = (ev) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || "";
      if (spoken) {
        setDescription((prev) => (prev ? `${prev} ${spoken}` : spoken));
      }
    };
    rec.start();
  }

  function fillCurrentLocation() {
    if (!navigator.geolocation) {
      setLocation("MG Road, Vijayawada (Sample Landmark)");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation(`Lat ${pos.coords.latitude.toFixed(4)}, Lng ${pos.coords.longitude.toFixed(4)} (Andhra Pradesh)`);
      },
      () => {
        setLocation("Near Municipal Office, Vijayawada");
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
      onTabChange={setTab}
    >
      {notice && <div className="alert alert-success">{notice}</div>}
      {err && <div className="alert alert-error">{err}</div>}

      {tab === "dashboard" && (
        <div>
          <section className="hero-banner">
            <div>
              <div className="hero-eyebrow">{t(lang, "citizenPortal").toUpperCase()}</div>
              <h2 className="hero-title">Welcome, {profile?.full_name?.split(" ")[0] || "Citizen"}</h2>
              <p className="hero-sub">Report a public issue or check how your complaints are progressing.</p>
            </div>
            <button className="btn btn-white" onClick={() => setTab("submit")}>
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
                onClick={() => setTab("list")}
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
                    <tr key={c.id} style={{ cursor: "pointer" }} onClick={() => { setSelectedId(c.id); setTab("detail"); }}>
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
              <strong style={{ color: "var(--emerald)" }}>How tracking works:</strong> Pending → In progress → Resolution Submitted → Citizen Feedback + Admin Audit → Closed
            </span>
          </div>
        </div>
      )}

      {tab === "submit" && (
        <div>
          <div className="hero-eyebrow" style={{ color: "var(--emerald)" }}>{t(lang, "citizenPortal").toUpperCase()} / {t(lang, "submitComplaint").toUpperCase()}</div>
          <h2 style={{ margin: "0 0 4px", fontSize: "1.8rem", color: "var(--text)" }}>{t(lang, "submitComplaintFull")}</h2>
          <p style={{ margin: "0 0 18px", color: "var(--text-muted)", fontSize: "0.9rem" }}>
            Tell us what happened and where, so we can route your complaint to the right department.
          </p>

          <div className="submit-layout">
            <form className="card" onSubmit={handleCreate}>
              <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                <button
                  type="button"
                  className={`btn ${entryMode === "text" ? "btn-primary" : "btn-outline"}`}
                  onClick={() => setEntryMode("text")}
                >
                  <Pencil size={14} /> Write a complaint
                </button>
                <button
                  type="button"
                  className={`btn ${entryMode === "voice" ? "btn-primary" : "btn-outline"}`}
                  onClick={() => setEntryMode("voice")}
                >
                  <Mic size={14} /> Use voice
                </button>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label htmlFor="cmp-title">{t(lang, "title")} *</label>
                  <input id="cmp-title" className="input" required minLength={3} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Blocked storm drain" />
                </div>
                <div className="field">
                  <label htmlFor="cmp-cat">{t(lang, "category")} *</label>
                  <select id="cmp-cat" className="select" required value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                    <option value="" disabled>Select category...</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{lang === "te" && c.name_te ? `${c.name_te} (${c.name})` : c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="cmp-dist">{t(lang, "district")} *</label>
                <select id="cmp-dist" className="select" required value={districtId} onChange={(e) => setDistrictId(e.target.value)}>
                  <option value="" disabled>Select district...</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>

              {entryMode === "voice" && (
                <div className="alert alert-info" style={{ marginBottom: 12 }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>Voice description ({lang === "te" ? "తెలుగు" : "English"})</div>
                  <p style={{ margin: "0 0 8px", fontSize: "0.82rem", color: "var(--text-muted)" }}>
                    Click below to dictate your complaint into the description field.
                  </p>
                  <button type="button" className="btn btn-primary" onClick={toggleVoiceRecording}>
                    {recording ? <><MicOff size={15} /> Listening...</> : <><Mic size={15} /> Start recording</>}
                  </button>
                </div>
              )}

              <div className="field">
                <label htmlFor="cmp-desc">{t(lang, "description")} *</label>
                <textarea id="cmp-desc" className="textarea" rows={4} required minLength={10} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe what happened, when it started, and who it affects." />
              </div>

              <div className="field">
                <label htmlFor="cmp-photos">Before-resolution photographs</label>
                <label className="upload-drop" htmlFor="cmp-photos">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Upload size={18} color="var(--emerald)" />
                    <div>
                      <div style={{ fontWeight: 600, color: "var(--emerald)", fontSize: "0.86rem" }}>
                        {files.length ? `${files.length} photograph(s) selected` : "Upload photographs"}
                      </div>
                      <div style={{ fontSize: "0.76rem", color: "var(--text-muted)" }}>JPG, PNG or WEBP · Up to 5 photos</div>
                    </div>
                  </div>
                  <input id="cmp-photos" type="file" accept="image/jpeg,image/png,image/webp" multiple style={{ display: "none" }} onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))} />
                </label>
              </div>

              <div className="field">
                <label htmlFor="cmp-loc">{t(lang, "location")} *</label>
                <input id="cmp-loc" className="input" required minLength={3} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Search an address or enter a nearby landmark" />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" className="btn btn-outline" onClick={() => setTab("dashboard")}>Cancel</button>
                <button className="btn btn-primary" disabled={submitting}>
                  {submitting ? "Submitting..." : `${t(lang, "submit")} →`}
                </button>
              </div>
            </form>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="card" style={{ background: "var(--mint)", borderColor: "#b8dcc5" }}>
                <h3 style={{ margin: "0 0 12px", color: "var(--text)" }}>Make your report useful</h3>
                <div style={{ marginBottom: 10 }}>
                  <strong style={{ color: "var(--emerald)", fontSize: "0.85rem" }}>01 / Describe the issue</strong>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Mention when it began and whether it is happening now.</div>
                </div>
                <div style={{ marginBottom: 10 }}>
                  <strong style={{ color: "var(--emerald)", fontSize: "0.85rem" }}>02 / Attach clear photos</strong>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>Show the issue without including anyone's private information.</div>
                </div>
                <div>
                  <strong style={{ color: "var(--emerald)", fontSize: "0.85rem" }}>03 / Pinpoint the location</strong>
                  <div style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>A nearby landmark helps the team find the issue.</div>
                </div>
              </div>

              <div className="card">
                <h4 style={{ margin: "0 0 6px" }}>Location options</h4>
                <p style={{ margin: "0 0 10px", fontSize: "0.82rem", color: "var(--text-muted)" }}>
                  Enter an address or use your current location.
                </p>
                <button type="button" className="btn btn-outline" onClick={fillCurrentLocation}>
                  <MapPin size={15} color="var(--emerald)" /> Use my location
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
              {lastCreated.location} · Status: <strong>{lastCreated.status}</strong>
            </div>
            {lastCreated.ai_category && (
              <div style={{ fontSize: "0.8rem", color: "var(--emerald)", marginTop: 6 }}>
                AI Advisory: {lastCreated.ai_category} ({lastCreated.ai_priority} suggested for admin review)
              </div>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={() => { setSelectedId(lastCreated.id); setTab("detail"); }}>
              {t(lang, "trackComplaint")}
            </button>
            <button className="btn btn-outline" onClick={() => setTab("dashboard")}>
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
                <option value="all">{t(lang, "all")} Statuses</option>
                {["Submitted", "Under Review", "Assigned", "In Progress", "Resolution Submitted", "Reopened", "Closed", "Rejected"].map((s) => (
                  <option key={s} value={s}>{s}</option>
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
                  <th>Action</th>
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
                      <button className="btn btn-outline" style={{ padding: "5px 10px" }} onClick={() => { setSelectedId(c.id); setTab("detail"); }}>
                        View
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
          <button className="btn btn-outline" style={{ marginBottom: 12 }} onClick={() => setTab("list")}>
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
            <span><strong>{t(lang, "location")}:</strong> {selected.location}</span>
            <span><strong>{t(lang, "department")}:</strong> {deptName(selected.assigned_department_id)}</span>
            <span><strong>{t(lang, "elapsedTime")}:</strong> {formatElapsed(selected.submitted_at)}</span>
            {selected.target_date && <span><strong>{t(lang, "targetDate")}:</strong> {new Date(selected.target_date).toLocaleDateString()}</span>}
          </div>

          {selected.resolution_remarks && (
            <div className="alert alert-info" style={{ marginTop: 12 }}>
              <strong>Officer Resolution Remarks:</strong> {selected.resolution_remarks}
            </div>
          )}

          {selected.rejection_reason && (
            <div className="alert alert-error" style={{ marginTop: 12 }}>
              <strong>Rejection Reason:</strong> {selected.rejection_reason}
            </div>
          )}

          <PhotoCompare complaint={selected} />

          {selected.status === "Resolution Submitted" && (
            <div className="card" style={{ marginTop: 16, background: "var(--mint)" }}>
              <h4 style={{ margin: "0 0 8px" }}>{t(lang, "citizenFeedback")}</h4>
              <p style={{ margin: "0 0 10px", fontSize: "0.85rem" }}>
                Please review the after-resolution photo and officer remarks above before confirming.
              </p>
              <div className="field">
                <label htmlFor="fb-comments">Feedback / Reopen Comments (Optional)</label>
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
