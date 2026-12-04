import {
  ApplicationIntegrationType,
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
} from 'discord.js'
import { config } from './config.js'
import { store } from './store.js'

export const DASHBOARD_COMMAND = new SlashCommandBuilder()
  .setName('dashboard')
  .setDescription('Get the public console link for this server')
  .setDMPermission(false)
  .setContexts([InteractionContextType.Guild])
  .setIntegrationTypes([ApplicationIntegrationType.GuildInstall])

export async function registerDiscordCommands(client) {
  try {
    await client.application.commands.set([DASHBOARD_COMMAND.toJSON()])
    console.log('[discord] slash commands registered')
  } catch (error) {
    console.error('[discord] failed to register slash commands:', error.message)
  }
}

function dashboardEnabledMessage(publicUrl) {
  return [
    '**Public console for this server**',
    `Open the dashboard: ${publicUrl}`,
    '',
    'This is a public console: anyone with the link can open it.',
    'The specific actions available can be changed (in a few seconds) by whoever configured the bot from the administrator panel: https://relay.lucabubi.me',
    '',
  ].join('\n')
}

function dashboardDisabledMessage() {
  return [
    '**Public console not enabled**',
    'To receive the dashboard link, a bot administrator must sign in at https://relay.lucabubi.me and enable the Public console option.',
    '',
    'Once enabled, run `/dashboard` again to receive the link.',
    '',
  ].join('\n')
}

export async function handleInteraction(interaction) {
  if (!interaction.isChatInputCommand()) return
  if (interaction.commandName !== 'dashboard') return

  if (!interaction.inGuild() || !interaction.guildId) {
    await interaction.reply({
      content: 'This command is only available inside a server.',
      flags: MessageFlags.Ephemeral,
    })
    return
  }

  const guildId = interaction.guildId
  const session = store.get(guildId)

  if (session.controls?.status) {
    const publicUrl = `${config.clientUrl}/public?guild=${guildId}&key=${session.publicKey}`
    await interaction.reply({
      content: dashboardEnabledMessage(publicUrl),
      flags: MessageFlags.Ephemeral,
    })
    return
  }

  await interaction.reply({
    content: dashboardDisabledMessage(),
    flags: MessageFlags.Ephemeral,
  })
}
