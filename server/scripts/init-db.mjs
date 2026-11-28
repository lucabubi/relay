import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const schemaPath = path.join(root, 'server', 'db', 'schema.sql')
const defaultDbPath = path.join(root, 'data', 'relay.sqlite')

function usage() {
  console.log(`Usage: node server/scripts/init-db.mjs [options]

Creates the local SQLite database from server/db/schema.sql.

Options:
  --db <path>   Use a different database file (default: data/relay.sqlite)
  --force       Delete the existing database and recreate it empty (destructive)
  -h, --help    Show this help`)
}

const args = process.argv.slice(2)
let force = false
let dbPath = defaultDbPath

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i]
  if (arg === '--help' || arg === '-h') {
    usage()
    process.exit(0)
  } else if (arg === '--force' || arg === '-f') {
    force = true
  } else if (arg === '--db') {
    const value = args[i + 1]
    if (!value || value.startsWith('-')) {
      console.error('--db requires a file path')
      process.exit(1)
    }
    dbPath = path.resolve(value)
    i += 1
  } else {
    console.error(`Unknown option: ${arg}`)
    usage()
    process.exit(1)
  }
}

const schema = fs.readFileSync(schemaPath, 'utf8')
fs.mkdirSync(path.dirname(dbPath), { recursive: true })

if (force) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const file = `${dbPath}${suffix}`
    if (fs.existsSync(file)) {
      fs.rmSync(file)
      console.log(`Removed ${path.relative(root, file) || file}`)
    }
  }
}

const existed = fs.existsSync(dbPath)
const db = new DatabaseSync(dbPath)
try {
  db.exec(schema)
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((row) => row.name)
  console.log(`${existed && !force ? 'Database ready' : 'Database created'}: ${dbPath}`)
  console.log(`Tables: ${tables.join(', ')}`)
  if (force) console.log('Existing data was removed.')
  else if (existed) console.log('Existing rows were kept.')
  else console.log('The database is empty and ready.')
} finally {
  db.close()
}
