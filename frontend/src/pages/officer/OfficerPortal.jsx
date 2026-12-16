import { useState } from "react";
import { Activity, ArrowRight, CheckCircle2, Clock, FileText, MapPin } from "lucide-react";
import { ComplaintTimeline } from "../../components/ComplaintTimeline";
import { Layout } from "../../components/Layout";
import { PhotoCompare } from "../../components/PhotoCompare";
import { PriorityBadge, StatusBadge } from "../../components/StatusBadge";
import { useApp } from "../../context/AppContext";
import { t } from "../../utils/i18n";

export function OfficerPortal() {
  const { lang, profile, complaints, departments, updateOfficerStatus, submitResolution } = useApp();
  const [tab, setTab] = useState("assigned"); // assigned | history | detail
  const [selectedId, setSelectedId] = useState(null);
  const [progressRemarks, setProgressRemarks] = useState("");
  const [progressFile, setProgressFile] = useState(null);
  const [resolutionRemarks, setResolutionRemarks] = useState("");
  const [afterFile, setAfterFile] = useState(null);
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");

  const allMine = complaints.filter((c) => c.assigned_officer_id === profile?.id);
  const activeQueue = allMine.filter((c) => ["Assigned", "In Progress", "Reopened"].includes(c.status));
  const resolutionHistory = allMine.filter((c) => ["Resolution Submitted", "Closed", "Forwarded / Reassigned"].includes(c.status));
  const selected = allMine.find((c) => c.id === selectedId) || null;
  const deptName = (id) => departments.find((d) => d.id === id)?.name || "General";

  async function handleStatus(nextStatus) {
    if (!selected) return;
    setErr("");
    setNotice("");
    try {
      await updateOfficerStatus(selected.id, { status: nextStatus, remarks: progressRemarks || null }, progressFile);
      setProgressRemarks("");
      setProgressFile(null);
      setNotice(`Complaint updated (${nextStatus}).`);
    } catch (e) {
      setErr(e.message);
    }
  }

  async function handleResolve(e) {
    e.preventDefault();
    if (!selected) return;
    setErr("");
    setNotice("");
    try {
      await submitResolution(selected.id, resolutionRemarks, afterFile);
      setResolutionRemarks("");
      setAfterFile(null);
      setNotice("Resolution submitted! Complaint entered citizen feedback & administrator audit verification.");
    } catch (e2) {
      setErr(e2.message);
    }
  }

  const navItems = [
    { id: "assigned", label: t(lang, "assignedComplaints") },
    { id: "history", label: t(lang, "resolutionHistory") },
  ];

  const rowsToShow = tab === "history" ? resolutionHistory : activeQueue;

  function handleTabChange(nextTab) {
    setTab(nextTab);
    setNotice("");
    setErr("");
  }

  return (
    <Layout
      portalLabel={t(lang, "officerPortal").toUpperCase()}
      navItems={navItems}
      activeTab={tab === "detail" ? "assigned" : tab}
      onTabChange={handleTabChange}
    >
      {notice && <div className="alert alert-success">{notice}</div>}
      {err && <div className="alert alert-error">{err}</div>}

      {(tab === "assigned" || tab === "history") && (
        <>
          <section className="hero-banner">
            <div>
              <div className="hero-eyebrow">OFFICER WORKSPACE / ANDHRA PRADESH</div>
              <h2 className="hero-title">{tab === "history" ? t(lang, "resolutionHistory") : t(lang, "assignedComplaints")}</h2>
              <p className="hero-sub">Review your queue and document the work done to resolve each case.</p>
            </div>
            <div className="btn btn-white" style={{ cursor: "default" }}>
              <MapPin size={15} />
              <span>{profile?.full_name}</span>
            </div>
          </section>

          <div className="grid-4" style={{ marginBottom: 18 }}>
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{allMine.length}</div>
                <div className="metric-icon mint"><FileText size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "assignedComplaints")}</div>
            </div>
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{allMine.filter((c) => c.status === "Assigned").length}</div>
                <div className="metric-icon amber"><Clock size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "pendingComplaints")}</div>
            </div>
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{allMine.filter((c) => c.status === "In Progress").length}</div>
                <div className="metric-icon sky"><Activity size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "inProgressComplaints")}</div>
            </div>
            <div className="metric-card">
              <div className="metric-top">
                <div className="metric-value">{resolutionHistory.length}</div>
                <div className="metric-icon mint"><CheckCircle2 size={17} /></div>
              </div>
              <div className="metric-label">{t(lang, "resolutionHistory")}</div>
            </div>
          </div>

          <div className="card">
            <h3 style={{ margin: "0 0 12px" }}>{tab === "history" ? t(lang, "resolutionHistory") : t(lang, "officerQueueTitle")}</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t(lang, "complaintId")}</th>
                    <th>{t(lang, "title")}</th>
                    <th>{t(lang, "department")}</th>
                    <th>{t(lang, "priority")}</th>
                    <th>{t(lang, "status")}</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rowsToShow.map((c) => (
                    <tr key={c.id}>
                      <td style={{ color: "var(--emerald)", fontWeight: 700 }}>{c.public_id}</td>
                      <td style={{ fontWeight: 600 }}>{c.title}</td>
                      <td style={{ color: "var(--text-muted)" }}>{deptName(c.assigned_department_id)}</td>
                      <td><PriorityBadge priority={c.approved_priority} /></td>
                      <td><StatusBadge status={c.status} /></td>
                      <td>
                        <button
                          className="btn btn-outline"
                          style={{ borderColor: "transparent", color: "var(--emerald)", padding: "4px 8px" }}
                          onClick={() => { setSelectedId(c.id); setTab("detail"); }}
                        >
                          Review <ArrowRight size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === "detail" && selected && (
        <div>
          <button
            className="btn btn-outline"
            style={{ borderColor: "transparent", color: "var(--emerald)", paddingLeft: 0, marginBottom: 8 }}
            onClick={() => handleTabChange("assigned")}
          >
            ← {t(lang, "back")}
          </button>

          <div className="hero-eyebrow" style={{ color: "var(--emerald)" }}>CASE {selected.public_id} / {selected.location}</div>
          <h2 style={{ margin: "2px 0 4px", fontSize: "1.8rem" }}>{selected.title}</h2>
          <p style={{ margin: "0 0 16px", color: "var(--text-muted)", fontSize: "0.86rem" }}>
            {deptName(selected.assigned_department_id)} · Submitted {new Date(selected.submitted_at).toLocaleDateString()}
            {selected.target_date ? ` · ${t(lang, "targetDate")}: ${new Date(selected.target_date).toLocaleString()}` : ""}
          </p>

          <div className="grid-2" style={{ alignItems: "start" }}>
            <div className="card">
              <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                <StatusBadge status={selected.status} />
                <PriorityBadge priority={selected.approved_priority} />
              </div>
              <h3 style={{ margin: "0 0 8px" }}>Citizen report</h3>
              <p style={{ margin: "0 0 10px" }}>{selected.description}</p>
              <PhotoCompare complaint={selected} />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {["Assigned", "In Progress", "Reopened"].includes(selected.status) && (
                <div className="card">
                  <h3 style={{ margin: "0 0 12px" }}>Update complaint</h3>
                  <div className="field">
                    <label htmlFor="off-notes">Progress / Forwarding notes</label>
                    <textarea id="off-notes" className="textarea" rows={3} value={progressRemarks} onChange={(e) => setProgressRemarks(e.target.value)} placeholder="Add an update for the citizen" />
                  </div>
                  <div className="field">
                    <label htmlFor="off-prog-photo">Progress photograph (Optional)</label>
                    <input id="off-prog-photo" className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProgressFile(e.target.files?.[0] || null)} />
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button className="btn btn-primary" onClick={() => handleStatus("In Progress")}>{t(lang, "markInProgress")}</button>
                    <button className="btn btn-outline" onClick={() => handleStatus("Forwarded / Reassigned")}>{t(lang, "requestForward")}</button>
                  </div>
                </div>
              )}

              {selected.status === "In Progress" && (
                <form className="card" style={{ background: "var(--bg-muted)" }} onSubmit={handleResolve}>
                  <h3 style={{ margin: "0 0 10px" }}>Submit resolution evidence</h3>
                  <div className="field">
                    <label htmlFor="off-res-notes">Resolution notes (Min 10 characters)</label>
                    <textarea id="off-res-notes" className="textarea" rows={3} required minLength={10} value={resolutionRemarks} onChange={(e) => setResolutionRemarks(e.target.value)} placeholder="Describe the completed work..." />
                  </div>
                  <div className="field">
                    <label htmlFor="off-after-photo">{t(lang, "afterPhoto")}</label>
                    <input id="off-after-photo" className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setAfterFile(e.target.files?.[0] || null)} />
                  </div>
                  <button className="btn btn-primary">
                    <CheckCircle2 size={16} /> {t(lang, "submitResolution")}
                  </button>
                </form>
              )}

              {["Resolution Submitted", "Closed", "Forwarded / Reassigned"].includes(selected.status) && (
                <div className="card">
                  <h3 style={{ margin: "0 0 8px" }}>Resolution verification status</h3>
                  <p style={{ margin: "0 0 6px", fontSize: "0.86rem" }}>
                    Citizen feedback: <strong>{selected.citizen_feedback_status}</strong>
                  </p>
                  <p style={{ margin: "0 0 6px", fontSize: "0.86rem" }}>
                    Administrator audit: <strong>{selected.admin_audit_status}</strong>
                  </p>
                  {selected.resolution_remarks && (
                    <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--text-muted)" }}>
                      Remarks: {selected.resolution_remarks}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="card" style={{ marginTop: 16 }}>
            <ComplaintTimeline complaint={selected} />
          </div>
        </div>
      )}
    </Layout>
  );
}
