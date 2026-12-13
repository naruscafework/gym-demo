# WARRIOR GYM — STAGE 0 SETUP REPORT

**Date:** 2026-12-13  
**Workspace:** `c:\Users\sahil\Desktop\Warrior Gym`  
**Stage:** Stage 0 — Frontend Skills & Development Environment Preparation (No website, dashboard, backend, or database created)

---

## 1. Executive Summary

Stage 0 preparation for **Warrior Gym** is complete. All seven requested resources were inspected using their official documentation, API/discovery endpoints, package registries, and GitHub repositories. Official Antigravity-compatible workspace skills and MCP configurations were installed strictly inside the project's `.agents/` directory, and the official `unsloth` repository was cloned into an isolated `tools/unsloth/` directory outside future application source code.

- **Workspace skills installed:** 10 (`design-taste-frontend`, 7 GSAP React/core skills, `21st`, `motionsites-web-builder`) in `.agents/skills/`.
- **Workspace MCP servers configured:** 2 (`shadcn` local stdio for React Bits / shadcn registries; `21st` remote Streamable HTTP with OAuth 2.1 discovery) in `.agents/mcp_config.json`.
- **Unsloth cloned:** Yes (`tools/unsloth/` via shallow `git clone --depth 1`), with zero Python, PyTorch, CUDA, or model downloads.
- **Global Antigravity settings & existing projects:** Unmodified (`~/.gemini/config/mcp_config.json` remains 0 bytes; zero global skills installed).
- **Application code generated:** None (`package.json`, `index.html`, `src/`, `components.json`, backend, and database have **not** been created).

---

## 2. Environment & Pre-Installed Tooling Verified

| Tool / Runtime | Verified Version / Status | Path / Notes |
| :--- | :--- | :--- |
| **Git** | `2.53.0.windows.2` | `C:\Program Files\Git\cmd\git.exe` |
| **Node.js** | `v24.13.0` | `C:\Program Files\nodejs\node.exe` (meets TasteSkill Node 22+ requirement) |
| **npm / npx** | `11.6.2` | `C:\Program Files\nodejs\npm.ps1`, `C:\Program Files\nodejs\npx.cmd` |
| **uv** | `0.11.7` | `C:\Users\sahil\.local\bin\uv.exe` |
| **Python** | Not installed (Windows Store alias only) | Not needed for Stage 0; noted for optional MotionSites `shoot.py` |
| **pnpm / bun** | Not installed | `npm` / `npx` used |
| **Chrome / Edge** | Both present | `C:\Program Files\Google\Chrome\Application\chrome.exe`, `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` (supports TasteSkill headless browser checks) |
| **Existing Antigravity Web Plugin** | `modern-web-guidance-plugin` (`enabled: true`) | `C:\Users\sahil\.gemini\config\plugins\modern-web-guidance-plugin` (left untouched) |

---

## 3. Resource-by-Resource Inspection & Setup

### 3.1 ThreeUI (`https://threeui.com/`)
- **Official Source & Repository:** `https://threeui.com/`, `https://github.com/MengTo/threeui` (MIT license for Community code & runtime).
- **Architecture & Capabilities:** Catalog of procedural Three.js, WebGL, and Canvas 2D React components, interactive shaders, buttons, and landing pages.
  - **Free / Community Tier (`@designcodeio/threeui` v1.2.0):** Includes 50 Community parent components, 111 Community routes, and 164 browse results (141 variant records + 23 singleton components). Peer dependencies: `react >=18 <20`, `react-dom >=18 <20`, `three >=0.149 <1`. Usage in Stage 1+: `npm install @designcodeio/threeui` + `import "@designcodeio/threeui/style.css"` (or subpath imports `@designcodeio/threeui/components/<Name>`, copying runtime HTML assets from `node_modules/@designcodeio/threeui/lib-dist/assets/` only when using full-HTML components).
  - **Paid / Pro Tier (`@designcodeio/threeui-cli` v0.1.0 & Pro MCP):** Pro source files are not on npm. They require browser OAuth + active **ThreeUI Pro** entitlement via `npx @designcodeio/threeui-cli add <slug>` or the Streamable HTTP MCP server at `https://threeui.com/api/mcp` (`search_catalog`, `get_catalog_item`, `get_item_source`, `get_item_prompt` — verified from `src/components/McpDocumentation.tsx` that anonymous/non-Pro requests fail closed).
