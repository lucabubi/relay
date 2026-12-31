import React, { useId, useState } from 'react'
import { SlidersHorizontal, ChevronDown, Lock, KeyRound, ExternalLink, Bot, Eye, EyeOff } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardDescription, CardAction, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'
import { FEATURE_IDS, featureInfo } from '../features.js'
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
  pendingFor = () => null,
  disabled = false,
  onToggle,
  onPasswordEnable,
  onPasswordDisable,
  onPasswordUpdate,
}) {
  const id = useId()
  const [open, setOpen] = useState(() => {
    try { return window.localStorage.getItem('relay-access-open') === '1' } catch { return false }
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

  function toggleOpen(next) {
    setOpen(next)
    try { window.localStorage.setItem('relay-access-open', next ? '1' : '0') } catch {}
  }

  function togglePassword(next) {
    if (next) { setEnableError(''); setEnableOpen(true) }
    else onPasswordDisable()
  }

  async function enablePassword(password) {
    if (!password) { setEnableError('Enter a password for this server.'); return }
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
    if (!password) { setUpdateError('Enter a new password.'); return }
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
    <Card className="min-w-0 overflow-hidden">
      <Collapsible open={open} onOpenChange={toggleOpen}>
        <CardHeader className="border-b">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <div className={cn('mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border bg-muted/40 text-muted-foreground', onCount > 0 && 'border-[var(--signal)]/25 bg-[var(--signal)]/10 text-[var(--signal)]')}>
              <SlidersHorizontal className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">Public controls</CardTitle>
                <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">{onCount}/{SWITCH_FEATURES.length} on</Badge>
              </div>
              <CardDescription className="mt-1">Choose what listeners can do on this server.</CardDescription>
            </div>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="ml-auto shrink-0 gap-1.5 text-muted-foreground">
                <span>{open ? 'Hide' : 'Edit'}</span>
                <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
              </Button>
            </CollapsibleTrigger>
          </div>
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="space-y-5 p-5">
            <div className="grid gap-1 sm:grid-cols-2 sm:gap-x-6">
              {SWITCH_FEATURES.map((feature) => {
                const info = featureInfo(feature, details)
                const descriptionId = `${id}-${feature}-description`
                const pending = pendingFor(`switch:${feature}`)
                return (
                  <div className="flex items-start justify-between gap-4 rounded-lg px-1 py-3" key={feature}>
                    <div className="min-w-0">
                      <span className="block text-sm font-medium" id={`${id}-${feature}`}>{info.label}</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground" id={descriptionId}>{info.description}</span>
                    </div>
                    <FeatureSwitch
                      checked={Boolean(controls[feature])}
                      onChange={(value) => onToggle(feature, value)}
                      labelledBy={`${id}-${feature}`}
                      describedBy={descriptionId}
                      disabled={!consoleEnabled || disabled || Boolean(pending)}
                      pending={pending}
                    />
                  </div>
                )
              })}
            </div>

            <div className="rounded-xl border bg-muted/15 p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Lock className="size-3.5 text-muted-foreground" />
                    <span className="text-sm font-medium" id={`${id}-password`}>Password protection</span>
                    {passwordProtected && <Badge variant="live">Enabled</Badge>}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground" id={`${id}-password-description`}>
                    Require a password before listeners can open this console.
                  </p>
                </div>
                <FeatureSwitch
                  checked={passwordProtected}
                  onChange={togglePassword}
                  labelledBy={`${id}-password`}
                  describedBy={`${id}-password-description`}
                  disabled={disabled || Boolean(pendingFor('switch:password'))}
                  pending={pendingFor('switch:password')}
                />
              </div>

              {passwordProtected && (
                <form className="mt-4 grid gap-2 border-t pt-4" onSubmit={updatePassword} noValidate>
                  <label htmlFor={`${id}-update-password`} className="text-xs font-medium text-muted-foreground">New password</label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1">
                      <Input
                        id={`${id}-update-password`}
                        name="password"
                        type={updateVisible ? 'text' : 'password'}
                        value={updateValue}
                        onChange={(event) => setUpdateValue(event.target.value)}
                        autoComplete="new-password"
                        spellCheck={false}
                        minLength={4}
                        maxLength={128}
                        placeholder="Enter a new password."
                        aria-invalid={Boolean(updateError)}
                        disabled={updateBusy}
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setUpdateVisible((current) => !current)}
                        disabled={updateBusy}
                        className="absolute inset-y-0 right-2 my-auto inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                        aria-label={updateVisible ? 'Hide password' : 'Show password'}
                        aria-pressed={updateVisible}
                        title={updateVisible ? 'Hide password' : 'Show password'}
                      >
                        {updateVisible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                    <Button type="submit" disabled={updateBusy || !updateValue.trim()}>
                      {updateBusy ? 'Updating.' : 'Update password'}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Use at least 4 characters. Changes take effect immediately.</p>
                  {updateError && <p className="text-xs text-destructive" role="alert">{updateError}</p>}
                </form>
              )}
            </div>

            {!botPresent && inviteUrl && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-3 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Bot className="size-4" />
                  <span>Relay is not in this server yet.</span>
                </div>
                <Button asChild variant="outline" size="sm">
                  <a href={inviteUrl} target="_blank" rel="noreferrer">
                    Invite the bot <ExternalLink className="size-3.5" />
                  </a>
                </Button>
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>

      <PasswordDialog
        open={enableOpen}
        title="Turn on password protection"
        description="Set a password listeners will enter before they can open this server’s console."
        submitLabel="Enable protection"
        error={enableError}
        busy={enableBusy}
        onSubmit={enablePassword}
        onCancel={() => { setEnableOpen(false); setEnableError('') }}
      />
    </Card>
  )
}
