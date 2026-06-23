import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useRef, useEffect, useState, useMemo } from 'react'
import * as THREE from 'three'

// Soft oval shadow — gradient texture on a transparent plane, no white-box artifact
function SoftShadow({ meshRef }) {
  const texture = useMemo(() => {
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    const cx = size / 2, cy = size / 2
    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, size / 2)
    gradient.addColorStop(0,   'rgba(35, 18, 6, 0.75)')
    gradient.addColorStop(0.45,'rgba(35, 18, 6, 0.38)')
    gradient.addColorStop(1,   'rgba(35, 18, 6, 0)')
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.ellipse(cx, cy, size / 2, size / 2, 0, 0, Math.PI * 2)
    ctx.fill()
    return new THREE.CanvasTexture(canvas)
  }, [])

  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.55, 0]}>
      <planeGeometry args={[2.4, 1.6]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} />
    </mesh>
  )
}

// Deep-clone a GLTF scene with independent materials so opacity can be mutated safely
function cloneSceneWithMaterials(scene) {
  const clone = scene.clone(true)
  clone.traverse((child) => {
    if (!child.isMesh) return
    if (Array.isArray(child.material)) {
      child.material = child.material.map((m) => m.clone())
    } else {
      child.material = child.material.clone()
    }
  })
  return clone
}

function fitScene(scene) {
  const box    = new THREE.Box3().setFromObject(scene)
  const size   = new THREE.Vector3()
  const center = new THREE.Vector3()
  box.getSize(size)
  box.getCenter(center)
  const maxDim = Math.max(size.x, size.y, size.z)
  const s      = maxDim > 0 ? 2.5 / maxDim : 1
  return { scale: s, offset: [-center.x * s, -center.y * s, -center.z * s] }
}

function setSceneOpacity(scene, opacity) {
  const isOpaque = opacity > 0.99
  scene.traverse((child) => {
    if (!child.isMesh) return
    const mats = Array.isArray(child.material) ? child.material : [child.material]
    mats.forEach((m) => {
      m.opacity      = isOpaque ? 1 : opacity
      m.transparent  = !isOpaque
      m.depthWrite   = isOpaque
    })
  })
}

// GLBs are Draco-compressed — load with the Draco decoder (drei pulls the
// decoder from a CDN and caches it). Keeps the geometry payload small.
useGLTF.preload('/soda_can.glb', true)
useGLTF.preload('/pepsi.glb', true)

const START_X      = 0       // resting X (centre)
const END_X        = -2      // X after scroll-move
const INTRO_DUR    = 2.4     // seconds for the fly-in
const BASE_SPIN    = 0.007   // continuous rotation per frame at 60 fps
const TILT_X       =  0.10   // ~6°  forward lean
const TILT_Z       = -0.20   // ~11° rightward lean
const SWAP_VEL     = 0.15    // spinVelocity threshold that triggers model swap
const FADE_SPEED   = 0.06    // lerp rate for opacity cross-fade

