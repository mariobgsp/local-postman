# Local Postman — Polish & Redesign Spec

Date: 2026-08-07
Status: Approved

## 1. Bugs to fix

1. **Response panes clipped.** `#response` is `overflow: hidden` with `display: flex; flex-direction: column`, but `.pane.active` is plain `display: block` with no flex growth, so long response bodies, headers, and console output overflow and are unreachable. Fix: the active pane becomes a flex child (`flex: 1; min-height: 0; display: flex`) and the `pre` inside fills and scrolls.
2. **`pm.variables.set()` ignored by templating.** `lib/executor.js` builds `vars` from `environment` + `globals` only, omitting the `variables` object the sandbox mutates. Pre-request local variables must be available to the request (Postman semantics). Fix: `envMap` merges environment, globals, and local variables (local takes precedence).
3. **GET/HEAD with a body throws.** `fetch` throws for GET/HEAD requests with a body. Fix: only attach `body` for methods that permit a request body (POST, PUT, PATCH, DELETE, OPTIONS).
4. **DELETE `/api/collections/:id` returns 204 for missing ids.** Fix: 404 with `{ error: 'Collection not found' }`.
5. **Status badge class handling.** `renderResponse` uses `statusEl.className = ...`, wiping other classes; switch to `classList.toggle`.
6. **Empty states missing.** Collections tree and history list show nothing when empty. Add muted empty-state copy.

## 2. Design — refined pro dev tool

- **Typography:** system UI stack for chrome (`-apple-system, "Segoe UI", Roboto, Inter, sans-serif`); `ui-monospace` stack for URL, body, response, scripts, KV values.
- **Palette (dark, no gradients):**
  - Background `#0d1015`, panel `#131720`, raised `#1a1f29`, hairline border `#242b38`
  - Text `#e6e9ef`, muted `#8b93a7`, faint `#5c6577`
  - Accent signal blue `#4f8cff`; send button Postman orange `#ff6c37`
  - Method badge colors: GET blue, POST green, PUT amber, DELETE red, PATCH violet, HEAD/OPTIONS gray
- **Structure:**
  - Topbar: brand glyph + wordmark, env chip selector with status dot, Variables button
  - Sidebar: hover-reveal actions, active-request highlight, method badges, empty states
  - Composer: method dropdown tinted per method, URL with focus ring, Send with `Ctrl+⏎` hint, Save
  - Request tabs: uppercase 11px letterspaced, hairline underline, active accent
  - Response: status pill (green/red), duration + size chips, JSON pretty/raw toggle, tests with pass/fail icons, custom scrollbars

## 3. New essentials (approved)

- **Ctrl+Enter** (Cmd+Enter on Mac) sends the request; **Ctrl+S** saves
- **Esc** closes the env modal / blurs and focuses URL when no modal open
- **Delete + rename** requests and folders in the tree (hover-reveal icon buttons)
- **Send button reflects last response**: green on 2xx, red on 4xx/5xx, neutral when idle/error
- **JSON pretty/raw toggle** on the response body pane (auto-pretty on 2xx JSON responses, toggleable)
- Custom checkbox styling in KV rows; slim custom scrollbars

## 4. Constraints

- Vanilla HTML/CSS/JS. No new dependencies.
- `npm test` must pass; extend `test/frontend.sim.js` to cover new behaviors (Ctrl+Enter send, delete/rename tree actions, pretty toggle).
- Files touched: `public/index.html`, `public/styles.css`, `public/app.js`, `lib/executor.js`, `lib/templating.js` (if needed), `server.js`, `test/frontend.sim.js`.
