# MyProfile — Multi-Tenant Portfolio & CV Builder Platform

A full-stack multi-tenant portfolio, interactive CV builder, and document studio built with **Vue 3 + TypeScript + Tailwind CSS v4 + Tiptap / ProseMirror** on the frontend and **Java 21 + Spring Boot 3.4.5 + Spring Security (JWT & Google OAuth2) + PostgreSQL + Flyway** on the backend, packaged with **Docker Compose** and **Nginx**.

---

## Features

- **Multi-Tenant Public Pages & Social Previews**:
  - Personal workspaces (`/@username/edit`), dedicated page editor routes (`/@username/:slug/edit`, `/editor/:pageId`), and public shareable URLs (`/@username`, `/@username/:slug`).
  - Server-rendered OpenGraph previews (`/api/public/og/home`, `/api/public/og/u/{username}`, `/api/public/og/u/{username}/{slug}`), view counter, per-page contact inbox, and instant Vietnamese (`vi`) / English (`en`) switching.
- **Word-Like Tiptap Document & Block Editor (`EditorView`)**:
  - Top formatting toolbar (`WordRibbon`), inline text-selection bubble menu, and block settings inspector (`BlockSettingsPanel`).
  - Rich custom blocks: `BoxBlock` (resizable cards/banners), `ColumnsBlock` & `ColumnCell` (live splitter handles), `StyledTable` (resizable columns, row hover controls, striped/grid/horizontal styles), `DividerBlock`, `SkillBarBlock`, `BadgeListBlock`, `LinkButtonBlock`, and `ResizableImage`.
  - **Multi-Block Selection & Smart Frame Operations**:
    - Select multiple blocks via `Ctrl/Cmd + Click`, `Shift + Click` (contiguous range), block checkboxes on Canvas or 2-level Outline (`DocEditorSidebar`), or keyboard `Esc` + `Shift + ↑/↓`.
    - **Wrap / Merge Frames** (flattens nested `boxBlock`s into one clean frame without double-nesting), **Unwrap Frames** (automatically strips invisible light text marks when removing a dark background box), **Convert to Columns**, and **Bulk Delete** — all executed in single ProseMirror transactions for 1-step Undo (`Ctrl + Z`) + toast undo.
- **CV Import & AI Copilot**:
  - Client-side PDF (`pdfjs-dist`) and HTML CV parsing (`pdfCvParser`, `htmlCvParser`, `cvToTiptap`).
  - AI Copilot endpoints (`/api/ai/parse-cv`, `/api/ai/translate-doc`, `/api/ai/build-page`) routed to any OpenAI-compatible provider with AES-256 encrypted API key storage (`SecretCryptoService`).
- **A4 & Web Layouts + Clickable PDF Export**:
  - Switch between A4 paper (with live page-break guides), Standard/Wide/Custom web widths, paper vs. transparent surface themes, and export PDFs via `jsPDF` / `html-to-image` + `@media print` rules.
- **Authentication, Security & SuperAdmin Console (`/admin`)**:
  - Email/username + password JWT auth, optional Google OAuth2 Sign-In, Forgot/Reset Password via SMTP, rate limiting (`RateLimitFilter`), HTML sanitization, and production startup security validation (`ProductionSecretGuard`).
  - SuperAdmin dashboard to manage users, pages, featured templates, Home page configuration, AI router settings & live test, and dynamic Feature Flags (AI Copilot, CV Import, AI Translate, PDF Export, Maintenance Mode).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | Vue 3, TypeScript, Vue Router, Vite, Tailwind CSS v4, Tiptap (`@tiptap/vue-3`, `@tiptap/pm`), Lucide Icons (`@lucide/vue`), `pdfjs-dist`, `jsPDF`, `html-to-image` |
| **Backend** | Java 21, Spring Boot 3.4.5, Spring Web, Spring Data JPA, Spring Security, Spring Mail, JJWT (`0.12.6`), Bean Validation |
| **Database & Migrations** | PostgreSQL 16 (production/Docker), Flyway (`V1`–`V8`), H2 (integration tests) |
| **Containerization & Proxy** | Docker, Docker Compose, Nginx (`/api/` reverse proxy + SPA fallback) |

---

## Project Structure

