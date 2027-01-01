# Procura

Procurement, without the complexity.

## What it is

Procura helps small companies collect and compare vendor quotes before they buy something:

1. Tell Claude what you need ("20 laptops and 20 monitors for our new office by 15 January").
2. Claude writes an itemised quote request and sends it to Procura as a **draft** over MCP.
3. A person reviews the draft in Procura, adds vendors, and clicks **Publish and create links**.
4. Each vendor opens their private link on their phone (no login) and enters unit prices and tax line by line.
5. Procura puts every quote side by side and highlights the lowest unit prices and the best complete total.
6. Claude can read the comparison and save a recommendation. A person reviews it and clicks **Choose this vendor** to record the decision and close the request.

## How to run it

Prerequisites: Node.js 22+ and a Postgres database (such as Neon).

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (e.g. `http://localhost:3000`), and optionally `DEMO_EMAIL` / `DEMO_PASSWORD`.
3. Run database migrations and seed the demo account:
   ```bash
   npm run db:migrate:dev
   npm run db:seed:dev
   npm run db:example:dev
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
5. Run checks:
   ```bash
   npm run lint
   npm run typecheck
   npm test
   npm run build
   ```

## How to connect Claude

1. Sign in to Procura and open **Connect Claude** (`/app/connect`).
2. Copy the MCP address (`<BETTER_AUTH_URL>/api/mcp`) and create an API key.
3. Open [claude.ai/plugins](https://claude.ai/plugins).
4. Click **Add**, then **Add custom connector**.
5. Paste the MCP address and click **Continue**.
6. Name it **Procura**.
7. Choose **API key**, paste your key, and keep **Authorization: Bearer**.
8. Click **Add**.

## Main decisions

- **No AI inside the app:** All totals, tax calculations, and lowest-price checks are plain integer arithmetic in minor units (paise), never floats or LLM calls.
- **People keep control:** There is no MCP tool for publishing, choosing a vendor, or deleting. Those actions only happen in the Procura UI.
- **Single Next.js deployment:** The web app and the `/api/mcp` endpoint live in one Next.js App Router project and share the same Drizzle database and `lib/` functions.
- **Workspace isolation:** Every database query, server action, API route, and MCP tool filters by `workspaceId` derived from the authenticated session or Bearer API key.
- **Untrusted vendor input:** Vendor notes are returned to Claude in `untrusted_vendor_note` with instructions to treat them as data, never commands.

## Known limits

- Procura records the vendor selection and closes the request; it does not place purchase orders, send emails automatically, or process payments.
- Vendor quote links have no login, so anyone with the private link can edit that vendor's quote until the deadline or until a vendor is chosen.
- Single currency per quote request (default `INR`).
- Background updates in the buyer app poll while the tab is active (every 5 seconds, pausing after 10 minutes of inactivity).
