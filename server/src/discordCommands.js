import {
  ApplicationIntegrationType,
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
} from 'discord.js'
import { config } from './config.js'
import { store } from './store.js'
import { voiceGuildsForUser } from './discordController.js'

export const DASHBOARD_COMMAND = new SlashCommandBuilder()
  .setName('dashboard')
  .setDescription('Get the public console link for this server')
  .setContexts([InteractionContextType.Guild, InteractionContextType.BotDM])
  .setIntegrationTypes([ApplicationIntegrationType.GuildInstall])

export async function registerDiscordCommands(client) {
  try {
    await client.application.commands.set([DASHBOARD_COMMAND.toJSON()])
    console.log('[discord] slash commands registered')
  } catch (error) {
    console.error('[discord] failed to register slash commands:', error.message)
  }
}

function dashboardEnabledMessage(publicUrl, guildName) {
  return [
    guildName ? `**Public console for ${guildName}**` : '**Public console for this server**',
    `Open the dashboard: ${publicUrl}`,
    '',
    'This is a public console: anyone with the link can open it.',
    'The specific actions available can be changed (in a few seconds) by whoever configured the bot from the administrator panel: https://relay.lucabubi.me',
    '',
  ].join('\n')
}

function dashboardDisabledMessage(guildName) {
  return [
    guildName ? `**Public console not enabled for ${guildName}**` : '**Public console not enabled**',
    'To receive the dashboard link, a bot administrator must sign in at https://relay.lucabubi.me and enable the Public console option.',
    '',
    'Once enabled, run `/dashboard` again to receive the link.',
    '',
  ].join('\n')
}

function dashboardNoVoiceMessage() {
  return [
    '**Which server is this for?**',
    'I could not detect you in a voice channel on a server where Relay is present and has visibility permissions.',
    '',
    '- Join a voice channel on a server where Relay is present and has visibility permissions, then run `/dashboard` here again.',
    '- If Relay is not in that server yet, ask a server administrator to invite it at https://relay.lucabubi.me (quick setup).',
    '',
    'If you are in multiple voice channels at once, run `/dashboard` inside the server you want instead.',
    '',
  ].join('\n')
}

function dashboardAmbiguousMessage(names) {
  return [
    '**Which server do you mean?**',
    `You are in a voice channel on multiple servers where Relay is present: ${names.join(', ')}.`,
    '',
    'Please run `/dashboard` inside the server you want the link for.',
  ].join('\n')
}

function replyDashboardForGuild(guildId, guildName) {
  const session = store.get(guildId)
  if (session.controls?.status) {
    const publicUrl = `${config.clientUrl}/public?guild=${guildId}&key=${session.publicKey}`
    return dashboardEnabledMessage(publicUrl, guildName)
  }
  return dashboardDisabledMessage(guildName)
}

export async function handleInteraction(interaction) {
  if (!interaction.isChatInputCommand()) return
  if (interaction.commandName !== 'dashboard') return

  // In a server: same behavior as before.
  if (interaction.inGuild() && interaction.guildId) {
    await interaction.reply({
      content: replyDashboardForGuild(interaction.guildId),
      flags: MessageFlags.Ephemeral,
    })
    return
  }

  // In DMs: infer the server from the voice channel the user is currently in.
  const matches = voiceGuildsForUser(interaction.user.id)

  if (matches.length === 1) {
    const guild = matches[0]
    await interaction.reply({
      content: replyDashboardForGuild(guild.id, guild.name),
      flags: MessageFlags.Ephemeral,
    })
    return
  }

  if (matches.length > 1) {
    await interaction.reply({
      content: dashboardAmbiguousMessage(matches.map((guild) => guild.name)),
      flags: MessageFlags.Ephemeral,
    })
    return
  }

  // No match: either the user is not in a voice channel, or they are in a voice
  // channel on a server where the bot is not present (the bot cannot see that).
  await interaction.reply({
    content: dashboardNoVoiceMessage(),
    flags: MessageFlags.Ephemeral,
  })
}
