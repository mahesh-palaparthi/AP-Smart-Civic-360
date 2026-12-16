import { useState } from "react";
import { useApp } from "../context/AppContext";
import { AP_DISTRICT_GRID } from "../utils/apDistricts";
import { t, tPriority } from "../utils/i18n";
import { StatusBadge } from "./StatusBadge";

export function ApDistrictMap({ districts, complaints }) {
  const { lang } = useApp();
  const [selectedName, setSelectedName] = useState("NTR");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");

  const filteredComplaints = complaints.filter((c) => {
    if (statusFilter === "resolved" && c.status !== "Closed") return false;
    if (statusFilter === "pending" && !["Submitted", "Under Review", "Assigned", "Reopened"].includes(c.status)) return false;
    if (statusFilter === "in_progress" && !["In Progress", "Forwarded / Reassigned", "Resolution Submitted"].includes(c.status)) return false;
    if (priorityFilter !== "all" && (c.approved_priority || c.ai_priority) !== priorityFilter) return false;
    return true;
  });

  const districtById = Object.fromEntries(districts.map((d) => [d.id, d]));

  function countForDistrict(name) {
    const dist = districts.find((d) => d.name === name);
    if (!dist) return { total: 0, closed: 0, active: 0, items: [] };
    const items = filteredComplaints.filter((c) => c.district_id === dist.id);
    return {
      total: items.length,
      closed: items.filter((c) => c.status === "Closed").length,
      active: items.filter((c) => !["Closed", "Rejected"].includes(c.status)).length,
      items,
    };
  }

  const selectedStats = countForDistrict(selectedName);

  return (
    <div className="grid-2">
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
          <div>
            <h3 style={{ margin: 0, color: "var(--navy)" }}>{t(lang, "districtGridTitle")}</h3>
            <span className="badge badge-sample" style={{ marginTop: 4 }}>{t(lang, "districtGridSub")}</span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <select id="map-status-filter" name="mapStatusFilter" aria-label="Filter map by status" className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">{t(lang, "allStatuses")}</option>
              <option value="pending">{t(lang, "pendingComplaints")}</option>
              <option value="in_progress">{t(lang, "inProgressComplaints")}</option>
              <option value="resolved">{t(lang, "resolvedComplaints")}</option>
            </select>
            <select id="map-priority-filter" name="mapPriorityFilter" aria-label="Filter map by priority" className="select" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="all">{t(lang, "allPriorities")}</option>
              <option value="Critical">{tPriority(lang, "Critical")}</option>
              <option value="High">{tPriority(lang, "High")}</option>
              <option value="Medium">{tPriority(lang, "Medium")}</option>
              <option value="Low">{tPriority(lang, "Low")}</option>
            </select>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
            gap: 6,
            background: "var(--bg-page)",
            padding: 12,
            borderRadius: 10,
            border: "1px solid var(--border)",
          }}
        >
          {AP_DISTRICT_GRID.map((tile) => {
            const stats = countForDistrict(tile.name);
            const isSelected = selectedName === tile.name;
            const bg =
              stats.active > 0
                ? "#fcedd7"
                : stats.closed > 0
                  ? "#dceee3"
                  : "#ffffff";
            return (
              <button
                key={tile.name}
                onClick={() => setSelectedName(tile.name)}
                title={`${tile.name} (${stats.total} complaints)`}
                style={{
                  gridColumn: tile.col + 1,
                  gridRow: tile.row + 1,
                  padding: "8px 4px",
                  borderRadius: 8,
                  border: isSelected ? "2px solid var(--emerald)" : "1px solid var(--border)",
                  background: bg,
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: "0.75rem", color: "var(--text)" }}>{tile.short}</div>
                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>{stats.total}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: "0 0 6px", color: "var(--navy)" }}>{selectedName} {t(lang, "districtSuffix")}</h3>
        <p style={{ margin: "0 0 12px", fontSize: "0.84rem", color: "var(--text-muted)" }}>
          {t(lang, "totalComplaints")}: <strong>{selectedStats.total}</strong> • {t(lang, "activeLabel")}: <strong>{selectedStats.active}</strong> • {t(lang, "closedLabel")}:{" "}
          <strong>{selectedStats.closed}</strong>
        </p>

        {selectedStats.items.length === 0 ? (
          <p style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>
            {t(lang, "noDistrictMatch")} {selectedName}.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {selectedStats.items.map((c) => (
              <div key={c.id} style={{ padding: 10, border: "1px solid var(--border)", borderRadius: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <strong>{c.public_id}</strong>
                  <StatusBadge status={c.status} />
                </div>
                <div style={{ fontSize: "0.88rem", marginTop: 4 }}>{c.title}</div>
                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: 2 }}>
                  {districtById[c.district_id]?.name || selectedName}{c.location ? ` · ${c.location}` : ""} • {t(lang, "priority")}: {tPriority(lang, c.approved_priority || c.ai_priority || "Unassigned")}
                  {c.is_sample && ` • ${t(lang, "sampleDataTag")}`}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
