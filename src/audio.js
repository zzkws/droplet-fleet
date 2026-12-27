import { makeBridgeVoice } from './bridge-voice.js'

// 原创非音乐音效。飞行底噪只随相对速度变化，水滴没有发动机。
const spacing = {
  alarm: 2.7,
  boost: 0.085,
  climb: 0.19,
  prism: 0.48,
  lock: 0.065,
  turn: 0.075,
  win: 0.4,
  collapse: 0.4,
  bang: 0.4,
  pierce: 0.024,
  exit: 0.034,
  boom: 0.052,
  fracture: 0.068,
  secondary: 0.084,
  lance: 0.069,
  arc: 0.074,
  plasma: 0.097,
  screen: 0.096,
  needle: 0.064,
  fighter: 0.073,
  launch: 0.162,
  flyby: 0.146,
  airhit: 0.043,
  deflect: 0.061,
  near: 0.086,
}
const distant = new Set([
  'lance',
  'arc',
  'plasma',
  'screen',
  'needle',
  'fighter',
  'launch',
  'flyby',
  'near',
])
const spread = () => (Math.random() - 0.5) * 1.24
const outputLevel = 0.75
// 同类声音密集出现时才缩短旧声尾。单舰解体与单机掠过仍保留完整尾响。
const overlap = {
  pierce: 0.17, exit: 0.17, boom: 0.39, fracture: 0.33, secondary: 0.23,
  plasma: 0.23, launch: 0.59, flyby: 0.37, airhit: 0.25,
}