- **Antigravity Skills Availability:** `MengTo/threeui` has **no** repository-level `SKILL.md` (`npx skills add https://github.com/MengTo/threeui --list` returned `No skills found`). ThreeUI instead generates per-component `SKILL.md` bundles inside its web UI (`src/components/buildSkillMarkdown.js`). A separate repository (`https://github.com/MengTo/skills`) hosts standalone Three.js/game/scene demos (`no-ai-design-slop`, etc.) and was intentionally not bulk-installed to avoid context bloat.
- **Stage 0 Action Taken:** Inspected package metadata (`@designcodeio/threeui@1.2.0`, `@designcodeio/threeui-cli@0.1.0`) and verified CLI help (`npx -y @designcodeio/threeui-cli --help`). Not installed as a workspace package yet (no `package.json` in Stage 0); Pro MCP left disabled/unconfigured pending subscription decision.
- **Warrior Gym Guidance:** Use free Community ThreeUI components sparingly in Stage 1+ only for purposeful, lightweight 3D interactions (respecting reduced-motion and mobile fallbacks), avoiding heavy neon/glass visual bloat.

### 3.2 TasteSkill (`https://tasteskill.dev/`)
- **Official Source & Repository:** `https://tasteskill.dev/`, `https://github.com/Leonxlnx/taste-skill` (MIT license, v2.5.1).
- **Capabilities & Design Principles:** Anti-slop frontend design skill (`design-taste-frontend`) targeting `figma.com` / `x.ai` quality:
  - Plain, brand-specific copy; one cohesive design system; one section per screen (`1440x900`); equal left/right content edges; real vetted/licensed imagery or real product UI.
  - Strict WebGL/shader restraint (keeps heavy shaders off non-tech/service pages unless warranted, with static mobile & reduced-motion fallbacks).
  - Includes plain Node 22+ scripts (`scripts/start.mjs`, `scripts/photos.mjs`, `scripts/icons.mjs`, `scripts/consistency.mjs`, `scripts/perf.mjs`, `scripts/shoot.mjs`, `scripts/gate.mjs`, `scripts/copy-lint.mjs`) that render pages in headless Chrome/Edge at `1440`, `1024`, `820`, `768`, and `390` widths.
- **Stage 0 Action Taken:** Installed official skill `design-taste-frontend` into `.agents/skills/design-taste-frontend/` via `npx skills`.
- **Security Note Verified:** `skills` CLI flagged a historical Gen Agent Trust Hub alert mentioning `library/sites.json`; inspection of `.agents/skills/design-taste-frontend/library/` confirmed `sites.json` is **not present** in v2.5.1 (only `palettes.json` and `type.json` exist). Standard caution applies when running external asset-fetching or headless screenshot scripts.

### 3.3 GSAP (`https://gsap.com/`)
- **Official Source & Repositories:** `https://gsap.com/`, `https://github.com/greensock/GSAP`, `https://github.com/greensock/react`, `https://github.com/greensock/gsap-skills`.
- **React Integration & Packages:**
  - Core package: `gsap` (`v3.15.1` on npm).
  - Official React helper: `@gsap/react` (`v2.1.2` on npm), exposing `useGSAP()` (registered via `gsap.registerPlugin(useGSAP)`) with automatic `gsap.context()` cleanup, scoping via `{ scope: containerRef }`, `contextSafe` wrappers, and React 18/19 StrictMode compatibility.
