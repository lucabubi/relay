<p align="center">
  <a href="https://relay.lucabubi.me" target="_blank" rel="noopener noreferrer">
    <img src="web/public/favicon.svg" width="128" alt="Relay icon" />
  </a>
</p>

<h1 align="center">Relay</h1>

<p align="center">
  <strong>Pass the aux to your Discord server.</strong><br />
  A web-controlled audio bot with a sleek owner dashboard and a shareable public console.
</p>

<p align="center">
  <a href="https://relay.lucabubi.me" target="_blank" rel="noopener noreferrer"><strong>relay.lucabubi.me</strong></a>
  &nbsp;·&nbsp;
  <a href="https://relay.lucabubi.me/public" target="_blank" rel="noopener noreferrer">Public consoles</a>
  &nbsp;·&nbsp;
  <a href="#quick-start" target="_blank" rel="noopener noreferrer">Self-host</a>
  &nbsp;·&nbsp;
  <a href="#license" target="_blank" rel="noopener noreferrer">License</a>
</p>

<p align="center">
  <img alt="Discord" src="https://img.shields.io/badge/Discord-bot-5865F2?style=flat-square&logo=discord&logoColor=white" />
  <img alt="Version" src="https://img.shields.io/badge/version-v1.4-1f6f5c?style=flat-square" />
  <img alt="License" src="https://img.shields.io/badge/license-GPL--3.0-2b2f36?style=flat-square" />
</p>

<p align="center">
  <a href="https://status.lucabubi.me" target="_blank" rel="noopener noreferrer">
    <img alt="lucabubi.me status" src="https://status.lucabubi.me/svg?type=4&theme=light" />
  </a>
</p>


> [!WARNING]
> This open-source project is being developed with the assistance of Opencode AI models. Provided "as is", without warranty of any kind. I'm self-hosting it and covering all the related costs. Consider giving it a star if you find it useful. ❤

Relay lets a Discord server owner control music from a clean web dashboard, then share a live public page so listeners can queue songs, move the bot, or adjust playback — only with the permissions you choose. No clunky commands. No guessing what's playing. Just one shared board for the whole room.

<p align="center">
  <a href="https://relay.lucabubi.me" target="_blank" rel="noopener noreferrer">
    <img src="docs/screenshots/app-dashboard.png" alt="Relay owner dashboard showing server controls, public console settings, and the player" width="98%" />
    <img src="docs/screenshots/app-dashboard-qr.png" alt="Relay owner dashboard showing qr code" width="49%" />
    <img src="docs/screenshots/app-dashboard-mobile.png" alt="Relay owner dashboard mobile view" width="49%" />
  </a>
</p>

<p align="center">
  <em>The owner dashboard: manage channels, share a public link, and control playback in one place.</em>
</p>

## Why people use Relay

- **One link, everyone in sync.** Share a public console like `/public/your-server`. Everyone sees the same track, queue, and channel state in real time.
- **You decide what visitors can do.** Turn each control on or off: move the bot, play links, manage the queue, playback, volume, disconnect, public listing, and password protection.
- **Plays from the places people actually use.** Paste a link or search by text. Relay resolves YouTube, SoundCloud, Bandcamp, direct audio links, and Spotify track links (matched to a public source).
- **Built for real servers.** Permanent custom links, QR codes, live spectrum/player state, bandwidth visibility, queue management, and a `/dashboard` Discord command that gives users the current public link.
- **Self-hostable and transparent.** No hidden database dump in the repo, no bundled secrets, and a simple Node + React stack you can run yourself.

<table>
  <tr>
    <td width="50%">
      <a href="https://relay.lucabubi.me" target="_blank" rel="noopener noreferrer">
        <img src="docs/screenshots/public-console.png" alt="Relay public console showing a shared server view" width="100%" />
      </a>
    </td>
    <td width="50%">
      <h3>Made to be shared</h3>
      <p>The public console works without a Discord login. Owners can keep it private, list it publicly, protect it with a password, or hand out a permanent link that survives restarts.</p>
      <p><strong>Good for:</strong> listening parties, study rooms, community servers, game nights, and any voice channel tired of bot command spam.</p>
    </td>
  </tr>
</table>

## What Relay can do

| Area | What you get |
| --- | --- |
| **Owner dashboard** | Discord sign-in, server picker, voice channel board, player, queue, bandwidth, and per-server sharing settings. |
| **Public console** | Live shared view at a random or permanent link, with only the controls the owner enabled. |
| **Playback** | Play/queue links, search text, pause/resume/stop/skip, seek, volume/mute, cancel slow loads. |
| **Queue** | Add tracks, reorder by drag, remove items, clear queue, auto-advance when a track ends. |
| **Sharing** | Random link, permanent `/public/<name>` address, QR code for permanent links, public listing toggle, password protection. |
| **Discord** | `/dashboard` slash command returns the current public console link (ephemeral, visible only to the requester). |

## Quick start

### Requirements

- **Node.js 22.5+** (Relay uses the built-in `node:sqlite` module)
- **Python 3.10+** available at install time (`yt-dlp-exec` downloads the yt-dlp binary)
- **ffmpeg** is provided by `ffmpeg-static` by default (`FFMPEG_PATH` can override it)

### Run locally

