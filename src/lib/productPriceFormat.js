// Product Library price is shown with a fixed "Starts from RM" prefix.
// The input only holds the amount; the saved value is "Starts from RM1,500".

export const PRICE_DISPLAY_PREFIX = 'Starts from RM'

function stripLeadingPricePrefix(value) {
  let text = String(value ?? '').trim()
  if (!text) return ''
  let next = text
  do {
    text = next
    next = text.replace(/^(?:starts\s+from|rm)\s*/i, '').trim()
  } while (next !== text)
  return next
}

/** Amount only, for the Price input. Strips repeated leading "Starts from" / "RM". */
export function priceAmountForInput(value) {
  return stripLeadingPricePrefix(value)
}

/** Saved value: "Starts from RM<amount>", or "" if the amount is blank. */
export function formatStoredPrice(value) {
  const amount = stripLeadingPricePrefix(value)
  if (!amount) return ''
  return `${PRICE_DISPLAY_PREFIX}${amount}`
}
