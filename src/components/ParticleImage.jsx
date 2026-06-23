import { useRef, useMemo, useLayoutEffect, useEffect, useState } from 'react'
import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { useTexture } from '@react-three/drei'
import * as THREE from 'three'
import ProjectedMaterial, { allocateProjectionData } from 'three-projected-material'
import { createNoise2D } from 'simplex-noise'
import PoissonDiskSampling from 'poisson-disk-sampling'

// ───────────────────────── math / noise helpers (ported from the codrops utils) ─────────────────────────
const noise2D = createNoise2D()
function noise(a, b) {
  return b === undefined ? noise2D(0, a) : noise2D(a, b)
}
function mapRange(value, a, b, c, d, clamp = false) {
  let t = (value - a) / (b - a)
  if (clamp) t = Math.max(0, Math.min(1, t))
  return c + t * (d - c)
}
function mapRangeTriple(value, inMin, inMid, inMax, outMin, outMid, outMax) {
  return inMin <= value && value < inMid
    ? mapRange(value, inMin, inMid, outMin, outMid)
    : mapRange(value, inMid, inMax, outMid, outMax)
}
const lerp = (a, b, t) => a + (b - a) * t
const clamp01 = (x) => Math.max(0, Math.min(1, x))
const quartOut = (t) => 1 - Math.pow(1 - t, 4)
const quartIn = (t) => t * t * t * t

function poisson(range, minR, maxR) {
  const scale = (n) => n * 100
  const inv = (n) => n / 100
  const p = new PoissonDiskSampling({
    shape: range.map(scale),
    minDistance: minR,
    maxDistance: maxR,
    tries: 10,
  })
  return p.fill().map((pt) => pt.map(inv))
}

// orient + position an object along a curve (from the codrops three-utils)
function alignOnCurve(object, curve, t) {
  const point = curve.getPoint(t)
  object.position.copy(point)
  const tangent = curve.getTangent(t).normalize()
  const up = new THREE.Vector3(0, 1, 0)
  const axis = new THREE.Vector3().crossVectors(up, tangent).normalize()
  const radians = Math.acos(up.dot(tangent))
  object.quaternion.setFromAxisAngle(axis, radians)
}

function visibleHeightAtZDepth(depth, camera) {
  const cameraOffset = camera.position.z
  if (depth < cameraOffset) depth -= cameraOffset
  else depth += cameraOffset
  const vFOV = (camera.fov * Math.PI) / 180
  return 2 * Math.tan(vFOV / 2) * Math.abs(depth)
}
function visibleWidthAtZDepth(depth, camera) {
  return visibleHeightAtZDepth(depth, camera) * camera.aspect
}

// ───────────────────────── constants (from demo 1 / SlideNoise) ─────────────────────────
const TEXTURE_SCALE      = 0.62
const STARTING_Z         = -1
const ANIMATION_DURATION = 1
const DISPLACEMENT       = 0.6   // cursor push radius
const DELAY_FACTOR       = 1.5   // per-plate stagger
const TURBULENCE         = { speed: 0.2, frequency: 0.5, amplitude: 0.2 }
const Y_OFFSET           = 0.5   // raise the assembled image above the heading

function generateCurve(x, y, z, minX) {
  const segments = 51
  const halfIndex = (segments - 1) / 2
  const startX = minX
  const endX = -minX
  const startZ = STARTING_Z
  const endZ = startZ
  const points = []
  for (let i = 0; i < segments; i++) {
    const offsetX = mapRange(i, 0, segments - 1, startX, endX)
    const noiseAmount = mapRangeTriple(i, 0, halfIndex, segments - 1, 1, 0, 1)
    const frequency = 0.25
    const noiseAmplitude = 0.6
    const noiseY = noise(offsetX * frequency) * noiseAmplitude * quartOut(noiseAmount)
    const scaleY = mapRange(quartIn(1 - noiseAmount), 0, 1, 0.2, 1)
    const offsetZ = mapRangeTriple(i, 0, halfIndex, segments - 1, startZ, 0, endZ)
    points.push(new THREE.Vector3(x + offsetX, y * scaleY + noiseY, z + offsetZ))
  }
  return points
}

