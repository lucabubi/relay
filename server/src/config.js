import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')

dotenv.config({ path: path.join(root, '.env') })

const env = process.env

export const config = {
  port: Number(env.RELAY_PORT || 4000),
  clientUrl: env.CLIENT_URL || 'http://localhost:5173',
  sessionSecret: env.SESSION_SECRET || 'relay-development-secret-change-me',
  discord: {
    clientId: env.DISCORD_CLIENT_ID || '',
    clientSecret: env.DISCORD_CLIENT_SECRET || '',
    redirectUri: env.DISCORD_REDIRECT_URI || 'http://localhost:5173/app',
    scopes: (env.DISCORD_SCOPES || 'identify guilds').split(' ').filter(Boolean),
    botToken: env.DISCORD_BOT_TOKEN || '',
  },
  ffmpegPath: env.FFMPEG_PATH || '',
  huggingFaceToken: env.HUGGINGFACE_TOKEN || env.HF_TOKEN || '',
}

export const isDemo =
  !config.discord.clientId ||
  !config.discord.clientSecret ||
  !config.discord.botToken
