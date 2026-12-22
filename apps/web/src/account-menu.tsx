import type { ImportResult } from "@diagrams/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import * as api from "./api";
import {
  Avatar,
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuLink,
  MenuSeparator,
  MenuSwitchItem,
  useToast,
} from "./ui";

export function importMessage(r: ImportResult): string {
  const n = r.diagramsCreated;
  return (
    `Imported ${n} diagram${n === 1 ? "" : "s"}` +
    (r.diagramsSkipped > 0 ? `, ${r.diagramsSkipped} already there` : "") +
    (r.filesIgnored > 0 ? `, ${r.filesIgnored} ignored` : "")
  );
}

/**
 * The avatar button and its menu: dark mode, settings, import, export and sign out.
 * In local mode there are no accounts, so the username, settings and sign out are left out.
 */
export function AccountMenu({
  username,
  local,
  dark,
  onToggleDark,
  onSettings,
  onSignOut,
  row = false,
}: {
  username: string;
  local: boolean;
  dark: boolean;
  onToggleDark: () => void;
  onSettings: () => void;
  onSignOut: () => void;
  /** A full-width row with the username, for the foot of the mobile drawer. */
  row?: boolean;
}) {
  const qc = useQueryClient();
  const notify = useToast();
  const input = useRef<HTMLInputElement>(null);
  const importing = useMutation({
    mutationFn: api.importZip,
    onSuccess: (r) => notify(importMessage(r)),
    onError: (e: Error) => notify(e.message, "error"),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["folders"] }),
        qc.invalidateQueries({ queryKey: ["diagrams"] }),
      ]),
  });

  return (
    <>
      <Menu
        trigger={
          row ? (
            <button
              type="button"
              aria-label="Account menu"
              className="flex h-[60px] w-full items-center gap-2.5 px-3.5 text-sm font-semibold text-ink hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            >
              {!local && <Avatar name={username} className="size-[34px]" />}
              <span className="truncate">{local ? "Settings" : username}</span>
              <Icon name="gear" size={16} className="ml-auto shrink-0 text-muted" />
            </button>
          ) : local ? (
            <IconButton label="Account menu" className="size-[30px]">
              <Icon name="gear" size={16} />
            </IconButton>
          ) : (
            <button
              type="button"
              aria-label="Account menu"
              className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <Avatar name={username} className="size-[30px]" />
            </button>
          )
        }
      >
        {!local && (
          <>
            <div className="px-2.5 py-1.5 text-[13px] font-semibold text-ink">{username}</div>
            <MenuSeparator />
          </>
        )}
        <MenuSwitchItem checked={dark} onCheckedChange={onToggleDark}>
          Dark mode
        </MenuSwitchItem>
        {!local && (
          <MenuItem icon={<Icon name="gear" size={15} />} onSelect={onSettings}>
            Settings
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem
          icon={<Icon name="up" size={15} />}
          disabled={importing.isPending}
          onSelect={() => input.current?.click()}
        >
          Import diagrams…
        </MenuItem>
        <MenuLink
          icon={<Icon name="down" size={15} />}
          href="/api/export.zip"
          download="diagrams.zip"
        >
          Export all…
        </MenuLink>
        {!local && (
          <>
            <MenuSeparator />
            <MenuItem danger icon={<Icon name="out" size={15} />} onSelect={onSignOut}>
              Sign out
            </MenuItem>
          </>
        )}
      </Menu>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        aria-label="Zip file to import"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // so picking the same file again still fires
          if (file) importing.mutate(file);
        }}
      />
    </>
  );
}
