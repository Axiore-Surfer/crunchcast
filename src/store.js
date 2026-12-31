// Holds the school, saves every change in this browser, and remembers how to undo.

import { DEFAULT_SETTINGS } from "./load.js";

export const KEY = "crunchcast-school-v1";
const UNDO_LIMIT = 50;

export function createStore(onChange) {
  let school = null;
  const past = [];

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(school));
    } catch {
      // Private windows can block storage. The app still works, it just won't remember.
    }
    onChange();
  }

  return {
    get school() { return school; },
    get canUndo() { return past.length > 0; },

    // Reads what was saved last time. Returns false if there is nothing usable.
    restore() {
      try {
        const saved = JSON.parse(localStorage.getItem(KEY));
        if (!saved?.courses || !Array.isArray(saved.work) || !saved.settings?.points) return false;
        school = { ...saved, closedDays: saved.closedDays ?? [], settings: { ...DEFAULT_SETTINGS, ...saved.settings } };
        past.length = 0; // undoing would throw away what the other tab did
        return true;
      } catch {
        return false;
      }
    },

    // Every change makes a new school object, so the old one is safe to keep for undo.
    change(nextSchool) {
      if (school) past.push(school);
      if (past.length > UNDO_LIMIT) past.shift();
      school = nextSchool;
      save();
    },

    undo() {
      if (past.length === 0) return;
      school = past.pop();
      save();
    },
  };
}
