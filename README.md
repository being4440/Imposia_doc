# Imposia Doc

### deployed link : https://imposiadoc.vercel.app/

**A beginner-friendly, browser-local PDF-to-print studio for turning regular multi-page PDFs into print-ready sheets with step-by-step cutting and paper-stacking guides.**

Imposia Doc is built for independent creators, small stationery businesses, students, and anyone printing their own **journals, planners, diaries, zines, and workbooks** at home—without needing to learn professional prepress jargon or create an account.

---

## Why This Was Made

Most PDF tools assume you either want to print one full-size page per sheet, or that you already understand commercial prepress concepts like *N-up imposition*, *Z-row vs. S-snake reading order*, *duplex tumble axes*, and *cell coordinate transformations*.

Beginners and indie makers trying to print an A5 planner, an A6 pocket notebook, or a custom-sized workbook on standard A4 or A3 paper usually hit the same frustrating wall:

- Printer driver "Multiple pages per sheet" settings do not guide you on **how to cut the stack** or **how to merge the cut piles** back into pages `1 → N`.
- Double-sided (duplex) printing routinely produces **upside-down backs**, **swapped left/right fronts and backs**, or **jumbled page sequences** after cutting.
- Trial-and-error wastes paper, ink, and time—and cloud PDF tools force sign-ups or upload private documents to third-party servers.

**Imposia Doc was made to make home and studio printing effortless, visual, private, and reliable.**

---

## What Problem It Solves

| Common Home Printing Problem | How Imposia Doc Solves It |
| --- | --- |
| **Confusion over print layouts** ("Which N-up mode? Landscape or portrait?") | Automatically calculates optimal sheet orientation, rows/columns, scaling, and page placement from two simple choices: **finished page size** and **printing paper size**. |
| **Jumbled pages after double-sided printing** | Uses a single deterministic `ComputedPlan` for front-side placement, duplex back-side mirroring (`long-edge` / `short-edge` flip), and rotation compensation so every physical sheet aligns front-to-back. |
| **Not knowing how to cut or stack sheets** | Generates **print-only cut ticks** on the PDF, plus an interactive **Visual Cutting Guide** and **Paper Playbook** showing exact cut lines and which cut stack goes on top of which to end in `1, 2, 3 … N` reading order. |
| **Finding layout mistakes only after wasting paper** | Includes a full **Print Preview Studio** with high-DPI PDF.js rendering, front/back side-by-side duplex comparison, individual cell inspection, and automated **10-point PDF validation** before you ever click Print or Download. |
| **Privacy & friction** | **No login, no sign-up, no account required.** Imposition, preview rendering, validation, and session recovery happen locally in your browser. |

---

## Built to Be Beginner-Friendly

Every part of the workflow is designed so first-time users can succeed on their first print run:

- **Zero Prepress Jargon in Simple Mode**: You never have to touch N-up math, reading orders, or coordinate transforms. Just pick:
  1. **Upload your PDF** (or try the built-in 16-page educational sample)
  2. **Final page size** (`A5`, `A6`, `A7`, or `Custom` in mm)
  3. **Printing paper** (`A4`, `A3`, or `Custom` in mm)
  4. **Single-sided** or **Double-sided**
- **Exact Printer Settings in Plain English**: Tells you whether to choose **Flip on Long Edge** or **Flip on Short Edge**, **100% / Actual Size** scaling, and the exact paper orientation in your printer dialog.
- **Interactive 16-Page Demonstration & Paper Playbook**: Learn how imposition works *before* uploading your own file using a color-coded 16-page educational PDF (`01`–`16`) with animated cutting and hand-picking stack animations across **A6 on A4 (4-up)**, **A5 on A4 (2-up)**, and **Custom 85 × 98 mm on A4 (6-up)**.
- **Optional Advanced Settings**: Tucked neatly out of the way for experienced users who want manual control over grid rows/columns, margins, gutters, cut marks, rotation, flip edge, or custom cell ordering.

---

## Key Features