export default function CanModel() {
  const { scene: rawCoke }  = useGLTF('/soda_can.glb', true)
  const { scene: rawPepsi } = useGLTF('/pepsi.glb', true)

  // Cloned scenes with independent materials — safe to mutate opacity
  const cokeScene  = useMemo(() => cloneSceneWithMaterials(rawCoke),  [rawCoke])
  const pepsiScene = useMemo(() => cloneSceneWithMaterials(rawPepsi), [rawPepsi])

  const groupRef = useRef()
  const spinRef  = useRef()
  const shadowRef = useRef()
  const { camera } = useThree()

  const [cokeTransform,  setCokeTransform]  = useState({ scale: 1, offset: [0, 0, 0] })
  const [pepsiTransform, setPepsiTransform] = useState({ scale: 1, offset: [0, 0, 0] })

  const isDragging     = useRef(false)
  const prevMouseX     = useRef(0)
  const rotY           = useRef(0)
  const spinVelocity   = useRef(0)
  const canX           = useRef(0)
  const introStartTime = useRef(null)

  // Swap state
  const activeCan      = useRef('coke')   // 'coke' | 'pepsi'
  const cokeOpacity    = useRef(1)
  const pepsiOpacity   = useRef(0)
  const swapTriggered  = useRef(false)    // one swap per gesture
  const lastCokeApplied  = useRef(-1)     // skip scene traversal when unchanged
  const lastPepsiApplied = useRef(-1)

  // ── Auto-fit both scenes ──
  useEffect(() => {
    if (!cokeScene) return
    setCokeTransform(fitScene(cokeScene))
    cokeScene.traverse((c) => { if (c.isMesh) c.castShadow = true })
  }, [cokeScene])

  useEffect(() => {
    if (!pepsiScene) return
    setPepsiTransform(fitScene(pepsiScene))
    pepsiScene.traverse((c) => { if (c.isMesh) c.castShadow = true })
    setSceneOpacity(pepsiScene, 0)        // start hidden
  }, [pepsiScene])

  // ── Mouse drag for spin ──
  useEffect(() => {
    const onDown = (e) => {
      if (e.button !== 0) return
      isDragging.current = true
      prevMouseX.current = e.clientX
    }
    const onMove = (e) => {
      if (!isDragging.current) return
      const dx = e.clientX - prevMouseX.current
      spinVelocity.current  = dx * 0.013
      rotY.current         += dx * 0.013
      prevMouseX.current    = e.clientX
    }
    const onUp = () => { isDragging.current = false }

    window.addEventListener('mousedown', onDown)
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup',   onUp)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup',   onUp)
    }
  }, [])

  useFrame(({ clock }) => {
    if (!groupRef.current) return
    const t = clock.getElapsedTime()

    if (introStartTime.current === null) introStartTime.current = t
    const elapsed = t - introStartTime.current

    // ════════════════════════════════════════════════
    // INTRO — fly in from depth while spinning fast
    // ════════════════════════════════════════════════
    if (elapsed < INTRO_DUR) {
      const raw   = elapsed / INTRO_DUR
      const eased = 1 - Math.pow(1 - raw, 3)

      groupRef.current.position.z = THREE.MathUtils.lerp(-12, 3, eased)
      const ix = THREE.MathUtils.lerp(0, START_X, eased)
      canX.current = ix
      groupRef.current.position.x = ix
      groupRef.current.position.y = Math.sin(t * 0.85) * 0.18 * raw

      const extraSpin = (1 - eased) * 0.12
      rotY.current += BASE_SPIN + extraSpin
      groupRef.current.rotation.set(TILT_X * eased, 0, TILT_Z * eased)
      if (spinRef.current) spinRef.current.rotation.y = rotY.current
      return
    }

    // ════════════════════════════════════════════════
    // IDLE — hover, scroll move, spin, swap
    // ════════════════════════════════════════════════
    const vh      = window.innerHeight
    const scrollY = window.scrollY

    const phase2 = Math.max(0, Math.min(1, (scrollY - vh * 0.8) / (vh * 1.0)))
    const phase3 = Math.max(0, Math.min(1, (scrollY - vh * 2.2) / (vh * 1.0)))
    const phase3Eased = 1 - Math.pow(1 - phase3, 3)   // ease-out

    // X: phase2 moves right→left; phase3 recentres as the can recedes
    const targetX = phase3 > 0
      ? THREE.MathUtils.lerp(END_X, 0, phase3Eased)
      : THREE.MathUtils.lerp(START_X, END_X, phase2)
    canX.current = THREE.MathUtils.lerp(canX.current, targetX, 0.06)
    groupRef.current.position.x = canX.current

    // Z: rest at 3; during phase3 fly back into depth (mirror of the intro)
    groupRef.current.position.z = THREE.MathUtils.lerp(3, -14, phase3Eased)

    // Y: gentle hover, fading out as it recedes
    groupRef.current.position.y = Math.sin(t * 0.85) * 0.18 * (1 - phase3)

    // Spin: base speed + accelerating boost as it exits (fast spin on the way out)
    const exitSpin = phase3 * 0.18
    rotY.current += BASE_SPIN + exitSpin
    if (!isDragging.current) {
      spinVelocity.current *= 0.96
      rotY.current         += spinVelocity.current
    }

    // Tilt fades out as the can recedes — reverse of the intro lean-in
    const tiltFactor = 1 - phase3Eased
    groupRef.current.rotation.set(TILT_X * tiltFactor, 0, TILT_Z * tiltFactor)
    if (spinRef.current) spinRef.current.rotation.y = rotY.current

    // Exit fade: can dissolves over the back half of phase3, leaving the text
    const exitVisible = 1 - Math.max(0, Math.min(1, (phase3 - 0.4) / 0.6))

    // ── Model swap on hard spin ──
    const absVel = Math.abs(spinVelocity.current)
    if (absVel > SWAP_VEL && !swapTriggered.current) {
      swapTriggered.current = true
      activeCan.current = activeCan.current === 'coke' ? 'pepsi' : 'coke'
      // Notify App so the background SVG cross-fades too
      window.dispatchEvent(new CustomEvent('canSwap', { detail: { active: activeCan.current } }))
    }
    // Reset so the next distinct hard spin can trigger again
    if (absVel < 0.04) swapTriggered.current = false

    // Lerp opacities toward their targets
    const cokeTarget  = activeCan.current === 'coke' ? 1 : 0
    const pepsiTarget = 1 - cokeTarget
    cokeOpacity.current  = THREE.MathUtils.lerp(cokeOpacity.current,  cokeTarget,  FADE_SPEED)
    pepsiOpacity.current = THREE.MathUtils.lerp(pepsiOpacity.current, pepsiTarget, FADE_SPEED)

    // Only re-apply (which traverses the whole scene) when it actually changed
    const cokeFinal  = cokeOpacity.current  * exitVisible
    const pepsiFinal = pepsiOpacity.current * exitVisible
    if (Math.abs(cokeFinal - lastCokeApplied.current) > 0.001) {
      setSceneOpacity(cokeScene, cokeFinal)
      lastCokeApplied.current = cokeFinal
    }
    if (Math.abs(pepsiFinal - lastPepsiApplied.current) > 0.001) {
      setSceneOpacity(pepsiScene, pepsiFinal)
      lastPepsiApplied.current = pepsiFinal
    }
    if (shadowRef.current) shadowRef.current.material.opacity = exitVisible
  })

  return (
    <group ref={groupRef} position={[0, 0, -12]}>
      <group ref={spinRef}>
        <primitive object={cokeScene}  scale={cokeTransform.scale}  position={cokeTransform.offset} />
        <primitive object={pepsiScene} scale={pepsiTransform.scale} position={pepsiTransform.offset} />
        <SoftShadow meshRef={shadowRef} />
      </group>
    </group>
  )
}
