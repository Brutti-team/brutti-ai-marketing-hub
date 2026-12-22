const BRUTTI_LOGO_URL = `${import.meta.env.BASE_URL}icons/brutti-official-logo.svg`
const BRUTTI_TOUCH_ICON_URL = `${import.meta.env.BASE_URL}icons/brutti-apple-touch-icon.png`

const facebookSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#1877F2"/><path fill="#fff" d="M13.6 20v-7h2.45l.37-2.86H13.6V8.3c0-.83.23-1.39 1.42-1.39h1.52V4.36c-.26-.04-1.17-.11-2.22-.11-2.2 0-3.7 1.34-3.7 3.8v2.09H8.14V13h2.48v7h2.98Z"/></svg>'

function addStyles() {
  if (document.getElementById('brutti-static-fix-style')) return
  const style = document.createElement('style')
  style.id = 'brutti-static-fix-style'
  style.textContent = `
    .brutti-static-brand-logo {
      width: 100%;
      height: 100%;
      display: block;
      object-fit: contain;
      object-position: center;
      border-radius: inherit;
      background: #fff;
    }
    .logo-mark.brutti-logo-forced,
    .brand-monogram.brutti-logo-forced {
      padding: 0 !important;
      overflow: hidden !important;
      background: #fff !important;
      color: transparent !important;
    }
    .content-channel.brutti-facebook-logo {
      display: inline-flex !important;
      align-items: center;
      justify-content: center;
      width: 26px !important;
      height: 26px !important;
      padding: 0 !important;
      overflow: hidden;
      border-radius: 7px !important;
      background: transparent !important;
      color: transparent !important;
    }
    .content-channel.brutti-facebook-logo svg {
      width: 26px;
      height: 26px;
      display: block;
    }
  `
  document.head.appendChild(style)
}

function forceLogo() {
  const selectors = ['.logo-mark', '.brand-monogram', '[data-brand-logo]', '[data-brutti-logo]']
  document.querySelectorAll(selectors.join(',')).forEach((element) => {
    const currentImage = element.querySelector(':scope > img.brutti-static-brand-logo')
    if (
      element.dataset.bruttiStaticLogo === 'true'
      && currentImage?.getAttribute('src') === BRUTTI_LOGO_URL
    ) return

    const image = document.createElement('img')
    image.src = BRUTTI_LOGO_URL
    image.alt = 'BRUTTI'
    image.className = 'brutti-static-brand-logo'
    image.addEventListener('error', () => {
      // iOS and some mobile browsers may fail on SVG; keep the official PNG, never the letter B.
      image.src = BRUTTI_TOUCH_ICON_URL
    }, { once: true })
    element.replaceChildren(image)
    element.classList.add('brutti-logo-forced')
    element.dataset.bruttiStaticLogo = 'true'
    element.dataset.bruttiOfficialLogo = 'true'
  })

  document.querySelectorAll('.content-channel').forEach((element) => {
    if (element.dataset.bruttiFacebookLogo === 'true') return
    element.innerHTML = facebookSvg
    element.classList.add('brutti-facebook-logo')
    element.dataset.bruttiFacebookLogo = 'true'
    element.setAttribute('title', 'Facebook')
  })

  document.querySelectorAll('.brutti-platform-status-strip').forEach((strip) => strip.remove())

  let favicon = document.querySelector('link[rel="icon"]')
  if (!favicon) {
    favicon = document.createElement('link')
    favicon.rel = 'icon'
    document.head.appendChild(favicon)
  }
  if (favicon.href !== new URL(BRUTTI_LOGO_URL, window.location.href).href) favicon.href = BRUTTI_LOGO_URL

  // iOS ignores SVG apple-touch-icons and falls back to a generated letter B on theme_color.
  // Keep the official 180x180 PNG from index.html; never overwrite it with the SVG logo.
  const touchHref = new URL(BRUTTI_TOUCH_ICON_URL, window.location.href).href
  document.querySelectorAll('link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]').forEach((touchIcon) => {
    if (touchIcon.href !== touchHref) {
      touchIcon.href = BRUTTI_TOUCH_ICON_URL
      if (!touchIcon.getAttribute('sizes')) touchIcon.setAttribute('sizes', '180x180')
    }
  })
  if (!document.querySelector('link[rel="apple-touch-icon"]')) {
    const touchIcon = document.createElement('link')
    touchIcon.rel = 'apple-touch-icon'
    touchIcon.setAttribute('sizes', '180x180')
    touchIcon.href = BRUTTI_TOUCH_ICON_URL
    document.head.appendChild(touchIcon)
  }
}

function applyStaticVisualFix() {
  addStyles()
  try {
    window.localStorage.removeItem('brutti-official-logo-url')
  } catch (error) {
    console.debug('Unable to clear cached Brutti logo URL.', error)
  }
  forceLogo()
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', applyStaticVisualFix, { once: true })
} else {
  applyStaticVisualFix()
}

let refreshTimer = 0
const scheduleStaticVisualFix = () => {
  window.clearTimeout(refreshTimer)
  refreshTimer = window.setTimeout(forceLogo, 70)
}

document.addEventListener('click', scheduleStaticVisualFix, true)
document.addEventListener('change', scheduleStaticVisualFix, true)
