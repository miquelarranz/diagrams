import { randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { InvalidNameError } from "./library";

/** Name of the folder inside a data folder that holds the index, history and themes. */
export const META_DIR = ".diagrams";

const SAFE_USER = /^[A-Za-z0-9_-]{1,100}$/;

/**
 * Checks a folder or diagram name. Names become file names, so separators, NUL, control
 * characters, `.`/`..` and a leading dot (hidden files, `.diagrams`) are refused: nothing a
 * client sends can name a path outside its folder.
 */
export function assertSafeName(name: string): string {
  const n = name.trim();
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what we refuse
  const bad = n === "" || /[/\\\u0000-\u001f]/.test(n) || n.startsWith(".") || n.length > 200;
  if (bad) throw new InvalidNameError(`"${name}" is not a valid name`);
  return n;
}

/** Resolves `rel` under `base` and refuses anything that lands outside it. */
export function insideOf(base: string, rel: string): string {
  const full = path.resolve(base, rel);
  if (full !== base && !full.startsWith(base + path.sep)) {
    throw new InvalidNameError("path escapes the data folder");
  }
  return full;
}

/**
 * Where a user's data lives. The owner (the local user) owns the data folder itself, so its
 * folders and `.puml` / `.mmd` files show up as they are. Any other user id gets a private area under
 * `.diagrams/users/<id>`; ids that are not plain tokens are refused.
 */
export function vaultFor(root: string, ownerId: string, userId: string): string {
  if (userId === ownerId) return root;
  if (!SAFE_USER.test(userId)) throw new InvalidNameError("invalid user id");
  return insideOf(root, path.join(META_DIR, "users", userId, "files"));
}

/** Runs tasks one at a time. The stores read-modify-write files, so they never overlap. */
export function createMutex() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const run = tail.then(task, task);
    tail = run.catch(() => {});
    return run;
  };
}

/** Writes through a temp file and a rename so a crash never leaves half a file. */
export async function writeAtomic(file: string, data: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, file);
}
