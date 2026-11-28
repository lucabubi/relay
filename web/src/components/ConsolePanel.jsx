import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import FeatureSwitch from './FeatureSwitch.jsx'

const REVEAL_EXIT_MS = 120

export default function ConsolePanel({
  on,
  passwordProtected = false,
  publicUrl,
  onToggle,
  onCopy,
  onRegenerate,
}) {
  const id = useId()
  const titleId = `${id}-title`
  const descriptionId = `${id}-description`
  const linkLabelId = `${id}-link-label`
  const urlId = `${id}-url`
  const showLink = Boolean(on && publicUrl)
  const [linkMounted, setLinkMounted] = useState(showLink)
  const [linkHeight, setLinkHeight] = useState(0)
  const linkRef = useRef(null)

  // The link's visibility follows the props immediately: never wait for an
  // animation frame, which can be delayed while the tab is in the background.
  // The wrapper stays mounted briefly after closing only to play the exit
  // transition.
  useEffect(() => {
    if (showLink) {
      setLinkMounted(true)
      return undefined
    }
    const timer = setTimeout(() => setLinkMounted(false), REVEAL_EXIT_MS)
    return () => clearTimeout(timer)
  }, [showLink])

  useLayoutEffect(() => {
    const element = linkRef.current
    if (!linkMounted || !element) return undefined

    // The link field wraps at narrow widths, so its height changes after
    // mount. Keep the reveal's max-height in sync with the real content.
    const measure = () => setLinkHeight(element.scrollHeight)
    measure()

    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(measure)
      observer.observe(element)
      return () => observer.disconnect()
    }
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [linkMounted, showLink, publicUrl])

  function handleSurfaceClick(event) {
    if (event.target.closest('a, button, [role="switch"], .console-link')) return
    onToggle(!on)
  }

  return (
    <section
      className={`panel console-panel${on ? ' is-on' : ''}`}
      aria-labelledby={titleId}
      onClick={handleSurfaceClick}
    >
      <div className="console-main">
        <span className="console-glyph">
          <Icon name="headphones" size={17} />
        </span>
        <div className="console-copy">
          <div className="console-title-row">
            <span className="console-title" id={titleId}>Public console</span>
            <span className="state-chip">{on ? 'On' : 'Off'}</span>
            {passwordProtected && (
              <span className="access-lock-badge" title="Password protected">
                <Icon name="lock" size={13} />
                <span className="sr-only">Password protected</span>
              </span>
            )}
          </div>
          <span className="console-description" id={descriptionId}>
            {on
              ? 'Visitors with the link can see the channel, track and queue.'
              : 'The public link is paused. Turn it on to share the console.'}
          </span>
        </div>
        <div className="console-actions">
          <FeatureSwitch
            checked={on}
            onChange={onToggle}
            labelledBy={titleId}
            describedBy={descriptionId}
          />
        </div>
      </div>

      {linkMounted && (
        <div
          className={`console-reveal${showLink ? ' is-visible' : ''}`}
          style={{ maxHeight: showLink ? `${linkHeight}px` : 0 }}
          aria-hidden={!showLink}
          inert={!showLink}
        >
          <div className="console-link" ref={linkRef}>
            <div className="console-link-content">
              <div className="access-link-head">
                <span id={linkLabelId} className="link-label">Public link</span>
                <span>Share this link with anyone on the server.</span>
              </div>
              <div className="link-field">
                <div className="link-input-wrap">
                  <button
                    id={urlId}
                    type="button"
                    className="link-field-input"
                    onClick={onCopy}
                    aria-label="Copy public link"
                    title="Copy public link"
                  >
                    {publicUrl}
                  </button>
                  <a
                    className="link-open"
                    href={publicUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open the public console in a new tab"
                    title="Open in a new tab"
                  >
                    <Icon name="external" size={15} />
                  </a>
                </div>
                <button
                  type="button"
                  className="button button-quiet"
                  onClick={onRegenerate}
                >
                  Regenerate link
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
