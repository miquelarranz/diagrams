import { DEFAULT_DIAGRAM_FORMAT, diagramFormatSchema, MAX_SOURCE_LENGTH } from "@diagrams/shared";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DiagramsApiError, type DiagramsClient } from "./client";

/** Returns an error message when `source` is not valid for `format`, otherwise null. */
export type ValidateSource = (format: string, source: string) => Promise<string | null>;

export const HOUSE_STYLE = [
  "House style for PlantUML (component, sequence or flow/activity diagrams):",
  "keep it simple and abstract, with few nodes (about 3 to 9) and short labels of one to three words;",
  "one idea per diagram, split a big system into several diagrams;",
  "no colours, skinparam or styling lines, a theme (see list_themes) sets the look;",
  "start with @startuml and end with @enduml.",
].join(" ");

const text = (value: string, isError = false) => ({
  content: [{ type: "text" as const, text: value }],
  ...(isError ? { isError } : {}),
});

function failure(err: unknown) {
  if (err instanceof DiagramsApiError) return text(err.message, true);
  return text("Unexpected error talking to the Diagrams API.", true);
}

const SUPPORTED = diagramFormatSchema.options;
const unsupportedFormat = (format: string) =>
  text(`Unsupported format "${format}". Supported formats: ${SUPPORTED.join(", ")}.`, true);

const id = z.string().uuid("id must be a UUID");
const title = z.string().trim().min(1).max(200);
const source = z.string().max(MAX_SOURCE_LENGTH);
const formatFilter = z
  .string()
  .optional()
  .describe(`Only this format. Supported: ${SUPPORTED.join(", ")}.`);
const isSupported = (format: string) => SUPPORTED.some((f) => f === format);
const folderRef = z
  .string()
  .describe('A folder id (see list_diagrams folders), or "root" for the top level.');

interface ServerOptions {
  validate?: ValidateSource;
}