// 每层参数依次是波形或滤波、始末频率、增益、时长、延迟、起音、声像和 Q。
function recipe(name) {
  const layers = [],
    side = spread() * 0.6
  const layer = (...args) => layers.push(args)
  switch (name) {
    case 'alarm':
      // 两次短促的宽带告警，只在编队首次见到目标或重新发现时触发。
      for (const lead of [0, .154]){
        layer('bandpass',2150,1760,.19,.17,lead,.008,-.21,5.8)
        layer('pulse',845,721,.075,.155,lead,.01,.1)
        layer('pulse',1220,1160,.03,.095,lead+.021,.009,-.27)
      }
      break
    case 'boost':
      layer('bandpass', 450, 6200, 0.52, 0.29, 0, 0.067, -0.25)
      layer('bandpass', 3800, 380, 0.36, 0.56, 0.054, 0.016, 0.25)
      layer('pulse', 145, 36, 0.39, 0.44, 0.043)
      break
    case 'climb':
      // 两次提速时的短促掠响。和每次命中的低频错开。
      layer('bandpass', 580, 7100, .48, .255, 0, .107, -.35, 1.6)
      layer('bandpass', 970, 4520, .39, .21, .028, .09, .44, 2.8)
      layer('pulse', 128, 528, .157, .206, 0, .114)
      break
    case 'prism':
      // 折光从一点迸开。短促的硬质瞬态后，两侧的高频碎响错开扩散。
      layer('pulse', 165, 39, .62, .5, .012, .007)
      layer('bandpass', 580, 8100, .63, .145, 0, .057, 0, 1.33)
      layer('lowpass', 1460, 70, 1.45, .65, .025, .013)
      for (let i = 0; i < 6; i++) {
        const pan = (i % 2 ? 1 : -1) * (.2 + .13 * i)
        layer('bandpass', 7600 - i * 430, 820 + i * 310, .44, .18, .027 * i, .002, pan, 2.12)
        layer('pulse', 2610 + i * 575, 840 + i * 257, .061, .13, .027 * i, .002, -pan)
      }
      break
    case 'lock':
      layer('bandpass', 4450, 1950, 0.21, 0.052, 0, 0.002)
      layer('pulse', 1110, 1580, 0.085, 0.088, 0.02, 0.003)
      break
    case 'pierce':
      layer('bandpass', 6600, 940, 0.74, 0.14, 0, 0.002, side)
      layer('pulse', 305, 46, 0.46, 0.19, 0, 0.002)
      layer('bandpass', 2350, 620, 0.45, 0.36, 0.019, 0.004, -side, 3.7)
      layer('bandpass', 5500, 1700, 0.37, 0.205, 0.052, 0.002, -side)
      layer('pulse', 104, 38, 0.3, 0.34, 0.052)
      // 穿入瞬间的硬质反射、金属挤压与快速抬升的切割声。
      layer('pulse', 1430, 845, 0.094, 0.108, 0.001, 0.001, side)
      layer('pulse', 3170, 1950, 0.054, 0.082, 0.002, 0.001, -side)
      layer('bandpass', 680, 4820, 0.56, 0.113, 0.005, 0.06, side, 1.9)
      break
    case 'exit':
      layer('bandpass', 6800, 1520, 0.44, 0.143, 0, 0.001, -side)
      layer('pulse', 168, 48, 0.3, 0.27, 0.002, 0.003)
      layer('bandpass', 1120, 330, 0.84, 0.41, 0.004, 0.018, side, 2.1)
      // 金属板由内向外剥离，几束模态以不同速度弯折。
      layer('pulse', 854, 280, 0.076, 0.26, 0.001, 0.014, side)
      layer('pulse', 1192, 480, 0.071, 0.18, 0.008, 0.009, -side)
      layer('pulse', 2730, 1620, 0.048, 0.13, 0.011, 0.008, side)
      for (const t of [0.012, 0.026, 0.031, 0.063, 0.101]) {
        layer('bandpass', 4900 - t * 21000, 1100, 0.33, 0.073, t, 0.001, spread())
      }
      break
    case 'boom':
      layer('lowpass', 4700, 145, 0.84, 0.84, 0, 0.004, side)
      layer('pulse', 94, 32, 0.62, 0.9, 0, 0.008)
      layer('lowpass', 620, 65, 1.2, 1.73, 0.046, 0.053)
      layer('bandpass', 1130, 210, 0.43, 0.54, 0.122, 0.003, -side)
      layer('bandpass', 3400, 700, 0.18, 0.38, 0.178, 0.002, side, 2.1)
      layer('pulse', 157, 49, 0.25, 0.18, 0, 0.003)
      layer('bandpass', 368, 89, 1.15, 0.67, 0.034, 0.022, -side, 0.72)
      break
    case 'fracture':
      // 龙骨先受力低鸣，随后多处不规则断开，留下反向回弹。
      layer('bandpass', 438, 105, 1.13, 0.61, 0, 0.018, side, 2.4)
      layer('pulse', 199, 64, 0.18, 0.52, 0, 0.026)
      layer('pulse', 337, 192, 0.11, 0.46, 0.008, 0.061, side)
      layer('pulse', 573, 185, 0.069, 0.33, 0.028, 0.067, -side)
      layer('bandpass', 849, 2200, 0.57, 0.42, 0.02, 0.121, -side, 5.7)
      for (const t of [0, 0.041, 0.076, 0.082, 0.164, 0.215, 0.312]) {
        const pan = spread()
        layer('bandpass', 2670 + pan * 1430, 610, 0.4 - t * 0.55, 0.132, t, 0.001, pan)
        layer('pulse', 250 + 120 * pan, 78, 0.14, 0.144, t + 0.004, 0.002, pan)
      }
      layer('lowpass', 830, 114, 0.72, 0.79, 0.172, 0.01, side)
      break
    case 'secondary':
      // 隔舱殉爆保留低频和散开的反射，减弱贴脸的尖锐成分。
      layer('lowpass', 1950, 260, 0.68, 0.56, 0, 0.004, side)
      layer('pulse', 127, 38, 0.29, 0.74, 0.002, 0.006)
      layer('lowpass', 455, 76, 0.96, 1.04, 0.025, 0.056, -side)
      layer('bandpass', 1270, 325, 0.37, 0.3, 0.097, 0.004, -side)
      layer('pulse', 86, 43, 0.13, 0.46, 0.1, 0.009, side)
      break
    case 'lance': // 中 · 长脉冲
      layer('bandpass', 4270, 716, 0.25, 0.13, 0, 0.001)
      layer('pulse', 436, 72, 0.146, 0.22, 0, 0.003)
      layer('bandpass', 1090, 320, 0.41, 0.35, 0.009, 0.016, 0, 2.1)
      layer('pulse', 1880, 260, 0.043, 0.19, 0, 0.007)
      break
    case 'arc': // 美 · 双跳电弧
      for (const t of [0, 0.036]) {
        layer('bandpass', 6330, 1240, 0.21, 0.093, t, 0.001)
        layer('pulse', 1300 - t * 14000, 280, 0.061, 0.126, t, 0.001)
      }
      layer('bandpass', 1150, 147, 0.54, 0.24, 0, 0.014)
      break
    case 'plasma': // 俄 · 厚重慢炮
      layer('lowpass', 1640, 160, 0.68, 0.52, 0, 0.004)
      layer('pulse', 165, 41, 0.32, 0.58, 0, 0.008)
      layer('pulse', 284, 88, 0.095, 0.42, 0.004, 0.019)
      layer('bandpass', 440, 118, 0.71, 0.68, 0.026, 0.047, 0, 1.8)
      break
    case 'screen': // 英 · 向两翼展开的扇射
      for (const i of [-1, 0, 1]) {
        layer('bandpass', 2350 + 720 * i, 490, 0.24, 0.286, 0.022 * (i + 1), 0.003, 0.44 * i)
      }
      layer('pulse', 290, 83, 0.138, 0.244)
      layer('bandpass', 450, 2260, 0.31, 0.309, 0.009, 0.094, 0, 2.7)
      break
    case 'needle': // 法 · 高速针束
      layer('bandpass', 7410, 2820, 0.19, 0.081, 0, 0.001)
      layer('pulse', 2670, 530, 0.052, 0.124, 0, 0.002)
      layer('bandpass', 3250, 810, 0.243, 0.17, 0.004, 0.009, 0, 3.1)
      layer('pulse', 345, 140, 0.086, 0.106, 0.001, 0.003)
      break
    case 'fighter':
      layer('bandpass', 4800, 1380, 0.17, 0.073, 0, 0.001)
      layer('pulse', 863, 240, 0.064, 0.12, 0, 0.002)
      layer('lowpass', 1850, 390, 0.28, 0.152, 0.004, 0.003)
      break
    case 'launch':
      // 弹射锁释放、加速轨线圈扫过、离舰后涡流拖尾。
      layer('bandpass', 3760, 710, 0.39, 0.182, 0, 0.002)
      layer('pulse', 178, 57, 0.26, 0.31, 0, 0.004)
      layer('lowpass', 1350, 169, 0.67, 0.443, 0.019, 0.009)
      layer('bandpass', 483, 5100, 0.46, 0.525, 0.03, 0.344, side, 2.6)
      layer('pulse', 146, 851, 0.049, 0.575, 0.021, 0.373)
      layer('bandpass', 3350, 290, 0.28, 0.75, 0.372, 0.067)
      layer('lowpass', 849, 104, 0.72, 1.11, 0.338, 0.132)
      break
    case 'flyby':
      // 两股宽带涡流和速度骤降的窄带啸声。播放时同步扫过双耳。
      layer('bandpass', 1150, 159, 0.65, 0.9, 0, 0.137, 0, 0.62)
      layer('bandpass', 4730, 410, 0.31, 0.654, 0, 0.128, 0, 1.7)
      layer('pulse', 645, 154, 0.054, 0.694, 0.003, 0.135)
      layer('pulse', 1324, 293, 0.035, 0.653, 0.002, 0.124)
      layer('lowpass', 870, 76, 0.91, 0.986, 0.08, 0.099)
      break
    case 'airhit':
      layer('bandpass', 5750, 431, 0.38, 0.173, 0, 0.001)
      layer('pulse', 248, 79, 0.29, 0.25, 0, 0.002)
      layer('lowpass', 3350, 213, 0.66, 0.509, 0.052, 0.005, side)
      layer('pulse', 127, 42, 0.27, 0.605, 0.056, 0.008)
      layer('bandpass', 2290, 457, 0.33, 0.347, 0.131, 0.003, -side)
      break
    case 'deflect':
      // 镜面反跳。接触声极短，非整倍频的余振随反射束迅速滑走。
      layer('bandpass', 6580, 3390, 0.24, 0.043, 0, 0.001)
      layer('pulse', 1720, 1330, 0.064, 0.196, 0, 0.001)
      layer('pulse', 3150, 3030, 0.046, 0.154, 0, 0.001)
      layer('pulse', 4350, 2870, 0.021, 0.098, 0, 0.001)
      layer('bandpass', 3380, 780, 0.2, 0.164, 0.006, 0.012, 0, 4.1)
      break
    case 'near':
      layer('bandpass', 4860, 530, 0.235, 0.159, 0, 0.017)
      layer('bandpass', 866, 154, 0.355, 0.184, 0.004, 0.028, 0, 1.7)
      break
    case 'turn':
      layer('bandpass', 2700, 280, 0.55, 0.21, 0, 0.009, -0.65)
      layer('bandpass', 810, 4850, 0.47, 0.18, 0.04, 0.032, 0.65)
      layer('pulse', 140, 59, 0.23, 0.16, 0.03)
      break
    case 'win':
      layer('bandpass', 480, 4300, 0.33, 0.78, 0, 0.22)
      layer('bandpass', 6300, 800, 0.22, 1.58, 0.18, 0.12)
      layer('pulse', 85, 36, 0.36, 1.24, 0.21, 0.015)
      break
    case 'collapse':
      layer('bandpass', 175, 3900, 0.57, 1.28, 0, 1.17, 0, 1.9)
      layer('pulse', 39, 165, 0.24, 1.27, 0, 1.11)
      break
    case 'bang':
      layer('lowpass', 6400, 140, 0.98, 1.39, 0, 0.006)
      layer('pulse', 108, 31, 0.64, 1.62, 0, 0.012)
      layer('lowpass', 620, 90, 1.21, 3.6, 0.046, 0.13)
      layer('bandpass', 940, 7100, 0.25, 2.95, 0.17, 0.45, -0.5)
      layer('bandpass', 860, 6500, 0.23, 2.82, 0.233, 0.43, 0.5)
      break
  }

  return layers
}