- **Licensing (Important Current Policy Verified):**
  - GSAP uses the **GSAP Standard "No Charge" License** (`https://gsap.com/community/standard-license/`), effective April 30, 2025 following Webflow's acquisition.
  - **All GSAP plugins are now 100% free** for personal and commercial projects (including previously paid Club GSAP plugins: `ScrollTrigger`, `ScrollSmoother`, `SplitText`, `MorphSVGPlugin`, `DrawSVGPlugin`, `Flip`, `Draggable`, `InertiaPlugin`, `Observer`, `MotionPathPlugin`, `ScrambleTextPlugin`, `CustomEase`, `GSDevTools`, etc.). No Club membership, private npm registry, or `.npmrc` token is required.
  - Permitted for commercial web apps/SaaS like Warrior Gym; prohibited only from competing visual animation-builder tools or standalone redistribution.
- **Stage 0 Action Taken:** Installed the 7 React-applicable official skills from `greensock/gsap-skills` (MIT license) into `.agents/skills/`:
  - `gsap-core`, `gsap-react`, `gsap-timeline`, `gsap-scrolltrigger`, `gsap-plugins`, `gsap-utils`, `gsap-performance`.
  - Intentionally excluded `gsap-frameworks` (Vue/Svelte/Nuxt) to keep the Antigravity context budget focused on React + Vite.

### 3.4 21st.dev (`https://21st.dev/`)
- **Official Source & Endpoints:** `https://21st.dev/`, `https://21st.dev/llms.txt`, `https://21st.dev/mcp.md`, `https://21st.dev/.well-known/skills/index.json`, `https://21st.dev/api/mcp` (Streamable HTTP MCP; replaces legacy Magic MCP).
- **Catalog, CLI & MCP Capabilities:**
  - 12,000+ React + Tailwind CSS + TypeScript, shadcn/ui-compatible components, themes, templates, and captured landing-page sections.
  - **CLI:** `@21st-dev/cli` (`v1.19.0`, MIT): `21st find`, `21st get`, `21st show`, `21st create`, `21st check` (offline UI linting), `21st init --design-context`.
  - **MCP Tools:** `find`, `show`, `create`, `check`, `more` at `https://21st.dev/api/mcp`.
  - **Free vs Paid Limits:** Browsing/search is free; **code retrieval / copy / install is limited to 2 items/day total across Web, MCP, and CLI on the Free tier** (Builder plan unlocks unlimited retrievals; Builder + AI adds 21st AI credits for `create`).
  - **Authentication:** Requires signing in via OAuth 2.1 DCR (`https://clerk.21st.dev`), `21st login`, or an API key (`21st_sk_...` from `https://21st.dev/mcp` via `TWENTYFIRST_TOKEN` / `API_KEY_21ST` / `x-api-key`). Verified `npx -y @21st-dev/cli find "table"` returns `Not signed in. Run 21st login or set TWENTYFIRST_TOKEN.` until authenticated.
- **Stage 0 Action Taken:**
  - Installed the official `21st` skill from `https://21st.dev/.well-known/skills/21st/SKILL.md` into `.agents/skills/21st/`. (Optional packs `21st-ai`, `21st-registry`, `21st-design-sync`, `21st-video` were skipped to minimize token footprint.)
  - Added `"21st": { "serverUrl": "https://21st.dev/api/mcp" }` to workspace `.agents/mcp_config.json`. Verified endpoint returns RFC 9728 `401` challenge pointing to `https://21st.dev/.well-known/oauth-protected-resource/api/mcp` and Clerk DCR metadata (`https://clerk.21st.dev/.well-known/oauth-authorization-server`).
  - Note: Do **not** run `npx @21st-dev/cli install-skill` — verified that command targets `~/.claude`, `~/.cursor`, and `~/.codex` (ignoring `--help`). Any files created during CLI inspection in those three directories were immediately removed.

