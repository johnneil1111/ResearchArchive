import { supabase, BUCKET } from './supabase'

const EXPIRY_OPTIONS = {
  '7d': 7 * 24 * 60 * 60,
  '30d': 30 * 24 * 60 * 60,
  '90d': 90 * 24 * 60 * 60,
}

/**
 * Creates a share link for the given items. Signed URLs for each item's
 * file are generated once, right now, using the owner's own access — that
 * pre-generated URL is what makes the link work for someone with no
 * account: they never touch Supabase auth at all, they just use the
 * bearer URL that was baked in at share-creation time, until it expires.
 */
export async function createShareLink({ ownerId, title, items, expiryKey = '30d', onProgress }) {
  const expirySeconds = EXPIRY_OPTIONS[expiryKey] || EXPIRY_OPTIONS['30d']
  const payloadItems = []

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    onProgress?.(i + 1, items.length)
    let fileUrl = null
    if (item.file_path) {
      const { data } = await supabase.storage.from(BUCKET).createSignedUrl(item.file_path, expirySeconds)
      fileUrl = data?.signedUrl || null
    }
    payloadItems.push({
      title: item.title || 'Untitled',
      subject: item.subject || '',
      location: item.location || '',
      date: item.date_precise || (item.date_estimated_year ? `c. ${item.date_estimated_year}` : ''),
      versionType: item.version_type,
      notes: item.notes || '',
      fileType: item.file_type,
      fileUrl,
    })
  }

  const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 8)
  const expiresAt = new Date(Date.now() + expirySeconds * 1000).toISOString()

  const { error } = await supabase.from('share_links').insert({
    owner_id: ownerId,
    token,
    title,
    payload: { items: payloadItems },
    expires_at: expiresAt,
  })
  if (error) throw error

  return `${window.location.origin}/?share=${token}`
}

/** Fetches a share by token — used by anonymous visitors, no login required. */
export async function fetchSharedContent(token) {
  const { data, error } = await supabase.rpc('get_share_link', { p_token: token })
  if (error) throw error
  return data // null if not found or expired
}
