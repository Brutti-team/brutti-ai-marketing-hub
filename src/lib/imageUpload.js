import { DEMOTE_COVER_ID } from './photoStripOrder.js'
import { blobToDataUrl, dataUrlToBlob, getGalleryImage, saveGalleryImage } from './productImageStore.js'

export const UPLOAD_ORIGINAL_MAX_BYTES = 30 * 1024 * 1024
export const STORED_IMAGE_MAX_BYTES = 1200000
export const KOL_IMAGE_MAX_SIDE = 1280
export const PRODUCT_IMAGE_MAX_SIDE = 1920

const dataUrlBytes = (dataUrl) => Math.ceil(((dataUrl.split(',')[1] || '').length * 3) / 4)

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('This image could not be read.'))
    reader.readAsDataURL(file)
  })
}

export async function shrinkImageToJpeg(file, maxSide) {
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('This image could not be read.'))
      img.src = objectUrl
    })
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.82, 0.7, 0.55]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      if (dataUrlBytes(dataUrl) <= STORED_IMAGE_MAX_BYTES) return dataUrl
    }
    throw new Error('Image is still larger than 1.2 MB after shrinking.')
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export async function shrinkKolImage(file) {
  return shrinkImageToJpeg(file, KOL_IMAGE_MAX_SIDE)
}

export async function prepareProductImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('Use a PNG, JPG, WEBP or GIF image.')
  if (file.size > UPLOAD_ORIGINAL_MAX_BYTES) throw new Error('Use an image file up to 30 MB.')
  if (file.size <= STORED_IMAGE_MAX_BYTES) return { dataUrl: await readFileAsDataUrl(file), name: file.name }
  const dataUrl = await shrinkImageToJpeg(file, PRODUCT_IMAGE_MAX_SIDE)
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'image'
  return { dataUrl, name: `${baseName}.jpg` }
}

export function webpFileName(name) {
  const base = String(name || 'image').replace(/\.[^.]+$/i, '').trim() || 'image'
  return `${base}.webp`
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('This image could not be read.'))
    }
    image.src = url
  })
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('This image could not be saved as WebP.'))
    }, type, quality)
  })
}

export async function shrinkImageToWebp(file, maxSide = PRODUCT_IMAGE_MAX_SIDE) {
  if (!file || !(file.type || '').startsWith('image/')) throw new Error('Use a PNG, JPG, WEBP or GIF image.')
  if (file.size > UPLOAD_ORIGINAL_MAX_BYTES) throw new Error('Use an image file up to 30 MB.')
  const image = await loadImageFromFile(file)
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth || 1, image.naturalHeight || 1))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round((image.naturalWidth || 1) * scale))
  canvas.height = Math.max(1, Math.round((image.naturalHeight || 1) * scale))
  const context = canvas.getContext('2d')
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  let lastBlob = null
  for (const quality of [0.82, 0.7, 0.55]) {
    const blob = await canvasToBlob(canvas, 'image/webp', quality)
    lastBlob = blob
    if (blob.type === 'image/webp' && blob.size <= STORED_IMAGE_MAX_BYTES) {
      return { blob, name: webpFileName(file.name), mimeType: 'image/webp' }
    }
  }
  if (lastBlob?.type === 'image/webp') return { blob: lastBlob, name: webpFileName(file.name), mimeType: 'image/webp' }

  // Some installed PWAs run in browser engines that can display WebP but
  // cannot encode it from canvas. Fall back to JPEG so Files uploads still
  // work from the home-screen app; the source image remains unchanged in shape.
  const jpegDataUrl = await shrinkImageToJpeg(file, maxSide)
  const jpegBlob = dataUrlToBlob(jpegDataUrl)
  if (!jpegBlob || jpegBlob.type !== 'image/jpeg') {
    throw new Error('This browser could not prepare the image. Try choosing a JPG or PNG photo.')
  }
  return {
    blob: jpegBlob,
    name: `${String(file.name || 'image').replace(/\\.[^.]+$/i, '') || 'image'}.jpg`,
    mimeType: 'image/jpeg',
  }
}

export async function prepareExtraImage(file, maxSide = PRODUCT_IMAGE_MAX_SIDE) {
  if (!file.type.startsWith('image/')) throw new Error('Use a PNG, JPG, WEBP or GIF image.')
  if (file.size > UPLOAD_ORIGINAL_MAX_BYTES) throw new Error('Use an image file up to 30 MB.')
  const dataUrl = file.type === 'image/jpeg' && file.size <= STORED_IMAGE_MAX_BYTES
    ? await readFileAsDataUrl(file)
    : await shrinkImageToJpeg(file, maxSide)
  const base = String(file.name || 'image').replace(/\.[^.]+$/, '') || 'image'
  const blob = dataUrlToBlob(dataUrl)
  return { dataUrl, blob, name: `${base}.jpg` }
}

export async function resolvePlannedReorder(plan) {
  let { imageDataUrl, existingImageUrl, imageName, extraImageUrls, extraImageIds, promoteLocal, demoteCoverToLocal } = plan
  if (demoteCoverToLocal) {
    const blob = dataUrlToBlob(demoteCoverToLocal.dataUrl)
    const saved = await saveGalleryImage({ blob, name: demoteCoverToLocal.name || 'photo.jpg', mimeType: blob.type })
    extraImageIds = extraImageIds.map((entry) => entry.id === DEMOTE_COVER_ID ? saved : entry)
    if (!extraImageIds.some((entry) => entry.id === saved.id)) extraImageIds = [...extraImageIds, saved]
  }
  if (promoteLocal) {
    const record = await getGalleryImage(promoteLocal.id)
    if (!record?.blob) throw new Error('This photo is missing. Re-add it or move a different photo.')
    imageDataUrl = await blobToDataUrl(record.blob)
    imageName = promoteLocal.name || record.name || imageName
    existingImageUrl = ''
    extraImageIds = extraImageIds.filter((entry) => entry.id !== promoteLocal.id)
  }
  return { imageDataUrl, existingImageUrl, imageName, extraImageUrls, extraImageIds }
}