function Particles({ url, play }) {
  const texture = useTexture(url)
  const { camera } = useThree()
  const meshRef = useRef()

  const dummy = useMemo(() => new THREE.Object3D(), [])
  const mouse = useMemo(() => new THREE.Vector3(9999, 9999, 0), [])
  const vec   = useMemo(() => new THREE.Vector3(), [])

  // Build the poisson points, per-plate curves and delays
  const data = useMemo(() => {
    const ratio = texture.image.naturalWidth / texture.image.naturalHeight
    let width, height
    if (ratio < 1) {
      height = visibleHeightAtZDepth(0, camera) * TEXTURE_SCALE
      width = height * ratio
    } else {
      width = visibleWidthAtZDepth(0, camera) * TEXTURE_SCALE
      height = width / ratio
    }
    width *= 1.5
    height *= 1.1

    // irregular points
    let points = poisson([width, height], 7.73, 9.66)

    // ragged left/right wavy edges
    points = points.filter(([x, y]) => {
      if (x < (Math.sin(y * 3) * Math.sin(y * 2) * Math.sin(y * 4.7) * 0.5 + 0.5) * 0.7) return false
      if (x > (Math.sin(y * 3) * Math.sin(y * 2) * Math.sin(y * 4.7) * 0.5 - 0.5) * 0.7 + width) return false
      return true
    })

    // centre them
    points = points.map(([x, y]) => [x - width / 2, y - height / 2])

    const count = points.length
    const minX = -visibleWidthAtZDepth(STARTING_Z, camera) / 2 - width * 0.6

    const curves = []
    const targetCurves = []
    const delays = []
    points.forEach(([x, y]) => {
      const curve = new THREE.CatmullRomCurve3(generateCurve(x, y, 0, minX))
      curves.push(curve)
      targetCurves.push(curve.clone())
      const f = 0.5
      delays.push((noise(x * f, y * f) * 0.5 + 0.5) * DELAY_FACTOR)
    })
    // normalize delays so the earliest is 0
    const minDelay = Math.min(...delays)
    for (let i = 0; i < delays.length; i++) delays[i] -= minDelay

    return { width, height, count, curves, targetCurves, delays }
  }, [texture, camera])

  // Geometry (thin plates) + projected material
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BoxGeometry(0.1, 0.2, 0.1)
    allocateProjectionData(g, data.count)
    const m = new ProjectedMaterial({
      camera,
      texture,
      textureScale: TEXTURE_SCALE,
      color: new THREE.Color('#d8d2c8'),
      roughness: 0.75,
      metalness: 0.0,
    })
    return { geometry: g, material: m }
  }, [data, camera, texture])

  // animation state
  const anim = useRef(null)
  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    camera.updateMatrixWorld(true)

    // bake projection at the centre of each curve (percentage 0.5), then park at 0
    for (let i = 0; i < data.count; i++) {
      alignOnCurve(dummy, data.curves[i], 0.5)
      dummy.updateMatrix()
      dummy.updateMatrixWorld(true)
      mesh.setMatrixAt(i, dummy.matrix)
      material.projectInstanceAt(i, mesh, dummy.matrixWorld)

      alignOnCurve(dummy, data.curves[i], 0)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true

    anim.current = {
      percentages: new Array(data.count).fill(0),
      previous: new Array(data.count).fill(0),
      target: 0,
      tStart: undefined,
      pending: null,
    }
  }, [data, material, camera, dummy])

  // trigger assemble / scatter on visibility change
  useEffect(() => {
    if (anim.current) anim.current.pending = play ? 0.5 : 0
  }, [play])

  useFrame((state) => {
    const mesh = meshRef.current
    const a = anim.current
    if (!mesh || !a) return
    const time = state.clock.elapsedTime

    // animateTo: snapshot current percentages, set new target & start time
    if (a.pending !== null) {
      a.tStart = time
      a.previous = a.percentages.slice()
      a.target = a.pending
      a.pending = null
    }

    // cursor → world point (z ≈ 0 plane), compensated for the group Y offset
    let hasMouse = false
    if (a.target > 0) {
      vec.set(state.pointer.x, state.pointer.y, 0.5).unproject(camera)
      vec.sub(camera.position).normalize()
      const dist = (-0.1 - camera.position.z) / vec.z
      mouse.copy(camera.position).add(vec.multiplyScalar(dist))
      mouse.y -= Y_OFFSET
      hasMouse = Math.abs(state.pointer.x) <= 1 && Math.abs(state.pointer.y) <= 1
    }

    const { speed, frequency, amplitude } = TURBULENCE

    for (let i = 0; i < data.count; i++) {
      const curve = data.curves[i]
      const targetCurve = data.targetCurves[i]
      const delay = data.delays[i]

      if (a.tStart !== undefined) {
        const delayDelay = 0.5
        a.percentages[i] = lerp(
          a.previous[i],
          a.target,
          clamp01(
            (time - (a.tStart + delay * delayDelay)) /
              (ANIMATION_DURATION + delay * (1 - delayDelay))
          )
        )
      }

      const pct = a.percentages[i]
      if (pct > 0 && pct < 1) {
        for (let j = 0; j < curve.points.length; j++) {
          const point = curve.points[j]
          const targetPoint = targetCurve.points[j]

          if (hasMouse) {
            if (point.distanceTo(mouse) < DISPLACEMENT) {
              const dir = point.clone().sub(mouse)
              dir.setLength(DISPLACEMENT - dir.length())
              dir.add(point)
              point.lerp(dir, 0.2)
            }
            if (point.distanceTo(targetPoint) > 0.01) point.lerp(targetPoint, 0.27)
          }

          // turbulence wave on z
          const z = noise(point.x * frequency - time * speed, point.y * frequency) * amplitude
          point.z = targetPoint.z + z
        }
      }

      alignOnCurve(dummy, curve, pct)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  })

  return (
    <group position={[0, Y_OFFSET, 0]}>
      <instancedMesh ref={meshRef} args={[geometry, material, data.count]} />
    </group>
  )
}

