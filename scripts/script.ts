"use strict";
import { supabase, supabaseConfigError } from "./supabase";
import type { User } from "@supabase/supabase-js";

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  time?: string;
  type: "assignment" | "exam" | "project" | "reading" | "other";
  course?: string;
  weight?: string;
  description?: string;
}

function showEventError(message = "") {
  eventError.textContent = message;
  eventError.classList.toggle("visible", Boolean(message));
}

interface CourseFlowAPI {
  addEvents(newEvents: CalendarEvent[]): Promise<void>;
  getEvents(): CalendarEvent[];
  onChange(listener: (events: CalendarEvent[]) => void): void;
  setFilter(predicate: ((event: CalendarEvent) => boolean) | null): void;
  openEvent(id: string): void;
}

declare global {
  interface Window {
    CourseFlow: CourseFlowAPI;
  }
}

const $ = (selector) => document.querySelector(selector);
const calendarGrid = $("#calendar-grid");
const agendaView = $("#agenda-view");
const calendarView = $("#calendar-view");
const monthTitle = $("#month-title");
const dialog = $("#event-dialog");
const form = $("#event-form");
const eventError = $("#event-error");
const authDialog = $("#auth-dialog") as HTMLDialogElement;
const authForm = $("#auth-form");
const authStatus = $("#auth-status");
const authNameField = $("#auth-name-field");
const authNameInput = $("#auth-name") as HTMLInputElement;
const authEmailInput = $("#auth-email") as HTMLInputElement;
const authPasswordInput = $("#auth-password") as HTMLInputElement;
const authSubmit = $("#auth-submit") as HTMLButtonElement;
const profileButton = $("#profile-button") as HTMLButtonElement;
const accountLabel = $("#account-label");
const appError = $("#app-error");
let currentDate = new Date();
currentDate.setDate(1);
// Set by other features (e.g. the dashboard's course filter) through window.CourseFlow.
let eventFilter: (event: CalendarEvent) => boolean = () => true;
const changeListeners: Array<(events: CalendarEvent[]) => void> = [];
let currentUser: User | null = null;
let authMode: "signin" | "signup" = "signin";
let sessionLoad = 0;

function toISO(date) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}
function fromISO(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}
function escapeHTML(value) {
  return String(value || "").replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[character]));
}
function labelFor(type) { return type.charAt(0).toUpperCase() + type.slice(1); }

let events: CalendarEvent[] = [];

function showAppError(message = "") {
  appError.textContent = message;
  appError.classList.toggle("visible", Boolean(message));
}

function setAuthStatus(message = "", isError = false) {
  authStatus.textContent = message;
  authStatus.classList.toggle("error", isError);
}

function setAuthMode(mode: "signin" | "signup") {
  authMode = mode;
  const isSignup = mode === "signup";
  authNameField.classList.toggle("hidden", !isSignup);
  authNameInput.required = isSignup;
  authSubmit.textContent = isSignup ? "Create account" : "Sign in";
  authPasswordInput.autocomplete = isSignup ? "new-password" : "current-password";
  $("#auth-title").textContent = isSignup ? "Create your account" : "Welcome back";
  $("#auth-signin").classList.toggle("active", !isSignup);
  $("#auth-signup").classList.toggle("active", isSignup);
  $("#auth-signin").setAttribute("aria-selected", String(!isSignup));
  $("#auth-signup").setAttribute("aria-selected", String(isSignup));
  setAuthStatus("");
}

function openAuthDialog() {
  if (!authDialog.open) authDialog.showModal();
}

authDialog.addEventListener("cancel", (event) => {
  if (!currentUser) event.preventDefault();
});

function closeAuthDialog() {
  if (authDialog.open) authDialog.close();
}

function mapDatabaseEvent(row: Record<string, unknown>): CalendarEvent {
  return {
    id: String(row.id),
    title: String(row.title),
    date: String(row.date),
    time: typeof row.time === "string" ? row.time.slice(0, 5) : "",
    type: row.type as CalendarEvent["type"],
    course: typeof row.course === "string" ? row.course : "",
    weight: typeof row.weight === "string" ? row.weight : "",
    description: typeof row.description === "string" ? row.description : ""
  };
}

