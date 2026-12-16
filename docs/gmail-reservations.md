# Gmail Reservation Import

TREK can periodically read booking confirmations from a connected Gmail or Google
Workspace account. It does not mark messages as read, move them, or delete them.
The existing booking import pipeline matches trips, checks duplicates, and keeps
uncertain bookings in the review inbox. Automatic reservation creation follows
the user's booking email import and auto-add settings.

## Server Setup

1. Enable the Gmail API in your Google Cloud project.
2. Configure the OAuth consent screen. Request
   `https://www.googleapis.com/auth/gmail.readonly` and add test users while the
   application is in testing. Google may require verification for public use of
   this restricted scope. Google testing-mode refresh tokens can expire after
   seven days, requiring reconnection.
3. Create an OAuth web application client and register the exact redirect URL:
   `https://YOUR-TREK-HOST/api/mail-ingest/gmail/callback`.
4. Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_REDIRECT_URI` on the
   server. Use the same public host that serves TREK and its authenticated API.
5. Configure a persistent `ENCRYPTION_KEY` so stored refresh tokens remain readable
   across restarts. Enable booking email import for the instance and the user.

## Connect

Open a trip's Reservations import dialog and select Gmail Connect. Authorize the
Google account. The connection is personal to the signed-in TREK user. The shared
demo account cannot link Gmail.

The server checks every five minutes, reading up to twenty matching messages per
scan. The initial search covers the previous year. Large mailboxes are traversed
across successive scans. Refresh requests a scan immediately. Gmail search is
heuristic, so confirmations without booking-related terms may not be discovered.
The existing upload and forwarding options remain available for those messages.

Disconnect removes TREK's stored credentials and scan state. To remove Google's
authorization as well, revoke TREK in your Google Account's third-party access
settings. Messages already imported remain in TREK.

## Past Travels

Open **Past travels** from My Trips to connect Gmail before creating a trip.
**Find past travels** searches historical flight confirmations and shows a pending
animation while the request runs. Review the suggested dates and bookings, edit
the trip name, and select **Add** to create the trip. Nothing is created during
the search. Past dates place the trip among completed travels.

For a particular visit, enter its two-letter country code and travel month.
For the November 2025 Philippines visit, use `PH` and `2025-11`. Searches include
confirmations purchased before the travel year. A suggestion requires an arrival
and a subsequent departure; missing or ambiguous flight evidence needs manual
review rather than a guessed trip.

Both discovery modes include related bookings whose dates and destination match
the visit. With AI reading enabled and a configured model, historical searches
also extract completed purchases, including ride receipts, when the email gives
an explicit transaction date, paid amount, currency, and destination evidence.
Supported receipt images and scanned PDFs can be read by vision-enabled models.
Extraction can miss purchases or misunderstand evidence; review every result.

Receipts start unchecked. Select the receipts to add to Costs when confirming the
trip. Only selected receipts are saved, together with the trip and reservations
in one transaction. Selected receipts must use one currency; TREK uses that trip
currency and does not guess historical exchange rates. Booking amounts are not
automatically posted as expenses. Duplicate booking references are excluded, but
receipts without matching references can still require manual duplicate review.

AI requests consume a persisted rolling 24-hour allowance shared with ordinary
booking email reading. A historical message can require two requests, one for
bookings and one for receipts. Repeated messages within one search reuse results;
starting another search can consume allowance again. Disabled AI, exhausted
allowances, extraction failures, and capped results can leave a search incomplete.

Suggestions expire after fifteen minutes and after server restarts. Search again
after expiry or reconnecting Gmail. Large mailboxes can produce partial results;
the page reports truncated scans. Suggestions are currently held in one server
process, so multi-instance confirmation deduplication is not guaranteed.

## Lodging Photos

Set `SERPAPI_KEY` to enable photo enrichment for newly imported lodging places.
Both ordinary imports and confirmed past travels use this lookup before database
writes. Google Hotels results must match the property's normalized name and be
within one kilometer of the email or geocoded location, with only one matching
result. When that property has no search image, its Google Hotels Photos token
is used. Airbnb results require an exact room ID from the email's listing URL;
generic Airbnb confirmations without a listing link remain unenriched.

Lookups send the property name and address to SerpApi. Hotel searches use a future
one-night availability window, separate from the historical booking dates.
Provider prices, suggested dates, default check-in times, and approximate Airbnb
coordinates never replace email details. Missing configuration, ambiguous
properties, or provider failures leave the import usable without a photo.
Places already present in the trip retain their existing details and photos.
These are SerpApi search integrations, not direct first-party hotel or Airbnb APIs.

## Verification Coverage

Local automated tests cover bounded read-only Gmail requests, malformed responses,
OAuth state binding, expiry and replay, disconnect races, scan leases, and retrying
temporary intake limits. Receipt tests cover currency validation, malformed
results, text limits, scanned images, selection validation, and confirmation
replay. Real Google consent and message import require the
operator's OAuth configuration and a test Gmail account.