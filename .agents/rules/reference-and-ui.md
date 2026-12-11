---
trigger: model_decision
description: Apply when designing, building, or reviewing VOS Employee Relations modules, directory structure, naming conventions, error handling, or agent personas.
---

## 1. Conceptual Hierarchy: What is a "Module" in VOS?

To understand development in this workspace, agents must distinguish between **Ecosystem**, **Subsystem**, and **Module**:

```mermaid
flowchart TD
    VOS["1. VOS Ecosystem (Master Workspace)"]
    ER["2. Subsystem (e.g. Employee Relations - /er)"]
    HRM["2. Subsystem (e.g. HRM - /hrm)"]
    FIN["2. Subsystem (e.g. Finance - /fin)"]
    
    Tasks["3. Module: tasks (/er/tasks)"]
    Travel["3. Module: travel-request (/er/travel-request)"]
    Apps["3. Module: application (/er/application)"]
    Expense["3. Module: expense-report (/er/expense-report)"]
    
    Sub1["4. Sub-Module: leave (/er/application/leave)"]
    Sub2["4. Sub-Module: concern (/er/application/concern)"]
    Sub3["4. Sub-Module: coe (/er/application/coe)"]

    VOS --> ER
    VOS --> HRM
    VOS --> FIN
    ER --> Tasks
    ER --> Travel
    ER --> Apps
    ER --> Expense
    Apps --> Sub1
    Apps --> Sub2
    Apps --> Sub3
```

### Definitions:

1. **Subsystem**: An entire organizational department or division with its own route scope (`/er`, `/hrm`, `/scm`, `/fin`).
2. **Module**: A self-contained functional domain or business capability within a subsystem.
   - **Database Identity**: Mapped to records in the Directus `modules` collection and Spring Boot authorized SQL views. Each module has an `id`, `slug`, `title`, `base_path`, and `icon_name`.
   - **Code Identity**: An isolated folder inside `src/modules/[subsystem]/[module-name]/` containing its own data contracts (`types/`), business services (`services/`), hooks (`hooks/`), and presentation components (`components/`).
   - **Route Identity**: A corresponding page route inside `src/app/([subsystem])/[subsystem]/[module-name]/page.tsx`.
3. **Sub-Module**: Granular lifecycle phases or sub-domains within complex modules (e.g., `application` divides into `leave`, `concern`, `coe`, `overtime`, `undertime`; `conference` divides into `conference-room` and `conference-room-request`).

---

## 2. Project Overview & Tech Stack

**Employee Relations (ER)** manages organizational workflows including employee profiles, task tracking/schedules of activities, leave requests, travel requests, expense reports, announcements, attendance reports, and conferences.

### Core Technology Stack

- **Framework**: Next.js `^16.2.1` (App Router, Server-Side Rendering, Server Actions, API Routes)
- **UI Library**: React `19.2.3`
- **Language**: TypeScript `^5` (strict type safety)
- **Styling**: Tailwind CSS `^4` (via `@tailwindcss/postcss`), PostCSS
- **Component Primitives**: Shadcn UI `^4.0.0`, Radix UI `^1.4.3`, Lucide Icons `^0.563.0`
- **Theme Engine**: `next-themes` (Dark/Light mode), `ThemeSettingsProvider` (dynamic accent colors & density)
- **Motion & Interactions**: Framer Motion `^12.35.2`, DND Kit `^6.3.1`
- **Data & Forms**: React Hook Form `^7.71.1`, Zod `^4.3.6` (validation), TanStack Table `^8.21.3`, TanStack Virtual `^3.13.23`
- **State Management**: Zustand `^5.0.12`, React Context Providers
- **Backend & Persistence**: Directus Headless CMS (REST API integration via service layer)
- **Reporting & Printing**: jsPDF `^4.2.0`, jspdf-autotable `^5.0.7`, ExcelJS `^4.4.0`, XLSX `^0.18.5`

---

## 3. Agent Personas & Orchestration Protocol