```text
my-profile/
├── backend/
│   ├── src/main/java/dev/quang/portfolio/
│   │   ├── controller/       # Public, OG, Auth, Page, Node, File, AI, Admin, SuperAdmin controllers
│   │   ├── dto/              # Request/Response records & DTOs
│   │   ├── entity/           # JPA entities (User, Page, ContentNode, UploadedFile, ContactMessage, SystemSetting, ...)
│   │   ├── repository/       # Spring Data JPA repositories
│   │   ├── security/         # JWT auth filter, rate limiter, AES SecretCryptoService, security config
│   │   └── service/          # Page/Node/AI services, FeatureFlags, HomeConfig, GoogleTokenVerifier, Seeders
│   ├── src/main/resources/
│   │   ├── application.yml
│   │   └── db/migration/     # Flyway SQL migrations (V1__init_schema.sql .. V8__system_settings.sql)
│   ├── src/test/             # Spring Boot integration & crypto tests (H2 + Flyway)
│   ├── Dockerfile
│   └── pom.xml
├── src/
│   ├── components/
│   │   ├── doc-editor/       # DocumentCanvas, WordRibbon, DocEditorSidebar, BlockSettingsPanel
│   │   ├── editor/           # AiBuilderPanel, ImportCvModal
│   │   ├── home/             # FeatureBentoSection, HeroStudioPreview, HowItWorksSection
│   │   ├── nodes/            # NodeRenderer (public legacy node rendering) & field controls
│   │   └── pages/            # PublicPageShell, PageSettingsModal, AccountSettingsModal, PublishShareModal, AuthModal
│   ├── composables/          # useAuth, useFeatureFlags, useI18n, useNodes, useCanvasLayout, useModalEffects
│   ├── editor/
│   │   ├── extensions/       # BoxBlock, ColumnsBlock, ColumnCell, StyledTable, MultiBlockSelection, etc.
│   │   ├── views/            # Vue NodeView components (BoxBlockView, ColumnsBlockView, SkillBarView, ...)
│   │   ├── createDocumentEditor.ts
│   │   ├── documentPresets.ts
│   │   ├── documentUtils.ts
│   │   └── editorState.ts
│   ├── router/               # Vue Router routes & auth/super-admin guards
│   ├── services/             # api, pageApi, nodeApi, aiApi, superAdminApi
│   ├── types/                # saas.ts, node.ts, profile.ts
│   ├── utils/                # cvImporter, cvToTiptap, htmlCvParser, pdfCvParser, pdfExporter, pageTheme, sanitizeHtml
│   └── views/                # HomeView, AuthView, DashboardView, EditorView, PublicPageView, SuperAdminView
├── .env.example
├── docker-compose.yml
├── Dockerfile
├── nginx.conf
├── package.json
└── vite.config.ts
```

---

## Quick Start (Docker Compose)

1. **Create your environment file** from the template:
   ```bash
   cp .env.example .env
   ```

2. **Production Security Checklist (must update in `.env` before deploying):**
   - `APP_ADMIN_PASSWORD`: replace the default password with a strong password.
   - `APP_JWT_SECRET`: set a random secret key (minimum 32 characters).
   - `APP_ENCRYPTION_KEY`: set a dedicated AES-256 key for encrypting stored AI API keys (falls back to `APP_JWT_SECRET` if omitted).
   - `APP_FRONTEND_URL` & `APP_CORS_ORIGINS`: set to your production domain(s).
   - `SMTP_HOST` / `SMTP_USERNAME` / `SMTP_PASSWORD` / `APP_MAIL_FROM`: configure if using Forgot/Reset Password emails.
   - `AI_API_BASE_URL` / `AI_API_KEY` / `AI_MODEL`: point to your production OpenAI-compatible AI endpoint (note: `docker-compose.yml` defaults `AI_API_BASE_URL` to `http://host.docker.internal:20128/v1`), or configure them later in `/admin`.

3. **Build and start all services** (`postgres`, `backend`, `frontend`):
   ```bash
   docker compose up --build -d
   ```

4. **Verify the deployment**:
   - **Web App (Nginx):** `http://localhost:3005`
   - **Backend Healthcheck:** `http://localhost:8080/api/health`
   - **SuperAdmin Console:** `http://localhost:3005/admin`

5. **Stop services**:
   ```bash
   docker compose down
   ```
   *(Add `-v` if you also want to remove the `pg_data` PostgreSQL volume.)*

