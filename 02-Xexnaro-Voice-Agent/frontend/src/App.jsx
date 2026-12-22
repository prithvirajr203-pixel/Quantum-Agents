import { useState, useEffect, useRef } from 'react'
import {
  Mic,
  Search,
  Target,
  Globe,
  Palette,
  Share2,
  BarChart3,
  Phone,
  PhoneOff,
  X,
  Check,
  Building2,
  Star,
  TrendingUp
} from 'lucide-react'

import './App.css'

const API_URL = "http://127.0.0.1:8000";

// Must match RAMYA_GREETING in app/main.py exactly (used as cache key).
const RAMYA_GREETING =
  'Hi! Naan Ramya, Xexnaro-lirundhu pesuren. Ungalukku enna help venum?'

// ==================================================
// VOICE TUNING (change these numbers if needed)
// ==================================================

// Normal listening: volume that counts as "the customer is speaking".
const SPEECH_THRESHOLD = 0.012
// How long the customer must be quiet before we send the audio.
const SILENCE_DURATION = 450
// Ignore very short noises.
const MIN_SPEECH_DURATION = 350
// Longest single question.
const MAX_SPEECH_DURATION = 15000

// Interrupting Ramya: volume and duration needed to cut her off.
// Raise BARGE_THRESHOLD (for example to 0.07) if she interrupts herself
// through the speakers. Using headphones avoids the problem completely.
const BARGE_THRESHOLD = 0.05
const BARGE_DURATION = 300

const services = [
  {
    icon: Search,
    title: 'SEO Services',
    text: 'Technical SEO, keyword research, local SEO and content strategies to improve search visibility.'
  },
  {
    icon: Target,
    title: 'Google Ads & PPC',
    text: 'Search, Display, Shopping and YouTube campaigns focused on measurable results.'
  },
  {
    icon: Share2,
    title: 'Social Media Marketing',
    text: 'Social media strategy, content calendars, reels and paid social campaigns.'
  },
  {
    icon: Globe,
    title: 'Website Development',
    text: 'Responsive business and ecommerce websites built for performance and growth.'
  },
  {
    icon: Palette,
    title: 'Branding',
    text: 'Brand strategy, logo design, visual identity and brand guidelines.'
  },
  {
    icon: BarChart3,
    title: 'Content Marketing',
    text: 'SEO copywriting, blogs, landing pages and strategic content.'
  }
]

const waveformBars = Array.from({ length: 25 }, (_, index) => index)

// ==================================================
// REQUEST HELPERS
// ==================================================

// Timeout signal that can also be cancelled by us (for interruptions).
function withTimeout(ms, signal) {
  const timeoutSignal = AbortSignal.timeout(ms)

  if (!signal) return timeoutSignal

  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([timeoutSignal, signal])
  }

  return timeoutSignal
}

// ==================================================
// TTS FETCH HELPER
// ==================================================

