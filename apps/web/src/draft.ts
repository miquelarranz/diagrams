/** Unsaved text, kept in localStorage so a refresh or crash does not lose it. */
const key = (id: string) => `diagrams:draft:${id}`;

export function readDraft(id: string): string | null {
  try {
    return localStorage.getItem(key(id));
  } catch {
    return null;
  }
}

export function writeDraft(id: string, source: string): void {
  try {
    localStorage.setItem(key(id), source);
  } catch {
    // storage full or blocked: autosave to the server still works
  }
}

export function clearDraft(id: string): void {
  try {
    localStorage.removeItem(key(id));
  } catch {
    // ignore
  }
}