export default function ParticleImage({ url = '/Pic.jpg' }) {
  const sectionRef = useRef()
  const [inView, setInView] = useState(false)
  const [revealText, setRevealText] = useState(false)

  useEffect(() => {
    const el = sectionRef.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.35 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // reveal the heading only after the picture has assembled
  useEffect(() => {
    if (!inView) { setRevealText(false); return }
    const t = setTimeout(() => setRevealText(true), 1600)
    return () => clearTimeout(t)
  }, [inView])

  return (
    <section ref={sectionRef} className="particle-section">
      <div className="particle-canvas">
        <Canvas
          camera={{ position: [0, 0, 5], fov: 45, near: 0.01, far: 100 }}
          gl={{ antialias: true, alpha: true }}
          dpr={[1, 1.5]}
          frameloop={inView ? 'always' : 'never'}
        >
          <ambientLight intensity={0.7} />
          <directionalLight position={[3, 4, 5]} intensity={1.6} />
          <directionalLight position={[-4, -2, 2]} intensity={0.5} color="#ffe0e0" />
          <Particles url={url} play={inView} />
        </Canvas>
      </div>

      <div className={`particle-heading${revealText ? ' is-visible' : ''}`}>
        <span className="particle-label">Credits</span>
        <h2 className="particle-title">
          <span className="pt-mask"><span className="pt-line">Designed &amp; Developed</span></span>
          <span className="pt-mask"><span className="pt-line">by Sidharth</span></span>
        </h2>
        <div className="particle-divider" />
      </div>
    </section>
  )
}
