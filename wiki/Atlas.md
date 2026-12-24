# Atlas

Atlas is an interactive globe that shows the countries and regions you have visited across all your trips, together with a bucket list of places you want to go, the badges you collected and, if your admin allows it, a ranking of the travellers on your instance.

> **Admin:** enable Atlas in [Admin-Addons](Admin-Addons).

![Atlas](assets/Atlas.png)

## What Atlas is

Atlas gives you a visual overview of your travel footprint. Visited countries are coloured in on the globe. You can also mark individual sub-national regions and keep a personal bucket list of future destinations.

## Accessing Atlas

When the admin has enabled the Atlas addon, an **Atlas** entry appears in the main navigation. Your visited countries are filled in automatically from your existing trips.

The screen has four parts around the globe:

- **Search** at the top finds countries, regions and places.
- **Layers**, the button at the top right, chooses what the globe shows (see [Layers](#layers)).
- **The hub rail** on the right opens the hub with its tabs: **Stats**, **Badges**, **Bucket List**, **Dawarich** with the [Dawarich](Dawarich) addon, **Tours** with the Tours addon, and **Travellers** while the ranking is on.
- **The numbers bar** at the bottom shows countries, continents, regions, trips (or flight kilometres once you have flights), badges, open wishes and the years you have been travelling. Each number opens the matching tab; flight kilometres switch the flight lines, and the years open the time slider.

The globe opens on the country you are in if your browser already allows this site to use your location; TREK does not ask for it when you open Atlas. The position goes to your own TREK server only, which looks up the country, and it is not stored. Without that permission, and in the mobile apps, the globe opens in its default view.

On a phone the same parts sit in a full-screen globe, with the hub as a sheet and Layers next to the search.

## Visited and planned countries

A country only counts as visited once the trip that takes you there has started. A trip currently under way counts too: you are there. Countries from trips that begin in the future are **planned**, and trips saved without any dates are treated as ideas that stay out of your statistics entirely.

Planned countries are hidden from the globe by default. Turn on **Show planned countries** in **Layers** to bring them in; they are tinted violet so they never look like somewhere you have already been. The switch remembers your choice, and it changes only what the globe shows, never your numbers.

Countries you mark by hand always count as visited, whatever the dates of any trip going there.

Countries on your bucket list that you have not been to yet are drawn with amber diagonal lines, so a wishlist entry is easy to tell apart from a visited country and from everywhere else. Every visited country keeps its colour permanently: marking one more country as visited never reshuffles the rest of the globe.

## Layers

**Layers** holds the switches for the globe:

- **Show planned countries**, as above.
- **Regions instead of countries**: a country with visited regions is drawn as those regions at every zoom, the rest of the country only faintly beneath them.
- **Flights**, once your trips hold flights: the flight lines over the globe.
- One switch per plugin layer (see [Plugin country layers](#plugin-country-layers)).
- **Colour by**: **Country** gives every country its own colour, **Status** one colour for visited, **Year** a colour by the year you first got there.

## Marking countries as visited

Click any country on the globe that you have not been to and a dialog offers **Mark as visited** or **Add to bucket list**. Use the search at the top to find and fly to a country; picking a result opens the same dialog.

The search also finds **places**, not just countries. Type a city, a landmark or an address and the matches appear under a **Places** heading below the country hits. Picking one flies there and works out which sub-national region the coordinate falls in, so you can mark Lombardy as visited by searching for Milan, without knowing that Milan is in Lombardy. Countries with no region data fall back to the country itself.

To remove a manually marked country (one with no trips or places recorded in it), click it and confirm **Remove**; the same button sits at the bottom of the country's details.

If the country is already on your bucket list, the same dialog offers **Remove from wishlist**, which takes every entry for that country off the list without the detour through the Bucket List tab.

Visits detected automatically from your trips are shown in addition to any countries you mark manually.

### Sub-national regions

Zoomed in close, the globe shows the states, provinces and other regions of a country. Click one to mark it as visited, add it to your bucket list or, when it is visited, remove it. Marking a region also counts the parent country as visited if it was not already.

A region on your bucket list is drawn with the same amber lines as a wished-for country.

### A country's places

Clicking a visited country, or picking it in the search, opens its details: the flag, how many trips and places it has, a bar with your regions there (for example 12 of 16) and every place counted for the country, grouped by trip, with a **Search places** box once there are more than six. A trip that counts for the country without a place in it, such as a flight, shows as a chip above the places. Clicking a place or a trip opens that trip, so a place imported into the wrong country can be found and fixed.

## Bucket list

The bucket list is separate from "visited". Use it to track countries or places you want to visit in the future. Open it from the **Bucket List** tab of the hub.

**New wish** asks **Where to?** (search a place so the wish gets coordinates, or use just a name), **When?** (**Some day**, or a month and year) and an optional note, and **Add to bucket list** saves it. An entry can also be a whole country or a region, added from the globe as described above.

The tab lists your wishes under **Still to come** and the ones you reached under **Came true**. The arrow on a wish with coordinates shows it on the globe, and the bin removes it.

## Dawarich

With the [Dawarich](Dawarich) addon on and your own instance connected, the Atlas can read your recordings. The hub has a **Dawarich** tab with two parts, **Wishlist** and **Countries**; **Check with Dawarich** in the Bucket List tab and **Countries from Dawarich** in the Stats tab open it on the matching part.

- **Wishlist** checks your bucket list against the stays Dawarich recorded. A wish counts as reached within 250 m and after 20 minutes on the spot, and one wish belongs to exactly one stay. Confirming marks the selected wishes visited on the day of the stay. In the Bucket List tab such a wish moves to **Came true** with that date, and **Undo** next to it takes the tick back.
- **Countries** lists the countries and cities your recordings cover that are not yet marked visited, with a flag and a city count. Confirming marks them visited, recorded as coming from Dawarich. A country you marked by hand keeps saying it was marked by hand.

Nothing reaches your Atlas until you confirm it. See [Dawarich](Dawarich) for the connection and the full rules.

## Statistics

The numbers bar at the bottom shows the headline figures; the **Stats** tab of the hub shows them in full:

- **Countries visited**: total number of distinct countries you have actually been to, with the share of the world. Countries from upcoming trips are counted separately and shown next to this number.
- **Continent breakdown**: number of countries visited per continent (Europe, Asia, North America, South America, Africa, Oceania). Antarctica joins the row once you have been.
- **Regions**: the number of sub-national regions (states, provinces) you have visited.
- **Trips**: total number of trips you have been on; a trip counts once it has started, so upcoming trips and ideas without dates are left out.
- **Places**: total number of individual places logged in trips.
- **Cities**: total number of distinct cities visited, derived from the addresses of your places. TREK drops the last comma-separated part (the country), then walks back through the remaining parts and takes the first one that is still non-empty once digits, hyphens and postal marks are stripped, lower-cased so spelling variants collapse into a single entry. This is a heuristic over a formatted address string rather than a lookup, so the figure is approximate: a short address such as `Osteria Francescana, Italy` leaves nothing but the place's own name, and an address whose administrative tail ends on a state or prefecture (`…, Shibuya, Tokyo, 150-0002, Japan`) counts that region rather than the city.
- **Travel days**: total days spent travelling, up to today for a trip under way.
- **Travel streak**: number of consecutive years in which you have taken at least one trip.
- **Trips this year**: number of trips in the current calendar year.
- **Next trip**: your next trip with the days left, which opens it.

### Time slider

The years number in the bar opens a time slider above the globe. Drag through the years and the globe shows only the countries you had reached by then; **Play** runs through them like a film.

## Badges

The **Badges** tab collects milestones in six groups: **Countries**, **Continents**, **Regions**, **Flights**, **Explorer** and **Collector**, each in tiers from Bronze to Aurora. A badge shows how to get it, your progress and, while the ranking is on, the travellers who have it. A new badge flies into the rail as you reach it.

## Travellers

With the ranking on, the **Travellers** tab ranks everyone on this instance by countries, with continents, regions and flight kilometres beside them. Click someone to lay their map over yours: countries you share, theirs only and yours only each get their own colour, and **Where neither of you has been** shows the gaps.

**Visible to other travellers** at the top of the tab takes you out of everybody else's ranking. An admin can switch the ranking and the shared badges off for the whole instance under **Ranking and profiles** in [Admin-Addons](Admin-Addons).

## Tour activities

With the Tours addon on, the hub has a **Tours** tab: what you have done on your tours across all your trips. Pick a **period** (all time, this year, the last 12 months or an earlier year) and a **tour type**, and the tab shows the distance, the number of tours, the ascent and descent and, for all types, each type with its distance under **By type**. **Show tours** opens every tour of the period as a list.

- **When a tour counts.** A tour counts once the day it is on in a trip is over; a tour on several days once the last of them is over. A tour on no day, a tour only on days without a date and a tour whose day is still ahead do not count; the tab says how many of each there are.
- **Planned or recorded.** Until you link the track you actually took in the tour's detail, a tour counts with the values of your planning, and it says so with a **Planned** badge: they are not measured. A linked actual track replaces those values for that tour, marked **Recorded**; it is never added on top, and the track itself is not counted as a tour of its own.
- **Only your own part.** A day of a tour counts for you when it names you among its participants, or names nobody, which in the planner means everyone of the trip. A day that names only others counts for them, not for you.
- **No double counting.** A tour planned on several days counts once. A whole route that the stages of a multi-day tour were planned from does not count beside them while one of those stages counts; a stage still ahead or left out does not hide it. A paddle tour adds no ascent or descent, and a value a tour does not know stays out of the sum, which then reads "at least".
- **Leave a tour out.** A tour that fell through can be left out in the list with **Leave out**. It stays in the plan, its route and days do not change, it stays in the list dimmed, and **Count again** brings it back. Leaving it out changes only your own numbers.

The tab reads live and needs a connection.

## Plugin country layers

Installed plugins can tint countries on the Atlas globe with their own layers, for example wishlists or travel advisories. A plugin implements the `atlasLayerProvider` hook and returns one or more layers, each a set of ISO country codes with a tone; TREK validates the codes and tints them itself. Layers are per-user and additive: a plugin never touches the globe itself, one that errors or is slow contributes nothing, and each layer can be switched off in **Layers**.

> **Plugins:** requires the `hook:atlas-layer-provider` permission. See [Plugin-Development](Plugin-Development) for the hook contract.

## See also

- [Addons-Overview](Addons-Overview)
- [Admin-Addons](Admin-Addons)
- [Dawarich](Dawarich)
