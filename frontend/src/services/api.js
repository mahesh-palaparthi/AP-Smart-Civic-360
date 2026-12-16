const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

async function request(path, { method = "GET", token, body, isForm = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body && !isForm) headers["Content-Type"] = "application/json";

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (typeof err.detail === "string") {
        detail = err.detail;
      } else if (Array.isArray(err.detail)) {
        detail = err.detail
          .map((item) => {
            const field = Array.isArray(item.loc) ? item.loc.filter((p) => p !== "body").join(".") : "";
            return field ? `${field}: ${item.msg}` : item.msg || JSON.stringify(item);
          })
          .join("; ");
      } else if (err.detail) {
        detail = JSON.stringify(err.detail);
      }
    } catch {
      // keep fallback detail
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  baseUrl: API_BASE,
  loginWithIdentifier: (identifier, password) =>
    request("/auth/login", { method: "POST", body: { identifier, password } }),
  getMe: (token) => request("/auth/me", { token }),
  bootstrapCitizenProfile: (token, body) =>
    request("/auth/profile", { method: "POST", token, body }),
  updateMe: (token, body) => request("/auth/me", { method: "PATCH", token, body }),

  getDistricts: (token) => request("/districts", { token }),
  getDepartments: (token) => request("/departments", { token }),
  createDepartment: (token, body) => request("/departments", { method: "POST", token, body }),
  getCategories: (token) => request("/categories", { token }),
  getSlaRules: (token) => request("/sla-rules", { token }),

  listComplaints: (token, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request(`/complaints${suffix}`, { token });
  },
  createComplaint: (token, body) => request("/complaints", { method: "POST", token, body }),
  getHistory: (token, id) => request(`/complaints/${id}/history`, { token }),
  reviewComplaint: (token, id, body) =>
    request(`/complaints/${id}/review`, { method: "POST", token, body }),
  assignComplaint: (token, id, body) =>
    request(`/complaints/${id}/assign`, { method: "POST", token, body }),
  updateOfficerStatus: (token, id, body) =>
    request(`/complaints/${id}/status`, { method: "POST", token, body }),
  submitResolution: (token, id, body) =>
    request(`/complaints/${id}/resolution`, { method: "POST", token, body }),
  submitFeedback: (token, id, body) =>
    request(`/complaints/${id}/feedback`, { method: "POST", token, body }),
  auditResolution: (token, id, body) =>
    request(`/complaints/${id}/audit`, { method: "POST", token, body }),
  reanalyzeAi: (token, complaintId) =>
    request("/ai/analyze", { method: "POST", token, body: { complaint_id: complaintId } }),

  listAttachments: (token, complaintId) =>
    request(`/complaints/${complaintId}/attachments`, { token }),
  uploadAttachment: (token, complaintId, kind, file) => {
    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file);
    return request(`/complaints/${complaintId}/attachments`, {
      method: "POST",
      token,
      body: form,
      isForm: true,
    });
  },
  async fetchAttachmentBlobUrl(token, downloadUrl) {
    const res = await fetch(`${API_BASE}${downloadUrl}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  listNotifications: (token) => request("/notifications", { token }),
  markAllNotificationsRead: (token) =>
    request("/notifications/read-all", { method: "POST", token }),

  listUsers: (token) => request("/admin/users", { token }),
  createOfficer: (token, body) =>
    request("/admin/officers", { method: "POST", token, body }),
  updateUser: (token, userId, body) =>
    request(`/admin/users/${userId}`, { method: "PATCH", token, body }),
  getSummaryReport: (token) => request("/reports/summary", { token }),
  getDistrictReport: (token) => request("/reports/districts", { token }),
};
