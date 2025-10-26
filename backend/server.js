import dotenv from 'dotenv'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// Load env BEFORE any route/module imports
const envPath = join(__dirname, 'backend', '.env')
console.log('🔑 Bootstrapping server with .env at:', envPath)
dotenv.config({ path: envPath })

// Then start the main server
await import('./index.js')


