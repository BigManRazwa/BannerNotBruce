import { getGoogleAccessToken, verifyRootFolder } from './_lib/gdrive.js'

/**
 * Monthly keep-alive endpoint invoked by Vercel Cron (`0 0 1 * *`).
 * Exchanging the refresh token resets Google's 6-month inactivity clock
 * so OAuth credentials stay valid even during quiet months.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized cron request' })
  }

  try {
    const accessToken = await getGoogleAccessToken()
    const rootFolderId = process.env.GDRIVE_ROOT_FOLDER_ID
    let rootFolderName = null

    if (rootFolderId) {
      const folder = await verifyRootFolder(accessToken, rootFolderId)
      rootFolderName = folder?.name || rootFolderId
    }

    return res.status(200).json({
      ok: true,
      refreshedAt: new Date().toISOString(),
      rootFolderName,
    })
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: String(err?.message || err || 'Keep-alive refresh failed'),
    })
  }
}
