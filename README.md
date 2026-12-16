# Pick Up X

A full-stack public transport platform for Lusaka, Zambia, with passenger, driver and company administration experiences.

## Run locally

Pick Up X uses PostgreSQL. Create a managed PostgreSQL database (for example, Neon,
Render, or Railway), then put its connection string in a local `.env` file:

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require
JWT_SECRET=use-a-long-random-secret
```

Keep the real `.env` private; configure `DATABASE_URL` as a secret environment
variable in your production host. Never commit or share the connection string.

Maps use MapLibre GL JS with OpenFreeMap tiles, so no map key or payment method
is needed. Destination lookup uses OpenStreetMap's Nominatim service through the
backend, only after a user submits a search; the backend caches results and
queues requests to one per second. Nominatim does not permit autocomplete and
limits aggregate use per app to one request per second, so this search is
intended for low traffic and a single backend instance. These public services do
not provide an uptime guarantee; if usage grows, switch to a dedicated
geocoding/tile provider or self-host.

```powershell
npm.cmd install
npm.cmd run dev
```

- Frontend: `http://localhost:5173`
- API: `http://localhost:4000`

## Mobile app

The mobile client is an Expo/React Native app in [mobile/](mobile/). It uses the
same PostgreSQL-backed Express API and provides passenger, driver, administrator,
authentication, profile, support, pickup, and live-location workflows.

For local Android development, use the Android emulator address
`http://10.0.2.2:4000`. For a physical phone, set `EXPO_PUBLIC_API_URL` to the
computer's LAN address, for example `http://192.168.1.20:4000`, and keep both
devices on the same network:

```powershell
cd mobile
npm.cmd install
$env:EXPO_PUBLIC_API_URL="http://10.0.2.2:4000"
npm.cmd start
```

For a hosted browser app, set the API URL at build time and export the static web
bundle. Host the generated `mobile/web-build/` directory on an HTTPS static host.
The API host must also use HTTPS and permit requests from your app domain.

```powershell
$env:EXPO_PUBLIC_API_URL="https://api.your-domain.example"
cd mobile
npx.cmd expo export --platform web --output-dir web-build
```

For installable Android/iOS builds, configure an Expo Application Services project
and its production `EXPO_PUBLIC_API_URL`, then run `npm.cmd run build:android` or
`npm.cmd run build:ios`. A JavaScript export alone is not an installable app.

The map displays OpenFreeMap tiles as they load. Passenger maps request browser
location permission and, if allowed, center on and mark the user's position.
Drivers share GPS only while their assigned bus is accepting pickups. Passenger
screens show buses with a location update from the last two minutes; old imported
coordinates are not presented as live. The pin button retries the location
request. If a high-accuracy fix is unavailable, the browser retries with its
other device-location sources; fixes with accuracy worse than 5 km are rejected
instead of moving the map to a potentially misleading location. Route directions
and live travel-time calculation are not connected.

At startup the server creates the PostgreSQL schema and uses PostgreSQL for all
application data. It does not import demo or sample records into a new database.
Provision the first administrator with `npm.cmd run admin:reset-password`, then
create real routes, vehicles, drivers and subscriptions through the deployed system.

Administrators can review driver verification, manage accounts and assign a
verified driver and vehicle to a configured route. Drivers submit their legal
name, NRC/national ID, license number and expiry, vehicle registration, and
make/model for administrator review. Verification details are stored with the
driver account; the app does not collect document scans. A driver must be
verified and have an assigned vehicle to use route and pickup controls.

Drivers can change their bus route among configured routes. A route change
resets the current stop and is blocked while that bus has accepted or onboard
pickups. Drivers update their current stop manually; the dashboard groups waiting
requests by route stop and marks requests within 2 km of the recent bus GPS
position. Pickup alerts are shown in the driver dashboard and browser
notifications can be enabled by the driver. Notifications poll while the driver
is signed in and the app is open; they are not background push notifications.
Drivers can update onboard passenger count, mark the bus full (which disables
pickup availability), and manage pickup requests through accepted, picked-up,
and completed states. Reaching the assigned seat count also marks the bus full.
The mobile app shares foreground GPS updates while pickup availability is on;
location permission and an initial current fix are required before accepting
pickups.
Passengers can continue to see a bus's recent location when it is full or not
accepting pickups. Routes and their ordered stops remain deployment
configuration in `server/index.js`, not editable database records.

## Payments

Airtel Money is the selected provider, but live checkout is not enabled until
merchant API credentials and verified provider configuration are supplied.
Payment attempts are not marked successful or simulated. Existing payment rows
are preserved and displayed with their stored status.

For production, set `DATABASE_URL` and `JWT_SECRET` in the hosting provider, run
`npm.cmd run build`, then start the service with `npm.cmd run server`. The server
refuses to start if the PostgreSQL connection string or JWT signing secret is missing,
or if the database cannot be initialized.

All roles use the same sign-in page. After authentication, the API-provided role
routes each user to the Passenger, Driver, or Administrator workspace. Public
registration is limited to Passenger and Driver accounts; new driver accounts
require administrator verification before they can share bus locations.
Administrator access must be provisioned separately, and API authorization
remains enforced.

To provision or reset the administrator account, run
`npm.cmd run admin:reset-password` from the project directory in an interactive
terminal. The command prompts without echoing the password, requires a 12–128
character password, and saves only its bcrypt hash. The password must have at least
12 characters and be no more than 72 UTF-8 bytes. It targets
`admin@pickupx.co.zm`; it does not display or change the password through the
browser.

### Deploying on Render

The root `render.yaml` Blueprint creates the API, mobile web site, and a temporary
free PostgreSQL database in Frankfurt. Push this project to a Git provider, then
create a Render Blueprint from the repository. During setup, enter the public API
URL for `EXPO_PUBLIC_API_URL` (Render assigns it to the API service after creation;
if needed, update the mobile service's environment variable and redeploy it).
The URL must use HTTPS. Check `/api/health` on the deployed API before using the app.

The free PostgreSQL plan is for initial testing only and is not suitable for
production data retention. Upgrade to a persistent paid database before launch,
and verify its backup and retention settings. After the database and API are live,
provision the administrator with `npm.cmd run admin:reset-password` against the
production database. Do not use sample accounts or commit production secrets.

The welcome background photo is by Webster Zulu, from Wikimedia Commons, licensed
under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/):
[source photo](https://commons.wikimedia.org/wiki/File:A_Rosa_public_bus_in_Lusaka_Zambia.jpg).
