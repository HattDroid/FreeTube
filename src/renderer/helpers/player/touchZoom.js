const MAX_SCALE = 5

// Zoom levels below this snap back to the original size when the fingers are lifted
const SNAP_SCALE = 1.05

// Distance in pixels that a finger has to move before a tap turns into a pan
const PAN_THRESHOLD = 10

// On Windows, Chromium puts videos in a hardware overlay, which is as large as the whole zoomed picture
// (9600x5400 for 5x on a 1080p screen) and gets recreated every time the zoom level changes.
// It only does that for videos that aren't rotated, so rotate it by an invisible amount (less than a pixel).
const DISABLE_OVERLAY = 'rotate(0.00001rad)'

/**
 * Adds pinch to zoom and drag to pan to the video while the player is in full screen.
 * Taps are left alone, so that the shaka-player touch controls keep working while zoomed in.
 * @param {HTMLElement} container
 * @param {HTMLVideoElement} video
 * @param {() => boolean} isAllowed
 * @param {() => void} onGestureEnd
 * @returns {() => void} clean up function
 */
export function setupTouchZoom(container, video, isAllowed, onGestureEnd) {
  let scale = 1
  let x = 0
  let y = 0

  // cached, as reading the window size can force a layout
  let width = 0
  let height = 0

  let last = { x: 0, y: 0, distance: 0 }

  // `tracking` is a touch that might turn into a gesture, `active` is an ongoing pinch or pan
  let tracking = false
  let active = false

  /** @type {AbortController | null} */
  let listeners = null

  /**
   * @param {number} value
   * @param {number} min
   * @param {number} max
   */
  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max)
  }

  function applyTransform() {
    if (scale === 1) {
      x = 0
      y = 0
      video.style.transform = ''
      return
    }

    // Use the size of the picture without the black bars, so that it can't be moved off the screen
    const aspectRatio = video.videoWidth > 0 ? video.videoWidth / video.videoHeight : width / height
    const maxX = Math.max(0, (Math.min(width, height * aspectRatio) * scale - width) / 2)
    const maxY = Math.max(0, (Math.min(height, width / aspectRatio) * scale - height) / 2)

    x = clamp(x, -maxX, maxX)
    y = clamp(y, -maxY, maxY)

    video.style.transform = `translate(${x}px, ${y}px) scale(${scale}) ${DISABLE_OVERLAY}`
  }

  function handleResize() {
    width = window.innerWidth
    height = window.innerHeight
    applyTransform()
  }

  /**
   * Returns the midpoint of the fingers, relative to the center of the screen, and the distance between them
   * @param {TouchList} touches
   */
  function readTouches([first, second = first]) {
    return {
      x: (first.clientX + second.clientX - width) / 2,
      y: (first.clientY + second.clientY - height) / 2,
      distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)
    }
  }

  /**
   * Stops shaka-player and the browser from handling the event
   * @param {TouchEvent} event
   */
  function consume(event) {
    event.stopPropagation()

    if (event.cancelable) {
      event.preventDefault()
    }
  }

  /**
   * @param {TouchEvent} event
   */
  function handleTouchStart(event) {
    if (event.touches.length === 1) {
      active = false
      // don't interfere with the seek bar, buttons and menus
      tracking = isAllowed() && !event.target.closest('.shaka-no-propagation')
    }

    if (!tracking) {
      return
    }

    last = readTouches(event.touches)

    if (event.touches.length > 1) {
      active = true
      consume(event)
    }
  }

  /**
   * @param {TouchEvent} event
   */
  function handleTouchMove(event) {
    if (!tracking || (!active && scale === 1)) {
      return
    }

    consume(event)

    const current = readTouches(event.touches)

    if (!active) {
      if (Math.hypot(current.x - last.x, current.y - last.y) >= PAN_THRESHOLD) {
        // start from here, so that the video doesn't jump by the threshold distance
        active = true
        last = current
      }
      return
    }

    let ratio = 1

    if (last.distance > 0 && current.distance > 0) {
      const newScale = clamp(scale * current.distance / last.distance, 1, MAX_SCALE)
      ratio = newScale / scale
      scale = newScale
    }

    // keep the point between the fingers in the same place on the video
    x = current.x - (last.x - x) * ratio
    y = current.y - (last.y - y) * ratio
    last = current

    applyTransform()
  }

  /**
   * @param {TouchEvent} event
   */
  function handleTouchEnd(event) {
    if (!tracking) {
      return
    }

    if (active) {
      consume(event)
    }

    if (event.touches.length > 0) {
      // continue with the remaining fingers
      last = readTouches(event.touches)
      return
    }

    tracking = false

    if (active) {
      active = false

      if (scale < SNAP_SCALE) {
        scale = 1
        applyTransform()
      }

      onGestureEnd()
    }
  }

  function handleFullscreenChange() {
    listeners?.abort()
    listeners = null

    tracking = false
    active = false
    scale = 1
    handleResize()

    // Only listen in full screen, so that there is no cost and no effect on page scrolling otherwise
    if (document.fullscreenElement === container) {
      listeners = new AbortController()

      // Capture the events, as shaka-player stops some of them from bubbling up to the container
      const options = { capture: true, passive: false, signal: listeners.signal }

      container.addEventListener('touchstart', handleTouchStart, options)
      container.addEventListener('touchmove', handleTouchMove, options)
      container.addEventListener('touchend', handleTouchEnd, options)
      container.addEventListener('touchcancel', handleTouchEnd, options)
      window.addEventListener('resize', handleResize, options)
    }
  }

  document.addEventListener('fullscreenchange', handleFullscreenChange)
  handleFullscreenChange()

  return () => {
    document.removeEventListener('fullscreenchange', handleFullscreenChange)
    listeners?.abort()
  }
}
