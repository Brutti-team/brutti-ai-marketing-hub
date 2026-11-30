import { useEffect, useState } from 'react'
import { getGalleryObjectUrl, normalizeExtraImageIds } from './productImageStore'

export function useGalleryUrls(rawIds) {
  const extras = normalizeExtraImageIds(rawIds)
  const key = extras.map((item) => item.id).join('|')
  const [urls, setUrls] = useState({})

  useEffect(() => {
    let cancelled = false
    const created = []
    if (!key) {
      setUrls({})
      return undefined
    }
    const items = key.split('|').filter(Boolean).map((id) => ({ id }))
    ;(async () => {
      const next = {}
      for (const item of items) {
        try {
          const url = await getGalleryObjectUrl(item.id)
          if (url) {
            created.push(url)
            next[item.id] = url
          }
        } catch {
          /* Missing blob stays hidden. */
        }
      }
      if (!cancelled) setUrls(next)
    })()
    return () => {
      cancelled = true
      created.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [key])

  return { extras, urls }
}

export function gallerySourcesForProduct(primarySrc, extras, urls, primaryName = '') {
  const sources = []
  const first = String(primarySrc || '').trim()
  if (first) sources.push({ src: first, name: primaryName, id: 'primary' })
  for (const item of extras || []) {
    const src = urls?.[item.id]
    if (src) sources.push({ src, name: item.name || '', id: item.id })
  }
  return sources
}
