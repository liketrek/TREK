# Security and threat model (agent-facing)

The root `SECURITY.md` covers vulnerability disclosure. This file records what we protect and what we accept when making changes.

## Assets worth protecting
- Personal travel plans, journals, budgets, uploaded files (`uploads/`), and user credentials/API keys (AI, maps, MCP).
- Session/auth tokens and per-trip sharing permissions (real-time collaborators).

## Trust boundaries
- Untrusted: other collaborators' input, shared-link visitors, uploaded files, MCP clients, third-party API responses.
- Trusted: the self-hosting operator and the server process. Self-hosted, typically single-tenant behind the operator's reverse proxy.

## In scope
Authz between trips/users, origin/CORS and websocket auth, upload handling, SSRF via URL fetchers, XSS in rendered journal/notes, secret leakage in logs/screenshots.

## Rules for agents
- Never disable auth/origin checks, change ports, or switch to a personal database to get a test or capture working; use the isolated `CI=1` E2E stack.
- Keep credentials and personal travel data out of screenshots, logs, and fixtures.
- Don't add network calls to third parties without noting them in the PR.