The repository includes preconfigured agent workflows in `.agents/workflows/`. Agents can operate in one of two modes:

### A. Fast-Track Mode (Standard)
*Best for: Minor bug fixes, simple lookups, single tables, or minor UI tweaks.*
- Follow the 4-layer architecture directly.
- Maintain all type contracts, styling standards, and lint rules.
- Execute typecheck and a detailed git commit/push upon completion.

### B. Orchestrated Team Mode (Complex Subsystems & New Modules)
*Best for: New modules, multi-stage lifecycles (Draft ??? Approval ??? Masterlist), high-risk business logic.*

When orchestrated mode is invoked, switch context through the dedicated agent personas:

```mermaid
flowchart LR
    A["1. PM Agent<br/>(Requirements & Fields)"] --> B["2. Architect Agent<br/>(Structure & Monolith Audit)"]
    B -->|User Approval Gate| C["3. Dev Agent<br/>(4-Layer Implementation)"]
    C --> D["4. QA Agent<br/>(Verification & Audit)"]
```

1. **PM Agent (`.agents/workflows/orchestration/pm-agent.md`)**:
   - Identifies business goals, user stories, and Directus database fields (`id`, `status`, `date_created`, etc.).
   - Defines data schemas and field requirements before any technical planning.
2. **Architect Agent (`.agents/workflows/orchestration/architect-agent.md`)**:
   - Performs complexity and anti-monolith audits (enforcing the 300-line service and 150-line hook rules).
   - Maps module structure and plans sub-modules if distinct states exist.
   - Formulates the implementation plan and obtains user approval **before** code generation.
3. **Dev Agent (`.agents/workflows/orchestration/dev-agent.md`)**:
   - Implements the planned code following strict layering (types -> services -> api -> hooks -> components).
   - Guarantees zero business logic in components and zero React hooks in services.
   - Enforces path aliases (`@/...`) and standardized shared components.
4. **QA Agent (`.agents/workflows/orchestration/qa-agent.md`)**:
   - Audits type checks, lint checks, error boundaries, skeleton loaders, and light/dark theme compliance.
   - Verifies network payloads, ensures clean code, and triggers the mandatory commit & push.

---

## 4. Directory Governance & Architecture

All application code is located in `src/`. The structure is strictly domain-driven:

```text
src/
????????? actions/                  # Next.js Server Actions (e.g. app-sidebar)
????????? app/                      # Next.js App Router (Routing, layouts, API routes)
???   ????????? (employee-relations)/ # ER subsystem layout and page routes
???   ???   ????????? er/               # Domain routes (about, attendance-report, payslip, tasks, etc.)
???   ????????? (public)/             # Public pages (login, onboarding)
???   ????????? api/                  # REST endpoints (/api/er/..., /api/announcements, /api/auth)
???   ????????? layout.tsx            # Root layout
???   ????????? globals.css           # Global Tailwind CSS definitions
????????? components/               # Pure, reusable UI components
???   ????????? ui/                   # Reusable Shadcn UI primitives (buttons, dialogs, inputs)
???   ????????? shared/               # Shared cross-module widgets (EmptyPlaceholder, PremiumNotFound)
???   ????????? theme/                # Theme settings, ModeToggle, accent providers
???   ????????? layout/               # Layout chrome and navigation shells
???   ????????? command-center/       # Global command palette
????????? hooks/                    # Global cross-cutting custom hooks (e.g. use-mobile)
????????? lib/                      # Pure, stateless utilities
???   ????????? utils.ts              # cn(), formatCurrency(), formatDateTime(), toISODate()
???   ????????? auth-utils.ts         # JWT parsing, cookie management, session utilities
????????? modules/                  # DOMAIN BRAIN: Modular business logic and UI
???   ????????? er/                   # Employee Relations modules
???   ???   ????????? tasks/            # Schedule of Activities / Tasks module
???   ???   ????????? application/      # Leave & HR applications
???   ???   ????????? travel-request/   # Travel orders and requisitions
???   ???   ????????? expense-report/   # Expense claims and receipts
???   ???   ????????? ...               # Subsystem feature folders
???   ????????? cms/                  # Subsystem constants and CMS types
???   ????????? shared/               # Shared domain modules (change-password, etc.)
????????? types/                    # Global TypeScript declarations
????????? middleware.ts             # Route guard, JWT validation, subscription tier gating
```

