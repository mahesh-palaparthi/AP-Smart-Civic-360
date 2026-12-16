import { useApp } from "../context/AppContext";
import { tPriority, tStatus } from "../utils/i18n";

export function StatusBadge({ status }) {
  const { lang } = useApp();
  const map = {
    Submitted: "badge-submitted",
    "Under Review": "badge-under-review",
    Assigned: "badge-assigned",
    "In Progress": "badge-in-progress",
    "Forwarded / Reassigned": "badge-forwarded",
    "Resolution Submitted": "badge-resolution",
    Closed: "badge-closed",
    Reopened: "badge-reopened",
    Rejected: "badge-rejected",
  };
  return <span className={`badge ${map[status] || "badge-submitted"}`}>{tStatus(lang, status)}</span>;
}

export function PriorityBadge({ priority }) {
  const { lang } = useApp();
  if (!priority) return <span className="badge badge-submitted">{tPriority(lang, "Pending")}</span>;
  const map = {
    Low: "badge-closed",
    Medium: "badge-assigned",
    High: "badge-submitted",
    Critical: "badge-rejected",
  };
  return <span className={`badge ${map[priority] || "badge-submitted"}`}>{tPriority(lang, priority)}</span>;
}