async function loadAccountEvents(user: User) {
  if (!supabase) return;
  const request = ++sessionLoad;
  currentUser = user;
  events = [];
  render();
  profileButton.textContent = (user.email || "A").slice(0, 1).toUpperCase();
  profileButton.title = `Signed in as ${user.email || "your account"} — click to sign out`;
  profileButton.setAttribute("aria-label", profileButton.title);
  accountLabel.textContent = user.email || "";
  closeAuthDialog();
  showEventError("");

  let eventsResult;
  let profileResult;
  try {
    [eventsResult, profileResult] = await Promise.all([
      supabase
        .from("events")
        .select("id, title, date, time, type, course, weight, description")
        .order("date", { ascending: true }),
      supabase
        .from("profiles")
        .select("display_name")
        .eq("id", user.id)
        .maybeSingle()
    ]);
  } catch (error) {
    if (request === sessionLoad) {
      showAppError(`Could not load your account data: ${error instanceof Error ? error.message : "Network request failed."}`);
    }
    return;
  }

  if (request !== sessionLoad) return;
  if (eventsResult.error || profileResult.error) {
    const error = eventsResult.error || profileResult.error;
    showAppError(`Could not load your account data: ${error.message}`);
    return;
  }
  const displayName = profileResult.data?.display_name || user.email || "Account";
  profileButton.textContent = displayName.slice(0, 1).toUpperCase();
  profileButton.title = `Signed in as ${displayName} — click to sign out`;
  profileButton.setAttribute("aria-label", profileButton.title);
  accountLabel.textContent = displayName;
  events = (eventsResult.data || []).map((row) => mapDatabaseEvent(row));
  render();
}

function handleSignedOut() {
  sessionLoad += 1;
  currentUser = null;
  events = [];
  render();
  profileButton.textContent = "?";
  profileButton.title = "Sign in";
  profileButton.setAttribute("aria-label", "Sign in");
  accountLabel.textContent = "";
  showAppError("");
  setAuthMode("signin");
  openAuthDialog();
}

async function initializeAuth() {
  if (!supabase) {
    authSubmit.disabled = true;
    setAuthStatus(supabaseConfigError, true);
    openAuthDialog();
    return;
  }

  openAuthDialog();
  authSubmit.disabled = true;
  setAuthStatus("Checking your sign-in session...");
  supabase.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => {
      if (session?.user) void loadAccountEvents(session.user);
      else handleSignedOut();
    }, 0);
  });

  let sessionResult;
  try {
    sessionResult = await supabase.auth.getSession();
  } catch (error) {
    authSubmit.disabled = false;
    setAuthStatus(`Could not check your sign-in session: ${error instanceof Error ? error.message : "Network request failed."}`, true);
    openAuthDialog();
    return;
  }
  authSubmit.disabled = false;
  if (sessionResult.error) {
    setAuthStatus(`Could not check your sign-in session: ${sessionResult.error.message}`, true);
    openAuthDialog();
    return;
  }

  if (sessionResult.data.session?.user) await loadAccountEvents(sessionResult.data.session.user);
  else handleSignedOut();
}