---

## 5. The Standardized Module Architecture Specification

Every module inside `src/modules/[subsystem]/[module-name]/` MUST implement the standard 4-layer structure without exception:

```text
src/modules/[subsystem]/[module-name]/
????????? types/ or [name].schema.ts   # Layer 0: Schemas & Contracts
????????? services/                    # Layer 1: Business Logic & Directus Services
????????? api/                         # Layer 2: API Route Handlers (or in src/app/api/...)
????????? hooks/                       # Layer 3: React Hooks (State Bridge)
????????? providers/                   # Context Providers (optional, shared state only)
????????? components/                  # Layer 4: Pure UI Presentation
???   ????????? data-table/              # Data tables, columns, pagination, and headers
???   ????????? forms/                   # Input forms with React Hook Form + Zod
???   ????????? modals/                  # Modals, dialogs, details cards, alerts
????????? [Module]Page.tsx             # Main client component mounting the module views
```

### Detailed Layer Responsibilities & Constraints

| Layer | Path | Core Responsibilities | Strict Constraints |
|---|---|---|---|
| **Layer 0: Data Contract** | `types/` or `types.ts` | Define Zod schemas (`*.schema.ts`), TypeScript interfaces, and inferred types (`z.infer<typeof ...>`). | Single source of truth. Every database entity, form input, and API response shape must have an explicit contract. |
| **Layer 1: Service** | `services/[name].ts` | Directus REST API queries, data transformations, and business rules. | **Pure TypeScript only.** ZERO React hooks, ZERO UI imports. Must be executable in both Server Components and API routes. |
| **Layer 2: API Gateway** | `src/app/api/.../route.ts` | Thin router wrapper. Validates input payloads using Zod, calls services, handles HTTP statuses. | Thin layer. All error mapping handled via `handleApiError`. No inline business logic or database joins. |
| **Layer 3: Hook Bridge** | `hooks/use[Name].ts` | Component state management, caching, API trigger, optimistic updates, loading and error states. | Returns standardized shape: `{ data, isLoading, error, refresh }`. Uses `useCallback` and `useMemo` to prevent unnecessary re-renders. |
| **Layer 4: Component** | `components/*.tsx` | Presentation only. Renders views, captures user actions, opens dialogs, displays feedback. | **Zero business logic.** Never call `fetch()` directly. Must include skeleton loaders, empty states, and theme tokens. |

### Module Creation Workflow (Step-by-Step Order)

When creating any new module:
1. **Step 1 ??? Contract (`types/`)**: Create `[module].schema.ts` defining Zod objects for payloads, query filters, and API returns.
2. **Step 2 ??? Service (`services/`)**: Implement `[module].service.ts` with typed methods (`fetchAll`, `getById`, `create`, `update`, `delete`).
3. **Step 3 ??? API (`src/app/api/er/[module]/route.ts`)**: Implement `GET`, `POST`, `PATCH`, `DELETE` handlers validating with Zod.
4. **Step 4 ??? Hook (`hooks/`)**: Implement `use[Module].ts` managing local state, cache, and returning `{ data, isLoading, error, refresh }`.
5. **Step 5 ??? Presentation (`components/`)**: Build `data-table/`, `forms/`, `modals/` using Shadcn primitives.
6. **Step 6 ??? Page Mount (`src/app/(employee-relations)/er/[module]/page.tsx`)**: Mount within the standard fixed header, breadcrumb, and sidebar shell.

---

## 6. Anti-Monolith & Complexity Guardrails

