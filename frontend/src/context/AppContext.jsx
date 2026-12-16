import { createContext, useContext, useEffect, useState } from "react";
import { api } from "../services/api";
import {
  DEMO_CATEGORIES,
  DEMO_COMPLAINTS,
  DEMO_DEPARTMENTS,
  DEMO_DISTRICTS,
  DEMO_USERS,
} from "../services/demoData";
import { supabase } from "../services/supabase";

const AppContext = createContext(null);

const DEFAULT_SLA_RULES = [
  { id: "sla-crit", priority: "Critical", target_hours: 12, is_sample: true, active: true },
  { id: "sla-high", priority: "High", target_hours: 24, is_sample: true, active: true },
  { id: "sla-med", priority: "Medium", target_hours: 72, is_sample: true, active: true },
  { id: "sla-low", priority: "Low", target_hours: 168, is_sample: true, active: true },
];

function runDemoAi(title, description, departments, categories, categoryId = null) {
  const txt = `${title} ${description}`.toLowerCase();
  const explicitCat = categoryId ? categories.find((c) => c.id === categoryId) : null;
  let cat = explicitCat?.name || "General Civic Issue";
  let deptId = explicitCat?.department_id || "dept-gen";
  if (!explicitCat) {
    if (/streetlight|street light|lamp|pole|power|wire|electric|విద్యుత్|లైట్/.test(txt)) {
      cat = "Streetlights & Power";
      deptId = "dept-light";
    } else if (/water|pipe|leak|tap|borewell|నీరు|పైపు/.test(txt)) {
      cat = "Water Supply";
      deptId = "dept-water";
    } else if (/drain|sewer|కాలువ/.test(txt)) {
      cat = "Drainage & Sewerage";
      deptId = "dept-drain";
    } else if (/garbage|waste|చెత్త/.test(txt)) {
      cat = "Sanitation & Waste";
      deptId = "dept-drain";
    } else if (/pothole|road|culvert|రోడ్డు|గుంత/.test(txt)) {
      cat = "Roads & Potholes";
      deptId = "dept-roads";
    }
  }
  let prio = "Medium";
  if (/accident|hospital|school|live wire|ప్రమాదం/.test(txt)) prio = "Critical";
  else if (/urgent|severe|overflow|broken|అత్యవసరం/.test(txt)) prio = "High";
  const matchedCat = explicitCat || categories.find((c) => c.name === cat);
  return {
    ai_category: matchedCat?.name || cat,
    ai_priority: prio,
    recommended_department_id: deptId,
    ai_explanation: `AI advisory (${cat}): Recommended ${prio} priority and ${departments.find((d) => d.id === deptId)?.name || deptId} for admin review.`,
    ai_status: "fallback",
  };
}

export function findSimilarComplaints(target, allComplaints) {
  if (!target?.district_id || !target?.title) return [];
  const tokens = new Set(
    target.title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4)
  );
  if (tokens.size === 0) return [];
  return allComplaints
    .filter((c) => {
      if (c.id === target.id || c.district_id !== target.district_id) return false;
      if (["Closed", "Rejected"].includes(c.status)) return false;
      const words = c.title.toLowerCase().split(/\s+/);
      const overlap = words.filter((w) => tokens.has(w)).length;
      return overlap >= 2;
    })
    .slice(0, 3);
}