// 缓存和实时合成共用一套配方。每个瞬态均从零起音，收至零才停止。
function synth(ctx, output, noise, layers, now, rate) {
  const sources = []
  for (const [type, hz, end, amplitude, duration, delay = 0, attack = 0.005, pan = 0, q = 0.78] of layers) {
    const t = now + delay / rate,
      stop = t + duration / rate
    const env = ctx.createGain()
    let src, freq
    if (type === 'pulse') {
      src = ctx.createOscillator()
      freq = src.frequency
      src.connect(env)
    } else {
      src = ctx.createBufferSource()
      src.buffer = noise
      const filter = ctx.createBiquadFilter()
      filter.type = type
      filter.Q.value = q
      freq = filter.frequency
      src.connect(filter).connect(env)
    }
    freq.setValueAtTime(hz * rate, t)
    freq.exponentialRampToValueAtTime(end * rate, stop)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(amplitude, t + attack / rate)
    env.gain.exponentialRampToValueAtTime(0.0001, stop - 0.004)
    env.gain.linearRampToValueAtTime(0, stop)
    if (pan && ctx.createStereoPanner) {
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = pan
      env.connect(stereo).connect(output)
    } else env.connect(output)
    if (type === 'pulse') src.start(t)
    else src.start(t, Math.random() * Math.max(0, noise.duration - duration / rate))
    src.stop(stop + 0.005)
    sources.push(src)
  }
  return sources
}

