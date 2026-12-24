import type { DiagramFormat } from "./library";

export interface StarterTemplate {
  id: string;
  name: string;
  format: DiagramFormat;
  /** Title given to a new diagram made from it. */
  title: string;
  source: string;
}

/** Starter diagrams in the house style (see the `diagram-builder` skill): small, abstract, few nodes. */
export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: "component",
    name: "Component",
    format: "plantuml",
    title: "New component diagram",
    source: `@startuml
skinparam componentStyle rectangle
skinparam defaultTextAlignment center
skinparam shadowing false
left to right direction

component "Web app" as UI<<app>>
component "API" as API<<service>> #E8F1FB
component "Worker" as WK<<service>> #FDF1E3

UI --> API : requests
API .> WK : jobs
@enduml
`,
  },
  {
    id: "sequence",
    name: "Sequence",
    format: "plantuml",
    title: "New sequence diagram",
    source: `@startuml
skinparam sequenceMessageAlign center
skinparam shadowing false

participant "Client" as C
participant "API" as A
database "table\\n(what it holds)" as DB

C -> A : POST /things
A -> DB : insert
DB --> A : id
A --> C : 201 created
@enduml
`,
  },
  {
    id: "flow",
    name: "Flow",
    format: "plantuml",
    title: "New flow diagram",
    source: `@startuml
skinparam shadowing false
skinparam defaultFontSize 12
skinparam activity {
  BackgroundColor #F7F7F7
  BorderColor #555555
}

title "Flow name"

start
:**1. First step**;
if (Check) then (ok)
  :**2. Next step**;
else (failed)
  :**2b. Fix**;
endif
stop
@enduml
`,
  },
  {
    id: "mermaid-component",
    name: "Component",
    format: "mermaid",
    title: "New component diagram",
    source: `flowchart LR
  UI["Web app"]
  API["API"]:::api
  WK["Worker"]:::worker

  UI -->|requests| API
  API -.->|jobs| WK

  classDef api fill:#E8F1FB
  classDef worker fill:#FDF1E3
`,
  },
  {
    id: "mermaid-sequence",
    name: "Sequence",
    format: "mermaid",
    title: "New sequence diagram",
    source: `sequenceDiagram
  participant C as Client
  participant A as API
  participant DB as table (what it holds)

  C->>A: POST /things
  A->>DB: insert
  DB-->>A: id
  A-->>C: 201 created
`,
  },
  {
    id: "mermaid-flow",
    name: "Flow",
    format: "mermaid",
    title: "New flow diagram",
    source: `---
title: Flow name
---
flowchart TD
  S((Start)) --> A["1. First step"]
  A --> C{Check}
  C -->|ok| B["2. Next step"]
  C -->|failed| F["2b. Fix"]
  B --> E((End))
  F --> E
`,
  },
];