To prevent technical debt, adhere strictly to the following heuristics (`.agents/workflows/core/anti-monolith-standard.md`):

1. **The 300-Line Service Rule**:
   - If a service file exceeds **300 lines**, decompose it by responsibility:
     - `[module]-query.ts` (fetch, search, filter)
     - `[module]-lifecycle.ts` (creation, state transitions, approvals)
     - `[module]-actions.ts` (updates, deletions, batch operations)
   - Expose them via a **Barrel File** (`[module].ts`) so existing consumers remain unaffected.
2. **The 150-Line Hook Rule**:
   - If a custom hook exceeds **150 lines**, split it into sub-hooks (e.g. `useModuleDrafts`, `useModuleApproved`) and merge them via a **Composer Hook**.
3. **State Monolith Rule**:
   - A single hook must manage state for **at most one major table**. Do not bundle multiple independent data grids into one giant state machine.
4. **Action Count Rule**:
   - If a service manages **5+ distinct write actions**, split into sub-services.
5. **Granular Sub-Module Architecture**:
   - If a feature has distinct lifecycle stages (e.g., *Draft ??? Approval ??? Masterlist*), organize it into dedicated sub-folders:
     - `/modules/[domain]/[sub-feature]/components/data-table/`
     - `/modules/[domain]/[sub-feature]/components/forms/`
     - `/modules/[domain]/[sub-feature]/components/modals/`

---

## 7. Naming Conventions & Code Standards

### Casing Rules
- **PascalCase**: React Components (`TaskBoard.tsx`), Context Providers (`TasksProvider.tsx`), Interfaces (`EmployeeRecord`), and Types (`TaskFilter`).
- **camelCase**: Variables (`currentUser`), utility functions (`formatCurrency`), React hooks (`useTasks`).
- **kebab-case**: Directories (`travel-request`), non-component utility files (`auth-utils.ts`), API route directories (`[id]`).
- **snake_case**: Directus database fields (`date_created`, `user_id`, `company_id`) and raw backend API payloads.

### Coding Guidelines
- **Path Aliases**: Always use `@/...` (e.g., `@/modules/er/tasks`, `@/lib/utils`, `@/components/ui/button`). **Never use relative pathing (`../../`)**.
- **Explicit Returns**: Provide explicit return types on all exported service and API functions.
- **Boolean Prefixes**: Name booleans with clear prefixes: `isLoading`, `hasPermission`, `isSubmitting`.
- **Event Handlers**: Prefix component handler functions with `handle` (`handleSubmit`, `handleRowClick`) and props with `on` (`onSuccess`, `onClose`).
- **Formatting Utilities**: Always format dates and currency via `@/lib/utils`:
  - `formatCurrency(val)` (outputs `PHP 1,234.56`)
  - `formatDateTime(date)` or `formatDateLong(date)`
  - `toISODate(date)` (outputs `YYYY-MM-DD`)
  - `cn(...)` for merging dynamic Tailwind CSS classes

---

## 8. Error Handling & User Feedback Protocol

1. **Service Layer**:
   - Throw descriptive errors or custom coded errors: `throw new Error("DB_NOT_FOUND: Task ID not found")`.
   - Never suppress or swallow caught errors without logging.
2. **API Routes**:
   - Wrap logic in `try/catch`.
   - Use standard HTTP codes:
     - `400`: `VALIDATION_FAILED` (Zod validation errors)
     - `401`: `AUTH_DENIED` (Session missing or invalid)
     - `404`: `DB_NOT_FOUND` (Resource missing)
     - `500`: `INTERNAL_FAIL` (Unexpected crash)
3. **Hook Layer**:
   - Catch errors and expose an `error` state string or object.
4. **UI Layer**:
   - Notify users via `sonner` toasts (`toast.error(...)`, `toast.success(...)`).
   - For page-level failures, render `@/app/(employee-relations)/er/_components/ErrorPage`.
   - For empty tables, render `@/components/shared/EmptyPlaceholder`.

---
