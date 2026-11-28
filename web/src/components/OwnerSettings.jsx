import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { FEATURE_IDS, featureInfo } from '../features.js'
import Icon from './Icon.jsx'
import FeatureSwitch from './FeatureSwitch.jsx'
import PasswordDialog from './PasswordDialog.jsx'

const SWITCH_FEATURES = FEATURE_IDS.filter((id) => id !== 'status')

export default function OwnerSettings({
  controls,
  details,
  consoleOn = true,
  passwordProtected = false,
  botPresent = true,
  inviteUrl,
  onToggle,
  onPasswordEnable,
  onPasswordDisable,
  onPasswordUpdate,
}) {
  const id = useId()
  const bodyId = `${id}-body`
  const contentRef = useRef(null)
  const [height, setHeight] = useState(null)
  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem('relay-access-open') === '1'
    } catch {
      return false
    }
  })
  const [enableOpen, setEnableOpen] = useState(false)
  const [enableBusy, setEnableBusy] = useState(false)
  const [enableError, setEnableError] = useState('')
  const [updateValue, setUpdateValue] = useState('')
  const [updateVisible, setUpdateVisible] = useState(false)
  const [updateBusy, setUpdateBusy] = useState(false)
  const [updateError, setUpdateError] = useState('')
  const consoleEnabled = Boolean(consoleOn)
  const onCount = SWITCH_FEATURES.filter((feature) => controls[feature]).length
  const passwordLabelId = `${id}-password`
  const passwordDescriptionId = `${id}-password-description`
  const updateInputId = `${id}-update-password`
  const updateHelpId = `${id}-update-help`
  const updateErrorId = `${id}-update-error`

  useLayoutEffect(() => {
    const content = contentRef.current
    if (!content) return undefined

    const measure = () => {
      const next = content.scrollHeight
      setHeight((current) => (current === next ? current : next))
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(content)
    return () => observer.disconnect()
  }, [controls, botPresent, inviteUrl])

  function toggleOpen() {
    setOpen((current) => {
      const next = !current
      try {
        window.localStorage.setItem('relay-access-open', next ? '1' : '0')
      } catch {
        // Collapsing still works when storage is unavailable.
      }
      return next
    })
  }

  function togglePassword(next) {
    if (next) {
      setEnableError('')
      setEnableOpen(true)
    } else {
      onPasswordDisable()
    }
  }

  async function enablePassword(password) {
    if (!password) {
      setEnableError('Enter a password for this server.')
      return
    }
    setEnableBusy(true)
    setEnableError('')
    try {
      await onPasswordEnable(password)
      setEnableOpen(false)
    } catch (error) {
      setEnableError(error.message)
    } finally {
      setEnableBusy(false)
    }
  }

  async function updatePassword(event) {
    event.preventDefault()
    if (updateBusy) return
    const password = updateValue.trim()
    if (!password) {
      setUpdateError('Enter a new password.')
      return
    }
    setUpdateBusy(true)
    setUpdateError('')
    try {
      await onPasswordUpdate(password)
      setUpdateValue('')
      setUpdateVisible(false)
    } catch (error) {
      setUpdateError(error.message)
    } finally {
      setUpdateBusy(false)
    }
  }

  return (
    <section className="panel settings-panel access-panel" aria-labelledby={`${id}-title`}>
      <h2 className="access-title-wrap">
        <button
          type="button"
          className="panel-head access-head access-toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={toggleOpen}
        >
          <span className="access-heading">
            <span className={`access-glyph${onCount > 0 ? ' is-lit' : ''}`}>
              <Icon name="users" size={18} />
            </span>
            <span className="access-copy">
              <span className="access-title-row">
                <span id={`${id}-title`} className="access-title">Public controls</span>
              </span>
              <span className="access-subtitle">Choose what listeners can do on this server.</span>
            </span>
          </span>
          <span className="access-toggle-end">
            <span className="access-count mono" aria-live="polite" aria-atomic="true">
              {onCount}/{SWITCH_FEATURES.length} on
            </span>
            <Icon name="chevron" size={16} className="access-chevron" />
          </span>
        </button>
      </h2>

      <div
        id={bodyId}
        className="access-collapse"
        style={{ height: open ? (height === null ? 'auto' : `${height}px`) : 0, opacity: open ? 1 : 0 }}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="access-collapse-inner" ref={contentRef}>
          <div className="access-controls">
            {SWITCH_FEATURES.map((feature) => {
              const info = featureInfo(feature, details)
              const descriptionId = `${id}-${feature}-description`
              return (
                <div className="setting-row" key={feature}>
                  <div className="setting-copy">
                    <span className="setting-label" id={`${id}-${feature}`}>{info.label}</span>
                    <span className="setting-description" id={descriptionId}>{info.description}</span>
                  </div>
                  <FeatureSwitch
                    checked={Boolean(controls[feature])}
                    onChange={(value) => onToggle(feature, value)}
                    labelledBy={`${id}-${feature}`}
                    describedBy={descriptionId}
                    disabled={!consoleEnabled}
                  />
                </div>
              )
            })}
          </div>

          <div className="access-password">
            <div className="setting-row">
              <div className="setting-copy">
                <span className="setting-label" id={passwordLabelId}>Password protection</span>
                <span className="setting-description" id={passwordDescriptionId}>
                  Require a password before listeners can open this console.
                </span>
              </div>
              <FeatureSwitch
                checked={passwordProtected}
                onChange={togglePassword}
                labelledBy={passwordLabelId}
                describedBy={passwordDescriptionId}
              />
            </div>

            {passwordProtected && (
              <form className="password-update" onSubmit={updatePassword} noValidate>
                <label htmlFor={updateInputId}>New password</label>
                <div className="password-input-wrap">
                  <input
                    id={updateInputId}
                    name="password"
                    type={updateVisible ? 'text' : 'password'}
                    value={updateValue}
                    onChange={(event) => setUpdateValue(event.target.value)}
                    autoComplete="new-password"
                    spellCheck={false}
                    minLength={4}
                    maxLength={128}
                    placeholder="Enter a new password…"
                    aria-invalid={Boolean(updateError)}
                    aria-describedby={updateError ? `${updateHelpId} ${updateErrorId}` : updateHelpId}
                    disabled={updateBusy}
                  />
                  <button
                    type="button"
                    className="button button-text password-toggle"
                    aria-label={updateVisible ? 'Hide new password' : 'Show new password'}
                    onClick={() => setUpdateVisible((current) => !current)}
                    disabled={updateBusy}
                  >
                    {updateVisible ? 'Hide' : 'Show'}
                  </button>
                  <button
                    type="submit"
                    className="button button-primary password-update-button"
                    disabled={updateBusy || !updateValue.trim()}
                  >
                    {updateBusy ? 'Updating…' : 'Update password'}
                  </button>
                </div>
                <p id={updateHelpId} className="field-help">
                  Use at least 4 characters. Changes take effect immediately.
                </p>
                {updateError && (
                  <p id={updateErrorId} className="field-error" role="alert">{updateError}</p>
                )}
              </form>
            )}
          </div>

          {!botPresent && inviteUrl && (
            <footer className="access-foot">
              <span>Relay is not in this server yet.</span>
              <a className="invite-link" href={inviteUrl} target="_blank" rel="noreferrer">
                Invite the bot <Icon name="disc" size={15} />
              </a>
            </footer>
          )}
        </div>
      </div>

      <PasswordDialog
        open={enableOpen}
        title="Turn on password protection"
        description="Set a password listeners will enter before they can open this server’s console."
        submitLabel="Enable protection"
        autoComplete="new-password"
        error={enableError}
        busy={enableBusy}
        onSubmit={enablePassword}
        onCancel={() => {
          setEnableOpen(false)
          setEnableError('')
        }}
      />
    </section>
  )
}