### 3.5 React Bits (`https://reactbits.dev/`)
- **Official Source & Repository:** `https://reactbits.dev/`, `https://github.com/DavidHDev/react-bits` (MIT + Commons Clause for free personal/commercial use).
- **Free vs Pro Distinction:**
  - Everything on `reactbits.dev` is free and open-source across 5 categories (Text Animations, Animations, Components, Micro, Backgrounds) and 4 variants (`JS-CSS`, `JS-TW`, `TS-CSS`, `TS-TW`).
  - **React Bits Pro** (`https://pro.reactbits.dev`) is a separate paid commercial product (`@reactbits-pro` registry + paid Agent Kit). Per instructions, Pro is **not** purchased or configured.
- **Official Skill & Registry Integration:**
  - `DavidHDev/react-bits` (`main` branch) contains **no** `SKILL.md` files (`npx skills add https://github.com/DavidHDev/react-bits --list` returned `No skills found`).
  - Official free integration documented at `https://reactbits.dev/get-started/installation` and `https://reactbits.dev/get-started/mcp` uses:
    1. **shadcn CLI & Registry:** `npx shadcn@latest add https://reactbits.dev/r/<Component>-<LANG>-<STYLE>` (or `@react-bits/<Component>-<LANG>-<STYLE>` once `components.json` maps `"@react-bits": "https://reactbits.dev/r/{name}.json"`).
    2. **shadcn MCP Server:** `npx shadcn@latest mcp` configured in `.agents/mcp_config.json`.
    3. **jsrepo CLI:** Documented upstream (`npx jsrepo@latest add ...`), **but blocked on this workstation** (see Section 8).
- **Stage 0 Action Taken:**
  - Configured `"shadcn"` MCP server in `.agents/mcp_config.json` using `"command": "cmd", "args": ["/c", "npx", "-y", "shadcn@latest", "mcp"]`.
  - Verified `shadcn@4.24.1` CLI, verified `https://reactbits.dev/r/SplitText-TS-TW.json` returns HTTP 200 registry JSON, and verified `shadcn` MCP server handshake (`initialize` + `tools/list` exposing 7 registry tools).
  - Note: Some React Bits components depend on `gsap` (preferred), `three`, `ogl`, or `motion`. When selecting React Bits components in Stage 1+, prioritize GSAP-backed or dependency-free CSS/Tailwind components to avoid pulling duplicate animation libraries alongside GSAP.

### 3.6 Motion Sites (`https://motionsites.ai/`)
- **Official Source & Repositories:** `https://motionsites.ai/`, `https://motionsites.ai/mcp`, `https://github.com/Motionsites-AI/claude-skill`.
- **Capabilities & Tiering:**
  - Website & MCP (`https://studio.motionsites.ai/api/mcp`) provide curated website design prompts, animated hero backgrounds, sections, and templates. Connecting is OAuth-based; full prompt library and background videos require a paid **MotionSites Unlimited** plan (`Free to connect · every design on paid plans`).
  - **Free Official GitHub Skill (`motionsites-web-builder`):** `Motionsites-AI/claude-skill` provides an MIT-licensed `SKILL.md` workflow plus a free sample (16 design specs, 76 background descriptions/contact sheets, 55+ craft/motion technique guides under `references/techniques/`, typography/spacing craft numbers in `references/craft.md`, and optional Playwright `scripts/shoot.py`).
- **Stage 0 Action Taken:**
  - Installed `motionsites-web-builder` into `.agents/skills/motionsites-web-builder/` via `npx skills`.
  - Did **not** add `https://studio.motionsites.ai/api/mcp` to `.agents/mcp_config.json` since the full catalog requires a paid subscription.
- **Warrior Gym Guidance:** Use `motionsites-web-builder` selectively for motion timing, typography scale, scroll choreography, and technique inspiration (`references/craft.md`, `references/techniques/`), while letting `design-taste-frontend` govern anti-slop restraint for a commercial gym SaaS.

