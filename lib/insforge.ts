import { createClient } from '@insforge/sdk'

const BASE_URL = process.env.NEXT_PUBLIC_INSFORGE_BASE_URL || 'https://n89dh6y6.us-east.insforge.app'
const ANON_KEY = process.env.NEXT_PUBLIC_INSFORGE_ANON_KEY || ''

export const insforge = createClient({
  baseUrl: BASE_URL,
  anonKey: ANON_KEY,
})