function visibleEvents() { return events.filter((event) => eventFilter(event)); }
function render() {
  renderCalendar(); renderAgenda(); renderUpcoming();
  changeListeners.forEach((listener) => listener(events.slice()));
}
function renderCalendar() {
  const year = currentDate.getFullYear(), month = currentDate.getMonth();
  monthTitle.textContent = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(currentDate);
  const first = new Date(year, month, 1), start = new Date(year, month, 1 - first.getDay());
  const today = toISO(new Date());
  calendarGrid.innerHTML = "";
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start); date.setDate(start.getDate() + index);
    const iso = toISO(date), dayEvents = visibleEvents().filter((event) => event.date === iso).sort((a, b) => (a.time || "99:99").localeCompare(b.time || "99:99"));
    const cell = document.createElement("div");
    cell.className = `day ${date.getMonth() !== month ? "other-month" : ""} ${iso === today ? "today" : ""}`;
    cell.innerHTML = `<span class="day-number">${date.getDate()}</span>`;
    dayEvents.slice(0, 3).forEach((event) => {
      const button = document.createElement("button"); button.className = `event-chip ${event.type}`; button.textContent = event.title; button.title = event.title;
      button.addEventListener("click", () => openEditor(event)); cell.appendChild(button);
    });
    if (dayEvents.length > 3) { const more = document.createElement("button"); more.className = "event-chip"; more.textContent = `+${dayEvents.length - 3} more`; more.addEventListener("click", () => openEditor(null, iso)); cell.appendChild(more); }
    cell.addEventListener("dblclick", () => openEditor(null, iso)); calendarGrid.appendChild(cell);
  }
}
function renderAgenda() {
  const monthKey = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}`;
  const monthly = visibleEvents().filter((event) => event.date.startsWith(monthKey)).sort((a, b) => `${a.date}${a.time || ""}`.localeCompare(`${b.date}${b.time || ""}`));
  if (!monthly.length) { agendaView.innerHTML = '<p class="hero-copy">No deadlines this month. Take a breath, then add your next milestone.</p>'; return; }
  const groups = monthly.reduce((all, event) => { (all[event.date] ||= []).push(event); return all; }, {});
  agendaView.innerHTML = Object.entries(groups).map(([date, items]) => `<div class="agenda-group"><div class="agenda-date">${new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" }).format(fromISO(date))}</div><div>${items.map((event) => `<div class="agenda-item ${event.type}" data-id="${event.id}"><strong>${escapeHTML(event.title)}</strong><span>${escapeHTML(event.time || "All day")} · ${escapeHTML(event.course || labelFor(event.type))}</span></div>`).join("")}</div></div>`).join("");
  agendaView.querySelectorAll("[data-id]").forEach((item) => item.addEventListener("click", () => openEditor(events.find((event) => event.id === item.dataset.id))));
}
function renderUpcoming() {
  const today = toISO(new Date());
  const next = visibleEvents().filter((event) => event.date >= today).sort((a, b) => `${a.date}${a.time || ""}`.localeCompare(`${b.date}${b.time || ""}`)).slice(0, 4);
  $("#upcoming-list").innerHTML = next.length ? next.map((event) => { const date = fromISO(event.date); return `<article class="upcoming-item" data-id="${event.id}"><div class="upcoming-date">${new Intl.DateTimeFormat("en-US", { month: "short" }).format(date)}<strong>${date.getDate()}</strong></div><div><h3>${escapeHTML(event.title)}</h3><p>${escapeHTML(event.course || "Personal schedule")} · ${escapeHTML(event.time || "All day")}</p><span class="type-tag">${labelFor(event.type)}</span></div></article>`; }).join("") : '<p class="hero-copy">Nothing is scheduled yet.</p>';
  $("#upcoming-list").querySelectorAll("[data-id]").forEach((item) => item.addEventListener("click", () => openEditor(events.find((event) => event.id === item.dataset.id))));
}
function openEditor(event, selectedDate) {
  form.reset(); $("#event-id").value = event?.id || ""; $("#event-title").value = event?.title || ""; $("#event-date").value = event?.date || selectedDate || toISO(new Date());
  $("#event-time").value = event?.time || ""; $("#event-type").value = event?.type || "assignment"; $("#event-course").value = event?.course || ""; $("#event-weight").value = event?.weight || ""; $("#event-description").value = event?.description || "";
  showEventError("");
  $("#dialog-kicker").textContent = event ? "EDIT DEADLINE" : "NEW DEADLINE"; $("#dialog-title").textContent = event ? "Refine your plan" : "Add to your calendar"; $("#delete-event").classList.toggle("hidden", !event); dialog.showModal(); $("#event-title").focus();
}
function closeEditor() { if (dialog.open) dialog.close(); }

