export function StatusBadge({ status }) {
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
  return <span className={`badge ${map[status] || "badge-submitted"}`}>{status}</span>;
}

export function PriorityBadge({ priority }) {
  if (!priority) return <span className="badge badge-submitted">Pending</span>;
  const map = {
    Low: "badge-closed",
    Medium: "badge-assigned",
    High: "badge-submitted",
    Critical: "badge-rejected",
  };
  return <span className={`badge ${map[priority] || "badge-submitted"}`}>{priority}</span>;
}
