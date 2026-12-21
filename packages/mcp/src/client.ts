import {
  type CreateDiagramInput,
  type Diagram,
  type DiagramSummary,
  diagramSchema,
  diagramSummarySchema,
  type Folder,
  folderSchema,
  type Template,
  type Theme,
  templateSchema,
  themeSchema,
  type UpdateDiagramInput,
} from "@diagrams/shared";
import { z } from "zod";

/** An error whose message is safe and useful to show to the model as a tool error. */
export class DiagramsApiError extends Error {}

export interface DiagramsClientOptions {
  baseUrl: string;
  token: string;
  fetch?: typeof fetch;
}

const enc = encodeURIComponent;

/** The only code that talks HTTP to the REST API, acting as the token's user. */
export class DiagramsClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: DiagramsClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    this.fetchFn = options.fetch ?? fetch;
  }

  /** Validates the token (`GET /auth/me`); throws when it is rejected. */
  async me(): Promise<void> {
    await this.request("GET", "/auth/me");
  }

  /** `folderId`: a folder id, "root" for the top level, undefined for everything. */
  async listDiagrams(folderId?: string): Promise<DiagramSummary[]> {
    const query = folderId === undefined ? "" : `?folderId=${enc(folderId)}`;
    return z.array(diagramSummarySchema).parse(await this.request("GET", `/diagrams${query}`));
  }

  async listFolders(): Promise<Folder[]> {
    return z.array(folderSchema).parse(await this.request("GET", "/folders"));
  }

  async listThemes(): Promise<Theme[]> {
    return z.array(themeSchema).parse(await this.request("GET", "/themes"));
  }

  async listTemplates(): Promise<Template[]> {
    return z.array(templateSchema).parse(await this.request("GET", "/templates"));
  }

  async getDiagram(id: string): Promise<Diagram> {
    return diagramSchema.parse(await this.request("GET", `/diagrams/${enc(id)}`));
  }

  async createDiagram(input: Partial<CreateDiagramInput> & { title: string }): Promise<Diagram> {
    return diagramSchema.parse(await this.request("POST", "/diagrams", input));
  }

  async updateDiagram(id: string, input: UpdateDiagramInput): Promise<Diagram> {
    return diagramSchema.parse(await this.request("PUT", `/diagrams/${enc(id)}`, input));
  }

  async moveDiagram(id: string, folderId: string | null): Promise<Diagram> {
    return diagramSchema.parse(
      await this.request("POST", `/diagrams/${enc(id)}/move`, { folderId }),
    );
  }

  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${this.token}`,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new DiagramsApiError(`Cannot reach the Diagrams API at ${this.baseUrl}.`);
    }
    const payload: unknown = await response.json().catch(() => undefined);
    if (response.ok) {
      if (payload === undefined)
        throw new DiagramsApiError("The API returned an invalid response.");
      return payload;
    }
    if (response.status === 401) {
      throw new DiagramsApiError(
        "The Diagrams API rejected the token (invalid or revoked). Create a new token in Settings.",
      );
    }
    if (response.status === 403) {
      throw new DiagramsApiError("The Diagrams API refused this call: this token cannot do it.");
    }
    const message =
      typeof payload === "object" && payload !== null && "message" in payload
        ? String((payload as { message: unknown }).message)
        : response.statusText;
    if (response.status === 409) {
      throw new DiagramsApiError(
        `Version conflict: ${message}. Call get_diagram for the latest version and source, then retry.`,
      );
    }
    if (response.status === 404) throw new DiagramsApiError(`Not found: ${message}`);
    throw new DiagramsApiError(`The Diagrams API returned ${response.status}: ${message}`);
  }
}
