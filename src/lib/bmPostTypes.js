import { HIRING_NOTES_PLACEHOLDER, parseHiringNotes } from './bmHiringTemplate.js'

const hasHiringRole = (note) => Boolean(parseHiringNotes(note).role)

// Post types for the Content Studio caption generator (Michelle, 7 Dec 2026).
// product: 'required' = a product must be chosen (Product highlight, Promotion),
//          'optional' = a product may be chosen, otherwise write a topic,
//          'hidden'   = the post is not about a product, so only Topic and Key points show.
// The ids are the generator goals in bmCaptionGenerator.js / bmStyleBankCaptions.js.
// Labels are English; the app language setting translates them (src/lib/uiTranslations.js).

const REMOVED_POST_TYPES = [
  { id: 'tips', label: 'Tips', product: 'optional' },
  { id: 'custom', label: 'Custom / other', product: 'hidden' },
]

export const POST_TYPES = [
  { id: 'highlight', label: 'Product highlight', product: 'required' },
  { id: 'promo', label: 'Promotion', product: 'required' },
  {
    id: 'customer',
    label: 'Customer feedback',
    product: 'optional',
    topicPlaceholder: 'Example: Customer feedback on the wardrobe in Kota Kinabalu',
    pointsPlaceholder: 'What the client needed, what was built',
  },
  {
    id: 'event',
    label: 'Event',
    product: 'hidden',
    topicPlaceholder: 'Example: Open Day at the workshop',
    pointsPlaceholder: 'Date, time, place, what people can expect',
  },
  {
    id: 'behind',
    label: 'Behind the scenes',
    product: 'optional',
    topicPlaceholder: 'Example: Finishing process',
    pointsPlaceholder: 'What is happening in the photo or video',
  },
  {
    id: 'hiring',
    label: 'Hiring',
    product: 'hidden',
    topicPlaceholder: 'Example: Intern for the wood workshop',
    pointsPlaceholder: HIRING_NOTES_PLACEHOLDER,
  },
]

// Tips and Custom / other were removed from the dropdown (Michelle, 10 Dec 2026). Their ids stay valid for the
// generator, but the Studio form treats them, and any unknown saved value, as Product highlight.
export const REMOVED_POST_TYPE_IDS = ['tips', 'custom']

export function postTypeById(id) {
  return [...POST_TYPES, ...REMOVED_POST_TYPES].find((item) => item.id === id) || POST_TYPES[0]
}

// The Studio form only: a removed or unknown type reads as Product highlight.
export function studioPostTypeById(id) {
  if (REMOVED_POST_TYPE_IDS.includes(id)) return POST_TYPES[0]
  return postTypeById(id)
}

// What the form needs for a type, given what is typed. Used by the form and by the unit test.
//   hasProduct: a library product or a typed product name (ignored when the type hides Product)
//   topic:      the Topic text
export function studioInputState(type, { hasProduct = false, topic = '', note = '' } = {}) {
  const config = typeof type === 'string' ? postTypeById(type) : type
  const productUsed = config.product !== 'hidden' && hasProduct
  const topicMode = config.product === 'hidden' || (config.product === 'optional' && !productUsed)
  const hasTopic = Boolean(String(topic || '').trim())
  let canGenerate = config.product === 'required' ? productUsed : topicMode ? hasTopic : productUsed
  // Hiring can be generated from the labelled Key points alone (the role may be in "Jawatan:").
  if (config.id === 'hiring' && hasHiringRole(note)) canGenerate = true
  return { productShown: config.product !== 'hidden', productUsed, topicMode, canGenerate }
}