$("#add-event").addEventListener("click", () => openEditor());
$("#prev-month").addEventListener("click", () => { currentDate.setMonth(currentDate.getMonth() - 1); render(); });
$("#next-month").addEventListener("click", () => { currentDate.setMonth(currentDate.getMonth() + 1); render(); });
$("#today").addEventListener("click", () => { currentDate = new Date(); currentDate.setDate(1); render(); });
$("#cancel-event").addEventListener("click", closeEditor);
$("#delete-event").addEventListener("click", async () => {
  const id = $("#event-id").value;
  const user = currentUser;
  if (!supabase || !user) { showEventError("Sign in before deleting a deadline."); return; }
  try {
    const { error } = await supabase.from("events").delete().eq("id", id);
    if (error) { showEventError(`Could not delete the deadline: ${error.message}`); return; }
  } catch (error) {
    showEventError(`Could not delete the deadline: ${error instanceof Error ? error.message : "Network request failed."}`);
    return;
  }
  if (currentUser?.id !== user.id) return;
  events = events.filter((event) => event.id !== id);
  closeEditor();
  showEventError("");
  render();
});
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const user = currentUser;
  if (!supabase || !user) { showEventError("Sign in before saving a deadline."); return; }
  const id = $("#event-id").value;
  const values = {
    title: $("#event-title").value.trim(),
    date: $("#event-date").value,
    time: $("#event-time").value || null,
    type: $("#event-type").value,
    course: $("#event-course").value.trim(),
    weight: $("#event-weight").value.trim(),
    description: $("#event-description").value.trim()
  };
  let result;
  try {
    result = id
      ? await supabase.from("events").update(values).eq("id", id)
          .select("id, title, date, time, type, course, weight, description").single()
      : await supabase.from("events").insert({ ...values, user_id: user.id })
          .select("id, title, date, time, type, course, weight, description").single();
  } catch (error) {
    showEventError(`Could not save the deadline: ${error instanceof Error ? error.message : "Network request failed."}`);
    return;
  }
  const { data, error } = result;
  if (error) { showEventError(`Could not save the deadline: ${error.message}`); return; }
  if (currentUser?.id !== user.id) return;
  const saved = mapDatabaseEvent(data);
  if (id) events = events.map((item) => item.id === id ? saved : item);
  else events.push(saved);
  currentDate = fromISO(saved.date);
  currentDate.setDate(1);
  closeEditor();
  showAppError("");
  render();
});
document.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => { document.querySelectorAll("[data-view]").forEach((tab) => { const selected = tab === button; tab.classList.toggle("active", selected); tab.setAttribute("aria-selected", String(selected)); }); const agenda = button.dataset.view === "agenda"; agendaView.classList.toggle("hidden", !agenda); calendarView.classList.toggle("hidden", agenda); }));

$("#auth-signin").addEventListener("click", () => setAuthMode("signin"));
$("#auth-signup").addEventListener("click", () => setAuthMode("signup"));
authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabase) { setAuthStatus(supabaseConfigError, true); return; }
  authSubmit.disabled = true;
  setAuthStatus("");
  try {
    const email = authEmailInput.value.trim();
    const password = authPasswordInput.value;
    const result = authMode === "signup"
      ? await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: authNameInput.value.trim() } }
        })
      : await supabase.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    if (authMode === "signup" && !result.data.session) {
      setAuthStatus("Check your email to confirm your account, then sign in.");
    }
  } catch (error) {
    setAuthStatus(error instanceof Error ? error.message : "Authentication failed. Please try again.", true);
  } finally {
    authSubmit.disabled = false;
  }
});
profileButton.addEventListener("click", async () => {
  if (!supabase) { openAuthDialog(); return; }
  if (!currentUser) { openAuthDialog(); return; }
  try {
    const { error } = await supabase.auth.signOut();
    if (error) showAppError(`Could not sign out: ${error.message}`);
  } catch (error) {
    showAppError(`Could not sign out: ${error instanceof Error ? error.message : "Network request failed."}`);
  }
});

render();
void initializeAuth();

window.CourseFlow = {
  async addEvents(newEvents) {
    if (!supabase || !currentUser) throw new Error("Sign in before importing syllabus deadlines.");
    const user = currentUser;
    const rows = newEvents.map((event) => ({
      user_id: user.id,
      title: event.title,
      date: event.date,
      time: event.time || null,
      type: event.type,
      course: event.course || "",
      weight: event.weight || "",
      description: event.description || ""
    }));
    const { data, error } = await supabase
      .from("events")
      .insert(rows)
      .select("id, title, date, time, type, course, weight, description");
    if (error) throw new Error(`Could not save imported deadlines: ${error.message}`);
    if (!data || data.length !== rows.length) {
      throw new Error("The database did not confirm every imported deadline. Review your saved events before trying again.");
    }
    if (currentUser?.id !== user.id) {
      throw new Error("Your account changed while the import was saving. Sign in again to verify these deadlines.");
    }
    events.push(...data.map((row) => mapDatabaseEvent(row)));
    const first = newEvents.map((e) => e.date).sort()[0];
    if (first) { currentDate = fromISO(first); currentDate.setDate(1); }
    showAppError("");
    render();
  },
  getEvents() { return events.slice(); },
  onChange(listener) { changeListeners.push(listener); listener(events.slice()); },
  setFilter(predicate) { eventFilter = predicate || (() => true); render(); },
  openEvent(id) { const event = events.find((item) => item.id === id); if (event) openEditor(event); }
};
