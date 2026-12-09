// Faux Web Audio pour les tests (chantier Musique et Bruitages, 08/12/2026) : il note les
// branchements entre éléments et calcule la valeur d'un réglage (gain, pan) à tout instant,
// fondus compris. Ce n'est pas un vrai moteur audio : le rendu se vérifie à l'écoute.

class Param {
  constructor(clock, value, { withHold = true } = {}) {
    this._clock = clock
    this.defaultValue = value
    this.events = []
    if (!withHold) this.cancelAndHoldAtTime = undefined
  }
  get value() { return this.valueAt(this._clock()) }
  setValueAtTime(v, time) { this.events.push({ t: 'set', time, v }); return this }
  linearRampToValueAtTime(v, time) { this.events.push({ t: 'ramp', time, v }); return this }
  cancelScheduledValues(time) { this.events = this.events.filter((e) => e.time < time); return this }
  cancelAndHoldAtTime(time) {
    const v = this.valueAt(time)
    this.cancelScheduledValues(time)
    this.events.push({ t: 'set', time, v })
    return this
  }
  valueAt(time) {
    let v = this.defaultValue
    let vt = 0
    for (const e of this.events) {
      if (e.time > time) {
        if (e.t === 'ramp') {
          const k = e.time === vt ? 1 : (time - vt) / (e.time - vt)
          return v + (e.v - v) * Math.max(0, Math.min(1, k))
        }
        break
      }
      v = e.v
      vt = e.time
    }
    return v
  }
}

let nextId = 1
class FakeNode {
  constructor(kind) { this.kind = kind; this.id = nextId++; this.outs = new Set(); this.tag = '' }
  connect(n) { this.outs.add(n); return n }
  disconnect() { this.outs.clear() }
}

export function createFakeContext({ withHold = true } = {}) {
  let now = 0
  const clock = () => now
  const ctx = {
    get currentTime() { return now },
    setTime(t) { now = t },
    destination: new FakeNode('destination'),
    createGain() { const n = new FakeNode('gain'); n.gain = new Param(clock, 1, { withHold }); return n },
    createStereoPanner() { const n = new FakeNode('panner'); n.pan = new Param(clock, 0, { withHold }); return n },
    createBufferSource() { return new FakeNode('source') },
  }
  return ctx
}

// Un faux Howler : contexte + sortie générale, comme Howler.ctx / Howler.masterGain.
export function createFakeHowler(options) {
  const ctx = createFakeContext(options)
  const masterGain = ctx.createGain()
  masterGain.tag = 'général'
  masterGain.connect(ctx.destination)
  return { ctx, masterGain }
}

// Une fausse copie de son comme dans Howler : source → panoramique → volume du son → général.
export function createFakeSound(howler, { pan = null } = {}) {
  const node = howler.ctx.createGain()
  node.tag = 'son'
  node.connect(howler.masterGain)
  const source = howler.ctx.createBufferSource()
  let panner = null
  if (pan != null) {
    panner = howler.ctx.createStereoPanner()
    panner.pan.setValueAtTime(pan, 0)
    panner.connect(node)
    source.connect(panner)
  } else {
    source.connect(node)
  }
  return { _node: node, source, panner }
}

// Chemin depuis un élément jusqu'à la sortie (étiquettes : son, Musique, Bruitages, général…).
export function pathFrom(node) {
  const out = []
  let n = node
  let guard = 0
  while (n && guard++ < 20) {
    out.push(n.tag || n.kind)
    if (n.kind === 'destination') break
    n = [...n.outs][0]
  }
  return out.join(' → ')
}
