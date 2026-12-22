import { MAX_THEME_NAME_LENGTH } from "@diagrams/shared";
import { type FormEvent, useState } from "react";
import { Button, Dialog, Field, inputClass } from "./ui";

/** Why a name cannot be used, or null. Whether it is taken is checked when saving. */
function problemWith(name: string): string | null {
  if (name === "") return "Name is required";
  if (name.length > MAX_THEME_NAME_LENGTH) {
    return `Name is too long (max ${MAX_THEME_NAME_LENGTH} characters)`;
  }
  return null;
}

/** Asks for the new theme's name. `onSave` rejects with what to show; the dialog stays open then. */
export function SaveThemeDialog({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const invalid = problemWith(trimmed);
    setProblem(invalid);
    if (invalid !== null) return;
    setSaving(true);
    try {
      await onSave(trimmed);
      onClose();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "could not save the theme");
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Save as theme"
      description="The diagram will use the new theme and have no changes of its own."
    >
      <form noValidate onSubmit={(e) => void submit(e)}>
        <Field label="Theme name">
          {(id) => (
            <input
              id={id}
              className={inputClass}
              value={name}
              aria-invalid={problem !== null}
              onChange={(e) => {
                setName(e.target.value);
                setProblem(null);
              }}
            />
          )}
        </Field>
        {problem !== null && (
          <p role="alert" className="mt-1.5 text-xs text-danger">
            {problem}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            Save theme
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
