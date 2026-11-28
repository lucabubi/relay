import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')

export const dataDir = path.join(root, 'data')
export const dbPath = path.join(dataDir, 'relay.sqlite')
export const schemaPath = path.join(root, 'server', 'db', 'schema.sql')

fs.mkdirSync(dataDir, { recursive: true })

// One connection and one schema for every module that needs the database.
// A fresh clone has no data/ directory, so this creates an empty database.
export const db = new DatabaseSync(dbPath)
db.exec(fs.readFileSync(schemaPath, 'utf8'))
