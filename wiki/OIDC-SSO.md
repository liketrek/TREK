# OIDC / Single Sign-On

<!-- TODO: screenshot: OIDC provider configuration form in admin panel -->

## What OIDC gives you

OpenID Connect (OIDC) lets users log in with an existing identity provider (Google, Authentik, Keycloak, or any OIDC-compatible IdP) instead of a local email/password. On first SSO login, a TREK account is created automatically using the email from the provider.

## User flow

1. Click **"Sign in with SSO"** on the login page.
2. You are redirected to your identity provider's login page.
3. Authenticate and grant consent.
4. The provider redirects back to TREK at `GET /api/auth/oidc/callback`. If this is your first login, an account is created automatically (subject to registration settings).
5. The server issues a short-lived one-time code and redirects your browser to `/login?oidc_code=<code>`. The frontend immediately exchanges that code at `GET /api/auth/oidc/exchange?code=<code>` to obtain the session: the exchange sets the `trek_session` cookie and answers `{ "success": true }`. The same body still carries the session JWT as `token` for API clients; that field is deprecated and will be removed in a future major version.
   The code is only half of what the exchange needs: the callback also sets a one-minute `HttpOnly` cookie (`trek_oidc_exchange`) holding a secret that never appears in a URL, and the exchange requires both. A code copied out of the address bar, out of history, or out of a proxy log is therefore worthless in any other browser, and it is spent by the first attempt to redeem it whether that attempt succeeds or not. If your reverse proxy strips cookies on the way back from the identity provider, SSO login will fail here with `Invalid or expired code`.
6. Your `trek_session` cookie is set and you land on the dashboard.

