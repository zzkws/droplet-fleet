// 机内通讯使用独立声道，避免齐射压缩器随爆炸把人声一起压低。
// 所有 MP3 随构建打进 HTML，直接打开本地文件也可以播放。
import contact from '../assets/radio/contact.mp3'
import launch from '../assets/radio/launch.mp3'
import immune from '../assets/radio/immune.mp3'
import loss from '../assets/radio/loss.mp3'
import line from '../assets/radio/line.mp3'
import silence from '../assets/radio/silence.mp3'
import fleet from './fleet-clips.js'

const clips = { contact, launch, immune, loss, line, silence, ...fleet }
// 声像、高通、低通、人声提亮频段。各队损管和指挥分居两侧，联合指挥在正中。
const channels = {
  hq:  [0, 190, 5100, 1950],
  cn0: [-.61, 310, 3550, 2250], cn1: [ .32, 198, 4450, 1620],
  us0: [ .68, 295, 3840, 1830], us1: [-.34, 225, 4560, 2320],
  ru0: [-.42, 255, 3320, 1520], ru1: [ .56, 180, 4120, 1800],
  uk0: [ .39, 290, 3710, 2100], uk1: [-.68, 245, 4240, 1660],
  fr0: [-.53, 280, 4040, 2440], fr1: [ .47, 200, 4740, 2080],
}

export function makeBridgeVoice(ac, effects, mix) {
  const duck = ac.createGain()
  effects.connect(duck).connect(mix)
  const receivers = new Map(), clipsReady = new Map(), calls = new Map()
  const bursts = new Set()

  function filter(type, hz, q) {
    const f = ac.createBiquadFilter()
    f.type = type
    f.frequency.value = Math.min(hz, ac.sampleRate * .48)
    f.Q.value = q
    return f
  }

  function receiver(id) {
    if (receivers.has(id)) return receivers.get(id)
    const [pan, highpass, lowpass, presence] = channels[id]
    const high = filter('highpass', highpass, -2.8)
    const mid = filter('peaking', presence, .86)
    const low = filter('lowpass', lowpass, -2.8)
    mid.gain.value = id === 'hq' ? 1.7 : 2.8
    high.connect(mid).connect(low)
    const stereo = pan && ac.createStereoPanner?.()
    if (stereo) {
      stereo.pan.value = pan
      low.connect(stereo).connect(mix)
    } else low.connect(mix)
    // 单声道经等功率声像分配后，两耳各比直连少约 3 dB。
    const bus = { input: high, gain: stereo ? 2.16 : 1.55 }
    receivers.set(id, bus)
    return bus
  }

  // 收发器开麦时的短噪声，抢断时稍响。独立随机序列，不消耗战斗随机数。
  const squelch = ac.createBuffer(1, Math.ceil(ac.sampleRate * .075), ac.sampleRate)
  const data = squelch.getChannelData(0)
  let seed = 9876
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const ms = i * 1000 / ac.sampleRate
    const pulse = Math.exp(-ms / 16) + .44 * Math.exp(-Math.abs(ms - 19) / 2)
    data[i] = (seed / 2147483648 - 1) * Math.min(1, ms / 1.4) * pulse
  }
  function burst(bus, level) {
    const source = ac.createBufferSource(), gain = ac.createGain()
    source.buffer = squelch
    gain.gain.value = level
    source.connect(gain).connect(bus.input)
    const b = { source, gain }
    bursts.add(b)
    source.onended = () => {
      bursts.delete(b)
      source.disconnect()
      gain.disconnect()
    }
    source.start()
  }

  function decode(name) {
    if (!clipsReady.has(name)) {
      // 解码会转移缓冲区的所有权。只交出副本，长局限制 PCM 缓存。
      if (clipsReady.size >= 32) clipsReady.delete(clipsReady.keys().next().value)
      const job = ac.decodeAudioData(clips[name].slice().buffer)
      clipsReady.set(name, job)
      job.catch(() => clipsReady.delete(name))
    }
    return clipsReady.get(name)
  }

  // 紧急度相同则新呼叫靠前，旧话音留在两侧。末路收尾时按音频时钟恢复战场声。
  function balance() {
    const t = ac.currentTime
    const live = [...calls.values()].filter(c => c.source && c.end > t)
    live.reverse().sort((a, b) => b.priority - a.priority)
    const weights = live.length === 1 ? [1] : [.95, .67, .48]
    let last = t
    live.forEach((call, i) => {
      call.gain.gain.setTargetAtTime(call.bus.gain * weights[i], t, .022)
      last = Math.max(last, call.end)
    })
    duck.gain.cancelScheduledValues(t)
    if (live.length) duck.gain.setTargetAtTime(.49, t, .019)
    duck.gain.setTargetAtTime(1, Math.max(t, last - .04), .085)
  }

  function fade({ source, gain }) {
    const t = ac.currentTime
    gain.gain.setTargetAtTime(0, t, .0013)
    source.stop(t + .008)
  }
  function stop(name) {
    for (const [key, call] of calls) {
      if (name !== undefined && key !== name) continue
      calls.delete(key)
      if (!call.source || call.end <= ac.currentTime) continue
      fade(call)
      if (name !== undefined) burst(call.bus, .23)
    }
    // 全停用于暂停、静音、回拖和重开，不留下抢断声。
    if (name === undefined) {
      for (const b of bursts) fade(b)
      bursts.clear()
    }
    balance()
  }

  function play(name, priority = 3) {
    if (!Object.hasOwn(clips, name) || ac.state === 'closed') return false
    // 联合指挥的原六句和 hq_* 扩展句走同一条中置信道。
    const prefix = name.slice(0, 3)
    const id = Object.hasOwn(channels, prefix) ? prefix : 'hq'
    for (const [key, old] of calls) {
      if (old.end <= ac.currentTime) calls.delete(key)
      else if (old.id === id) return false
    }
    if (calls.size >= 3) return false
    const call = { id, priority, end: Infinity }
    calls.set(name, call)
    function finish() {
      call.source?.disconnect()
      call.gain?.disconnect()
      if (calls.get(name) !== call) return
      calls.delete(name)
      balance()
    }
    decode(name).then(buffer => {
      // 后台解码完成前，字幕可能已被别的呼叫替换，甚至已重开同一句。
      if (calls.get(name) !== call || ac.state === 'closed') return finish()
      const bus = call.bus = receiver(id)
      const source = call.source = ac.createBufferSource()
      const gain = call.gain = ac.createGain()
      source.buffer = buffer
      source.connect(gain).connect(bus.input)
      source.onended = finish
      const t = ac.currentTime
      call.end = t + buffer.duration
      gain.gain.value = bus.gain * .7
      source.start(t)
      if (id !== 'hq') burst(bus, id.endsWith('0') ? .14 : .09)
      balance()
    }).catch(finish)
    return true
  }
  return { play, stop }
}
