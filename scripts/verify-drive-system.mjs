import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { runDriveSystemHealthCheck } from '../api/_lib/gdrive.js'

const ROOT = process.cwd()

function loadLocalEnv() {
  const envPath = path.join(ROOT, '.env')
  if (!fs.existsSync(envPath)) return
  const raw = fs.readFileSync(envPath, 'utf8')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    const val = trimmed.slice(idx + 1).trim()
    if (!process.env[key]) process.env[key] = val
  }
}

function assertStep(label, ok, detail = '') {
  const icon = ok ? '[PASS]' : '[FAIL]'
  console.log(`${icon} ${label}${detail ? ` — ${detail}` : ''}`)
  return ok
}

async function main() {
  loadLocalEnv()
  console.log('\n=== CetakBanner Pre-Push & Google Drive System Verification ===\n')

  let allPassed = true

  // 1. Static checks on API files, vercel.json, SQL, and .gitignore
  const apiFiles = ['api/_lib/gdrive.js', 'api/gdrive-sync.js', 'api/gdrive-keepalive.js', 'api/gdrive-health.js']
  for (const rel of apiFiles) {
    const full = path.join(ROOT, rel)
    let ok = fs.existsSync(full)
    let msg = ''
    if (ok) {
      try {
        execSync(`node --check "${full}"`, { stdio: 'pipe' })
        msg = 'syntax OK'
      } catch (err) {
        ok = false
        msg = err.stderr?.toString() || err.message
      }
    } else {
      msg = 'file missing'
    }
    if (!assertStep(`API check: ${rel}`, ok, msg)) allPassed = false
  }

  try {
    const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'))
    const hasApiExclusion = vercelCfg.rewrites?.some(r => String(r.source || '').includes('api/'))
    const hasKeepaliveCron = vercelCfg.crons?.some(c => c.path === '/api/gdrive-keepalive')
    if (!assertStep('vercel.json /api exclusion & monthly cron', Boolean(hasApiExclusion && hasKeepaliveCron))) {
      allPassed = false
    }
  } catch (err) {
    assertStep('vercel.json valid JSON', false, err.message)
    allPassed = false
  }

  const hasSql = fs.existsSync(path.join(ROOT, 'supabase', 'gdrive_archive_setup.sql'))
  if (!assertStep('SQL migration exists: supabase/gdrive_archive_setup.sql', hasSql)) allPassed = false

  const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8')
  const envIgnored = gitignore.split(/\r?\n/).some(l => l.trim() === '.env')
  if (!assertStep('.gitignore ignores .env secrets', envIgnored)) allPassed = false

  // 2. Frontend Vite build check
  try {
    execSync('npx vite build', { cwd: ROOT, stdio: 'pipe' })
    assertStep('Frontend production build (npx vite build)', true, 'dist/ built cleanly')
  } catch (err) {
    assertStep('Frontend production build (npx vite build)', false, err.stdout?.toString() || err.message)
    allPassed = false
  }

  // 3. Live connectivity & write test if secrets are available in current shell environment
  const hasServerSecrets = Boolean(
    process.env.SUPABASE_SERVICE_ROLE_KEY &&
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REFRESH_TOKEN &&
    process.env.GDRIVE_ROOT_FOLDER_ID
  )

  if (!hasServerSecrets) {
    console.log('\n[INFO] Live Supabase/Google Drive checks skipped here (server secrets stay in Vercel).')
    console.log('       Pass env vars in shell memory OR test live on Vercel via Staff Dashboard -> Folder Harian -> Cek Semua Sistem.\n')
  } else {
    console.log('\n--- Running Live Supabase + Google Drive Integration Checks ---')
    const writeTest = !process.argv.includes('--no-write')
    const health = await runDriveSystemHealthCheck({ writeTest })
    for (const [name, c] of Object.entries(health.checks)) {
      if (!assertStep(`Live check (${name})`, c.ok, c.message)) {
        allPassed = false
      }
    }
  }

  console.log(allPassed ? '\nALL CHECKS PASSED.\n' : '\nSOME CHECKS NEED ATTENTION (see [FAIL] items above).\n')
  process.exit(allPassed ? 0 : 1)
}

main().catch(err => {
  console.error('[FATAL]', err)
  process.exit(1)
})
