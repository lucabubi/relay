# relay

A web-controlled Discord audio bot with two interfaces. Server owners sign in with Discord and use the main dashboard at `/app` to move the bot, play audio and choose which controls to share. Anyone with a server's public link can use the live console at `/public` — no Discord login required. Each server starts with a random link and can switch to a permanent custom address such as `/public/midnight-lounge` that survives restarts.

## Stack

- **Backend** — Node.js, Express, Socket.IO, discord.js, `@discordjs/voice`, yt-dlp, ffmpeg
- **Frontend** — React 19, Vite, plain CSS
- **Auth** — Discord OAuth2 (`identify guilds`), signed httpOnly session cookie, per-server public link keys with optional permanent addresses

## Run it

```bash
npm install
npm run dev
```

Open **http://localhost:5173**. You land on the sign-in page. Choose **Log in with Discord**, or, with no credentials configured, **Demo login** — the landing button signs you into demo mode automatically. Demo mode has fake servers and channels, live playback state and working public links.

Production-style run (the API server serves the built landing page and both apps):

```bash
npm run build
npm start
# http://localhost:4000
```

Node 22.5+ is required for the built-in `node:sqlite` module. `yt-dlp-exec` downloads the yt-dlp binary at install time and needs Python 3 available. `ffmpeg-static` provides ffmpeg, so a system install is optional (`FFMPEG_PATH` overrides it).

## Database

Relay stores only runtime data in SQLite: daily bandwidth totals and public-link password hashes. Shared public settings — enabled controls, the public listing flag and an optional permanent link name — live in JSON files under `data/settings/<guildId>.json`. The whole `data/` directory (and every `*.sqlite`/`*.db` file) is intentionally gitignored, so a fresh clone contains no database, no settings and no user data.

The schema is tracked in `server/db/schema.sql`. The server applies it on startup, so the first `npm run dev` or `npm start` creates the empty database automatically. You can also create it explicitly, without starting the server:

```bash
npm run db:init
```

This is non-destructive: it creates missing tables and keeps any existing rows. To delete all stored data and rebuild an empty database:

```bash
npm run db:reset
```

`db:reset` removes `data/relay.sqlite` (plus its journal/WAL files) and recreates it from the schema. Stop the server first, and use it only when you really want to clear saved bandwidth and passwords. Both commands read the same schema file the server uses, so the database structure in a fresh clone cannot drift from the one used in development.

## Project version

Relay is version **v1.2**. The grey version chip in the landing top bar, the owner dashboard (after `administrator console`) and the public dashboard (after `public console`) all read the same value. To change it, edit `RELAY_PROJECT_VERSION` in `web/public/assets/project-version.js` and rebuild with `npm run build`.

## Connect a real Discord app

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications).
2. **OAuth2 → Redirects**: add `http://localhost:5173/app` for development, or `<your site>/app` in production. The redirect must point at `/app`, where the dashboard exchanges the code.
3. **Bot → Reset Token**: copy the bot token.
4. **Bot → Privileged Gateway Intents**: none of the privileged ones are needed. The app requests `Guilds` and `GuildVoiceStates`.
5. Invite the bot with `bot` and `applications.commands` scopes and permissions **View Channel + Connect + Speak** (`3146752`). The dashboard's **Invite the bot** link builds this URL from your client ID. The `applications.commands` scope is required for the `/dashboard` slash command.
6. Copy `.env.example` to `.env` and fill in:

   ```dotenv
   RELAY_PORT=4000
   SESSION_SECRET=a-long-random-string
   DISCORD_CLIENT_ID=...
   DISCORD_CLIENT_SECRET=...
   DISCORD_REDIRECT_URI=http://localhost:5173/app
   DISCORD_BOT_TOKEN=...
   CLIENT_URL=http://localhost:5173
   HUGGINGFACE_TOKEN= # optional, for QR code art generation
   ```

7. Restart `npm run dev`. The landing page now opens Discord OAuth.

The main dashboard lists only servers you **own**. Ownership is read from Discord's `/users/@me/guilds` response (`owner === true`); managing permissions alone do not grant access. In demo mode all demo servers are treated as owned.

## Owner dashboard

`/app` is the owner-only workspace, marked by an amber `administrator console` chip in the top bar. The top bar shows how many Discord servers Relay is registered on, refreshed every 6 hours so removals and new registrations are picked up. Under the count, a countdown reads `update in 6h`, counts down through hours and then minutes to `1m`, and resets when the backend's next refresh timestamp arrives; on narrow screens the count hides when the server name and status cannot fit beside it. Pick a server in the rail to see its voice channels and where the bot is. From there you can:

