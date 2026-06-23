import { useRef, useMemo, useEffect } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

const COUNT = 70

export default function BubbleParticles() {
  const meshRef = useRef()
  const dummy = useMemo(() => new THREE.Object3D(), [])

  const particles = useMemo(() =>
    Array.from({ length: COUNT }, () => ({
      x: (Math.random() - 0.5) * 22,
      y: Math.random() * 24 - 14,
      z: (Math.random() - 0.5) * 10 - 3,
      speed: 0.006 + Math.random() * 0.022,
      scale: 0.03 + Math.random() * 0.1,
      isRed: Math.random() > 0.45,
      phase: Math.random() * Math.PI * 2,
      drift: (Math.random() - 0.5) * 0.008,
    })),
  [])

  useEffect(() => {
    if (!meshRef.current) return
    const red = new THREE.Color('#F40009')
    const white = new THREE.Color('#555555')
    particles.forEach((p, i) => {
      meshRef.current.setColorAt(i, p.isRed ? red : white)
    })
    meshRef.current.instanceColor.needsUpdate = true
  }, [particles])

  useFrame(({ clock }) => {
    if (!meshRef.current) return
    const t = clock.getElapsedTime()

    particles.forEach((p, i) => {
      p.y += p.speed
      if (p.y > 14) {
        p.y = -14
        p.x = (Math.random() - 0.5) * 22
      }

      const sway = Math.sin(t * 0.4 + p.phase) * 0.018
      dummy.position.set(p.x + sway, p.y, p.z)
      dummy.scale.setScalar(p.scale)
      dummy.updateMatrix()
      meshRef.current.setMatrixAt(i, dummy.matrix)
    })

    meshRef.current.instanceMatrix.needsUpdate = true
  })

  return (
    <instancedMesh ref={meshRef} args={[null, null, COUNT]}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshStandardMaterial
        transparent
        opacity={0.55}
        roughness={0.05}
        metalness={0.3}
      />
    </instancedMesh>
  )
}