async function fetchTtsBlob(text, language = 'en-IN', signal = null) {
  const response = await fetch(`${API_URL}/api/tts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ text, language }),
    signal: withTimeout(45000, signal)
  })

  if (!response.ok) {
    const data = await response.json().catch(() => ({}))

    throw new Error(
      data.detail ||
      data.error ||
      `TTS service returned HTTP ${response.status}`
    )
  }

  const blob = await response.blob()

  if (!blob || blob.size === 0) {
    throw new Error('Ramya returned empty audio.')
  }

  return blob
}

// ==================================================
// LANGUAGE DETECTION
// ==================================================

function detectScriptLanguage(text = '') {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta-IN'
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml-IN'
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te-IN'
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn-IN'
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN'

  return null
}

function detectTanglish(text = '') {
  const words = [
    'enna', 'ennaku', 'enakku', 'unga', 'ungal',
    'ungaloda', 'sollunga', 'sollu', 'pannunga',
    'pannu', 'venum', 'vendum', 'irukku', 'iruka',
    'epdi', 'eppadi', 'yenna', 'pathi', 'theriyuma',
    'mudiyuma', 'seri', 'naan', 'neenga',
    'ungalukku', 'seiyunga', 'konjam', 'evlo',
    'illai', 'aama', 'ama', 'nalla', 'vanakkam',
    'saptiya', 'saptingala', 'puriyutha', 'puriyala',
    'pesunga', 'pesu', 'irukinga', 'irukkingala'
  ]

  const normalized = text.toLowerCase()

  const matches = words.filter(word =>
    new RegExp(`\\b${word}\\b`, 'i').test(normalized)
  )

  return (
    matches.length >= 2 ||
    /\b(ungalukku|enakku|sollunga|pannunga|vanakkam|epdi irukkinga)\b/i.test(normalized)
  )
}

function normalizeLanguage(language, text = '') {
  const value = String(language || '').trim().toLowerCase()

  const scriptLanguage = detectScriptLanguage(text)

  if (scriptLanguage) return scriptLanguage

  if (
    value === 'tanglish' ||
    value === 'ta-latin' ||
    detectTanglish(text)
  ) {
    return 'tanglish'
  }

  if (value.includes('tamil') || value.startsWith('ta')) return 'ta-IN'
  if (value.includes('malayalam') || value.startsWith('ml')) return 'ml-IN'
  if (value.includes('telugu') || value.startsWith('te')) return 'te-IN'
  if (value.includes('kannada') || value.startsWith('kn')) return 'kn-IN'
  if (value.includes('hindi') || value.startsWith('hi')) return 'hi-IN'
  if (value.includes('english') || value.startsWith('en')) return 'en-IN'

  return 'en-IN'
}

// ==================================================
// MAIN COMPONENT
// ==================================================

function App() {
  const [callActive, setCallActive] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [listening, setListening] = useState(false)
  const [loading, setLoading] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [messages, setMessages] = useState([])
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const recorderRef = useRef(null)
  const streamRef = useRef(null)

  const audioContextRef = useRef(null)
  const analyserRef = useRef(null)
  const microphoneSourceRef = useRef(null)
  const audioSourceRef = useRef(null)

  const vadFrameRef = useRef(null)
  const bargeFrameRef = useRef(null)
  const messagesContainerRef = useRef(null)

  const recordedChunksRef = useRef([])
  const callActiveRef = useRef(false)
  const startingRef = useRef(false)
  const processingRef = useRef(false)

  const speechStartedRef = useRef(false)
  const silenceStartedRef = useRef(null)
  const speechStartedAtRef = useRef(null)

  // One call = one callId. One question/answer = one turnId.
  // Changing the turnId cancels the old answer (used for interruptions).
  const callIdRef = useRef(0)
  const turnIdRef = useRef(0)
  const turnAbortRef = useRef(null)

  const sessionIdRef = useRef(`ramya-${Date.now()}`)

  // Greeting audio is downloaded once on page load.
  const greetingPromiseRef = useRef(null)

  // ==================================================
  // BACKEND WARM-UP + GREETING PREFETCH
  // ==================================================

  useEffect(() => {
    const controller = new AbortController()

    fetch(`${API_URL}/health`, {
      method: 'GET',
      signal: controller.signal
    }).catch(error => {
      if (error.name !== 'AbortError') {
        console.warn('[Ramya] Backend warm-up:', error.message)
      }
    })

    const prefetchStartedAt = performance.now()

    greetingPromiseRef.current = fetchTtsBlob(RAMYA_GREETING, 'ta-IN')
      .then(blob => {
        console.log(
          `[Ramya] Greeting prefetched in ${(
            performance.now() - prefetchStartedAt
          ).toFixed(0)} ms`
        )

        return blob
      })

    greetingPromiseRef.current.catch(() => {})

    return () => controller.abort()
  }, [])

  // Error messages disappear by themselves after a few seconds.
  useEffect(() => {
    if (!voiceError) return undefined

    const timer = setTimeout(() => setVoiceError(''), 6000)

    return () => clearTimeout(timer)
  }, [voiceError])

  // ==================================================
  // AUDIO CLEANUP
  // ==================================================

  function stopVoiceDetection() {
    if (vadFrameRef.current !== null) {
      cancelAnimationFrame(vadFrameRef.current)
      vadFrameRef.current = null
    }
  }

  function stopBargeInDetection() {
    if (bargeFrameRef.current !== null) {
      cancelAnimationFrame(bargeFrameRef.current)
      bargeFrameRef.current = null
    }
  }

  function stopRamyaAudio() {
    const source = audioSourceRef.current

    if (source) {
      try {
        source.stop()
      } catch {
        // Audio already stopped.
      }

      try {
        source.disconnect()
      } catch {
        // Already disconnected.
      }

      audioSourceRef.current = null
    }
  }

  function cleanupMicrophone() {
    stopVoiceDetection()
    stopBargeInDetection()

    const recorder = recorderRef.current

    if (recorder) {
      recorder.ondataavailable = null
      recorder.onstop = null
      recorder.onerror = null

      if (recorder.state !== 'inactive') {
        try {
          recorder.stop()
        } catch {
          // Recorder already stopped.
        }
      }
    }

    recorderRef.current = null

    if (microphoneSourceRef.current) {
      try {
        microphoneSourceRef.current.disconnect()
      } catch {
        // Already disconnected.
      }

      microphoneSourceRef.current = null
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop())
      streamRef.current = null
    }

    analyserRef.current = null
    recordedChunksRef.current = []

    speechStartedRef.current = false
    silenceStartedRef.current = null
    speechStartedAtRef.current = null
  }

  // ==================================================
  // RAMYA TEXT TO SPEECH
  // ==================================================

  async function speakText(
    text,
    language = 'en-IN',
    onProgress = null,
    callToken = callIdRef.current,
    preparedAudioPromise = null,
    isCancelled = () => false
  ) {
    const cancelled = () =>
      !callActiveRef.current ||
      callToken !== callIdRef.current ||
      isCancelled()

    if (cancelled()) return

    stopRamyaAudio()

    const ttsStartedAt = performance.now()

    const audioBlob = preparedAudioPromise
      ? await preparedAudioPromise
      : await fetchTtsBlob(text, language || 'en-IN')

    console.log(
      `[Ramya] TTS ready in ${(
        performance.now() - ttsStartedAt
      ).toFixed(0)} ms`
    )

    if (!audioBlob || audioBlob.size === 0) {
      throw new Error('Ramya returned empty audio.')
    }

    if (cancelled()) return

    const audioContext = audioContextRef.current

    if (!audioContext) {
      throw new Error('Audio playback is unavailable.')
    }

    if (audioContext.state === 'suspended') {
      await audioContext.resume()
    }

    const arrayBuffer = await audioBlob.arrayBuffer()
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer)

    if (cancelled()) return

    const source = audioContext.createBufferSource()

    source.buffer = audioBuffer
    source.connect(audioContext.destination)

    audioSourceRef.current = source

    const words = text.match(/\S+\s*/g) || [text]
    let animationFrame = null

    await new Promise((resolve, reject) => {
      const startedAt = audioContext.currentTime

      const updateProgress = () => {
        if (cancelled()) return

        const elapsed = audioContext.currentTime - startedAt

        const progress = Math.min(
          elapsed / audioBuffer.duration,
          1
        )

        const visibleWords = Math.floor(words.length * progress)

        onProgress?.(words.slice(0, visibleWords).join(''))

        animationFrame = requestAnimationFrame(updateProgress)
      }

      source.onended = () => {
        if (animationFrame !== null) {
          cancelAnimationFrame(animationFrame)
          animationFrame = null
        }

        if (audioSourceRef.current === source) {
          audioSourceRef.current = null
        }

        if (!cancelled()) {
          onProgress?.(text)
        }

        resolve()
      }

      try {
        source.start(0)

        // Ramya is now really speaking.
        setLoading(false)
        setSpeaking(true)

        updateProgress()
      } catch (error) {
        if (animationFrame !== null) {
          cancelAnimationFrame(animationFrame)
        }

        reject(error)
      }
    }).finally(() => {
      if (animationFrame !== null) {
        cancelAnimationFrame(animationFrame)
      }

      try {
        source.disconnect()
      } catch {
        // Already disconnected.
      }
    })
  }

  // ==================================================
  // MESSAGE DISPLAY
  // ==================================================

  useEffect(() => {
    const container = messagesContainerRef.current

    if (container) {
      container.scrollTop = container.scrollHeight
    }
  }, [messages])

  function updateRamyaMessage(messageId, visibleText) {
    setMessages(previous =>
      previous.map(item =>
        item.id === messageId
          ? { ...item, text: visibleText }
          : item
      )
    )
  }

  // ==================================================
  // VOICE ACTIVITY DETECTION (customer finished speaking)
  // ==================================================

  function startVoiceDetection(recorder, callToken) {
    const analyser = analyserRef.current

    if (!analyser) {
      throw new Error('Microphone analyser is unavailable.')
    }

    const samples = new Float32Array(analyser.fftSize)

    function detect() {
      if (
        !callActiveRef.current ||
        callToken !== callIdRef.current ||
        recorder.state !== 'recording'
      ) {
        return
      }

      analyser.getFloatTimeDomainData(samples)

      let sum = 0

      for (let i = 0; i < samples.length; i++) {
        sum += samples[i] * samples[i]
      }

      const volume = Math.sqrt(sum / samples.length)
      const now = performance.now()

      if (volume > SPEECH_THRESHOLD) {
        if (!speechStartedRef.current) {
          speechStartedRef.current = true
          speechStartedAtRef.current = now
        }

        silenceStartedRef.current = null

      } else if (speechStartedRef.current) {
        if (silenceStartedRef.current === null) {
          silenceStartedRef.current = now
        }

        const silenceDuration = now - silenceStartedRef.current

        const speechDuration =
          now - speechStartedAtRef.current

        if (
          silenceDuration >= SILENCE_DURATION &&
          speechDuration >= MIN_SPEECH_DURATION
        ) {
          stopCurrentRecording(recorder)
          return
        }
      }

      if (
        speechStartedRef.current &&
        now - speechStartedAtRef.current >= MAX_SPEECH_DURATION
      ) {
        stopCurrentRecording(recorder)
        return
      }

      vadFrameRef.current = requestAnimationFrame(detect)
    }

    detect()
  }

  function stopCurrentRecording(recorder) {
    stopVoiceDetection()

    if (recorder && recorder.state === 'recording') {
      try {
        recorder.stop()
      } catch (error) {
        console.error('[Ramya] Could not stop recorder:', error)
      }
    }
  }

  // ==================================================
  // INTERRUPTING RAMYA (barge-in)
  // ==================================================

  function interruptRamya(callToken, turnToken) {
    if (
      !callActiveRef.current ||
      callToken !== callIdRef.current ||
      turnToken !== turnIdRef.current
    ) {
      return
    }

    console.log('[Ramya] Interrupted by the customer')

    stopBargeInDetection()

    // A new turn id makes every part of the old answer stop.
    turnIdRef.current += 1

    // Stop the AI stream and pending requests of the old answer.
    turnAbortRef.current?.abort()
    turnAbortRef.current = null

    stopRamyaAudio()

    setSpeaking(false)
    setLoading(false)

    processingRef.current = false

    // The customer is already talking, so start recording as "speaking".
    startListening(callToken, true)
  }

  function startBargeInDetection(callToken, turnToken) {
    const analyser = analyserRef.current

    if (!analyser) return

    stopBargeInDetection()

    const samples = new Float32Array(analyser.fftSize)
    let loudSince = null

    function check() {
      if (
        !callActiveRef.current ||
        callToken !== callIdRef.current ||
        turnToken !== turnIdRef.current
      ) {
        return
      }

      // Only listen for interruptions while Ramya is playing audio.
      if (audioSourceRef.current) {
        analyser.getFloatTimeDomainData(samples)

        let sum = 0

        for (let i = 0; i < samples.length; i++) {
          sum += samples[i] * samples[i]
        }

        const volume = Math.sqrt(sum / samples.length)
        const now = performance.now()

        if (volume > BARGE_THRESHOLD) {
          if (loudSince === null) loudSince = now

          if (now - loudSince >= BARGE_DURATION) {
            interruptRamya(callToken, turnToken)
            return
          }
        } else {
          loudSince = null
        }
      } else {
        loudSince = null
      }

      bargeFrameRef.current = requestAnimationFrame(check)
    }

    check()
  }

  // ==================================================
  // START LISTENING
  // ==================================================

  function startListening(
    callToken = callIdRef.current,
    alreadySpeaking = false
  ) {
    if (
      !callActiveRef.current ||
      callToken !== callIdRef.current ||
      processingRef.current
    ) {
      return
    }

    const stream = streamRef.current

    if (!stream) {
      setVoiceError('Microphone connection was lost. Please restart the call.')
      return
    }

    if (
      recorderRef.current &&
      recorderRef.current.state !== 'inactive'
    ) {
      return
    }

    try {
      const supportedTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/mp4'
      ]

      const mimeType = supportedTypes.find(type =>
        MediaRecorder.isTypeSupported(type)
      )

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)

      recorderRef.current = recorder
      recordedChunksRef.current = []

      if (alreadySpeaking) {
        // Used after an interruption: the customer is talking right now.
        speechStartedRef.current = true
        speechStartedAtRef.current = performance.now()
      } else {
        speechStartedRef.current = false
        speechStartedAtRef.current = null
      }

      silenceStartedRef.current = null

      recorder.ondataavailable = event => {
        if (
          event.data &&
          event.data.size > 0 &&
          callActiveRef.current &&
          callToken === callIdRef.current
        ) {
          recordedChunksRef.current.push(event.data)
        }
      }

      recorder.onstop = async () => {
        stopVoiceDetection()

        if (
          !callActiveRef.current ||
          callToken !== callIdRef.current
        ) {
          recordedChunksRef.current = []

          if (recorderRef.current === recorder) {
            recorderRef.current = null
          }

          return
        }

        const chunks = recordedChunksRef.current

        recordedChunksRef.current = []

        const blob = new Blob(chunks, {
          type: recorder.mimeType || 'audio/webm'
        })

        const speechWasDetected = speechStartedRef.current

        speechStartedRef.current = false
        silenceStartedRef.current = null
        speechStartedAtRef.current = null

        if (recorderRef.current === recorder) {
          recorderRef.current = null
        }

        if (!speechWasDetected || blob.size === 0) {
          startListening(callToken)
          return
        }

        await processAudioChunk(blob, callToken)
      }

      recorder.onerror = event => {
        console.error('[Ramya] Recorder error:', event.error)

        if (
          callActiveRef.current &&
          callToken === callIdRef.current
        ) {
          setListening(false)
          setVoiceError(
            'Microphone recording error. Please check your microphone and try again.'
          )
        }
      }

      recorder.start(250)

      setListening(true)
      setLoading(false)
      setSpeaking(false)

      startVoiceDetection(recorder, callToken)

    } catch (error) {
      console.error('[Ramya] Could not start listening:', error)

      setListening(false)
      setVoiceError(
        `Could not start microphone recording: ${error.message}`
      )
    }
  }

  // ==================================================
  // TRANSCRIPTION + STREAMING AI CHAT + SENTENCE TTS
  // ==================================================

  async function processAudioChunk(audioBlob, callToken) {
    if (
      !callActiveRef.current ||
      callToken !== callIdRef.current ||
      processingRef.current
    ) {
      return
    }

    if (!audioBlob || audioBlob.size === 0) {
      startListening(callToken)
      return
    }

    processingRef.current = true

    // Each question gets its own turn id and its own abort controller.
    const turnToken = ++turnIdRef.current
    const turnController = new AbortController()

    turnAbortRef.current = turnController

    const isStale = () =>
      !callActiveRef.current ||
      callToken !== callIdRef.current ||
      turnToken !== turnIdRef.current

    setListening(false)
    setLoading(true)
    setSpeaking(false)
    setVoiceError('')

    const totalStartedAt = performance.now()

    let stage = 'Preparing your audio'

    try {
      // STEP 1: TRANSCRIPTION

      stage = 'Transcribing your voice'

      const formData = new FormData()

      const mimeType = audioBlob.type || 'audio/webm'

      const extension = mimeType.includes('mp4')
        ? 'mp4'
        : mimeType.includes('ogg')
          ? 'ogg'
          : mimeType.includes('wav')
            ? 'wav'
            : mimeType.includes('mpeg') || mimeType.includes('mp3')
              ? 'mp3'
              : 'webm'

      formData.append(
        'file',
        audioBlob,
        `customer-audio.${extension}`
      )

      const transcriptionStartedAt = performance.now()

      const transcriptionResponse = await fetch(
        `${API_URL}/api/transcribe`,
        {
          method: 'POST',
          body: formData,
          signal: withTimeout(45000, turnController.signal)
        }
      )

      const transcription = await transcriptionResponse
        .json()
        .catch(() => ({}))

      console.log(
        `[Ramya] Transcription API: ${(
          performance.now() - transcriptionStartedAt
        ).toFixed(0)} ms`
      )

      if (isStale()) return

      // 422 = background noise or no real speech. Quietly listen again.
      if (transcriptionResponse.status === 422) {
        console.warn('[Ramya] No speech recognized, listening again.')
        return
      }

      if (!transcriptionResponse.ok) {
        throw new Error(
          transcription.detail ||
          transcription.error ||
          `Transcription API returned HTTP ${transcriptionResponse.status}`
        )
      }

      const customerText = transcription.text?.trim()

      if (!customerText) {
        console.warn('[Ramya] Empty transcript, listening again.')
        return
      }

      const detectedLanguage = normalizeLanguage(
        transcription.language,
        customerText
      )

      console.log('[Ramya] Customer:', customerText)
      console.log('[Ramya] Detected language:', detectedLanguage)

      setMessages(previous => [
        ...previous,
        {
          id: `customer-${Date.now()}`,
          text: customerText,
          user: true
        }
      ])

      // STEP 2 + 3: STREAMING AI RESPONSE, SPOKEN SENTENCE BY SENTENCE

      stage = 'Generating Ramya’s response'

      const chatStartedAt = performance.now()

      const chatResponse = await fetch(`${API_URL}/api/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          message: customerText,
          session_id: sessionIdRef.current,
          language: detectedLanguage
        }),
        signal: withTimeout(45000, turnController.signal)
      })

      if (!chatResponse.ok || !chatResponse.body) {
        throw new Error(`Chat API returned HTTP ${chatResponse.status}`)
      }

      if (isStale()) return

      const botMessageId = `ramya-reply-${Date.now()}`

      setMessages(previous => [
        ...previous,
        {
          id: botMessageId,
          text: '',
          user: false
        }
      ])

      // From now on the customer may interrupt Ramya.
      startBargeInDetection(callToken, turnToken)

      let replyLanguage = detectedLanguage
      let playChain = Promise.resolve()
      let spokenSoFar = ''
      let sentenceCount = 0

      const queueSentence = (sentence, newline = false) => {
        sentenceCount += 1

        const language = replyLanguage

        // TTS for this sentence starts NOW, while the AI is still
        // writing the next sentences.
        const audioPromise = fetchTtsBlob(
          sentence,
          language,
          turnController.signal
        )

        audioPromise.catch(() => {})

        playChain = playChain.then(async () => {
          if (isStale()) return

          const prefix = spokenSoFar

          await speakText(
            sentence,
            language,
            visible => updateRamyaMessage(botMessageId, prefix + visible),
            callToken,
            audioPromise,
            isStale
          )

          spokenSoFar = prefix + sentence + (newline ? '\n' : ' ')
        })

        playChain.catch(() => {})
      }

      const reader = chatResponse.body.getReader()
      const decoder = new TextDecoder()
      let lineBuffer = ''

      while (true) {
        const { done, value } = await reader.read()

        if (done) break

        if (isStale()) {
          reader.cancel().catch(() => {})
          return
        }

        lineBuffer += decoder.decode(value, { stream: true })

        let newline

        while ((newline = lineBuffer.indexOf('\n')) >= 0) {
          const line = lineBuffer.slice(0, newline).trim()
          lineBuffer = lineBuffer.slice(newline + 1)

          if (!line) continue

          const event = JSON.parse(line)

          if (event.type === 'meta') {
            replyLanguage = event.language || replyLanguage

            if (event.session_id) {
              sessionIdRef.current = event.session_id
            }

          } else if (event.type === 'sentence') {
            if (sentenceCount === 0) {
              console.log(
                `[Ramya] First chunk arrived in ${(
                  performance.now() - chatStartedAt
                ).toFixed(0)} ms`
              )
            }

            queueSentence(event.text, event.newline)

          } else if (event.type === 'error') {
            throw new Error(event.message)
          }
        }
      }

      if (sentenceCount === 0) {
        throw new Error('The AI returned an empty response.')
      }

      stage = 'Generating Ramya’s voice'

      await playChain

      if (!isStale()) {
        console.log(
          `[Ramya] Total question-to-reply processing: ${(
            performance.now() - totalStartedAt
          ).toFixed(0)} ms`
        )
      }

    } catch (error) {
      // An interruption cancels the old answer. That is not an error.
      if (isStale()) return

      console.error(`[Ramya] ${stage} failed:`, error)

      let message

      if (error.name === 'TimeoutError') {
        message = `${stage} timed out. Please try again.`
      } else if (error.name === 'TypeError') {
        message = `Network error during ${stage}. Check your internet connection.`
      } else {
        message = `${stage} failed: ${error.message}`
      }

      setVoiceError(message)

    } finally {
      // Only the newest turn may reset the state.
      if (
        callToken === callIdRef.current &&
        turnToken === turnIdRef.current
      ) {
        stopBargeInDetection()

        processingRef.current = false

        setLoading(false)
        setSpeaking(false)

        if (callActiveRef.current) {
          startListening(callToken)
        }
      }
    }
  }

  // ==================================================
  // START CALL
  // ==================================================

  async function startCall() {
    if (callActiveRef.current || startingRef.current) {
      return
    }

    setChatOpen(true)
    setVoiceError('')
    setMessages([])
    setLoading(true)
    setListening(false)
    setSpeaking(false)
    setConnecting(true)

    startingRef.current = true

    const callToken = ++callIdRef.current

    processingRef.current = false
    sessionIdRef.current = `ramya-${Date.now()}`

    if (
      !navigator.mediaDevices?.getUserMedia ||
      !window.MediaRecorder
    ) {
      setVoiceError(
        'Your browser does not support microphone calling. Please use Chrome or Edge.'
      )

      setLoading(false)
      setConnecting(false)
      startingRef.current = false
      return
    }

    try {
      // The greeting audio was already downloaded on page load.
      // If that failed, fetch it now as a fallback.

      const greetingAudioPromise = (
        greetingPromiseRef.current ||
        Promise.reject(new Error('No prefetched greeting'))
      ).catch(() => fetchTtsBlob(RAMYA_GREETING, 'ta-IN'))

      greetingAudioPromise.catch(() => {})

      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext

      if (!AudioContextClass) {
        throw new Error('Web Audio is not supported.')
      }

      const audioContext = new AudioContextClass()

      audioContextRef.current = audioContext

      // Still inside the click gesture, so this is allowed.
      await audioContext.resume()

      // Start the call UI and the greeting immediately.

      callActiveRef.current = true

      setCallActive(true)
      setConnecting(false)
      setLoading(false)

      const greetingMessageId = `ramya-greeting-${Date.now()}`

      setMessages([
        {
          id: greetingMessageId,
          text: '',
          user: false
        }
      ])

      // Ask for the microphone in parallel.
      // The greeting does NOT wait for the permission prompt.

      const micPromise = navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      })

      micPromise.catch(() => {})

      const greetingPlayback = speakText(
        RAMYA_GREETING,
        'ta-IN',
        visibleText => {
          updateRamyaMessage(greetingMessageId, visibleText)
        },
        callToken,
        greetingAudioPromise
      )

      greetingPlayback.catch(() => {})

      const stream = await micPromise

      if (callToken !== callIdRef.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }

      streamRef.current = stream

      const analyser = audioContext.createAnalyser()

      analyser.fftSize = 2048
      analyser.smoothingTimeConstant = 0.15

      const microphoneSource =
        audioContext.createMediaStreamSource(stream)

      microphoneSource.connect(analyser)

      analyserRef.current = analyser
      microphoneSourceRef.current = microphoneSource

      // Wait for the greeting to finish, then start listening.
      // If the greeting audio fails, still show the text and continue.

      try {
        await greetingPlayback
      } catch (greetingError) {
        console.warn('[Ramya] Greeting audio failed:', greetingError)

        updateRamyaMessage(greetingMessageId, RAMYA_GREETING)
      }

      setSpeaking(false)

      if (
        !callActiveRef.current ||
        callToken !== callIdRef.current
      ) {
        return
      }

      startListening(callToken)

    } catch (error) {
      console.error('[Ramya] Could not start call:', error)

      if (callToken === callIdRef.current) {
        callActiveRef.current = false

        setCallActive(false)
        setListening(false)
        setLoading(false)
        setSpeaking(false)
        setConnecting(false)

        cleanupMicrophone()
        stopRamyaAudio()

        if (audioContextRef.current) {
          audioContextRef.current.close().catch(() => {})
          audioContextRef.current = null
        }

        setVoiceError(
          error.message ||
          'Microphone permission is required. Please allow microphone access and try again.'
        )
      }

    } finally {
      if (callToken === callIdRef.current) {
        startingRef.current = false
        setConnecting(false)
      }
    }
  }

  // ==================================================
  // END CALL
  // ==================================================

  function endCall() {
    callActiveRef.current = false
    startingRef.current = false
    processingRef.current = false

    callIdRef.current += 1
    turnIdRef.current += 1

    turnAbortRef.current?.abort()
    turnAbortRef.current = null

    stopBargeInDetection()
    stopRamyaAudio()
    cleanupMicrophone()

    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {})
      audioContextRef.current = null
    }

    setCallActive(false)
    setListening(false)
    setLoading(false)
    setSpeaking(false)
    setConnecting(false)
    setVoiceError('')
  }

  function closeVoiceChat() {
    if (callActiveRef.current || startingRef.current) {
      endCall()
    }

    setChatOpen(false)
  }

  function scrollToContact() {
    document.getElementById('contact')?.scrollIntoView({
      behavior: 'smooth'
    })
  }

  // ==================================================
  // COMPONENT UI
  // ==================================================

  return (
    <div className="xexnaro-app">

      <header className="navbar">
        <a className="logo" href="#home" aria-label="Xexnaro home">
          XEXNARO
        </a>

        <nav className={`nav-links ${mobileMenuOpen ? 'nav-open' : ''}`}>
          <a href="#home" onClick={() => setMobileMenuOpen(false)}>Home</a>
          <a href="#services" onClick={() => setMobileMenuOpen(false)}>Services</a>
          <a href="#process" onClick={() => setMobileMenuOpen(false)}>How It Works</a>
          <a href="#why" onClick={() => setMobileMenuOpen(false)}>Why Choose Us</a>
          <a href="#contact" onClick={() => setMobileMenuOpen(false)}>Contact</a>
        </nav>

        <a className="nav-cta" href="#contact">
          Get Started <span>→</span>
        </a>

        <button
          className="mobile-menu-button"
          type="button"
          onClick={() => setMobileMenuOpen(value => !value)}
          aria-label="Toggle navigation"
        >
          {mobileMenuOpen ? <X /> : <span>☰</span>}
        </button>
      </header>

      <main>

        {/* HERO */}

        <section className="hero reference-hero" id="home">
          <div className="hero-background-glow" />

          <div className="hero-content">
            <span className="hero-tag">
              DIGITAL GROWTH PARTNER · COIMBATORE
            </span>

            <h1>
              Rank Higher. Get More Leads.
              <br />
              <span>Grow Faster.</span>
            </h1>

            <p>
              We help businesses grow with SEO, Google Ads,
              social media marketing and high-performing websites.
            </p>

            <div className="hero-buttons">
              <a className="primary-btn" href="#contact">
                Start Growing Today <span>→</span>
              </a>

              <a className="secondary-btn" href="#services">
                Explore Services
              </a>
            </div>

            <div className="hero-proof">
              <span><Check size={15} /> Transparent reporting</span>
              <span><Check size={15} /> ROI-focused strategies</span>
              <span><Check size={15} /> Dedicated support</span>
            </div>
          </div>

          <div className="hero-visual reference-hero-visual">
            <div className={`ramya-visual ${callActive ? 'ramya-active' : ''}`}>
              <div className="visual-ring ring-one" />
              <div className="visual-ring ring-two" />
              <div className="visual-ring ring-three" />

              <div className="hero-wave hero-wave-left">
                {waveformBars.slice(0, 12).map(index => (
                  <span
                    key={index}
                    style={{ '--bar-index': index }}
                  />
                ))}
              </div>

              <div className="voice-orb">
                <div className="orb-inner">
                  <Mic size={43} strokeWidth={1.8} />
                </div>
              </div>

              <div className="hero-wave hero-wave-right">
                {waveformBars.slice(12).map(index => (
                  <span
                    key={index}
                    style={{ '--bar-index': index }}
                  />
                ))}
              </div>
            </div>

            {!chatOpen ? (
              <button
                type="button"
                className="hero-voice-launch"
                onClick={startCall}
                aria-label="Call Ramya"
              >
                <Phone size={17} />
                <span>Call Ramya</span>
              </button>
            ) : (
              <div className="hero-voice-card">

                <div className="hero-voice-card-header">
                  <div className="hero-voice-avatar">
                    <Mic size={18} />
                  </div>

                  <div>
                    <h3>Ramya</h3>
                  </div>

                  <span className="hero-voice-online" />

                  <button
                    type="button"
                    className="hero-voice-close"
                    onClick={closeVoiceChat}
                    aria-label="Close Ramya voice chat"
                  >
                    <X size={17} />
                  </button>
                </div>

                <div
                  className="hero-voice-messages"
                  ref={messagesContainerRef}
                >
                  {!callActive && messages.length === 0 && (
                    <div className="hero-message bot">
                      {RAMYA_GREETING}
                    </div>
                  )}

                  {messages.map((item, index) => (
                    <div
                      className={`hero-message ${item.user ? 'user' : 'bot'}`}
                      key={item.id || index}
                      style={{ whiteSpace: 'pre-line' }}
                    >
                      {item.text}
                    </div>
                  ))}
                </div>

                <div className="hero-voice-visualizer">
                  <div className="mini-wave mini-wave-left">
                    {waveformBars.slice(0, 9).map(index => (
                      <span
                        key={index}
                        style={{ '--bar-index': index }}
                      />
                    ))}
                  </div>

                  <div className={`mini-mic ${callActive ? 'visualizer-active' : ''}`}>
                    <Mic size={25} />
                  </div>

                  <div className="mini-wave mini-wave-right">
                    {waveformBars.slice(9, 18).map(index => (
                      <span
                        key={index}
                        style={{ '--bar-index': index }}
                      />
                    ))}
                  </div>
                </div>

                <p className="hero-voice-status">
                  {connecting
                    ? 'Connecting to Ramya...'
                    : callActive
                      ? speaking
                        ? 'Ramya is speaking · talk to interrupt'
                        : loading
                          ? 'Thinking...'
                          : listening
                            ? 'Listening · Speak now'
                            : 'Ramya is getting ready...'
                      : 'Ready to connect'}
                </p>

                {voiceError && (
                  <p className="voice-error">{voiceError}</p>
                )}

                <div className="hero-voice-controls">
                  {!callActive ? (
                    <button
                      type="button"
                      className="hero-call-button"
                      onClick={startCall}
                      disabled={connecting}
                    >
                      <Phone size={16} />
                      {connecting ? 'Connecting...' : 'Call'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="hero-end-call-button"
                      onClick={endCall}
                    >
                      <PhoneOff size={16} />
                      End Call
                    </button>
                  )}
                </div>

                <p className="hero-voice-hint">
                  {callActive
                    ? 'Speak naturally. You can interrupt Ramya any time.'
                    : 'Press Call to speak with Ramya'}
                </p>

              </div>
            )}
          </div>
        </section>

        {/* STATS */}

        <section className="stats">
          <div className="stat-item">
            <h3><Building2 size={21} /> 50+</h3>
            <p>Businesses served*</p>
          </div>

          <div className="stat-item">
            <h3><Star size={21} /> 5.0</h3>
            <p>Google rating*</p>
          </div>

          <div className="stat-item">
            <h3><TrendingUp size={21} /> ROI</h3>
            <p>Focused strategies</p>
          </div>
        </section>

        {/* SERVICES */}

        <section className="section services" id="services">
          <div className="section-heading">
            <span>WHAT WE DO</span>
            <h2>Digital Marketing Services That Drive Growth</h2>
            <p>
              Practical digital solutions to help your business
              reach more customers and grow online.
            </p>
          </div>

          <div className="service-grid">
            {services.map(({ icon: Icon, title, text }) => (
              <article className="service-card" key={title}>
                <div className="service-icon"><Icon /></div>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* PROCESS */}

        <section className="section process" id="process">
          <div className="section-heading">
            <span>OUR PROCESS</span>
            <h2>How It Works</h2>
            <p>A clear process designed around your business goals.</p>
          </div>

          <div className="process-grid">
            {[
              ['01', 'Understand', 'We learn about your business and goals.'],
              ['02', 'Plan', 'We create a strategy for your requirements.'],
              ['03', 'Execute', 'Our team implements and optimizes the plan.'],
              ['04', 'Grow', 'We review performance and improve results.']
            ].map(([number, title, text]) => (
              <article className="process-card" key={number}>
                <div className="process-number">{number}</div>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* WHY XEXNARO */}

        <section className="why-section" id="why">
          <div className="section-heading">
            <span>WHY XEXNARO</span>
            <h2>A Partner Focused on Your Growth</h2>
            <p>
              Clear communication, thoughtful execution and
              performance-focused digital marketing.
            </p>
          </div>

          <div className="why-grid">
            {[
              [
                'Transparent Reporting',
                'Understand what is happening with clear performance updates.'
              ],
              [
                'Dedicated Support',
                'Get support throughout your digital growth journey.'
              ],
              [
                'ROI-Focused Work',
                'Strategies built around meaningful business outcomes.'
              ]
            ].map(([title, text]) => (
              <article className="why-card" key={title}>
                <Mic />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* CONTACT */}

        <section className="contact" id="contact">
          <h2>Ready to Grow Your Business?</h2>

          <p>
            Talk to the Xexnaro team about your digital marketing goals.
          </p>

          <button
            className="primary-btn"
            type="button"
            onClick={scrollToContact}
          >
            Contact Xexnaro
          </button>

          <div className="contact-details">
            <span>☎ +91 9790652005</span>
            <span>✉ info@xexnaro.in</span>
            <span>Coimbatore, Tamil Nadu</span>
          </div>
        </section>

      </main>

      {/* FOOTER */}

      <footer>
        <div className="footer-grid">
          <div>
            <h3>XEXNARO</h3>
            <p>
              Digital marketing solutions to help businesses
              build visibility and grow online.
            </p>
          </div>

          <div>
            <h4>Explore</h4>
            <p><a href="#services">Our Services</a></p>
            <p><a href="#process">How It Works</a></p>
          </div>

          <div>
            <h4>Contact</h4>
            <p>+91 9790652005</p>
            <p>info@xexnaro.in</p>
            <p>Coimbatore, Tamil Nadu</p>
          </div>
        </div>

        <div className="footer-bottom">
          © 2026 Xexnaro. All rights reserved.
          <p className="footer-credit">Developed by R.Prithiviraj</p>
        </div>
      </footer>

    </div>
  )
}

export default App