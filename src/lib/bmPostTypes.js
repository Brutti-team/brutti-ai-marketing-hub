// Post types for the Content Studio caption generator (Michelle, 7 Dec 2026).
// product: 'required' = a product must be chosen (Product highlight, Promotion),
//          'optional' = a product may be chosen, otherwise write a topic,
//          'hidden'   = the post is not about a product, so only Topic and Key points show.
// The ids are the generator goals in bmCaptionGenerator.js / bmStyleBankCaptions.js.
// Labels are English; the app language setting translates them (src/lib/uiTranslations.js).

export const POST_TYPES = [
  { id: 'highlight', label: 'Product highlight', product: 'required' },
  { id: 'promo', label: 'Promotion', product: 'required' },
  {
    id: 'customer',
    label: 'Project or customer feedback',
    product: 'optional',
    topicPlaceholder: 'Example: Finished wardrobe project in Kota Kinabalu',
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
    pointsPlaceholder: 'What the role needs, how to apply',
  },
  {
    id: 'tips',
    label: 'Tips',
    product: 'optional',
    topicPlaceholder: 'Example: Caring for wood furniture',
    pointsPlaceholder: 'The tips themselves, one per line',
  },
  {
    id: 'custom',
    label: 'Custom / other',
    product: 'hidden',
    topicPlaceholder: 'What is this post about?',
    pointsPlaceholder: 'Facts to include, one per line',
  },
]

export function postTypeById(id) {
  return POST_TYPES.find((item) => item.id === id) || POST_TYPES[0]
}

// What the form needs for a type, given what is typed. Used by the form and by the unit test.
//   hasProduct: a library product or a typed product name (ignored when the type hides Product)
//   topic:      the Topic text
export function studioInputState(type, { hasProduct = false, topic = '' } = {}) {
  const config = typeof type === 'string' ? postTypeById(type) : type
  const productUsed = config.product !== 'hidden' && hasProduct
  const topicMode = config.product === 'hidden' || (config.product === 'optional' && !productUsed)
  const hasTopic = Boolean(String(topic || '').trim())
  const canGenerate = config.product === 'required' ? productUsed : topicMode ? hasTopic : productUsed
  return { productShown: config.product !== 'hidden', productUsed, topicMode, canGenerate }
}