If the sign-in fails, you are returned to the login page with a message: registration is disabled, the provider sent no email address, authentication failed, the session was invalid (try again), the provider has not confirmed your email address, or the sign-in could not be linked to the existing account with that email (ask your administrator to confirm the address, see [How an existing account gets linked](#how-an-existing-account-gets-linked)).

**Remember me.** The Remember-me switch on the login page is carried into SSO as a query flag on the login URL: `GET /api/auth/oidc/login?remember=1` (or `remember=0`), appended with `&` when an invite token is already present. Only `0` and `1` are accepted; any other value (and starting SSO from the register tab, where the switch is not shown) is treated as if the parameter were absent. The choice is held in the server-side login state, survives the provider round-trip and the one-time-code exchange, and decides both the session lifetime and the cookie lifetime:

| `remember` | Session lifetime | `trek_session` cookie |
|---|---|---|
| `1` | `SESSION_DURATION_REMEMBER` (default `30d`) | persistent, `maxAge` matches |
| `0` | `SESSION_DURATION` (default `24h`) | browser-session cookie, cleared when the browser closes |
| omitted | `SESSION_DURATION` (default `24h`) | persistent, `maxAge` matches |

In OIDC-only mode (password login disabled) there is no switch: both the SSO button and the automatic redirect to the provider always send `remember=1`, so SSO sessions get the `SESSION_DURATION_REMEMBER` lifetime. Tune that variable if you want shorter sessions on an OIDC-only instance.

If SSO sessions are dying at browser close, the login link is sending `remember=0`.

## Prerequisites

Set the following environment variables before starting the server:

| Variable | Required | Description |
|---|---|---|
| `APP_URL` | Yes | Default base URL for the OIDC redirect URI (e.g. `https://trek.example.com`). **Env var only, not configurable via the admin panel.** If it is unset, TREK falls back to the first `ALLOWED_ORIGINS` entry, and only if that one is missing or unparseable to `http://localhost:{PORT}`, which produces a redirect URI your IdP will reject. A scheme-less `ALLOWED_ORIGINS=trek.example.com` does not parse, so it ends up on localhost too. A set but unparseable `APP_URL` does not fall back: the server refuses to start with `Invalid environment configuration` naming `APP_URL`. |
| `OIDC_ISSUER` | Yes | Issuer URL of your identity provider. Must use HTTPS in production. |
| `OIDC_CLIENT_ID` | Yes | OAuth 2.0 client ID registered with your IdP. |
| `OIDC_CLIENT_SECRET` | Yes | OAuth 2.0 client secret. |

Register the following **redirect URI** with your identity provider:

```
<APP_URL>/api/auth/oidc/callback
```

For example, register `https://trek.example.com/api/auth/oidc/callback` for `APP_URL=https://trek.example.com`.

### Signing in from multiple hosts

If the native app connects over a LAN hostname, include both addresses in `ALLOWED_ORIGINS`, for example `ALLOWED_ORIGINS=https://trek.example.com,https://trek.lan`. Register `https://trek.lan/api/auth/oidc/callback` with the same IdP client as well. The IdP will reject sign-in from any host whose callback URI you haven't registered.

TREK uses the origin where sign-in started when its scheme, hostname and port match an entry in `ALLOWED_ORIGINS`. Otherwise it uses `APP_URL`. Returning to the same origin keeps the state cookie and the native app's saved return path available. If a reverse proxy terminates TLS, preserve the original `Host` header and forward `X-Forwarded-Proto: https`. TREK trusts one proxy hop by default in production.

## Optional environment variables

| Variable | Description |
|---|---|
| `OIDC_DISPLAY_NAME` | Label shown on the SSO button. Defaults to `SSO`. |
| `OIDC_ONLY` | Set to `true` to disable local password login and password registration. SSO login and SSO registration remain governed by their own toggles. This is an environment-variable-only setting and cannot be toggled at runtime via the admin panel. |
| `OIDC_ADMIN_CLAIM` | OIDC claim to inspect for admin role mapping. Defaults to `groups`. The claim value may be an array or a plain string. The claim only reaches TREK if one of the scopes in `OIDC_SCOPE` carries it (see *Admin role mapping* below). **Env var only, not configurable via the admin panel.** |
| `OIDC_ADMIN_VALUE` | Value that must be present in `OIDC_ADMIN_CLAIM` to grant the admin role. If unset, claim-based role mapping is disabled. When set, the role is re-evaluated on every login. **Env var only, not configurable via the admin panel.** |
| `OIDC_USERNAME_CLAIM` | Claim the username of a new account is built from. Defaults to `name`, then `preferred_username`, then the part of the email before the `@`. Set it to `preferred_username` for providers like Pocket ID whose `name` is the full "Jane Doe". Only read when the account is created, so a username changed later in TREK stays; when the provider leaves the claim empty, the default order applies. **Env var only, not configurable via the admin panel.** |
| `OIDC_SCOPE` | Overrides the default scope list sent to the provider. Defaults to `openid email profile`. Ensure `openid` and `email` are always included, plus whichever scope carries your `OIDC_ADMIN_CLAIM`. **Env var only, not configurable via the admin panel.** |
| `OIDC_DISCOVERY_URL` | Full URL to the OIDC discovery document. Use this for providers with non-standard discovery paths (e.g. Authentik tenants). If unset, discovery is attempted at `<OIDC_ISSUER>/.well-known/openid-configuration`. The discovery document is cached for 1 hour. |

## Admin role mapping

TREK requests exactly the scopes listed in `OIDC_SCOPE` and nothing else, and a provider only emits a claim when a requested scope carries it. So a claim that is not covered by `OIDC_SCOPE` never arrives, and a claim that never arrives can never grant the admin role, no matter how `OIDC_ADMIN_CLAIM` is spelled.

Authentik is the usual example: `groups` rides the default `profile` scope, so it works out of the box, while `entitlements` has a scope of its own. Mapping admins onto an entitlement therefore takes all three variables:

```
OIDC_ADMIN_CLAIM=entitlements
OIDC_ADMIN_VALUE=trek-admins
OIDC_SCOPE=openid email profile entitlements
```

Keycloak (group and role mappers carry their own "Add to userinfo" switch) and Entra ID (optional claims) behave the same way: whatever the claim is called, check that its scope is requested.

If the configured claim is missing from the userinfo response entirely, TREK leaves the stored role untouched (a claim that never arrived is not a statement that somebody is no longer an admin) and writes one line to the server log naming the claim it looked for and the claims it did receive. Read that line first when role mapping does not do what you expect. A claim that *does* arrive without `OIDC_ADMIN_VALUE` in it still demotes on the next login; that is how the mapping takes admin away. Every role change it makes is recorded in the admin audit log.

### Taking admin away

Some providers omit a claim instead of sending it empty. Okta emits a filtered `groups` claim only when the filter matches at least one group, and Entra ID leaves `groups` out for a user who is in no group at all. **On those providers, removing somebody from the admin group does not demote them in TREK.** Their next login carries no claim, and no claim means no verdict, so the account keeps `admin` for as long as it exists. Take the role away in TREK as well, in **Admin → Users** ([Admin-Users-and-Invites](Admin-Users-and-Invites)); the IdP side alone is not enough.

TREK writes a warning to the server log on **every** login where this happens, naming the account, so `docker logs trek | grep OIDC` lists the users it affects:

```
[OIDC] User 7 (alex) is stored as an admin and the configured OIDC_ADMIN_CLAIM "groups" was not in their userinfo response, so the admin role is kept. …
```

A provider that sends the claim as an empty list instead of dropping it is not affected: the empty list arrives, does not contain `OIDC_ADMIN_VALUE`, and demotes the account on that same login.

## New-user registration via SSO

When an SSO login matches an existing TREK account by OIDC subject (`sub`), that account is used directly. When it matches only by **email**, the OIDC identity is linked to that account only if the provider asserts `email_verified` for it; if the claim is missing or false the login is rejected with an `email_not_verified` error, so an unverified address can never take over a local account. Make sure your IdP includes `email_verified` in the userinfo response; it is part of the `email` scope. If no matching account exists, TREK attempts to create one. The outcome depends on the following:

- **First user ever**: always created as admin, no invite required.
- **Open SSO registration enabled** (**SSO Auto-Provisioning** in **Admin → Settings**, card **Authentication Methods**; setting `oidc_registration`): account is created as a regular user.
- **Invite token present** in the login URL: account is created regardless of the registration toggle. Pass the token as `?invite=<token>` when initiating SSO login (e.g. `GET /api/auth/oidc/login?invite=<token>`).
- **SSO registration disabled and no invite**: login is rejected with a `registration_disabled` error.

### How an existing account gets linked

An SSO login that finds no account by its subject falls back to the email address. It links the TREK account with that address only when all of these hold:

- **The provider confirms the address.** `email_verified` has to be true, otherwise the login ends with `email_not_verified`.
- **The mailbox matches.** The part before `@` must match the TREK address exactly, upper and lower case included, because a mail server may treat `Alice@` and `alice@` as two people. Capitalization of the domain does not matter. When the provider sends the address in another case than TREK holds, an admin enters it in **Admin → Users** exactly as the provider sends it. If the account also set its address itself (next point), use the confirmation described below and enter the address in the provider's spelling when setting it back.
- **The address did not come from the account itself.** An address typed into the signup form or changed under **Settings** proves nothing about who owns it, so a login with that address ends with `email_link_blocked` and the user sees a message to ask the admin. Addresses an admin entered (an account created in **Admin → Users**, or an email changed there), the first account of the instance and accounts the provider created are linked as before.
- **The account is not linked to another subject of the same provider.** The same issuer with another `sub` is another person at that provider, so this also ends with `email_link_blocked`. Pointing the instance at a different provider (a new issuer) still moves an account over on its first verified login there.

The server log says whether linking was blocked by a mailbox mismatch, a self-entered address, or a link to another subject at the same provider.

When the account is linked to another subject of the same provider and you know it is the same person (the provider was migrated or rebuilt, or it changed how it forms the `sub`), remove the stored link: in **Admin → Users**, edit the user and use **Remove SSO link**. The next SSO sign-in then links the account like a first one, under the rules above. Changing the email does not help in this case. The action is not offered for your own account and is recorded in the [Audit-Log](Audit-Log) as `admin.user_sso_unlink`. Only remove a link when you are sure: if the address now belongs to somebody else at the provider, that person receives the account.

When the account set its address itself, confirm the address as admin: in **Admin → Users**, edit the user, change the email to any other address and save, then set it back to the real address and save again. Changing only upper and lower case does not count. If the account is not needed, deleting it lets the SSO login create a fresh one instead. The server log names the account a login was refused for (`[OIDC] Refused to link a sign-in to user <id> by email`) and the reason, and every email change a user makes in their own settings appears in the audit log as `user.email_change`.

For accounts that existed before this check, TREK reads the audit log: an address the account still holds from its own signup, or one it provably changed itself, counts as set by the account, unless an admin entered an address for it since. Accounts the log says nothing about keep linking as they did. A blocked account is confirmed as described above.

## Admin panel (runtime configuration)

OIDC can also be configured without environment variables via **Admin → Settings**, in the **Single Sign-On (OIDC)** card. The following fields are settable at runtime:

| Field | Env var equivalent |
|---|---|
| Issuer URL | `OIDC_ISSUER` |
| Client ID | `OIDC_CLIENT_ID` |
| Client Secret | `OIDC_CLIENT_SECRET` |
| Display name | `OIDC_DISPLAY_NAME` |
| Discovery URL | `OIDC_DISCOVERY_URL` |

Environment variables take priority over database settings when both are present.

The following variables are **env var only** and have no admin panel equivalent: `OIDC_ONLY`, `OIDC_SCOPE`, `OIDC_ADMIN_CLAIM`, `OIDC_ADMIN_VALUE`, `OIDC_USERNAME_CLAIM`.

The `OIDC_ONLY` env var always overrides the panel's login-method toggles: while it is set, the **Authentication Methods** card in **Admin → Settings** says the password settings are controlled by `OIDC_ONLY` and cannot be changed there. To disable password login at runtime without `OIDC_ONLY`, switch off **Password Login** and **Password Registration** in that card instead. **SSO Login** in the same card turns the SSO button on or off.

When password login and password registration are both off, through `OIDC_ONLY` or the two switches, the **Change Password** section is hidden from **Settings → Account**.

> **Note:** The admin panel prevents you from disabling all login methods simultaneously. At least one method (password or SSO) must remain active. Similarly, you cannot remove the OIDC configuration from the admin panel while password login is disabled.

## Back-channel logout

When a user signs out at the identity provider, or an admin ends their session there, the provider can tell TREK to end the matching TREK sessions too. TREK supports [OpenID Connect Back-Channel Logout 1.0](https://openid.net/specs/openid-connect-backchannel-1_0.html). Nothing needs to be switched on in TREK: enter this URL as the client's back-channel logout URL in the provider and it takes effect.

```
<APP_URL>/api/auth/oidc/backchannel-logout
```

For example: `https://trek.example.com/api/auth/oidc/backchannel-logout`

Where the field lives:

| Provider | Setting |
|---|---|
| Authentik | **Applications → Providers**, edit the OAuth2/OpenID provider of TREK: enter the URL as **Logout URI** and set **Logout Method** to back-channel |
| Keycloak | **Clients**, open the TREK client, **Settings → Logout settings**: enter the URL as **Backchannel logout URL** and keep **Backchannel logout session required** on, so the token names the session |
| Pocket ID | **OIDC Clients**, edit the TREK client: enter the URL in the back-channel logout field where your version has one. A version without such a field sends no logout tokens |

The provider must be able to reach TREK at that address, server to server. Field names differ between provider versions; look for "back-channel" or "backchannel" logout in the client settings.

What ends:

- A logout token naming the provider's session (`sid`) ends the TREK sessions that were signed in through that provider session, the mobile app sessions handed off from such a browser sign-in included, and no other. TREK keeps the `sid` of the id_token on the session the SSO sign-in creates, and an app signed in from that browser session gets the same `sid`. Sessions signed in before this was available, or with a provider that sends no `sid`, carry none, and only a logout of the whole account reaches them.
- A logout token naming only the subject (`sub`) ends every TREK session of that account, password and passkey sign-ins included, as a password change does.

With Keycloak and **Backchannel logout session required** on, signing a user out from the Keycloak admin console ends all of their Keycloak sessions but sends TREK a single logout token naming one of them, so TREK ends only the sessions of that one. To have such a sign-out end every TREK session of the user, turn the setting off: Keycloak then names only the user, and every logout there, a single browser's sign-out included, ends all of the user's TREK sessions.

TREK checks every logout token as the specification requires: the signature against the provider's published keys (the same keys and issuer as the login, the custom discovery URL included), the client id in the audience, an issue time no older than five minutes (one minute of clock difference is allowed either way), the back-channel logout event, no `nonce`, and a `jti` not seen before. A valid token answers `200`, also when it names no account or session in TREK; an invalid or missing token answers `400` with `{"error":"invalid_request"}`, and the server log names the reason (`[OIDC] Back-channel logout token refused: <reason>`). More than 600 logout requests a minute from one address answer `429` with `{"error":"too_many_requests"}`; providers retry them. An encrypted logout token is not supported. Each sign-out is recorded in the [Audit-Log](Audit-Log) as `oidc.backchannel_logout`.

Signing out of TREK itself does not sign you out at the identity provider.

---

**See also:** [Login-and-Registration](Login-and-Registration), [Environment-Variables](Environment-Variables)