---

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `POSTGRES_DB` | `portfolio` | PostgreSQL database name |
| `POSTGRES_USER` | `portfolio` | PostgreSQL username |
| `POSTGRES_PASSWORD` | `portfolio_secret` | PostgreSQL password |
| `APP_ADMIN_USERNAME` | `admin` | Initial admin username |
| `APP_ADMIN_PASSWORD` | `change_me_strong_password` (`.env.example`) / `admin123` (compose fallback) | Initial admin password — change before production deploy |
| `APP_JWT_SECRET` | *(32+ char dev key)* | HMAC secret key for signing JWTs |
| `APP_ENCRYPTION_KEY` | *(empty)* | Optional AES-256 key for encrypting DB settings (e.g. `AI_API_KEY`) |
| `AI_ENABLED` | `true` | Enable/disable AI Copilot features |
| `AI_API_BASE_URL` | `http://localhost:20128/v1` (`http://host.docker.internal:20128/v1` in Docker) | Base URL of OpenAI-compatible chat completions API |
| `AI_API_KEY` | *(empty)* | Fallback API key for AI router (also configurable in `/admin`) |
| `AI_MODEL` | `kr/claude-sonnet-4.5` | Default AI model identifier |
| `APP_GOOGLE_CLIENT_ID` | *(empty)* | Google OAuth2 Client ID (leave empty to disable Google Sign-In) |
| `APP_FRONTEND_URL` | `http://localhost:3005` | Public frontend base URL (used in password reset emails) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_AUTH`, `SMTP_STARTTLS`, `APP_MAIL_FROM` | *(empty / `587`)* | Optional SMTP configuration for password reset emails |
| `APP_CORS_ORIGINS` | `http://localhost:3005,...` | Comma-separated allowed CORS origins |
| `BACKEND_BIND_IP`, `BACKEND_PORT`, `FRONTEND_PORT` | `127.0.0.1`, `8080`, `3005` | Host bind IP and ports for backend & Nginx frontend |

---

## Local Development

### Prerequisites
- **Node.js** 20+ & `npm`
- **Java 21** & **Maven**
- **PostgreSQL 16** (or run just the DB container via `docker compose up -d postgres`)

### Backend
```bash
cd backend

# Run tests (uses in-memory H2 + Flyway)
mvn test

# Run the Spring Boot server (connects to PostgreSQL on localhost:5432)
mvn spring-boot:run
```

### Frontend
```bash
# Install dependencies
npm install

# Start Vite dev server (proxies /api -> http://localhost:8080)
npm run dev

# Type-check only
npm run typecheck

# Run frontend unit tests (Vitest)
npm test

# Production build (type-check + Vite bundle)
npm run build
```

*(On Windows PowerShell, use `npm.cmd` if `npm` script execution is restricted.)*

---

## API Overview

### Public & Social OG Endpoints
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service health status |
| `GET` | `/api/public/feature-flags` | Public feature flags & maintenance state |
| `GET` | `/api/public/home-config` · `GET /api/public/home` | Public landing configuration & primary portfolio data |
| `GET` | `/api/public/u/{username}` · `GET /api/public/u/{username}/{slug}` | Fetch public user profile & published page |
| `GET` | `/api/public/templates` | List public template pages |
| `POST` | `/api/public/pages/{pageId}/contact` | Submit a contact form message to a page |
| `GET` | `/api/public/og/home` · `/api/public/og/u/{username}` · `/api/public/og/u/{username}/{slug}` | OpenGraph metadata previews |
| `GET` | `/api/public/sitemap.xml` · `/api/public/robots.txt` | Dynamic XML sitemap of public pages & crawler rules (also proxied at `/sitemap.xml` & `/robots.txt`) |
| `GET` | `/api/files/{id}` | Retrieve an uploaded file by ID |

### Authentication (`/api/auth`)
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/auth/google-config` | Check Google OAuth2 client configuration |
| `POST` | `/api/auth/register` · `POST /api/auth/login` · `POST /api/auth/google` | Register, login, or sign in with Google |
| `GET` | `/api/auth/me` · `PUT /api/auth/profile` · `PUT /api/auth/password` | Get/update profile & password *(JWT required)* |
| `POST` | `/api/auth/forgot-password` · `POST /api/auth/reset-password` | Request and complete password reset |

### Workspace, Pages, Nodes, Files & AI *(Authenticated)*
| Area | Endpoints |
| --- | --- |
| **My Pages & Inbox** | `GET/POST /api/my/pages` · `GET/PUT/DELETE /api/my/pages/{pageId}` · `POST /api/my/pages/{pageId}/duplicate` · `GET /api/my/pages/{pageId}/messages` · `PATCH /api/my/messages/{id}/read` · `DELETE /api/my/messages/{id}` |
| **Page Nodes** | `POST/PUT/DELETE` under `/api/my/pages/{pageId}/nodes` (including `reorder`, `changes`, `import`) |
| **Files** | `POST /api/upload` · `GET /api/my/files` · `DELETE /api/files/{id}` |
| **AI Copilot** | `GET /api/ai/status` · `POST /api/ai/parse-cv` · `POST /api/ai/translate-doc` · `POST /api/ai/build-page` |
| **SuperAdmin** | `/api/super-admin/overview` · `users` · `pages` · `ai-config` (`/test`) · `home-config` · `feature-flags` |
