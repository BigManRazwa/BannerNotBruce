import {
  createSupabaseAdmin,
  authorizeDriveRequest,
  runDriveSystemHealthCheck,
} from './_lib/gdrive.js'

function wantsWriteTest(req) {
  if (req.query?.writeTest === '1' || req.query?.writeTest === 'true') return true
  if (typeof req.body === 'string') {
    try { return Boolean(JSON.parse(req.body)?.writeTest) } catch { return false }
  }
  return Boolean(req.body?.writeTest)
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const supabaseAdmin = createSupabaseAdmin()
  const authCheck = await authorizeDriveRequest(req, supabaseAdmin)
  if (!authCheck.ok) {
    return res.status(401).json({ error: 'Unauthorized: login Staff/Admin atau x-webhook-secret diperlukan' })
  }

  const writeTest = req.method === 'POST' && wantsWriteTest(req)
  const report = await runDriveSystemHealthCheck({ writeTest })
  return res.status(200).json(report)
}
