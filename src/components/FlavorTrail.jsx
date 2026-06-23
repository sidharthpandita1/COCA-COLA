import { useEffect, useRef } from 'react'
import gsap from 'gsap'

// Different Coca-Cola flavours, hot-linked from Wikimedia Commons (scaled thumbnails)
const FLAVORS = [
  'Coca-Cola_Vanilla.jpg',
  'Cherry_Coca-Cola_Zero_Sugar_Cans.jpg',
  'Coca_cola_various_flavors.jpg',
  'Diet-Coke-Can.png',
  'Coca_cola_raspberry_bottle.jpg',
  'Coca_Cola_Vanilla_Zero.jpg',
].map((f) => `https://commons.wikimedia.org/wiki/Special:FilePath/${f}?width=400`)

const MOVE_THRESHOLD = 110  // px the cursor must travel before spawning the next image
const DELAY_BETWEEN  = 80   // min ms between spawns

// Cursor image-trail: drops flavour cans behind the cursor inside `targetRef`.
export default function FlavorTrail({ targetRef }) {
  const trailerRef = useRef()
  const idx        = useRef(0)
  const lastPos    = useRef({ x: 0, y: 0 })
  const lastTime   = useRef(0)

  useEffect(() => {
    // Warm the browser cache so the first images appear instantly
    FLAVORS.forEach((src) => { const i = new Image(); i.src = src })

    const target  = targetRef?.current
    const trailer = trailerRef.current
    if (!target || !trailer) return

    const onMove = (e) => {
      const dx = e.clientX - lastPos.current.x
      const dy = e.clientY - lastPos.current.y
      if (Math.hypot(dx, dy) < MOVE_THRESHOLD) return

      const now = Date.now()
      if (now - lastTime.current < DELAY_BETWEEN) return

      const img = document.createElement('img')
      img.src = FLAVORS[idx.current]
      img.className = 'flavor-trail-img'
      img.alt = ''
      idx.current = (idx.current + 1) % FLAVORS.length

      img.style.left = `${e.clientX - 90}px`
      img.style.top  = `${e.clientY - 120}px`
      trailer.appendChild(img)

      gsap.fromTo(img,
        { opacity: 0, scale: 0, rotation: gsap.utils.random(-18, 18) },
        { opacity: 1, scale: 1, duration: 0.6, ease: 'back.out(2)' }
      )
      gsap.to(img, {
        opacity: 0, scale: 0, duration: 0.6, delay: 0.6, ease: 'power2.in',
        onComplete: () => img.remove(),
      })

      lastPos.current = { x: e.clientX, y: e.clientY }
      lastTime.current = now
    }

    target.addEventListener('mousemove', onMove)
    return () => target.removeEventListener('mousemove', onMove)
  }, [targetRef])

  return <div ref={trailerRef} className="image-trailer" />
}