### 3.7 Unsloth GitHub Repository (`https://github.com/unslothai/unsloth`)
- **Official Source & License:** `https://github.com/unslothai/unsloth` (Dual-licensed: core Python package under **Apache-2.0**; `studio/` UI & desktop wrapper under **AGPL-3.0**).
- **Inspection Findings:**
  - **Primary Purpose:** Local AI platform to run and fine-tune LLMs, diffusion models, audio, and embedding models (Unsloth Core Python/PyTorch/CUDA stack + `llama.cpp`/GGUF/MLX + Unsloth Studio/Desktop Tauri web UI).
  - **`tools/unsloth/studio/frontend/`:** Contains a React `^19.2.4` + Vite `^8.3.4` + Tailwind CSS `^4.1.18` + `@base-ui/react` + Radix UI + TanStack Router/Table/Virtual + Recharts + Tauri application (`AGPL-3.0-only`).
- **Stage 0 Action Taken:**
  - Cloned cleanly into `c:\Users\sahil\Desktop\Warrior Gym\tools\unsloth` via `git clone --depth 1 https://github.com/unslothai/unsloth.git "c:\Users\sahil\Desktop\Warrior Gym\tools\unsloth"` (commit `5ba6ae8`).
  - Zero Python dependencies, PyTorch, CUDA, LLMs, or installation scripts were installed or executed.
- **How Unsloth Could vs Could Not Help Our Frontend Workflow:**
  - **How it CANNOT help:**
    1. It is **not** a frontend UI library, design system, CSS framework, or React component registry for building Warrior Gym.
    2. `tools/unsloth/studio/` is an **AGPL-3.0** copyleft application tailored to local LLM chat/training workbenches; copying code directly into a commercial proprietary SaaS would carry AGPL-3.0 copyleft implications, and running Studio requires heavy local inference/Python toolchains outside Warrior Gym's scope.
  - **How it COULD help (strictly as reference / optional tooling):**
    1. **Frontend Engineering Reference:** `tools/unsloth/studio/frontend/` is a real-world production codebase using React 19, Vite, Tailwind v4, `components.json` (`@base-ui/react` / Radix), TanStack Table (`@tanstack/react-table`), Recharts (`recharts`), and HTML smoke-test harnesses (`smoke-*.html`) that can be studied for structural patterns without copying AGPL-licensed code.
    2. **Optional Local AI Inference Later:** If you ever choose to run local open-weight models offline on your workstation (via OpenAI-compatible API or MCP) for private prototyping/drafting, Unsloth provides that infrastructure independently of Warrior Gym's frontend app.

---

## 4. Exact Installation Commands & File Locations

### Commands Executed
```powershell
# 1. Install TasteSkill (design-taste-frontend) into workspace
npx -y skills add https://github.com/Leonxlnx/taste-skill --skill design-taste-frontend --agent antigravity -y

# 2. Install official GSAP React/core skills into workspace
npx -y skills add https://github.com/greensock/gsap-skills --skill gsap-core gsap-react gsap-timeline gsap-scrolltrigger gsap-plugins gsap-utils gsap-performance --agent antigravity -y

# 3. Install official 21st.dev skill into workspace
npx -y skills add https://21st.dev/.well-known/skills/21st/SKILL.md --skill 21st --agent antigravity -y

# 4. Install official MotionSites skill into workspace
npx -y skills add https://github.com/Motionsites-AI/claude-skill --skill motionsites-web-builder --agent antigravity -y

# 5. Clone official Unsloth repository into isolated tools directory (no deps installed)
New-Item -ItemType Directory -Force -Path "c:\Users\sahil\Desktop\Warrior Gym\tools" | Out-Null
git clone --depth 1 https://github.com/unslothai/unsloth.git "c:\Users\sahil\Desktop\Warrior Gym\tools\unsloth"
```

*(Note: During CLI inspection, running `npx -y @21st-dev/cli install-skill --help` unexpectedly ignored `--help` and wrote `21st/SKILL.md` to `~/.claude/skills/21st`, `~/.cursor/skills/21st`, and `~/.codex/skills/21st`. All three directories were immediately deleted and verified absent.)*