- move the bot into a channel or disconnect it;
- play a link immediately, queue a link with its resolved title, drag to reorder queued songs, clear the queue or remove single entries;
- cancel a link that is taking too long to load; loading is also aborted automatically after 30 seconds with an error popup;
- pause, resume, stop or skip to the next queued song; tracks advance on their own when they finish;
- change volume and mute;
- copy the server's public console link, or replace it with a permanent custom name;
- choose whether the server appears in the public server list (off by default; the direct link keeps working);
- regenerate the random link, which invalidates the old random address immediately;
- watch bandwidth for the current track and for today, with a seven-day history.

The public console also shows the current track's bandwidth and transfer rate to everyone on the link. Owner switches never limit the owner's own controls.

The **Public console** panel is on for a newly registered server. Click anywhere on the panel to turn it on or off; the public link block expands and collapses with a short transition and is present only while it is on. Clicking the link field copies it; the external-link icon opens the console in a new tab. The QR icon (enabled only for a permanent link) opens a popup with the QR code for that permanent link, with **Download** and **Regenerate** actions. QR regeneration is limited to once every 24 hours per user. **Customize link** swaps the random address for a permanent name under `/public/` (3–40 lowercase letters, numbers and single dashes, unique across Relay); **Change name** and **Remove permanent link** appear once it is set. Without a permanent name, **Regenerate link** rotates the random key beside the field. Turning it off pauses the link, blocks the public state endpoint, and turns off and disables every public control below it.

The **Public controls** panel has six switches, all off until an owner turns them on:

| Control | What it allows on the public console |
| --- | --- |
| Move the bot | Move relay between voice channels |
| Play a link | Start a song immediately or cancel a slow load |
| Manage the queue | Add, reorder and remove queued songs |
| Playback controls | Pause, resume, stop and skip audio |
| Volume and mute | Change the output level |
| Disconnect the bot | Make relay leave the voice channel |

Each action checks its own switch. For example, turning off **Playback controls** blocks pause, resume, stop and skip but leaves volume and queue intact.

Two extra settings sit outside those six switches. **Public listing** is off by default and only controls whether the server appears in the list on `/public`; the direct link keeps working either way. It requires Public console to be on, and turns itself off when Public console is turned off. **Password protection** asks visitors for a password before opening the console; the token never goes in the URL.

## Public console

`/public` opens without a Discord account. Follow a server's public link (`/public?guild=<id>&key=<key>` or a permanent `/public/<name>`) or pick a shared server from the list. A slim, full-width registration banner sits above the centred picker — a disc mark, the count, the plain label `total servers where Relay is registered`, and a clock-marked countdown. Like the owner dashboard's top-bar count, it uses the backend's next refresh timestamp for a countdown that runs from `update in 6h` down to `1m`. Inside a server, the `Servers list` button in the top bar returns to the picker; it uses browser history, so the browser Back button also returns to `/public`, and Forward reopens the console. The list can be searched by server name. Beside the picker heading, a separate widget reads `0 bot online / 1 server listed` (singular at zero and one, plural above one), showing how many listed servers have the bot connected at the moment the list was loaded. The list itself does not update without a refresh, so neither does that widget. If a server is missing, the banner asks the visitor to ask the administrator of the server to enable the public listing. The console shows only the controls its owner enabled; disabled actions are hidden or marked unavailable.

### Discord `/dashboard` command

Relay also registers a global `/dashboard` slash command. Any user can run it in a text channel of a server where the bot is present; the reply is **ephemeral** (visible only to the user who ran it).

- **Public console enabled:** the bot replies with the current public console link, clarifies that it is a public console, and notes that the specific actions available can be changed in a few seconds by whoever configured the bot from the administrator panel at `https://relay.lucabubi.me`.
- **Public console disabled:** the bot replies that a bot administrator must sign in at `https://relay.lucabubi.me`, enable the Public console, and then run `/dashboard` again to receive the link.

The command does not expose passwords or access tokens. It replies with the permanent address when one is set, otherwise with the random link that carries the current in-memory public key; if that key is regenerated or the server restarts, the old random link becomes invalid as usual. A permanent address resolves to the current key each time it is opened, so it keeps working across key rotations and restarts.