export function createServer(client: DiagramsClient, options: ServerOptions = {}): McpServer {
  const server = new McpServer({ name: "diagrams", version: "0.0.0" });
  const validate = options.validate ?? (async () => null);

  server.registerTool(
    "list_diagrams",
    {
      title: "List diagrams",
      description:
        'List the user\'s diagrams (id, title, version, folder), plus their folders. Optional folderId limits it to one folder; "root" means the top level.',
      inputSchema: { folderId: folderRef.optional() },
    },
    async ({ folderId }) => {
      try {
        const [diagrams, folders] = await Promise.all([
          client.listDiagrams(folderId),
          client.listFolders(),
        ]);
        const names = new Map(folders.map((f) => [f.id, f.name]));
        const lines = diagrams.map(
          (d) =>
            `- ${d.title} (id ${d.id}, version ${d.version}, ${d.format}, folder ${d.folderId ? `${names.get(d.folderId) ?? "?"} ${d.folderId}` : "root"})`,
        );
        const folderLines = folders.map((f) => `- ${f.name} (id ${f.id})`);
        return text(
          `${diagrams.length === 0 ? "No diagrams." : lines.join("\n")}\n\nFolders:\n${folderLines.join("\n") || "none"}`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "get_diagram",
    {
      title: "Get diagram",
      description:
        "Get one diagram with its source and current version. Call this before update_diagram to get the version to pass as expectedVersion.",
      inputSchema: { id },
    },
    async ({ id }) => {
      try {
        const d = await client.getDiagram(id);
        return text(
          `${d.title} (id ${d.id}, version ${d.version}, format ${d.format}, theme ${d.themeId ?? "none"})\n\n${d.source}`,
        );
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "create_diagram",
    {
      title: "Create diagram",
      description: `Create a diagram and return its id. ${HOUSE_STYLE} Invalid source is rejected with the renderer's or parser's message; fix it and retry.`,
      inputSchema: {
        title,
        source: source.describe("The diagram source."),
        format: z
          .string()
          .optional()
          .describe(
            `Source format, default ${DEFAULT_DIAGRAM_FORMAT}. Supported: ${SUPPORTED.join(", ")}.`,
          ),
        folderId: z.string().uuid("folderId must be a UUID").optional(),
        themeId: z.string().optional().describe("A theme id from list_themes."),
      },
    },
    async ({ format, ...input }) => {
      try {
        const chosen = format ?? DEFAULT_DIAGRAM_FORMAT;
        if (!isSupported(chosen)) return unsupportedFormat(chosen);
        const problem = await validate(chosen, input.source);
        if (problem) return text(`Invalid ${chosen} source: ${problem}`, true);
        const d = await client.createDiagram({
          title: input.title,
          source: input.source,
          format: chosen as (typeof SUPPORTED)[number],
          ...(input.folderId ? { folderId: input.folderId } : {}),
          ...(input.themeId ? { themeId: input.themeId } : {}),
        });
        return text(`Created: ${d.title} (id ${d.id}, version ${d.version})`);
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "update_diagram",
    {
      title: "Update diagram",
      description: `Change a diagram's title, source or theme. expectedVersion is the version you last read (get_diagram); if the diagram has changed since, nothing is saved and you get an error: read it again and retry. ${HOUSE_STYLE}`,
      inputSchema: {
        id,
        expectedVersion: z.number().int().positive(),
        title: title.optional(),
        source: source.optional(),
        themeId: z.string().min(1).nullable().optional().describe("A theme id, or null for none."),
      },
    },
    async ({ id, ...input }) => {
      try {
        if (input.source !== undefined) {
          const current = await client.getDiagram(id);
          const problem = await validate(current.format, input.source);
          if (problem) return text(`Invalid ${current.format} source: ${problem}`, true);
        }
        const d = await client.updateDiagram(id, {
          expectedVersion: input.expectedVersion,
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.source !== undefined ? { source: input.source } : {}),
          ...(input.themeId !== undefined ? { themeId: input.themeId } : {}),
        });
        return text(`Updated: ${d.title} (id ${d.id}, now version ${d.version})`);
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "move_diagram",
    {
      title: "Move diagram",
      description:
        "Move a diagram into a folder, or to the top level with folderId null. Does not change its version.",
      inputSchema: { id, folderId: z.string().uuid("folderId must be a UUID").nullable() },
    },
    async ({ id, folderId }) => {
      try {
        const d = await client.moveDiagram(id, folderId);
        return text(`Moved: ${d.title} (id ${d.id}) to ${folderId ?? "the top level"}`);
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "list_themes",
    {
      title: "List themes",
      description:
        "List the themes a diagram can use. Pass an id as themeId when creating or updating a diagram of the theme's format.",
      inputSchema: { format: formatFilter },
    },
    async ({ format }) => {
      if (format !== undefined && !isSupported(format)) return unsupportedFormat(format);
      try {
        const themes = (await client.listThemes()).filter((t) => !format || t.format === format);
        return text(
          themes.map((t) => `- ${t.id}: ${t.name} (format: ${t.format})`).join("\n") ||
            "No themes.",
        );
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "list_templates",
    {
      title: "List templates",
      description:
        "List the starter templates: the built-in ones and the user's own. Each has an id, name, format, title and source. To start a diagram from one, pass its source (and format) to create_diagram.",
      inputSchema: { format: formatFilter },
    },
    async ({ format }) => {
      if (format !== undefined && !isSupported(format)) return unsupportedFormat(format);
      try {
        const templates = (await client.listTemplates()).filter(
          (t) => !format || t.format === format,
        );
        return text(
          templates
            .map(
              (t) =>
                `- ${t.id}: ${t.name} (format: ${t.format}, title: ${t.title}, builtin: ${t.builtin})\n\`\`\`\n${t.source}\n\`\`\``,
            )
            .join("\n") || "No templates.",
        );
      } catch (err) {
        return failure(err);
      }
    },
  );

  return server;
}