### Installed Skills & Configurations Map
| Item | Type | Installed Location |
| :--- | :--- | :--- |
| `21st` | Antigravity Workspace Skill | `.agents/skills/21st/SKILL.md` |
| `design-taste-frontend` | Antigravity Workspace Skill | `.agents/skills/design-taste-frontend/SKILL.md` (+ `scripts/`, `assets/`, `library/`, `references/`) |
| `gsap-core` | Antigravity Workspace Skill | `.agents/skills/gsap-core/SKILL.md` |
| `gsap-performance` | Antigravity Workspace Skill | `.agents/skills/gsap-performance/SKILL.md` |
| `gsap-plugins` | Antigravity Workspace Skill | `.agents/skills/gsap-plugins/SKILL.md` |
| `gsap-react` | Antigravity Workspace Skill | `.agents/skills/gsap-react/SKILL.md` |
| `gsap-scrolltrigger` | Antigravity Workspace Skill | `.agents/skills/gsap-scrolltrigger/SKILL.md` |
| `gsap-timeline` | Antigravity Workspace Skill | `.agents/skills/gsap-timeline/SKILL.md` |
| `gsap-utils` | Antigravity Workspace Skill | `.agents/skills/gsap-utils/SKILL.md` |
| `motionsites-web-builder` | Antigravity Workspace Skill | `.agents/skills/motionsites-web-builder/SKILL.md` (+ `examples/`, `media/`, `references/`, `scripts/`) |
| Skills Lockfile | Skill Pinning Metadata | `skills-lock.json` |
| Workspace MCP Config | Antigravity Workspace MCP | `.agents/mcp_config.json` (`shadcn`, `21st`) |
| Unsloth Reference Repo | Isolated Reference Clone | `tools/unsloth/` |

### Packages / CLIs Status
- **Project npm packages installed in Warrior Gym:** None (intentionally deferred to Stage 1 project initialization).
- **CLIs verified via `npx`:**
  - `shadcn` `4.24.1` (working; powers React Bits registry & MCP)
  - `@21st-dev/cli` `1.19.0` (working; `find`/`get` require auth; `check` runs locally)
  - `@designcodeio/threeui-cli` `0.1.0` (working `--help`; `add` requires ThreeUI Pro OAuth)
  - `skills` `1.10.1` (working; installed all 10 workspace skills cleanly)
  - `jsrepo` `3.8.5` (failed on this Windows host — see Section 8)

---

## 5. Verification Results

| Check | Result | Observed Evidence |
| :--- | :--- | :--- |
| **Skill Files & Frontmatter** | **PASS** (10/10) | All 10 `.agents/skills/*/SKILL.md` files verified present with valid YAML `name` and `description`. |
| **Antigravity Skill Discovery** | **PASS** (10/10) | All 10 workspace skill paths appear automatically in Antigravity's active `<skills>` registry; `npx -y skills list` lists all 10 under `Antigravity` (`npx -y skills list -g` confirms 0 global skills). |
| **Workspace MCP Config (`shadcn`)** | **PASS** | Spawned `cmd /c npx -y shadcn@latest mcp` directly from `.agents/mcp_config.json`; `initialize` returned `shadcn v1.0.0`, `tools/list` returned 7 tools (`get_project_registries`, `list_items_in_registries`, `search_items_in_registries`, `view_items_in_registries`, `get_item_examples_from_registries`, `get_add_command_for_items`, `get_audit_checklist`). |
| **Workspace MCP Endpoint (`21st`)** | **PASS (Auth Ready)** | `POST https://21st.dev/api/mcp` returned `HTTP/1.1 401 Unauthorized` with `Www-Authenticate: Bearer resource_metadata="https://21st.dev/.well-known/oauth-protected-resource/api/mcp"` (ready for OAuth 2.1 DCR sign-in). |
| **React Bits Registry Endpoint** | **PASS** | `GET https://reactbits.dev/r/SplitText-TS-TW.json` returned `HTTP/1.1 200 OK` with valid shadcn registry component JSON. |
| **Unsloth Clone Integrity** | **PASS** | `git -C tools/unsloth remote -v` points to `https://github.com/unslothai/unsloth.git`; `HEAD` is `5ba6ae8`; working tree is clean; zero Python/CUDA installs executed. |
| **Global & Cross-Project Isolation** | **PASS** | `C:\Users\sahil\.gemini\config\mcp_config.json` remains 0 bytes; accidental `~/.claude`, `~/.cursor`, `~/.codex` `21st` folders verified removed (`False`); existing plugins untouched. |
| **No App / Website Created** | **PASS** | Workspace root contains only `.agents/`, `tools/`, `skills-lock.json`, and `WARRIOR_GYM_STAGE_0_SETUP_REPORT.md`. |