### 1. Guided 4-Step Studio & PDF Upload Workspace
- Drag-and-drop or browse multi-page PDFs with client/server size and structure checks.
- Handles encrypted/password-protected PDFs and reports corrupted or unsupported files cleanly.
- Displays page count, dimensions in millimetres, orientation, mixed-size warnings, and visual thumbnails (first, middle, last, and grid previews).

### 2. Print Preview Studio
- **True Output Inspection**: Renders the *actual generated print-ready PDF* (`pdfjs-dist` HiDPI canvas rendering—not a static mockup).
- **Mode A (Sheet Preview)** & **Mode B (Individual Cell Inspection)**: Inspect full sheets or click any cell to inspect placement, margins, and alignment.
- **Duplex Front / Back / Side-by-Side Comparison**: Verify physical front-to-back pairing on every sheet.
- **Viewer-Only Overlays**: Toggle page numbers and cutting coordinate overlays on screen without burning labels onto your printable PDF.
- **10-Point Automated Validation**: Checks output readability, page count parity, missing/duplicated source pages, physical sheet dimensions, placement bounds, overlap, duplex pairing, and intentional blank padding slots (`Ready to print`, `Warning — review recommended`, or `Error — generation needs correction`).
- **Outdated Preview Detection**: Alerts you if you changed settings after generating and lets you regenerate in one click.
- **Session Persistence**: Automatically saves your active studio session to browser **IndexedDB** so refreshing the page does not lose your work.

### 3. Visual Results, Cutting Guide & Paper Playbook
- Step-by-step cutting sequence (`Horizontal` / `Vertical` cuts in exact order).
- Unique **Stack Identities** (`Stack A`, `Stack B`, `Stack C`, `Stack D`, …) with distinct border styles and colors so you can visually track each cut pile from sheet to finished book.
- Animated **Paper Playbook** that derives every pick/stack move directly from the real `ComputedPlan` mapping—never hardcoded.

---

## How It Is Made (Architecture & Engineering)

Imposia Doc combines a browser-first PDF engine with a lightweight Express + Vite application server:

