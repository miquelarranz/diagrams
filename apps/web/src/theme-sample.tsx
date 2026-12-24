import { type DiagramFormat, MAX_PREAMBLE_LENGTH } from "@diagrams/shared";
import { useEffect, useState } from "react";
import { renderDiagram } from "./render-diagram";

/**
 * A diagram per type to judge a style on. No `skinparam` or inline colours of their own, so that
 * everything seen comes from the preamble.
 */
export const SAMPLE_SOURCES = {
  component: `@startuml
left to right direction
component "Web app" as UI
component "API" as API
component "Worker" as WK
database "Orders" as DB
UI --> API : requests
API --> WK : jobs
API --> DB
@enduml
`,
  sequence: `@startuml
actor "User" as U
participant "Web app" as UI
participant "API" as A
U -> UI : checkout
UI -> A : POST /orders
alt accepted
  A --> UI : 201 created
else rejected
  A --> UI : 422 invalid
end
@enduml
`,
  flow: `@startuml
start
:Receive order;
if (In stock?) then (yes)
  :Ship it;
else (no)
  :Back order;
endif
stop
@enduml
`,
} as const;
export type SampleType = keyof typeof SAMPLE_SOURCES;

/** The same three for Mermaid, with no `classDef`, `style` or init of their own. */
export const MERMAID_SAMPLE_SOURCES: Record<SampleType, string> = {
  component: `flowchart LR
  UI[Web app] -->|requests| API[API]
  API -->|jobs| WK[Worker]
  API --> DB[(Orders)]
`,
  sequence: `sequenceDiagram
  actor U as User
  participant UI as Web app
  participant A as API
  U->>UI: checkout
  UI->>A: POST /orders
  alt accepted
    A-->>UI: 201 created
  else rejected
    A-->>UI: 422 invalid
  end
`,
  flow: `flowchart TD
  S((Start)) --> R[Receive order]
  R --> C{In stock?}
  C -->|yes| SH[Ship it]
  C -->|no| BO[Back order]
  SH --> E((End))
  BO --> E
`,
};
export const SAMPLE_DELAY_MS = 400;

/** The sample diagram rendered with the preamble currently typed, after a short pause. */
export function ThemeSample({
  format,
  preamble,
  type,
}: {
  format: DiagramFormat;
  preamble: string;
  type: SampleType;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (preamble.length > MAX_PREAMBLE_LENGTH) return;
    const ctl = new AbortController();
    let made: string | null = null;
    const timer = setTimeout(() => {
      const source = (format === "mermaid" ? MERMAID_SAMPLE_SOURCES : SAMPLE_SOURCES)[type];
      renderDiagram(format, source, ctl.signal, { preamble })
        .then((blob) => {
          made = URL.createObjectURL(blob);
          setError(null);
          setUrl(made);
        })
        .catch((e) => {
          if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "could not render");
        });
    }, SAMPLE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [format, preamble, type]);
  return (
    <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 overflow-auto bg-paper p-4 max-md:min-h-0 max-md:p-2">
      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
      {url && (
        <img
          src={url}
          alt="Theme sample"
          className="max-w-full max-md:min-h-0 max-md:object-contain"
        />
      )}
    </div>
  );
}