function lengthOf(layers) {
  return Math.max(...layers.map((l) => l[4] + (l[5] || 0))) + 0.008
}

export function makeAudio() {
  let levelScale=1
  function setVolume(v){
    levelScale=Math.max(0,Math.min(100,v))/80
    volume()
  }
  let bridge, voiced = true
  function voice(name, priority = 3) {
    return !paused && !muted && voiced && !!bridge?.play(name, priority)
  }
  function stopVoice(name) {
    bridge?.stop(name)
  }
  function enableVoice(on) {
    voiced = !!on
    if (!voiced) stopVoice()
  }
  let vacuum = false, cinema = false
  const contact = new Set(['lock','turn','win','pierce','exit','airhit','deflect','climb','prism'])
  function setVacuum(on) {
    vacuum = !!on
    clear()
    update(0)
  }
  let ac, bus, background, master, noise, wake, pressure, ready
  let muted = false,
    paused = false,
    lastSpeed = 0
  const cache = new Map(),
    voices = new Set(),
    history = new Map()

  // 在本地离线渲染常用声音。串行生成以免瞬间启动许多渲染线程。
  // 不等待缓存即可响应输入，旧浏览器或缓存失败时走实时合成。
  async function prepare() {
    const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext
    if (!Offline) return
    const hz = noise.sampleRate
    const names = Object.keys(spacing).filter((n) => !['win', 'collapse', 'bang'].includes(n))
    for (const name of names) {
      const parts = recipe(name)
      const context = new Offline(2, Math.ceil(hz * lengthOf(parts)), hz)
      synth(context, context.destination, noise, parts, 0, 1)
      cache.set(name, await context.startRendering())
    }
  }

  function context() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Context) return
    try {
      return new Context({ latencyHint: 'interactive' })
    } catch {}
  }

  // 首次打开设备可能同步等待数百毫秒。载入时只预建空上下文，首次交互才接入音源。
  let standby
  function prime() {
    if (ac || standby) return
    standby = context()
    if (standby?.state === 'running') standby.suspend().catch(() => {})
  }

  function unlock() {
    if (!ac) {
      ac = standby || context()
      standby = null
      if (!ac) return
      const limiter = ac.createDynamicsCompressor()
      limiter.threshold.value = -15
      limiter.knee.value = 9
      limiter.ratio.value = 8
      limiter.attack.value = 0.003
      limiter.release.value = 0.18
      bus = ac.createBiquadFilter()
      bus.type = 'highpass'
      bus.frequency.value = 28
      bus.Q.value = 0.65
      background = ac.createGain()
      background.connect(bus)
      // 为重叠峰值保留额外的软限幅区，避免直接截断超过 0 dBFS 的输入。
      const trim = ac.createGain(),
        soft = ac.createWaveShaper()
      trim.gain.value = 0.32
      soft.curve = Float32Array.from({ length: 4097 }, (_, i) => Math.tanh((i - 2048) / (2048 * 0.32)))
      master = ac.createGain()
      master.gain.value = muted || paused ? 0 : outputLevel * levelScale
      bus.connect(limiter)
      bridge = makeBridgeVoice(ac, limiter, trim)
      trim.connect(soft).connect(master).connect(ac.destination)

      const hz = Math.min(48000, ac.sampleRate)
      noise = ac.createBuffer(2, hz * 4.5, hz)
      let state = 72139
      for (let ch = 0; ch < 2; ch++) {
        const samples = noise.getChannelData(ch)
        for (let i = 0; i < samples.length; i++) {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0
          samples[i] = state / 2147483648 - 1
        }
      }
      wake = stream(420, 0.65)
      pressure = stream(75, 1.15)
      ready = prepare().catch(() => {})
    }
    if (ac.state === 'suspended' || ac.state === 'interrupted') ac.resume().catch(() => {})
    return ready
  }

  function stream(hz, q) {
    const src = ac.createBufferSource(),
      band = ac.createBiquadFilter(),
      level = ac.createGain()
    src.buffer = noise
    src.loop = true
    band.type = 'bandpass'
    band.Q.value = q
    band.frequency.value = hz
    level.gain.value = 0
    src.connect(band).connect(level).connect(bus)
    src.start(0, Math.random() * 3)
    return { band, level }
  }

  function retire(voice, now, fade = 0.0025) {
    voices.delete(voice)
    voice.gain.gain.setTargetAtTime(0, now, fade)
    for (const src of voice.sources) src.stop(now + 7 * fade)
  }

  function clear() {
    history.clear()
    if (!ac) return
    const t = ac.currentTime
    for (const voice of voices) retire(voice, t)
    background.gain.cancelScheduledValues(t)
    background.gain.setTargetAtTime(1, t, 0.012)
  }

  function volume() {
    if (master) master.gain.setTargetAtTime(muted || paused ? 0 : outputLevel * levelScale, ac.currentTime, 0.007)
  }

  function mute(value) {
    muted = !!value
    if (muted) {
      stopVoice()
      clear()
    }
    volume()
  }

  function pause(value) {
    paused = !!value
    if (paused) {
      stopVoice()
      clear()
      update(0)
    }
    volume()
  }

  function reset() {
    stopVoice()
    clear()
    update(0)
    pause(false)
  }

  function update(speed) {
    if (vacuum && !cinema) speed = 0
    if (!ac) return
    const v = Math.max(0, Math.min(1, speed / 1450)) || 0
    if (v === lastSpeed) return
    lastSpeed = v
    const t = ac.currentTime
    wake.band.frequency.setTargetAtTime(420 + v * 1650, t, 0.055)
    pressure.band.frequency.setTargetAtTime(75 + v * 60, t, 0.07)
    wake.level.gain.setTargetAtTime(0.14 * v, t, 0.042)
    pressure.level.gain.setTargetAtTime(0.63 * Math.sqrt(v), t, 0.052)
  }

  function play(name, level = 1, pan) {
    if (vacuum && !cinema && !contact.has(name)) return
    if (!ac || muted || paused || !Object.hasOwn(spacing, name) || !Number.isFinite(level) || level < 0.025)
      return
    const now = ac.currentTime,
      prev = history.get(name)
    if (prev && now - prev.t < spacing[name]) return

    // 低优先级齐射留出命中声道，长尾在新一轮冲击到来时平滑让位。
    const far = distant.has(name)
    if (prev && overlap[name]) {
      for (const v of voices) {
        if (v.name === name && now - v.start > overlap[name]) retire(v, now, 0.009)
      }
    }
    if (far && voices.size >= 41) return
    if (voices.size >= 48) {
      const oldest = voices.values().next().value
      retire(oldest, now)
    }
    const density = prev ? prev.load * Math.exp((prev.t - now) / 0.34) : 0
    history.set(name, { t: now, load: density + 1 })
    const mix = name === 'pierce' ? 0.19 : name === 'secondary' ? 0.83 : 0.51
    const weight = Math.min(1.25, level) / Math.sqrt(1 + mix * density)
    if (name === 'pierce' || name === 'airhit') {
      background.gain.cancelScheduledValues(now)
      background.gain.setTargetAtTime(0.32, now, 0.006)
      background.gain.setTargetAtTime(1, now + 0.133, 0.093)
    }
    const gain = ac.createGain()
    gain.gain.value = weight
    const busOut = far ? background : bus
    const range = name === 'deflect' || name === 'secondary' ? 0.32 : 0.126
    const rate = 1 + (Math.random() - 0.5) * range
    if (pan === undefined && name === 'secondary') pan = spread()
    const side = Math.max(-0.89, Math.min(0.89, Number.isFinite(pan) ? pan : 0))
    if ((side || name === 'flyby') && ac.createStereoPanner) {
      const panner = ac.createStereoPanner()
      if (name === 'flyby') {
        const dir = Math.abs(side) < 0.1 ? Math.sign(spread()) : Math.sign(side)
        panner.pan.setValueAtTime(-dir * 0.64, now)
        panner.pan.linearRampToValueAtTime(dir * 0.27, now + 0.14 / rate)
        panner.pan.linearRampToValueAtTime(dir * 0.9, now + 0.28 / rate)
      } else panner.pan.value = side
      gain.connect(panner).connect(busOut)
    } else gain.connect(busOut)

    const clip = cache.get(name)
    let sources
    if (clip) {
      const src = ac.createBufferSource()
      src.buffer = clip
      src.playbackRate.value = rate
      src.connect(gain)
      src.start(now)
      sources = [src]
    } else sources = synth(ac, gain, noise, recipe(name), now, rate)
    const voice = { name, start: now, gain, sources }
    voices.add(voice)
    let left = sources.length
    for (const src of sources)
      src.onended = () => {
        if (--left === 0) {
          voices.delete(voice)
          gain.disconnect()
        }
      }
  }
  function recordMix(){
    if(!ac?.createMediaStreamDestination||!master)return
    const mix=ac.createMediaStreamDestination()
    master.connect(mix)
    return {tracks:mix.stream.getAudioTracks(),disconnect(){master.disconnect(mix)}}
  }
  return { prime, unlock, mute, play, update, pause, reset, setVolume, setVacuum,recordMix,
    voice, stopVoice, enableVoice,
    get voiced() { return voiced },
    get vacuum() { return vacuum },
    cinema(on) { cinema = !!on },
  }
}