### Tech Stack
- **Frontend**: React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`, `motion`
- **Browser PDF Imposition**: `pdf-lib` (`^1.17.1`)
- **Browser PDF Rendering & Text/Thumbnail Extraction**: `pdfjs-dist` (`^6.5.438`)
- **Server & Tooling**: Node.js, Express 4, Multer 2 (temporary upload parsing with cleanup), Vite 8, `tsx`

### Core Engineering Principles

1. **Single Source of Truth (`ComputedPlan`)**
   - `src/utils/impositionEngine.ts` computes one deterministic `ComputedPlan` containing physical sheet dimensions in points and millimetres, grid layout (`cols × rows`), cell bounding boxes (`BoxPt`), duplex back-side transformations, rotation compensations, cutting lines, and stack collation summaries.
   - The generated PDF bytes, Print Preview Studio, Visual Cutting Guide, Paper Tutorials, and Playbook Animator all consume this exact `ComputedPlan`—ensuring what you see on screen matches the downloaded PDF (`ImposiaDoc_<PageSize>_<PaperSize>_<Mode>_PrintReady.pdf`).

2. **Accurate PDF Geometry Handling (`CropBox` + `/Rotate` Compensation)**
   - Extracts each source page's `MediaBox`, `CropBox`, and clockwise `/Rotate` metadata (`0°`, `90°`, `180°`, `270°`).
   - Compensates coordinates and aspect ratios when embedding pages via `pdf-lib`, and guards against blank pages missing `/Contents` streams.

3. **Vector HiDPI Preview Engine & Caching**
   - `src/services/pdfPreviewEngine.ts` renders pages using `pdfjs-dist` scaled by `devicePixelRatio` with `IntersectionObserver` lazy thumbnails and an LRU cache so large multi-page PDFs stay fast and responsive.

4. **Browser-Local Processing + Optional Inspection API**
   - PDF imposition, validation (`src/utils/pdfValidation.ts`), and session persistence (`src/utils/sessionStorage.ts` via IndexedDB) run directly in the browser.
   - `server.ts` mounts `server/routes/pdfRoutes.ts` (`/api/health`, `/api/upload`, `/api/inspect`) using `server/pdfInspector.ts` to inspect uploaded PDF structure and limits, while also serving the Vite SPA (or `dist/` in production).
   - A parallel FastAPI/PyMuPDF inspection reference module lives in `backend/` for Python environments.

---

## Project Structure

```text
.
├── server.ts                          # Express server + Vite dev middleware / static dist host
├── server/
│   ├── pdfInspector.ts                # Server-side PDF inspection & limits
│   └── routes/pdfRoutes.ts            # /api/health, /api/upload, /api/inspect endpoints
├── backend/                           # Parallel FastAPI + PyMuPDF reference implementation
│   ├── app/
│   ├── tests/
│   └── requirements.txt
├── src/
│   ├── App.tsx                        # Top-level studio navigation & IndexedDB session hydration
│   ├── pages/Workspace.tsx            # Dedicated upload & document inspection workspace
│   ├── components/
│   │   ├── GuidedWizard.tsx           # 4-step beginner workflow + embedded interactive demo
│   │   ├── AdvancedSettingsPanel.tsx  # Optional fine-grained imposition controls
│   │   ├── ResultsView.tsx            # Print summary, cutting guide & preview/download actions
│   │   ├── VisualCuttingGuide.tsx     # Interactive sheet cutting diagram
│   │   ├── PaperTutorials.tsx         # Paper folding & stacking visual guides
│   │   ├── preview/                   # 3-pane Print Preview Studio & thumbnail sidebar
│   │   ├── demo/                      # 16-page educational demo & Paper Playbook animator
│   │   ├── upload/                    # Drag-and-drop PDF upload zone
│   │   ├── configuration/             # Page & paper size selection controls
│   │   └── document-preview/          # Source document overview & page thumbnails
│   ├── services/
│   │   ├── pdfPreviewEngine.ts        # PDF.js HiDPI canvas renderer & LRU thumbnail cache
│   │   └── pdfService.ts              # Client PDF inspection bridge
│   ├── types/
│   │   ├── document.ts                # Source document & inspection types
│   │   └── imposition.ts              # SimpleConfig, AdvancedConfig, ComputedPlan & validation types
│   └── utils/
│       ├── impositionEngine.ts        # Core imposition planner & pdf-lib output generator
│       ├── pdfValidation.ts           # 10-point output PDF validation & filename builder
│       ├── demoSamplePdf.ts           # 16-page color-coded educational PDF generator
│       ├── playbookSteps.ts           # Mapping-driven Paper Playbook step generator
│       ├── pdfThumbnails.ts           # PDF.js thumbnail & dimension utilities
│       └── sessionStorage.ts          # IndexedDB studio session persistence
└── tests/                             # Automated Node/tsx test suites (28 tests across 4 files)
    ├── pdfInspector.test.ts
    ├── impositionEngine.test.ts
    ├── pdfPreviewAndValidation.test.ts
    └── demoPlaybook.test.ts
```

---

## Getting Started

### Prerequisites
- **Node.js** (v20+ recommended) and **npm**

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional)
Copy `.env.example` if you need custom environment variables (note: PDF imposition works locally with no external API keys required):
```bash
cp .env.example .env
```

### 3. Run in Development
```bash
npm run dev
```
The Express + Vite server runs on `http://localhost:3000`.

### 4. Production Build & Start
```bash
npm run build
npm start
```

---

## Testing & Verification

Run the automated test suite (`28` tests covering PDF inspection, imposition sequencing & rotation math, PDF validation & preview metadata, and the 16-page demo Paper Playbook), TypeScript type-checking, and production build:

```bash
# Run all automated tests
npm test

# Type-check with TypeScript
npm run lint

# Build production bundle
npm run build
```