---

## 6. Resource Readiness Matrix

### Ready to Use Immediately (Free / Local / Open-Source)
1. **TasteSkill (`design-taste-frontend`):** Installed in `.agents/skills/design-taste-frontend/` with Node 24 + Chrome/Edge verified.
2. **GSAP + `@gsap/react` Skills:** 7 official skills installed in `.agents/skills/gsap-*`; 100% free Standard License covers all plugins for commercial Warrior Gym SaaS.
3. **React Bits Free Library + `shadcn` MCP:** Registry verified live; `shadcn` MCP configured and verified in `.agents/mcp_config.json` (activates automatically once `components.json` is added in Stage 1).
4. **ThreeUI Community (`@designcodeio/threeui`):** Free MIT npm package (`v1.2.0`) ready to `npm install` in Stage 1+ if 3D/WebGL elements are selected.
5. **MotionSites Free Skill (`motionsites-web-builder`):** Installed in `.agents/skills/motionsites-web-builder/` with 16 free designs, 76 backgrounds reference, and 55+ motion technique guides.
6. **21st.dev Local Checker (`21st check`) & Skill (`21st`):** Installed in `.agents/skills/21st/`; offline code-check CLI works without auth.
7. **Unsloth Repository (`tools/unsloth/`):** Cloned and isolated for reference.

### Requires Authentication, Manual Setup, or Paid Access
| Resource | Requirement | Details |
| :--- | :--- | :--- |
| **21st.dev MCP & CLI (`find`, `get`)** | **Free Account Auth** (Paid optional for >2/day or AI) | Configured in `.agents/mcp_config.json`, but requires signing in via Antigravity (`/mcp` -> `21st` -> **Authenticate**) or `npx @21st-dev/cli login` / `API_KEY_21ST`. Free tier allows 2 code retrievals/day; `create` (21st AI) requires Builder + AI credits. |
| **ThreeUI Pro (`@designcodeio/threeui-cli`, ThreeUI MCP)** | **Paid ThreeUI Pro Subscription + OAuth** | `https://threeui.com/api/mcp` and `npx @designcodeio/threeui-cli add <pro-slug>` fail closed without an active Pro entitlement. Not configured/purchased. |
| **React Bits Pro (`@reactbits-pro`, Pro Agent Kit)** | **Paid License** | Separate paid registry at `pro.reactbits.dev`. Not purchased or configured per Stage 0 rules. |
| **MotionSites MCP (`studio.motionsites.ai/api/mcp`)** | **Paid Plan + OAuth** | Full prompt catalog & background videos require MotionSites Unlimited/paid access. Not configured. |
| **TasteSkill Optional `ffmpeg` / MotionSites Optional Playwright** | **Optional Local Install** | TasteSkill WebP/phone-crop helpers use `ffmpeg` if desired; MotionSites `scripts/shoot.py` uses Python Playwright (Antigravity's built-in browser/Chrome/Edge + TasteSkill's Node Chrome scripts already cover screenshot checks without Python). |

