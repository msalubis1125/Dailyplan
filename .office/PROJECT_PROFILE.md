# Project Profile

- **Project Name:** DailyPlan (`lan-daily-hub`)
- **Mode:** `web` *(Cross-platform Local-First Desktop & Mobile App)*
- **One-Line Goal:** Local-first daily activities, tasks, projects, daily notes, calendar, and native notifications synced exclusively over encrypted same-subnet LAN between Windows and Android with zero cloud server.
- **Created:** 2026-12-08

## Environment & Stack / Target Venue
- **Web/App & Creative Stack:** Tauri v2 (Rust `crates/dailyplan-core`, `rusqlite` SQLite, `axum`/`tokio` LAN Sync, `aes-gcm`, `tauri-plugin-notification`) + React + TypeScript + Vite (Minimal UI)
- **Research / Paper Format:** N/A
- **Key Commands:**
  - Dev / Run: `npm run tauri dev` (or `npm run dev` for UI-only preview)
  - Test / Eval: `cargo test -j 2 --workspace` & `npm test`
  - Lint / Types: `cargo clippy -j 2 --workspace` & `npx tsc --noEmit`
  - Build / Render / Compile Paper: `npm run tauri build` (Windows local) / `.github/workflows/build-android.yml` (Android `.apk`)

## Active Roster & Equipped Skills Matrix

| Role | Division | Status | Built-In Capabilities | Equipped Skills (Global `agent-office` & `.agents/skills/`) |
| :--- | :--- | :--- | :--- | :--- |
| `office-pm` | Core HQ | Active | Scoping, Kanban, Situational Roster, Karpathy Scope Guard, Dynamic Hiring | `karpathy-guidelines`, `verification-before-completion`, `shipping-and-launch` |
| `office-librarian` | Core HQ | Active | Fast Repo/Git Indexing, Zero-Drift `MEMORY.md`, `LESSONS.md`, `DECISIONS.md` | `karpathy-guidelines`, `codebase-memory` |
| `office-architect` | Web Studio | Active | Live Schema/Route Inspection, System/DB/API Design, Perf Architecture | `api-and-interface-design`, `supabase-postgres-best-practices`, `react-performance`, `react-composition-patterns`, `codebase-memory` |
| `office-builder` | Web Studio | Active | TDD, Karpathy Surgical Coding, 4-Phase Debugging, High-Craft UI | `systematic-debugging`, `verification-before-completion`, `react-performance`, `react-composition-patterns`, `api-and-interface-design`, `supabase-postgres-best-practices`, `gsap-react`, `tailwindcss-development`, `ui-ux-pro-max`, `codebase-memory` |
| `office-qa-reviewer` | Web Studio | Active | Contract & Diff Audit, Regression Matrix, Automated Unit/UI Testing | `webapp-testing`, `verification-before-completion` |
| `office-security` | Web Studio | Active | OWASP Top 10, Differential Security Review, Auth/Crypto & Ledger Audit | `differential-security-review`, `office-skill-vetter`, `codebase-memory` |
| `office-devops` | Web Studio | Active | CI/CD Pipelines, Desktop Packaging, Hardware Bridges, Safe Deploy | `ci-cd-and-automation`, `shipping-and-launch`, `systematic-debugging`, `verification-before-completion` |
| `office-ui-designer` | Creative Studio | Standby | UI/UX Architecture, Design Tokens, Tailwind/shadcn, Print/Banners/Slides, Video Art QA | `saas-ui-motion-video`, `animate`, `animation-performance`, `ui-ux-pro-max`, `ui-styling`, `tailwindcss-development`, `design-system`, `design`, `brand`, `banner-design`, `slides`, `react-composition-patterns` |
| `office-animator` | Creative Studio | Standby | SaaS Video UI Motion (`16:9`+`9:16`), Micro-Interactions, GSAP, Remotion, 3D/Canvas | `saas-ui-motion-video`, `remotion-best-practices`, `animate`, `animation-performance`, `gsap-core`, `gsap-scrolltrigger`, `gsap-react`, `react-performance`, `verification-before-completion` |
| `office-lit-scout` | Research Lab | Standby | Systematic Lit Review, Synthesis Matrix, Verified & Lint-Checked BibTeX | `literature-review` |
| `office-analyst` | Research Lab | Standby | Leak-Free Reproducible Experiments, Stats/CI, Ablations, Pub Plots | `statistical-analysis`, `scientific-visualization` |
| `office-writer` | Research Lab | Standby | Claim-Evidence LaTeX/MD Drafting, Notation Hygiene, Ref Verification | `academic-paper-writing`, `scientific-visualization` |
| `office-reviewer-2` | Research Lab | Standby | Read-Only Adversarial Peer Review & Claim-to-Artifact Audit | `academic-paper-writing` |

### Project-Specific Dynamic Hires
- _(none yet — proposed by `office-pm` and approved by CEO as needed)_

## Repo Conventions & Constraints
- Single Source of Truth: `docs/MASTER_PLAN.md` (`FROZEN`).
- Follow `strict-lean-executor`: scope lock per slice, zero dead UI (do not render unimplemented controls/tabs), anti-slop clean UI (neutral surfaces, single primary accent, crisp 1px borders, 4/8px spacing), retry circuit breaker max 2x.
- Hardware Guardrail: Laptop max 8 GB RAM & CPU sensitive to thermal spikes → enforce `jobs = 2` in `.cargo/config.toml`, `debug = 0` in `[profile.dev]`, avoid heavy proc-macro ORM crates, and offload Android `.apk` builds to GitHub Actions private repo.