```bash
git clone https://github.com/lucabubi/relay.git
cd relay
npm install
npm run dev
```

Open **http://localhost:5173**.

With no Discord credentials configured, Relay starts in **demo mode**: fake servers/channels, working playback state, and public-link flows you can test locally.

### Production-style run

```bash
npm run build
npm start
# http://localhost:4000
```

The server serves the built landing page, owner app, and public app.

## Connect a real Discord bot

1. Create an application in the <a href="https://discord.com/developers/applications" target="_blank" rel="noopener noreferrer">Discord Developer Portal</a>.
2. Add an OAuth2 redirect:
   - local dev: `http://localhost:5173/app`
   - production: `https://your-domain/app`
3. Copy the bot token from the **Bot** page.
4. Invite the bot with scopes `bot applications.commands` and permissions **View Channel, Connect, Speak** (`3146752`).
5. Create your local env file:

   ```bash
   cp .env.example .env
   ```

6. Fill in `.env`:

   ```dotenv
   RELAY_PORT=4000
   SESSION_SECRET=replace-with-a-long-random-string
   DISCORD_CLIENT_ID=...
   DISCORD_CLIENT_SECRET=...
   DISCORD_REDIRECT_URI=http://localhost:5173/app
   DISCORD_BOT_TOKEN=...
   CLIENT_URL=http://localhost:5173
   HUGGINGFACE_TOKEN= # optional, for QR code art generation
   ```

7. Restart Relay.

The owner dashboard only lists servers you **own** (Discord ownership, not just manage permissions). Demo mode treats demo servers as owned.

## Documentation

### How the app is structured

```text
web/                    React + Vite frontend (landing, /app, /public)
server/                 Express + Socket.IO + Discord voice backend
server/db/schema.sql    Tracked SQLite schema (no user data)
data/                   Local runtime data (gitignored)
docs/screenshots/       README screenshots
```

### Main routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page with Discord sign-in / demo entry. |
| `/app` | Owner dashboard (Discord login required). |
| `/public` | Public server picker and shared consoles. |
| `/public/<slug>` | Permanent public console address. |
| `/api/*` | Auth, guild, public, and search endpoints. |

### Public controls

Owners can enable or disable each control per server:

| Control | Effect |
| --- | --- |
| Public console | Shows/hides the live public page. |
| Move the bot | Lets visitors move Relay between voice channels. |
| Play a link | Lets visitors start audio or cancel a slow load. |
| Manage the queue | Lets visitors add, reorder, and remove queued tracks. |
| Playback controls | Lets visitors pause/resume/stop/skip/seek. |
| Volume and mute | Lets visitors change output volume. |
| Disconnect the bot | Lets visitors disconnect Relay from voice. |

Public listing and password protection are separate settings. A direct link can work even when a server is not listed publicly.

### Data & privacy

- Relay stores runtime data locally in SQLite: daily bandwidth totals and public-link password hashes.
- Per-server public settings are stored as JSON in `data/settings/<guildId>.json`.
- The whole `data/` directory and `*.sqlite`/`*.db` files are gitignored.
- OAuth access tokens live inside a signed httpOnly cookie.
- Public links never expose password tokens in the URL.

Useful commands:

```bash
npm run db:init    # create missing tables from server/db/schema.sql
npm run db:reset   # delete local runtime DB and recreate an empty one
```

### Audio notes

- Audio is resolved via direct links, yt-dlp, or YouTube search fallback.
- Spotify track links are matched through public metadata/oEmbed, then resolved to a playable public source (not DRM Spotify playback).
- Playlist loads are capped (80 tracks) to avoid accidental huge queues.
- Some media cannot be played (age/region/login/DRM restrictions) and errors are surfaced in the UI.

## Tech stack

- **Frontend:** React 19, Vite, Tailwind CSS, Radix UI, Socket.IO client
- **Backend:** Node.js, Express, Socket.IO, discord.js, @discordjs/voice
- **Media:** yt-dlp, ffmpeg / ffmpeg-static
- **Auth:** Discord OAuth2 (`identify guilds`) + signed httpOnly session cookie
- **Storage:** SQLite (`node:sqlite`) + local JSON settings

## Contributing

Issues and pull requests are welcome. If you're reporting a bug, include:

- what you expected vs. what happened
- steps to reproduce
- whether you were in demo mode or using a real Discord bot
- relevant logs/screenshots (without tokens or secrets)

## License

Relay is licensed under the **GNU General Public License v3.0**. See <a href="LICENSE" target="_blank" rel="noopener noreferrer">LICENSE</a>.

## Credits

Made with ❤ by <a href="https://github.com/lucabubi" target="_blank" rel="noopener noreferrer">luca</a>.

<p align="center">
  <a href="https://status.lucabubi.me" target="_blank" rel="noopener noreferrer">
    <img alt="lucabubi.me status" src="https://status.lucabubi.me/svg?type=1&theme=light" />
  </a>
</p>

<p align="center">
  <a href="https://relay.lucabubi.me" target="_blank" rel="noopener noreferrer">
    <img src="web/public/favicon.svg" width="32" alt="Relay icon" />
  </a>
  <br />
  <sub>Relay is not affiliated with or endorsed by Discord Inc.</sub>
</p>