---

## 7. Remaining Manual Actions (Before or During Stage 1)

1. **Authenticate 21st.dev (Recommended, Free Tier Available):**
   - In Antigravity IDE / App / CLI: open **Customizations → MCP Servers** (or run `/mcp` in CLI), select `21st`, and click **Authenticate** to complete OAuth 2.1 browser sign-in.
   - Alternatively, for CLI usage, run `npx @21st-dev/cli login` or generate a key at `https://21st.dev/mcp` and configure it locally (never commit keys to git).
2. **Reload MCP Servers in Antigravity:**
   - Reload or reopen the **Warrior Gym** workspace in Antigravity so `.agents/mcp_config.json` spawns `shadcn` and registers `21st`.
3. **Paid Upgrades (Optional — Only if Needed Later):**
   - Only acquire ThreeUI Pro, MotionSites Unlimited, 21st Builder, or React Bits Pro if Stage 1+ design requirements explicitly outgrow the free open-source catalogs.

---

## 8. Compatibility, Dependency & Windows Platform Notes

1. **`jsrepo` Blocked by Windows Application Control Policy:**
   - Running `npx -y jsrepo@latest --version` failed with `An Application Control policy has blocked this file: @oxc-parser/binding-win32-x64-msvc/parser.win32-x64-msvc.node`.
   - **Resolution / Fix:** Use **`npx shadcn@latest add ...`** and the configured **`shadcn` MCP server** for React Bits components instead of `jsrepo`. `shadcn@4.24.1` executes cleanly with zero policy blocks.
2. **Windows Node.js `spawn EINVAL` for `.cmd` Executables:**
   - Node.js v24 on Windows throws `EINVAL` when spawning `.cmd` wrappers (`npx`, `npx.cmd`) directly with `shell: false`.
   - **Resolution Applied:** `.agents/mcp_config.json` invokes `shadcn` MCP via `"command": "cmd", "args": ["/c", "npx", "-y", "shadcn@latest", "mcp"]`, verified to initialize cleanly with `shell: false`.
3. **Animation Library Discipline (Avoiding Bloat & Conflicts):**
   - React Bits and 21st.dev include some components built on `motion` (Framer Motion) alongside GSAP-based components. For Warrior Gym, standardize on **GSAP + `@gsap/react`** as the primary animation engine and prefer CSS/Tailwind or GSAP-powered React Bits/21st components rather than mixing competing runtime animation engines unnecessarily.
4. **Skill Size / Context Budget Note:**
   - `design-taste-frontend/SKILL.md` is `31,351` bytes (`382` lines), which exceeds Antigravity's `24,000`-byte preloaded warning threshold if ever preloaded, though it reads completely in a single `read_file` call (limit: `46,080` bytes / `800` lines) via Antigravity's on-demand progressive disclosure.
5. **Unsloth Studio License Isolation:**
   - `tools/unsloth/studio/` is **AGPL-3.0**. Keep `tools/unsloth/` strictly outside the Warrior Gym application bundle and do not copy AGPL-licensed files into proprietary application source code.

---

## 9. Recommended Next Steps (Stage 1 — On Your Approval)

When you give the green light to begin **Stage 1**:
1. Initialize a clean **React + Vite + TypeScript + Tailwind CSS** project in `c:\Users\sahil\Desktop\Warrior Gym` (keeping `tools/` and `.agents/` ignored/excluded from build outputs as appropriate).
2. Install the core runtime animation packages: `npm install gsap @gsap/react` (plus `@designcodeio/threeui` only if/when a purposeful 3D module is designed).
3. Initialize `components.json` with the `@react-bits` registry mapping (`"https://reactbits.dev/r/{name}.json"`) so the `shadcn` MCP server and CLI can immediately search and install free React Bits and shadcn primitives.
4. Establish Warrior Gym's design tokens, information architecture, and anti-slop layout rules using `design-taste-frontend` and `21st` before writing pages or dashboard components.
