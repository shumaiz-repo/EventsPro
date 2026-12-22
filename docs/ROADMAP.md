# Roadmap

What could come next, what it builds on, and what has to be decided first. Nothing here is built yet.

## 1. Before real guests use it

| Item | Why | Needs |
|---|---|---|
| Put the site online | Guest links, WhatsApp replies and scanning passes need an `https` address | A host, a domain, Google sign-in set up |
| Invitation design | Guests now see a plain page with the event details | Choose a few card designs, or let organisers upload their own card |
| Guest page languages | The invitation message can be in any language, but the guest page and the WhatsApp templates are in English | Choose the first languages, and have them checked by people who speak them |
| Privacy notice and deletion | The app stores phone numbers, allergies and travel plans | Decide how long to keep an event after it ends, then delete it automatically. Get legal advice for the countries you sell in |

## 2. Selling plans

- **Online payment.** Today the site owner sets each event's plan by hand and organisers send a request. A payment provider can set `planKey` and `planUntil` on the event instead.
- **Organisations.** An event company needs one account with many events, its own staff and one bill. This adds an `Organisation` table above `Function`. Existing events can stay without one.
- **Prices per country.** There is one currency for the whole site now.

## 3. Event teams

Each part can be its own plan feature, added to the list in `src/lib/plans.ts`.

### Catering

The replies already give people per part of the event, food choices, allergies and children.

- Menus per part, with dishes marked vegetarian, halal and so on
- Plates per dish, from the replies and the extra percentage in Settings
- A sheet for the caterer that updates as replies come in, without guest phone numbers
- Quotes, orders and the final number by an agreed date

### Halls

- A list of halls with capacity, facilities, photos and prices
- A calendar with holds and confirmed bookings that stops double booking
- A warning when more people confirm than the hall can seat
- Seating plan by table, using the seating wishes guests gave

### Suppliers and travel

- Hotels, drivers, decorators and photographers with contact details and costs
- Arrangements for special guests can already be given to a team member. The next step is giving them to a supplier through a private link
- Room blocks and shared pickups, by grouping guests who arrive at the same time

### Running the day

- A task list and timeline for the team
- Budget and payments to suppliers
- Check-in that keeps working when the phone has no signal

## 4. Growing

The app keeps its state in PostgreSQL, so several copies can run side by side. These are the first limits to expect.

| Limit | Today | Next step |
|---|---|---|
| Bulk WhatsApp sending | The organiser's browser sends 25 at a time and must stay open | A queue with a background worker, which also handles retries |
| WhatsApp replies | Handled while WhatsApp waits for an answer | Save first, then handle them from the same queue |
| Reply totals | Counted from all guests each time the page opens | Keep running totals once events reach several thousand entries |
| Too many requests | Limits per guest link | Limits per address at the host or a proxy |
| WhatsApp setup | Each organiser copies values from Meta | Meta's Embedded Signup, where organisers log in and choose a number. Meta has to approve the app first |