export function AppProvider({ children }) {
  const [lang, setLang] = useState("en");
  const [mode, setMode] = useState(null); // "live" | "demo" | null
  const [token, setToken] = useState(null);
  const [profile, setProfile] = useState(null);
  const [districts, setDistricts] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [categories, setCategories] = useState([]);
  const [slaRules, setSlaRules] = useState(DEFAULT_SLA_RULES);
  const [complaints, setComplaints] = useState([]);
  const [users, setUsers] = useState(DEMO_USERS);
  const [notifications, setNotifications] = useState([]);
  const [summaryReport, setSummaryReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      const access = data?.session?.access_token;
      if (access) {
        loadLiveSession(access);
      }
    });
  }, []);

  async function loadLiveSession(accessToken, bootstrapData = null, expectedRole = null) {
    setLoading(true);
    setError("");
    try {
      let me;
      if (bootstrapData) {
        me = await api.bootstrapCitizenProfile(accessToken, {
          full_name: bootstrapData.fullName || "Citizen User",
          mobile_number: bootstrapData.mobileNumber || null,
          preferred_language: lang,
        });
      } else {
        me = await api.getMe(accessToken);
      }
      if (expectedRole && me.role !== expectedRole) {
        if (supabase) await supabase.auth.signOut();
        setToken(null);
        setProfile(null);
        setMode(null);
        const roleLabel = me.role.charAt(0).toUpperCase() + me.role.slice(1);
        throw new Error(
          lang === "te"
            ? `ఈ ఖాతా ${roleLabel} పోర్టల్‌కు చెందినది. దయచేసి వెనుకకు వెళ్లి సరైన పోర్టల్ ఎంచుకోండి.`
            : `This account belongs to ${roleLabel} Portal. Please go Back and sign in through ${roleLabel} Login.`
        );
      }
      setToken(accessToken);
      setProfile(me);
      setMode("live");
      await refreshLiveData(accessToken, me.role);
    } catch (err) {
      setError(err.message || "Failed to connect to backend API.");
    } finally {
      setLoading(false);
    }
  }

  async function refreshLiveData(accessToken = token, role = profile?.role) {
    if (!accessToken) return;
    const [dists, depts, cats, rules, cmps, notifs] = await Promise.all([
      api.getDistricts(accessToken),
      api.getDepartments(accessToken),
      api.getCategories(accessToken),
      api.getSlaRules(accessToken),
      api.listComplaints(accessToken),
      api.listNotifications(accessToken),
    ]);
    setDistricts(dists);
    setDepartments(depts);
    setCategories(cats);
    if (rules.length) setSlaRules(rules);
    setComplaints(cmps);
    setNotifications(notifs);
    if (role === "administrator") {
      const [userList, summary] = await Promise.all([
        api.listUsers(accessToken),
        api.getSummaryReport(accessToken),
      ]);
      setUsers(userList);
      setSummaryReport(summary);
    }
  }

  function enterDemoMode(role) {
    const demoUser = DEMO_USERS.find((u) => u.role === role) || DEMO_USERS[0];
    setMode("demo");
    setToken(null);
    setProfile(demoUser);
    setDistricts(DEMO_DISTRICTS);
    setDepartments(DEMO_DEPARTMENTS);
    setCategories(DEMO_CATEGORIES);
    setSlaRules(DEFAULT_SLA_RULES);
    setUsers(DEMO_USERS);
    if (complaints.length === 0) {
      setComplaints(DEMO_COMPLAINTS);
    }
    setNotifications([
      {
        id: "n-1",
        message: "Welcome to AP Smart Civic 360 Interactive Demo Mode.",
        read_status: false,
        created_at: new Date().toISOString(),
      },
    ]);
    setError("");
  }

  function switchDemoRole(role) {
    const demoUser = DEMO_USERS.find((u) => u.role === role);
    if (demoUser) setProfile(demoUser);
  }

  async function logout() {
    if (mode === "live" && supabase) {
      await supabase.auth.signOut();
    }
    setMode(null);
    setToken(null);
    setProfile(null);
    setDistricts([]);
    setDepartments([]);
    setCategories([]);
    setComplaints([]);
    setSummaryReport(null);
    setError("");
  }

  async function updateMyProfile(payload) {
    if (mode === "live") {
      const updated = await api.updateMe(token, payload);
      setProfile(updated);
      if (updated.preferred_language) setLang(updated.preferred_language);
      return updated;
    }
    const updated = { ...profile, ...payload };
    setProfile(updated);
    setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    if (updated.preferred_language) setLang(updated.preferred_language);
    return updated;
  }

  async function submitComplaint(payload, beforeFiles = []) {
    if (mode === "live") {
      const created = await api.createComplaint(token, payload);
      for (const file of beforeFiles) {
        await api.uploadAttachment(token, created.id, "before", file);
      }
      await refreshLiveData();
      return created;
    }

    const ai = runDemoAi(payload.title, payload.description, departments, categories, payload.category_id);
    const num = String(complaints.length + 1).padStart(6, "0");
    const attachments = await Promise.all(
      beforeFiles.map(
        (file, idx) =>
          new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve({
                id: `att-${Date.now()}-${idx}`,
                kind: "before",
                previewUrl: reader.result,
                created_at: new Date().toISOString(),
              });
            reader.readAsDataURL(file);
          })
      )
    );
    const created = {
      id: `cmp-${Date.now()}`,
      public_id: `APSC360-2026-${num}`,
      citizen_id: profile.id,
      ...payload,
      status: "Submitted",
      ...ai,
      approved_priority: null,
      assigned_department_id: null,
      assigned_officer_id: null,
      assigned_at: null,
      target_date: null,
      submitted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      resolution_submitted_at: null,
      resolution_remarks: null,
      citizen_feedback_status: "pending",
      admin_audit_status: "pending",
      reopen_count: 0,
      rejection_reason: null,
      is_sample: false,
      closed_at: null,
      demoAttachments: attachments,
      demoHistory: [
        {
          id: `h-${Date.now()}`,
          from_status: null,
          to_status: "Submitted",
          action: "complaint_submitted",
          details: null,
          created_at: new Date().toISOString(),
        },
      ],
    };
    setComplaints((prev) => [created, ...prev]);
    setNotifications((prev) => [
      { id: `n-${Date.now()}`, message: `Submitted ${created.public_id}`, read_status: false, created_at: new Date().toISOString() },
      ...prev,
    ]);
    return created;
  }

  function _updateDemoComplaint(id, updater) {
    setComplaints((prev) => prev.map((c) => (c.id === id ? updater(c) : c)));
  }

  async function reanalyzeComplaint(id) {
    if (mode === "live") {
      await api.reanalyzeAi(token, id);
      return refreshLiveData();
    }
    _updateDemoComplaint(id, (c) => ({
      ...c,
      ...runDemoAi(c.title, c.description, departments, categories, c.category_id),
      updated_at: new Date().toISOString(),
    }));
  }

  async function reviewComplaint(id, payload) {
    if (mode === "live") {
      await api.reviewComplaint(token, id, payload);
      return refreshLiveData();
    }
    _updateDemoComplaint(id, (c) => {
      const nextStatus = payload.reject ? "Rejected" : "Under Review";
      return {
        ...c,
        status: nextStatus,
        rejection_reason: payload.reject ? payload.remarks : c.rejection_reason,
        updated_at: new Date().toISOString(),
        demoHistory: [
          ...(c.demoHistory || []),
          { id: `h-${Date.now()}`, from_status: c.status, to_status: nextStatus, action: payload.reject ? "complaint_rejected" : "complaint_under_review", details: payload.remarks, created_at: new Date().toISOString() },
        ],
      };
    });
  }

  async function assignComplaint(id, payload) {
    if (mode === "live") {
      await api.assignComplaint(token, id, payload);
      return refreshLiveData();
    }
    const rule = slaRules.find((r) => r.priority === payload.approved_priority);
    const autoTarget = rule ? new Date(Date.now() + rule.target_hours * 3600000).toISOString() : null;
    _updateDemoComplaint(id, (c) => ({
      ...c,
      status: "Assigned",
      assigned_department_id: payload.department_id,
      assigned_officer_id: payload.officer_id,
      approved_priority: payload.approved_priority,
      target_date: payload.target_date || autoTarget,
      assigned_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      demoHistory: [
        ...(c.demoHistory || []),
        { id: `h-${Date.now()}`, from_status: c.status, to_status: "Assigned", action: "complaint_assigned", details: payload.remarks, created_at: new Date().toISOString() },
      ],
    }));
  }

  async function updateOfficerStatus(id, payload, progressFile = null) {
    if (mode === "live") {
      if (progressFile) await api.uploadAttachment(token, id, "progress", progressFile);
      await api.updateOfficerStatus(token, id, payload);
      return refreshLiveData();
    }
    let att = null;
    if (progressFile) {
      att = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ id: `att-${Date.now()}`, kind: "progress", previewUrl: reader.result, created_at: new Date().toISOString() });
        reader.readAsDataURL(progressFile);
      });
    }
    _updateDemoComplaint(id, (c) => ({
      ...c,
      status: payload.status,
      updated_at: new Date().toISOString(),
      demoAttachments: att ? [...(c.demoAttachments || []), att] : c.demoAttachments,
      demoHistory: [
        ...(c.demoHistory || []),
        { id: `h-${Date.now()}`, from_status: c.status, to_status: payload.status, action: payload.status === "In Progress" ? "work_in_progress" : "forwarding_requested", details: payload.remarks, created_at: new Date().toISOString() },
      ],
    }));
  }

  async function submitResolution(id, remarks, afterFile = null) {
    if (mode === "live") {
      if (afterFile) await api.uploadAttachment(token, id, "after", afterFile);
      await api.submitResolution(token, id, { remarks });
      return refreshLiveData();
    }
    let att = null;
    if (afterFile) {
      att = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ id: `att-${Date.now()}`, kind: "after", previewUrl: reader.result, created_at: new Date().toISOString() });
        reader.readAsDataURL(afterFile);
      });
    }
    _updateDemoComplaint(id, (c) => ({
      ...c,
      status: "Resolution Submitted",
      resolution_submitted_at: new Date().toISOString(),
      resolution_remarks: remarks,
      citizen_feedback_status: "pending",
      admin_audit_status: "pending",
      updated_at: new Date().toISOString(),
      demoAttachments: att ? [...(c.demoAttachments || []), att] : c.demoAttachments,
      demoHistory: [
        ...(c.demoHistory || []),
        { id: `h-${Date.now()}`, from_status: c.status, to_status: "Resolution Submitted", action: "resolution_submitted", details: remarks, created_at: new Date().toISOString() },
      ],
    }));
  }

  async function submitFeedback(id, payload) {
    if (mode === "live") {
      await api.submitFeedback(token, id, payload);
      return refreshLiveData();
    }
    _updateDemoComplaint(id, (c) => {
      const fbStatus = payload.satisfactory ? "satisfied" : "unsatisfied";
      let nextStatus = c.status;
      let reopenCount = c.reopen_count;
      let closedAt = c.closed_at;
      if (!payload.satisfactory) {
        nextStatus = "Reopened";
        reopenCount += 1;
      } else if (c.admin_audit_status === "approved") {
        nextStatus = "Closed";
        closedAt = new Date().toISOString();
      }
      return {
        ...c,
        citizen_feedback_status: fbStatus,
        status: nextStatus,
        reopen_count: reopenCount,
        closed_at: closedAt,
        updated_at: new Date().toISOString(),
        demoHistory: [
          ...(c.demoHistory || []),
          { id: `h-${Date.now()}`, from_status: c.status, to_status: nextStatus, action: "citizen_feedback", details: payload.remarks, created_at: new Date().toISOString() },
        ],
      };
    });
  }

  async function auditResolution(id, payload) {
    if (mode === "live") {
      await api.auditResolution(token, id, payload);
      return refreshLiveData();
    }
    _updateDemoComplaint(id, (c) => {
      const approved = payload.outcome === "approved";
      let nextStatus = c.status;
      let reopenCount = c.reopen_count;
      let closedAt = c.closed_at;
      if (!approved) {
        nextStatus = "Reopened";
        reopenCount += 1;
      } else if (c.citizen_feedback_status === "satisfied") {
        nextStatus = "Closed";
        closedAt = new Date().toISOString();
      }
      return {
        ...c,
        admin_audit_status: payload.outcome,
        status: nextStatus,
        reopen_count: reopenCount,
        closed_at: closedAt,
        updated_at: new Date().toISOString(),
        demoHistory: [
          ...(c.demoHistory || []),
          { id: `h-${Date.now()}`, from_status: c.status, to_status: nextStatus, action: "administrator_audit", details: payload.remarks, created_at: new Date().toISOString() },
        ],
      };
    });
  }

  async function createDepartment(payload) {
    if (mode === "live") {
      await api.createDepartment(token, payload);
      return refreshLiveData();
    }
    setDepartments((prev) => [...prev, { id: `dept-${Date.now()}`, ...payload, active: true }]);
  }

  async function createOfficer(payload) {
    if (mode === "live") {
      await api.createOfficer(token, payload);
      return refreshLiveData();
    }
    setUsers((prev) => [
      {
        id: `user-staff-${Date.now()}`,
        role: payload.role || "officer",
        active: true,
        preferred_language: "en",
        ...payload,
      },
      ...prev,
    ]);
  }

  async function toggleUserActive(userId, active) {
    if (mode === "live") {
      await api.updateUser(token, userId, { active });
      return refreshLiveData();
    }
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, active } : u)));
  }

  async function markAllRead() {
    if (mode === "live") await api.markAllNotificationsRead(token);
    setNotifications((prev) => prev.map((n) => ({ ...n, read_status: true })));
  }

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        mode,
        token,
        profile,
        districts,
        departments,
        categories,
        slaRules,
        complaints,
        users,
        notifications,
        summaryReport,
        loading,
        error,
        setError,
        loadLiveSession,
        refreshLiveData,
        enterDemoMode,
        switchDemoRole,
        logout,
        updateMyProfile,
        submitComplaint,
        reanalyzeComplaint,
        reviewComplaint,
        assignComplaint,
        updateOfficerStatus,
        submitResolution,
        submitFeedback,
        auditResolution,
        createDepartment,
        createOfficer,
        toggleUserActive,
        markAllRead,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export const useApp = () => useContext(AppContext);
