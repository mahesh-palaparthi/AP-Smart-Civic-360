import { useEffect, useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Clock, FileText, MapPin, Sparkles, UserPlus } from "lucide-react";
import { ApDistrictMap } from "../../components/ApDistrictMap";
import { ComplaintTimeline } from "../../components/ComplaintTimeline";
import { Layout } from "../../components/Layout";
import { PhotoCompare } from "../../components/PhotoCompare";
import { PriorityBadge, StatusBadge } from "../../components/StatusBadge";
import { findSimilarComplaints, useApp } from "../../context/AppContext";
import { t, tDept, tPriority, tRole, tStatus } from "../../utils/i18n";

export function AdminPortal() {
  const {
    lang,
    complaints,
    districts,
    departments,
    slaRules,
    users,
    summaryReport,
    reanalyzeComplaint,
    reviewComplaint,
    assignComplaint,
    auditResolution,
    createDepartment,
    createOfficer,
    toggleUserActive,
    logout,
  } = useApp();

  const [tab, setTab] = useState("dashboard");
  const [tabHistory, setTabHistory] = useState([]);
  const [selectedId, setSelectedId] = useState(null);

  // Admin review & filter state
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [districtFilter, setDistrictFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [delayedOnly, setDelayedOnly] = useState(false);

  // Assignment & audit state
  const [priorityPick, setPriorityPick] = useState("High");
  const [deptPick, setDeptPick] = useState("");
  const [officerPick, setOfficerPick] = useState("");
  const [targetDatePick, setTargetDatePick] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [auditOutcome, setAuditOutcome] = useState("approved");
  const [auditRemarks, setAuditRemarks] = useState("");

  // Users & Departments state
  const [newDeptName, setNewDeptName] = useState("");
  const [offName, setOffName] = useState("");
  const [offCode, setOffCode] = useState("");
  const [offRole, setOffRole] = useState("officer");
  const [offEmail, setOffEmail] = useState("");
  const [offPassword, setOffPassword] = useState("");
  const [offMobile, setOffMobile] = useState("");
  const [offDept, setOffDept] = useState(departments[0]?.id || "");
  const [offDist, setOffDist] = useState(districts[0]?.id || "");

  useEffect(() => {
    if (!departments.length) return;
    if (!offDept) {
      setOffDept(departments[0].id);
    } else if (!departments.some((d) => d.id === offDept)) {
      setOffDept("");
    }
  }, [departments, offDept]);

  useEffect(() => {
    if (!districts.length) return;
    if (!offDist) {
      setOffDist(districts[0].id);
    } else if (!districts.some((d) => d.id === offDist)) {
      setOffDist("");
    }
  }, [districts, offDist]);

  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");

  const officers = users.filter((u) => u.role === "officer" && u.active);
  const selected = complaints.find((c) => c.id === selectedId) || null;
  const deptName = (id) => {
    const d = departments.find((item) => item.id === id);
    return d ? tDept(lang, d.name) : t(lang, "unassigned");
  };
  const districtName = (id) => districts.find((d) => d.id === id)?.name || "";
  const isDelayed = (c) => c.target_date && !["Closed", "Rejected"].includes(c.status) && new Date(c.target_date).getTime() < Date.now();

  const filteredComplaints = complaints.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (districtFilter !== "all" && c.district_id !== districtFilter) return false;
    if (deptFilter !== "all" && (c.assigned_department_id || c.recommended_department_id) !== deptFilter) return false;
    if (priorityFilter !== "all" && (c.approved_priority || c.ai_priority) !== priorityFilter) return false;
    if (delayedOnly && !isDelayed(c)) return false;
    if (search && !`${c.public_id} ${c.title}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  function navigateTab(nextTab) {
    setNotice("");
    setErr("");
    if (nextTab === tab) return;
    setTabHistory((prev) => [...prev, tab]);
    setTab(nextTab);
    window.history.pushState({ adminTab: nextTab }, "");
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

  function openComplaint(c) {
    setSelectedId(c.id);
    setPriorityPick(c.approved_priority || c.ai_priority || "Medium");
    const targetDept = c.assigned_department_id || c.recommended_department_id || departments[0]?.id || "";
    setDeptPick(targetDept);
    const matchingOff = officers.find((o) => o.department_id === targetDept) || officers[0];
    setOfficerPick(c.assigned_officer_id || matchingOff?.id || "");
    setTargetDatePick("");
    navigateTab("detail");
  }

  async function handleAssign(e) {
    e.preventDefault();
    if (!selected) return;
    setErr("");
    setNotice("");
    try {
      await assignComplaint(selected.id, {
        department_id: deptPick,
        officer_id: officerPick,
        approved_priority: priorityPick,
        target_date: targetDatePick ? new Date(targetDatePick).toISOString() : null,
      });
      setNotice(`Assigned ${selected.public_id} (${priorityPick} priority).`);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function handleReject() {
    if (!selected) return;
    setErr("");
    try {
      await reviewComplaint(selected.id, { reject: true, remarks: rejectReason });
      setRejectReason("");
      setNotice(`Complaint ${selected.public_id} rejected.`);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function handleAudit(e) {
    e.preventDefault();
    if (!selected) return;
    setErr("");
    try {
      await auditResolution(selected.id, { outcome: auditOutcome, remarks: auditRemarks || null });
      setAuditRemarks("");
      setNotice(`Audit outcome (${auditOutcome}) recorded.`);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  async function handleCreateOfficer(e) {
    e.preventDefault();
    setErr("");
    setNotice("");
    try {
      await createOfficer({
        full_name: offName,
        employee_code: offCode,
        role: offRole,
        email: offEmail.trim(),
        password: offPassword,
        mobile_number: offMobile || null,
        department_id: offRole === "officer" ? offDept : null,
        district_id: offDist || null,
      });
      setOffName("");
      setOffCode("");
      setOffEmail("");
      setOffPassword("");
      setOffMobile("");
      setNotice(`${tRole(lang, offRole)} account created with independent login credentials.`);
    } catch (e2) {
      setErr(e2.message);
    }
  }

  const closedCount = summaryReport?.closed ?? complaints.filter((c) => c.status === "Closed").length;
  const pendingCount = summaryReport?.pending ?? complaints.filter((c) => ["Submitted", "Under Review", "Assigned", "Reopened"].includes(c.status)).length;
  const inProgressCount = summaryReport?.in_progress ?? complaints.filter((c) => ["In Progress", "Forwarded / Reassigned", "Resolution Submitted"].includes(c.status)).length;
  const delayedCount = summaryReport?.delayed ?? complaints.filter(isDelayed).length;
  const totalCount = summaryReport?.total ?? complaints.length;

  const closedDurations = complaints
    .filter((c) => c.closed_at && c.submitted_at)
    .map((c) => (new Date(c.closed_at).getTime() - new Date(c.submitted_at).getTime()) / 3600000);
  const avgResolutionHours =
    summaryReport?.average_resolution_hours ??
    (closedDurations.length ? (closedDurations.reduce((a, b) => a + b, 0) / closedDurations.length).toFixed(1) : "—");

  const selectedSlaHours = slaRules.find((r) => r.priority === priorityPick)?.target_hours;
  const similarCandidates = selected ? findSimilarComplaints(selected, complaints) : [];

  const navItems = [
    { id: "dashboard", label: t(lang, "overview") },
    { id: "review", label: t(lang, "complaintReview") },
    { id: "audits", label: t(lang, "resolutionAudits") },
    { id: "map", label: t(lang, "districtMap") },
    { id: "analytics", label: t(lang, "analytics") },
    { id: "users", label: t(lang, "usersAndDepts") },
  ];

  return (
    <Layout
      portalLabel={t(lang, "adminPortal").toUpperCase()}
      navItems={navItems}
      activeTab={tab === "detail" ? "review" : tab}
      onTabChange={navigateTab}
      onBack={handleBack}
    >
      {notice && <div className="alert alert-success">{notice}</div>}
      {err && <div className="alert alert-error">{err}</div>}

      {tab === "dashboard" && (
        <div>
          <section className="hero-banner">
            <div>
              <div className="hero-eyebrow">{t(lang, "adminWorkspaceTag")}</div>
              <h2 className="hero-title">{t(lang, "adminDashTitle")}</h2>
              <p className="hero-sub">{t(lang, "adminDashSub")}</p>
            </div>
            <button className="btn btn-white" onClick={() => navigateTab("map")}>
              <MapPin size={16} />
              <span>{t(lang, "districtMap")} (26)</span>
            </button>
          </section>

          <div className="grid-4" style={{ marginBottom: 18 }}>
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{totalCount}</div>
                <div className="metric-icon mint"><FileText size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "totalComplaints")}</div>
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
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{closedCount}</div>
                <div className="metric-icon mint"><CheckCircle2 size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "resolvedComplaints")} ({delayedCount} {t(lang, "delayedComplaints")})</div>
            </div>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{t(lang, "totalByDept")}</h3>
              <span style={{ fontSize: "0.72rem", fontWeight: 700, letterSpacing: "0.08em", color: "var(--text-muted)" }}>
                {t(lang, "districtGridSub").toUpperCase()}
              </span>
            </div>
            {departments.slice(0, 5).map((d) => {
              const count = complaints.filter((c) => (c.assigned_department_id || c.recommended_department_id) === d.id).length;
              const pct = complaints.length ? Math.round((count / complaints.length) * 100) : 0;
              return (
                <div key={d.id} style={{ display: "grid", gridTemplateColumns: "220px 1fr 40px", alignItems: "center", gap: 14, marginBottom: 10 }}>
                  <span style={{ fontSize: "0.84rem", fontWeight: 500 }}>{tDept(lang, d.name)}</span>
                  <div style={{ height: 10, background: "var(--mint)", borderRadius: 99, overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: "var(--emerald)", borderRadius: 99 }} />
                  </div>
                  <strong style={{ textAlign: "right", fontSize: "0.85rem" }}>{count}</strong>
                </div>
              );
            })}
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 10px" }}>{t(lang, "recentStatewide")}</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th><th>{t(lang, "title")}</th><th>{t(lang, "location")}</th><th>{t(lang, "department")}</th><th>{t(lang, "aiSuggestionCol")}</th><th>{t(lang, "status")}</th><th>{t(lang, "action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {complaints.slice(0, 6).map((c) => (
                    <tr key={c.id}>
                      <td style={{ color: "var(--emerald)", fontWeight: 700 }}>{c.public_id}</td>
                      <td style={{ fontWeight: 600 }}>{c.title}</td>
                      <td style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                        {districtName(c.district_id) ? `${districtName(c.district_id)} · ` : ""}{c.location}
                      </td>
                      <td>{deptName(c.assigned_department_id || c.recommended_department_id)}</td>
                      <td><PriorityBadge priority={c.ai_priority} /></td>
                      <td><StatusBadge status={c.status} /></td>
                      <td><button className="btn btn-primary" style={{ padding: "5px 11px" }} onClick={() => openComplaint(c)}>{t(lang, "reviewBtn")}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {(tab === "review" || tab === "audits") && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
            <h3 style={{ margin: 0 }}>{tab === "audits" ? t(lang, "resolutionAudits") : t(lang, "complaintReview")}</h3>
            {tab === "review" && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input id="adm-search" name="admSearch" className="input" style={{ width: 200 }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t(lang, "searchPlaceholder")} />
                <select id="adm-st" name="admStatus" className="select" style={{ width: 150 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="all">{t(lang, "allStatuses")}</option>
                  {["Submitted", "Under Review", "Assigned", "In Progress", "Resolution Submitted", "Reopened", "Closed", "Rejected"].map((s) => (
                    <option key={s} value={s}>{tStatus(lang, s)}</option>
                  ))}
                </select>
                <select id="adm-dist" name="admDist" className="select" style={{ width: 150 }} value={districtFilter} onChange={(e) => setDistrictFilter(e.target.value)}>
                  <option value="all">{t(lang, "allDistricts")}</option>
                  {districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <select id="adm-dept-f" name="admDept" className="select" style={{ width: 170 }} value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}>
                  <option value="all">{t(lang, "allDepartments")}</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{tDept(lang, d.name)}</option>)}
                </select>
                <select id="adm-prio-f" name="admPrio" className="select" style={{ width: 130 }} value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
                  <option value="all">{t(lang, "allPriorities")}</option>
                  {["Critical", "High", "Medium", "Low"].map((p) => <option key={p} value={p}>{tPriority(lang, p)}</option>)}
                </select>
                <label htmlFor="adm-delayed" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.82rem", cursor: "pointer" }}>
                  <input id="adm-delayed" type="checkbox" checked={delayedOnly} onChange={(e) => setDelayedOnly(e.target.checked)} />
                  {t(lang, "delayedOnly")}
                </label>
              </div>
            )}
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th><th>{t(lang, "title")}</th><th>{t(lang, "location")}</th><th>{t(lang, "department")}</th><th>{t(lang, "priority")}</th><th>{t(lang, "status")}</th><th>{t(lang, "action")}</th>
                </tr>
              </thead>
              <tbody>
                {(tab === "audits" ? complaints.filter((c) => c.status === "Resolution Submitted") : filteredComplaints).map((c) => (
                  <tr key={c.id}>
                    <td style={{ color: "var(--emerald)", fontWeight: 700 }}>
                      {c.public_id} {c.is_sample && <span className="badge badge-sample">{t(lang, "sampleBadge")}</span>}
                    </td>
                    <td style={{ fontWeight: 600 }}>{c.title}</td>
                    <td style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                      {districtName(c.district_id) ? `${districtName(c.district_id)} · ` : ""}{c.location}
                    </td>
                    <td>{deptName(c.assigned_department_id || c.recommended_department_id)}</td>
                    <td><PriorityBadge priority={c.approved_priority || c.ai_priority} /></td>
                    <td><StatusBadge status={c.status} /></td>
                    <td><button className="btn btn-primary" style={{ padding: "5px 11px" }} onClick={() => openComplaint(c)}>{t(lang, "open")}</button></td>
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
            <div>
              <div style={{ fontSize: "0.84rem", fontWeight: 700, color: "var(--emerald)" }}>{selected.public_id}</div>
              <h2 style={{ margin: "2px 0 6px" }}>{selected.title}</h2>
            </div>
            <StatusBadge status={selected.status} />
          </div>
          <p>{selected.description}</p>

          <div
            style={{
              background: "var(--bg-page)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: "10px 12px",
              marginBottom: 12,
              fontSize: "0.85rem",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              {districtName(selected.district_id) && (
                <span><strong>{t(lang, "district")}:</strong> {districtName(selected.district_id)}</span>
              )}
              <span><strong>{t(lang, "location")}:</strong> {selected.location}</span>
              <span><strong>{t(lang, "submittedAt")}:</strong> {new Date(selected.submitted_at).toLocaleString()}</span>
              {selected.target_date && (
                <span><strong>{t(lang, "targetDate")}:</strong> {new Date(selected.target_date).toLocaleDateString()}</span>
              )}
            </div>
            {selected.location && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${selected.location}${districtName(selected.district_id) ? `, ${districtName(selected.district_id)}, Andhra Pradesh` : ", Andhra Pradesh"}`)}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline"
                style={{ padding: "4px 10px", fontSize: "0.78rem", textDecoration: "none" }}
              >
                {t(lang, "viewOnMap")}
              </a>
            )}
          </div>

          <div className="alert alert-info" style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 12, flexWrap: "wrap" }}>
            <div>
              <strong>{t(lang, "aiSuggestions")}:</strong> {t(lang, "category")} = <strong>{selected.ai_category || "—"}</strong> · {t(lang, "suggestedPriorityLabel")} ={" "}
              <strong>{tPriority(lang, selected.ai_priority || "")}</strong> · {t(lang, "recommendedDeptLabel")} = <strong>{deptName(selected.recommended_department_id)}</strong>
              <div style={{ marginTop: 4, fontSize: "0.83rem" }}>{selected.ai_explanation}</div>
            </div>
            <button
              type="button"
              className="btn btn-white"
              style={{ padding: "5px 10px", fontSize: "0.78rem" }}
              onClick={async () => {
                await reanalyzeComplaint(selected.id);
                setNotice("AI recommendation refreshed.");
              }}
            >
              <Sparkles size={14} /> {t(lang, "rerunAi")}
            </button>
          </div>

          {similarCandidates.length > 0 && (
            <div className="alert" style={{ background: "var(--amber-bg)", color: "#78350f", border: "1px solid #f59e0b" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, marginBottom: 4 }}>
                <AlertTriangle size={15} /> {t(lang, "similarWarning")}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {similarCandidates.map((sim) => (
                  <button
                    key={sim.id}
                    type="button"
                    className="btn btn-white"
                    style={{ padding: "4px 9px", fontSize: "0.78rem" }}
                    onClick={() => openComplaint(sim)}
                  >
                    {sim.public_id}: {sim.title}
                  </button>
                ))}
              </div>
            </div>
          )}

          <PhotoCompare complaint={selected} />

          {["Submitted", "Under Review", "Assigned", "Reopened", "Forwarded / Reassigned"].includes(selected.status) && (
            <div className="grid-2" style={{ marginTop: 16 }}>
              <form className="card" style={{ background: "var(--bg-muted)" }} onSubmit={handleAssign}>
                <h4 style={{ margin: "0 0 10px" }}>{t(lang, "approveAndAssign")}</h4>
                <div className="field">
                  <label htmlFor="adm-prio">{t(lang, "approvedPriorityLabel")}</label>
                  <select id="adm-prio" className="select" value={priorityPick} onChange={(e) => setPriorityPick(e.target.value)}>
                    {["Low", "Medium", "High", "Critical"].map((p) => <option key={p} value={p}>{tPriority(lang, p)}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="adm-dept">{t(lang, "confirmDeptLabel")}</label>
                  <select id="adm-dept" className="select" value={deptPick} onChange={(e) => setDeptPick(e.target.value)}>
                    {departments.map((d) => <option key={d.id} value={d.id}>{tDept(lang, d.name)}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="adm-off">{t(lang, "assignOfficerLabel")}</label>
                  <select id="adm-off" className="select" value={officerPick} onChange={(e) => setOfficerPick(e.target.value)}>
                    {officers.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.full_name} ({deptName(o.department_id)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="adm-target">
                    {t(lang, "targetDate")} ({t(lang, "targetDateOptionalHint")} {selectedSlaHours ? `${selectedSlaHours}h` : "configured"})
                  </label>
                  <input id="adm-target" type="datetime-local" className="input" value={targetDatePick} onChange={(e) => setTargetDatePick(e.target.value)} />
                </div>
                <button className="btn btn-primary">{t(lang, "approveAndAssign")}</button>
              </form>

              {["Submitted", "Under Review"].includes(selected.status) && (
                <div className="card" style={{ background: "var(--red-bg)" }}>
                  <h4 style={{ margin: "0 0 10px", color: "var(--red)" }}>{t(lang, "rejectComplaint")}</h4>
                  <div className="field">
                    <label htmlFor="adm-rej">{t(lang, "mandatoryRejectLabel")}</label>
                    <textarea id="adm-rej" className="textarea" rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
                  </div>
                  <button className="btn btn-danger" onClick={handleReject} disabled={!rejectReason.trim()}>
                    {t(lang, "rejectComplaint")}
                  </button>
                </div>
              )}
            </div>
          )}

          {selected.status === "Resolution Submitted" && (
            <form className="card" style={{ marginTop: 16, background: "var(--mint)" }} onSubmit={handleAudit}>
              <h4 style={{ margin: "0 0 8px" }}>{t(lang, "adminAudit")}</h4>
              <p style={{ margin: "0 0 10px", fontSize: "0.85rem" }}>
                {t(lang, "citizenFeedbackStatusLabel")} <strong>{selected.citizen_feedback_status}</strong> · {t(lang, "officerRemarksLabel")} {selected.resolution_remarks || "—"}
              </p>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="adm-outcome">{t(lang, "auditOutcomeLabel")}</label>
                  <select id="adm-outcome" className="select" value={auditOutcome} onChange={(e) => setAuditOutcome(e.target.value)}>
                    <option value="approved">{t(lang, "auditOutcomeApproved")}</option>
                    <option value="further_action_required">{t(lang, "auditOutcomeFurther")}</option>
                    <option value="additional_evidence_requested">{t(lang, "auditOutcomeEvidence")}</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="adm-audit-rem">{t(lang, "auditRemarksLabel")}</label>
                  <input id="adm-audit-rem" className="input" value={auditRemarks} onChange={(e) => setAuditRemarks(e.target.value)} placeholder="..." />
                </div>
              </div>
              <button className="btn btn-primary">{t(lang, "closeOrAudit")}</button>
            </form>
          )}

          <ComplaintTimeline complaint={selected} />
        </div>
      )}

      {tab === "map" && <ApDistrictMap districts={districts} complaints={complaints} />}

      {tab === "analytics" && (
        <div>
          <div className="grid-4" style={{ marginBottom: 16 }}>
            <div className="metric-card">
              <div className="metric-value">{closedCount} / {totalCount}</div>
              <div className="metric-label">{t(lang, "resolvedVsTotal")}</div>
            </div>
            <div className="metric-card">
              <div className="metric-value">{pendingCount}</div>
              <div className="metric-label">{t(lang, "pendingComplaints")}</div>
            </div>
            <div className="metric-card">
              <div className="metric-value">{avgResolutionHours}h</div>
              <div className="metric-label">{t(lang, "avgResolutionDuration")}</div>
            </div>
            <div className="metric-card">
              <div className="metric-value">{delayedCount}</div>
              <div className="metric-label">{t(lang, "delayedComplaints")}</div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h3 style={{ margin: "0 0 12px" }}>{t(lang, "priorityDistribution")}</h3>
              {["Critical", "High", "Medium", "Low"].map((p) => {
                const count = complaints.filter((c) => (c.approved_priority || c.ai_priority) === p).length;
                const pct = complaints.length ? Math.round((count / complaints.length) * 100) : 0;
                return (
                  <div key={p} style={{ marginBottom: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}>
                      <span>{tPriority(lang, p)}</span><strong>{count}</strong>
                    </div>
                    <div style={{ height: 9, background: "var(--bg-muted)", borderRadius: 99, overflow: "hidden", marginTop: 4 }}>
                      <div style={{ width: `${pct}%`, height: "100%", background: "var(--emerald)" }} />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="card">
              <h3 style={{ margin: "0 0 12px" }}>{t(lang, "officerWorkloadHeading")}</h3>
              {officers.map((o) => {
                const count = complaints.filter((c) => c.assigned_officer_id === o.id).length;
                const done = complaints.filter((c) => c.assigned_officer_id === o.id && c.status === "Closed").length;
                return (
                  <div key={o.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between" }}>
                    <div>
                      <strong>{o.full_name}</strong>
                      <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>{deptName(o.department_id)}</div>
                    </div>
                    <div style={{ fontSize: "0.84rem" }}>
                      <strong>{count}</strong> {t(lang, "assignedCountLabel")} · <strong>{done}</strong> {t(lang, "closedCountLabel")}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="grid-2">
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="card">
              <h3 style={{ margin: "0 0 10px" }}>{t(lang, "departmentsHeading")}</h3>
              <form
                style={{ display: "flex", gap: 8, marginBottom: 12 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newDeptName.trim()) return;
                  await createDepartment({ name: newDeptName.trim() });
                  setNewDeptName("");
                }}
              >
                <input id="new-dept-name" className="input" value={newDeptName} onChange={(e) => setNewDeptName(e.target.value)} placeholder={t(lang, "newDeptPlaceholder")} />
                <button className="btn btn-primary">{t(lang, "addBtn")}</button>
              </form>
              {departments.map((d) => (
                <div key={d.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                  <strong>{tDept(lang, d.name)}</strong>
                </div>
              ))}
            </div>

            <form className="card" onSubmit={handleCreateOfficer}>
              <h3 style={{ margin: "0 0 12px" }}>
                <UserPlus size={17} style={{ verticalAlign: "middle" }} /> {t(lang, "createOfficer")}
              </h3>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="off-role">{t(lang, "staffRoleLabel")}</label>
                  <select id="off-role" className="select" value={offRole} onChange={(e) => setOffRole(e.target.value)}>
                    <option value="officer">{t(lang, "officerRole")}</option>
                    <option value="administrator">{t(lang, "adminRole")}</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="off-code">{t(lang, "staffCodeLabel")}</label>
                  <input id="off-code" className="input" required value={offCode} onChange={(e) => setOffCode(e.target.value)} placeholder={offRole === "administrator" ? "ADM-AP-003" : "OFF-AP-002"} />
                </div>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="off-name">{t(lang, "staffNameLabel")}</label>
                  <input id="off-name" className="input" required value={offName} onChange={(e) => setOffName(e.target.value)} placeholder="e.g. Kiran Kumar" />
                </div>
                <div className="field">
                  <label htmlFor="off-mob">{t(lang, "staffMobileLabel")}</label>
                  <input id="off-mob" className="input" value={offMobile} onChange={(e) => setOffMobile(e.target.value)} placeholder="+91..." />
                </div>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="off-email">{t(lang, "staffEmailLabel")}</label>
                  <input id="off-email" type="email" className="input" required value={offEmail} onChange={(e) => setOffEmail(e.target.value)} placeholder="staff@apcivic360.local" />
                </div>
                <div className="field">
                  <label htmlFor="off-pwd">{t(lang, "staffPasswordLabel")}</label>
                  <input id="off-pwd" type="password" className="input" required minLength={6} value={offPassword} onChange={(e) => setOffPassword(e.target.value)} placeholder={t(lang, "enterPasswordPlaceholder")} />
                </div>
              </div>
              <div className="grid-2">
                {offRole === "officer" && (
                  <div className="field">
                    <label htmlFor="off-dept">{t(lang, "staffDeptLabel")}</label>
                    <select id="off-dept" className="select" required value={offDept} onChange={(e) => setOffDept(e.target.value)}>
                      <option value="" disabled>{t(lang, "selectDepartment")}</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{tDept(lang, d.name)}</option>)}
                    </select>
                  </div>
                )}
                <div className="field">
                  <label htmlFor="off-dist">{t(lang, "staffDistLabel")}</label>
                  <select id="off-dist" className="select" value={offDist} onChange={(e) => setOffDist(e.target.value)}>
                    <option value="">{t(lang, "selectDistrict")}</option>
                    {districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
              </div>
              <button className="btn btn-primary">{t(lang, "createOfficer")}</button>
            </form>
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 10px" }}>{t(lang, "userAccountsHeading")}</h3>
            {users.map((u) => {
              const count = u.role === "officer" ? complaints.filter((c) => c.assigned_officer_id === u.id).length : null;
              return (
                <div key={u.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <strong>{u.full_name}</strong>
                    <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      {tRole(lang, u.role)} {u.employee_code ? `· ${u.employee_code}` : ""} {u.email ? `· ${u.email}` : ""} {count !== null ? `· ${count} ${t(lang, "assignedCountLabel")}` : ""}
                    </div>
                  </div>
                  <button className="btn btn-outline" onClick={() => toggleUserActive(u.id, !u.active)}>
                    {u.active ? t(lang, "activeStatus") : t(lang, "inactiveStatus")}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Layout>
  );
}
