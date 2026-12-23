const MAX_SCALE = 8

// Zoom levels below this snap back to the original size when the fingers are lifted
const SNAP_SCALE = 1.05

// Distance in pixels that a finger has to move before a tap turns into a pan
const PAN_THRESHOLD = 10

// On Windows, Chromium puts videos in a hardware overlay, which is as large as the whole zoomed picture
// (15360x8640 for 8x on a 1080p screen) and gets recreated every time the zoom level changes.
// It only does that for videos that aren't rotated, so rotate it by an invisible amount (less than a pixel).
// The video is then drawn like the rest of the page, where only the visible part has to be rendered.
const DISABLE_OVERLAY = 'rotate(0.00001rad)'

/**
 * Adds pinch to zoom and drag to pan to the video while the player is in full screen.
 * Only the video element is transformed, so the controls and subtitles keep their size and position.
 *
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

  // cached, as reading the window size can force a layout, which is too expensive to do while the fingers are moving
  let width = 0
  let height = 0

  // midpoint of the fingers (relative to the center of the screen) and the distance between them
  let lastX = 0
  let lastY = 0
  let lastDistance = 0

  // `tracking` is a touch that might turn into a gesture, `active` is an ongoing pinch or pan
  let tracking = false
  let active = false

  /**
   * @param {number} value
   * @param {number} limit
   */
  function clamp(value, limit) {
    return Math.min(Math.max(value, -limit), limit)
  }

  function updateSize() {
    width = window.innerWidth
    height = window.innerHeight
  }

  function handleResize() {
    updateSize()
    applyTransform()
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
    const pictureWidth = Math.min(width, height * aspectRatio)
    const pictureHeight = Math.min(height, width / aspectRatio)

    x = clamp(x, Math.max(0, (pictureWidth * scale - width) / 2))
    y = clamp(y, Math.max(0, (pictureHeight * scale - height) / 2))

    video.style.transform = `translate(${x}px, ${y}px) scale(${scale}) ${DISABLE_OVERLAY}`
  }

  /**
   * @param {TouchList} touches
   */
  function readTouches(touches) {
    const first = touches[0]
    const second = touches[1] ?? first

    return {
      midX: (first.clientX + second.clientX - width) / 2,
      midY: (first.clientY + second.clientY - height) / 2,
      distance: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)
    }
  }

  /**
   * @param {TouchList} touches
   */
  function updateStartingPoint(touches) {
    const { midX, midY, distance } = readTouches(touches)

    lastX = midX
    lastY = midY
    lastDistance = distance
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

    updateSize()
    updateStartingPoint(event.touches)

    if (event.touches.length > 1) {
      active = true
      consume(event)
    }
  }

  /**
   * The browser sends at most one touchmove event per frame,
   * so the transform can be updated directly.
   * @param {TouchEvent} event
   */
  function handleTouchMove(event) {
    if (!tracking || (!active && scale === 1)) {
      return
    }

    consume(event)

    const { midX, midY, distance } = readTouches(event.touches)

    if (!active) {
      if (Math.hypot(midX - lastX, midY - lastY) < PAN_THRESHOLD) {
        return
      }

      // start from here, so that the video doesn't jump by the threshold distance
      active = true
      lastX = midX
      lastY = midY
      return
    }

    let ratio = 1

    if (lastDistance > 0 && distance > 0) {
      const newScale = Math.min(Math.max(scale * distance / lastDistance, 1), MAX_SCALE)
      ratio = newScale / scale
      scale = newScale
    }

    // keep the point between the fingers in the same place on the video
    x = midX - (lastX - x) * ratio
    y = midY - (lastY - y) * ratio

    lastX = midX
    lastY = midY
    lastDistance = distance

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
      updateStartingPoint(event.touches)
      return
    }

    const wasActive = active
    tracking = false
    active = false

    if (wasActive) {
      if (scale < SNAP_SCALE) {
        scale = 1
        applyTransform()
      }

      onGestureEnd()
    }
  }

  function removeListeners() {
    container.removeEventListener('touchstart', handleTouchStart, true)
    container.removeEventListener('touchmove', handleTouchMove, true)
    container.removeEventListener('touchend', handleTouchEnd, true)
    container.removeEventListener('touchcancel', handleTouchEnd, true)
    window.removeEventListener('resize', handleResize)
  }

  function handleFullscreenChange() {
    removeListeners()

    tracking = false
    active = false
    scale = 1
    applyTransform()

    // Only listen in full screen, so that there is no cost and no effect on page scrolling otherwise
    if (document.fullscreenElement === container) {
      // Capture the events, as shaka-player stops some of them from bubbling up to the container
      const options = { capture: true, passive: false }

      container.addEventListener('touchstart', handleTouchStart, options)
      container.addEventListener('touchmove', handleTouchMove, options)
      container.addEventListener('touchend', handleTouchEnd, options)
      container.addEventListener('touchcancel', handleTouchEnd, options)
      window.addEventListener('resize', handleResize)
    }
  }

  document.addEventListener('fullscreenchange', handleFullscreenChange)
  handleFullscreenChange()

  return () => {
    document.removeEventListener('fullscreenchange', handleFullscreenChange)
    removeListeners()
  }
}
