# Wasla · وصلة

A mobile-first Arabic transportation and delivery platform built with Angular 21, TypeScript, Signals, RxJS, Lucide, Socket.IO and Angular Service Worker.

[Open Wasla](https://wasla-ziad.vercel.app/) · [Try a role](https://wasla-ziad.vercel.app/login) · [Backend source](https://github.com/Ziadal3tar/wasla-backend)

![Portfolio sign-in](screenshots/login.png)

## Explore the demo

| Role | Demo phone | Public demo password | Try it |
| --- | --- | --- | --- |
| [Customer](https://wasla-ziad.vercel.app/login#customer) | 01000000001 | WaslaTour1 | Request a cash ride starting in المعادي |
| [Driver](https://wasla-ziad.vercel.app/login#driver) | 01000000002 | WaslaTour2 | Find the request under available orders and offer a price |
| [Admin](https://wasla-ziad.vercel.app/login#admin) | 01000000003 | WaslaTour3 | Check dashboard totals and inspect the same order |

Use the role switch at the top of the screen. Return to the customer to select the offer, then switch to the driver to finish the ride. The same browser keeps its own synthetic records for one hour. Never enter personal information. Free text, document uploads and sensitive operations are restricted.

## Features

Rides, parcels, shopping with approval revisions, Cairo bookings, favorites, saved addresses, order history, private conversations, reviews, disputes, finance and administration. Responsive RTL navigation with a PWA shell. Data comes from the Express API and PostgreSQL.

![Admin dashboard](screenshots/admin.png)

<img src="screenshots/orders.png" alt="Mobile customer order history" width="315">

## Local development

Use Node 22.12+ and clone both repositories as siblings. Run **npm ci**, then **npm start** for Angular on http://127.0.0.1:4200. The development proxy forwards to the local backend on port 3000. See the backend README for database setup.

For the full local portfolio, run **npm run build -- --output-path ../dist/portfolio** and start the backend portfolio launcher. Use **npx tsc --noEmit** and **npm run build** for verification. Playwright journeys live in the backend repository.

## Hosting

Vercel serves the production build and proxies REST calls to the backend. Socket.IO connects directly with a one-time ticket from the authenticated session. Deep links fall back to the SPA. The service worker caches static assets only. No private configuration belongs in this repository.
