import { db } from './db.js'

const find = db.prepare('SELECT salt, hash, version FROM guild_passwords WHERE guild_id = ?')
const upsert = db.prepare(`
  INSERT INTO guild_passwords (guild_id, salt, hash, version)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(guild_id) DO UPDATE SET
    salt = excluded.salt,
    hash = excluded.hash,
    version = excluded.version
`)
const remove = db.prepare('DELETE FROM guild_passwords WHERE guild_id = ?')

export function loadPassword(guildId) {
  return find.get(guildId) || null
}

export function savePassword(guildId, record) {
  upsert.run(guildId, record.salt, record.hash, record.version)
}

export function removePassword(guildId) {
  remove.run(guildId)
}
