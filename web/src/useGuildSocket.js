import { useEffect, useRef } from 'react'
import { socket } from './socket.js'

function subscription(guildId, key, pass) {
  return key ? { guildId, key, pass } : { guildId }
}

function withoutGuild(payload) {
  const { guildId, ...rest } = payload
  return rest
}

export function useGuildSocket({ guildId, key, pass, onState, onControls, onNotice, onVoice, onBandwidth, onSpectrum, onError }) {
  const handlers = useRef({})

  useEffect(() => {
    handlers.current = { onState, onControls, onNotice, onVoice, onBandwidth, onSpectrum, onError }
  })

  useEffect(() => {
    if (!guildId) return undefined

    if (!socket.connected) socket.connect()
    const payload = subscription(guildId, key, pass)
    const subscribe = () => socket.emit('subscribe', payload)
    const belongs = (data) => Boolean(data && data.guildId === guildId)

    const receiveState = (state) => {
      if (belongs(state)) handlers.current.onState?.(state)
    }
    const receiveControls = (event) => {
      if (!belongs(event)) return
      handlers.current.onControls?.(event.controls)
    }
    const receiveNotice = (notice) => {
      if (belongs(notice)) handlers.current.onNotice?.(notice)
    }
    const receiveVoice = (event) => {
      if (belongs(event)) handlers.current.onVoice?.(event)
    }
    const receiveBandwidth = (data) => {
      if (belongs(data)) handlers.current.onBandwidth?.(withoutGuild(data))
    }
    const receiveSpectrum = (data) => {
      if (belongs(data)) handlers.current.onSpectrum?.(data)
    }
    const receiveError = (error) => handlers.current.onError?.(error)

    socket.on('state', receiveState)
    socket.on('controls', receiveControls)
    socket.on('notice', receiveNotice)
    socket.on('voice-update', receiveVoice)
    socket.on('bandwidth', receiveBandwidth)
    socket.on('spectrum', receiveSpectrum)
    socket.on('connect_error', receiveError)
    socket.on('connect', subscribe)
    if (socket.connected) subscribe()

    return () => {
      socket.off('state', receiveState)
      socket.off('controls', receiveControls)
      socket.off('notice', receiveNotice)
      socket.off('voice-update', receiveVoice)
      socket.off('bandwidth', receiveBandwidth)
      socket.off('spectrum', receiveSpectrum)
      socket.off('connect_error', receiveError)
      socket.off('connect', subscribe)
      socket.emit('unsubscribe', payload)
    }
  }, [guildId, key, pass])
}