Every browser on that link sees the same session. REST reads and writes are mirrored over Socket.IO rooms (`guild:<id>`), so a move, a queued song, a queue reorder or clear, a volume change or a settings switch appears for everyone immediately. Queued songs show a resolved title, never the raw link. The public key is never included in state broadcasts. Regenerating the link disconnects old sockets on their next subscribe and makes their REST calls fail with 403; permanent-link visitors resolve the address again and continue with the new key.

## How audio works

- `sourceResolver.js` tries direct audio links first, then yt-dlp (hundreds of sites), then a YouTube search for bare text.
- Spotify track links are read through Spotify's public oEmbed endpoint, then matched to an audio source — no Spotify API key or premium account needed. The match is the closest public upload, not the licensed Spotify stream. Spotify playlists and albums need a public playlist link from a service Relay can read, such as YouTube, SoundCloud or Bandcamp.
- yt-dlp output is fed to ffmpeg, which produces 48 kHz stereo PCM for `@discordjs/voice`.
- The PCM is sampled into 32 frequency bands, so the player's bars follow the audio. Demo mode derives the same bands from the track and its playback position.
- The player's seek bar restarts ffmpeg from the chosen second, or moves the demo clock; seeking follows the **Playback controls** switch on public links.
- Playlists and albums add every entry to the queue, including the first one. **Queue** adds all songs; **Play** starts the first song immediately and queues the rest with titles from yt-dlp. A playlist with more than 80 songs is rejected before anything is queued.
- A load is aborted after 30 seconds. The **Cancel** button replaces **Play** while a link is loading and stops that load without showing an error popup. The Skip button is disabled until there is a queued song.
- Each server has its own player, queue, channel, volume, public key, optional permanent link name and control switches. Runtime state lives in memory and resets on restart; the shared public settings persist in `data/settings/<guildId>.json`.

Age-restricted, login-gated, region-locked, or DRM-protected media cannot be played. Errors surface in the deck with the resolver's reason.

## Layout

```text
server/
  db/schema.sql         Tracked SQLite schema (empty tables, no data)
  scripts/init-db.mjs   CLI to create or reset the local database
  src/
    db.js                 Opens data/relay.sqlite and applies schema.sql
    index.js              Express, static pages, Socket.IO rooms, broadcasts
    auth.js               Owner-only OAuth2, JWT cookie, bot invite URL
    features.js           Seven control definitions and validation
    discordController.js  Voice connections, players, transport, volume, queue
    sourceResolver.js     Link/search → playable stream metadata
    store.js              Sessions, public keys, control events
    settingsStore.js      Persisted per-server controls, listing and permanent link name
    publicLink.js         Builds random and permanent public console URLs
    bandwidth.js          Live rate, session totals, daily SQLite storage
    spectrum.js           PCM frequency bands and live spectrum broadcasts
    demo.js               Credential-free demo data and playback clock
    routes/               /api/auth, /api/guilds (owner), /api/public (key or permanent name)
web/public/
  landing.html          Static Discord sign-in page
  error.html            Static 404 page for unknown routes and missing files
  error.css             Error page styles
  assets/fonts/         Self-hosted JetBrains Mono used by the error page
web/src/
  main.jsx              Routes / to landing, /app and /public to React
  App.jsx               Chooses owner or public app
  OwnerApp.jsx          Owner dashboard, guild rail, settings
  PublicApp.jsx         Live public console
  features.js           Shared control ids, defaults and normalizers
  useGuildSocket.js     Subscribe/unsubscribe and live event handlers
  spectrumStore.js      External store for frequency frames, read by the waveform
  components/           ServerRail, PublicServerPicker, Brand, ChannelBoard, Queue, Deck, BandwidthMeter, settings, dialogs
  styles.css            Design tokens and responsive layout
```

## Notes

- Unknown routes and missing files (for example `/missing.js` or `/assets/missing.png`) return `web/public/error.html` with HTTP 404 in development, preview and production. `/error` serves the same page directly, and unknown `/api/*` routes return a JSON 404 instead.
- The Discord access token is stored inside a signed, httpOnly cookie. Set `NODE_ENV=production` behind HTTPS so the cookie gets the `Secure` flag.
- `RELAY_PORT` is used instead of `PORT` so the Vite proxy target stays predictable.
- Socket subscriptions accept either a JWT cookie (owner) or `{ guildId, key }` (public). Both REST and sockets validate the key or cookie before joining a room.
- The landing page lives in `web/public`, so Vite copies it to `web/dist/landing.html` and the API server can serve it directly.
