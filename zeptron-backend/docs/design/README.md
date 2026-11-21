# Zeptron backend — design documents

| Document | What it covers |
|---|---|
| [er-diagram.md](./er-diagram.md) | Data model (PostgreSQL): 10 domain ER diagrams, conventions, constraints, indexes, requirement→constraint cross-check |
| [class-diagram.md](./class-diagram.md) | Class design and patterns: Singleton DB pool, Factories (payments, messaging, shipping, storage), Strategy, State, Template Method, Outbox/Observer, Repository/Unit of Work, auth/RBAC/audit, place-order sequence |

Related: API contract in [`../api`](../api/README.md) (`openapi.yaml`), requirements in [`../../zeptron-backend-requirements.md`](../../zeptron-backend-requirements.md).

Diagrams are Mermaid; they render natively on GitHub and in VS Code (Markdown Preview Mermaid Support), or paste a block into <https://mermaid.live>.
