import { useEffect, useRef, useState, Suspense, lazy } from 'react'
import { Canvas } from '@react-three/fiber'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import CanModel from './components/CanModel'
import BubbleParticles from './components/BubbleParticles'
import FlavorTrail from './components/FlavorTrail'
import './App.css'

// Heavy, below-the-fold credits section (three-projected-material, simplex-noise,
// poisson + a second Canvas) — code-split so it doesn't bloat the initial load.
const ParticleImage = lazy(() => import('./components/ParticleImage'))

gsap.registerPlugin(ScrollTrigger)

// Splits a heading into per-line, per-word masked spans for the reveal animation.
// Each word sits inside an overflow-hidden mask so it can rise into view cleanly.
function RevealHeading({ className, lines, align = 'flex-end' }) {
  return (
    <h2 className={className}>
      {lines.map((line, li) => (
        <span className="reveal-line" style={{ justifyContent: align }} key={li}>
          {line.split(' ').map((word, wi) => (
            <span className="reveal-word-mask" key={wi}>
              <span className="reveal-word">{word}</span>
            </span>
          ))}
        </span>
      ))}
    </h2>
  )
}

export default function App() {
  const scrollDriverRef  = useRef()
  const scrollHintRef    = useRef()
  const rightContentRef  = useRef()
  const phase3ContentRef = useRef()
  const bottomRef        = useRef()
  const bottomSectionRef = useRef()
  const heroCanvasRef    = useRef()

  const creditsAnchorRef = useRef()

  const [activeBrand, setActiveBrand] = useState('coke')
  const [heroInView, setHeroInView]   = useState(true)
  const [showCredits, setShowCredits] = useState(false)

  // Only mount the credits section (a 2nd WebGL context + heavy chunk) once the
  // user scrolls near it, so the initial hero stays lean.
  useEffect(() => {
    const el = creditsAnchorRef.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setShowCredits(true); io.disconnect() } },
      { rootMargin: '600px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Pause the hero canvas (CanModel + bubbles + Bloom) when it scrolls off-screen
  useEffect(() => {
    const el = heroCanvasRef.current
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => setHeroInView(entry.isIntersecting),
      { threshold: 0 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Listen for swap events fired by CanModel
  useEffect(() => {
    const onSwap = (e) => setActiveBrand(e.detail.active)
    window.addEventListener('canSwap', onSwap)
    return () => window.removeEventListener('canSwap', onSwap)
  }, [])

  useEffect(() => {
    const vh = window.innerHeight

    const ctx = gsap.context(() => {

      // ── Initial reveal — scroll hint only ──
      gsap.fromTo(scrollHintRef.current,
        { opacity: 0 },
        { opacity: 1, duration: 0.8, delay: 1.2, ease: 'power2.out' }
      )

      // ── Right text — masked per-word reveal (phase 2) ──
      const rightTl = gsap.timeline({
        scrollTrigger: {
          trigger: scrollDriverRef.current,
          start: `top+=${vh * 1.05} top`,
          toggleActions: 'play none none reverse',
        },
      })
      rightTl
        .to(rightContentRef.current, { opacity: 1, duration: 0.25 })
        .from('.right-label', {
          opacity: 0, yPercent: 80, letterSpacing: '0.1em',
          duration: 0.6, ease: 'power2.out',
        }, '<')
        .from('.right-title .reveal-word', {
          yPercent: 120, rotation: 5, opacity: 0,
          transformOrigin: '0% 100%',
          duration: 1.0, ease: 'power4.out',
          stagger: 0.085,
        }, '<0.05')
        .from('.right-body', {
          opacity: 0, y: 26, filter: 'blur(6px)',
          duration: 0.7, ease: 'power2.out',
        }, '<0.45')
        .from('.right-divider', {
          scaleX: 0, transformOrigin: 'right center',
          duration: 0.6, ease: 'power3.out',
        }, '<0.15')

      // ── Right text — masked per-word exit (before phase 3) ──
      const rightExitTl = gsap.timeline({
        scrollTrigger: {
          trigger: scrollDriverRef.current,
          start: `top+=${vh * 2.0} top`,
          toggleActions: 'play none none reverse',
        },
      })
      rightExitTl
        .to('.right-divider', {
          scaleX: 0, transformOrigin: 'right center',
          duration: 0.4, ease: 'power3.in',
        })
        .to('.right-body', {
          opacity: 0, y: -22, filter: 'blur(6px)',
          duration: 0.5, ease: 'power2.in',
        }, '<')
        .to('.right-title .reveal-word', {
          yPercent: -120, rotation: -5, opacity: 0,
          transformOrigin: '0% 0%',
          duration: 0.8, ease: 'power3.in',
          stagger: 0.06,
        }, '<0.1')
        .to('.right-label', {
          opacity: 0, yPercent: -80,
          duration: 0.5, ease: 'power2.in',
        }, '<0.2')

      // ── Phase 3: centre text — masked reveal as the can flies out ──
      const phase3Tl = gsap.timeline({
        scrollTrigger: {
          trigger: scrollDriverRef.current,
          start: `top+=${vh * 2.7} top`,
          toggleActions: 'play none none reverse',
        },
      })
      phase3Tl
        .to(phase3ContentRef.current, { opacity: 1, duration: 0.25 })
        .from('.phase3-label', {
          opacity: 0, yPercent: 80, letterSpacing: '0.2em',
          duration: 0.6, ease: 'power2.out',
        }, '<')
        .from('.phase3-title .reveal-word', {
          yPercent: 120, rotation: 5, opacity: 0,
          transformOrigin: '0% 100%',
          duration: 1.0, ease: 'power4.out',
          stagger: 0.085,
        }, '<0.05')
        .from('.phase3-body', {
          opacity: 0, y: 26, filter: 'blur(6px)',
          duration: 0.7, ease: 'power2.out',
        }, '<0.45')
        .from('.phase3-divider', {
          scaleX: 0, transformOrigin: 'center',
          duration: 0.6, ease: 'power3.out',
        }, '<0.15')

      // ── Bottom section ──
      gsap.fromTo(bottomRef.current,
        { opacity: 0, y: 40 },
        {
          opacity: 1, y: 0, duration: 1, ease: 'power2.out',
          scrollTrigger: {
            trigger: bottomRef.current,
            start: 'top 85%',
            toggleActions: 'play none none reverse',
          },
        }
      )
    }, scrollDriverRef)

    return () => ctx.revert()
  }, [])

  return (
    <div className="app">

      {/* 500 vh scroll container — canvas is sticky inside */}
      <div ref={scrollDriverRef} className="scroll-driver">
        <div
          className="sticky-scene"
          style={{
            background: activeBrand === 'pepsi' ? '#A9BBD0' : '#C9C1B8',
            transition: 'background 0.9s ease',
          }}
        >

          {/* Background logos — cross-fade on can swap */}
          <div className="bg-svg-wrapper">
            <img
              src="/coca.svg"
              className="bg-svg"
              alt=""
              style={{ opacity: activeBrand === 'coke' ? 0.7 : 0, transition: 'opacity 0.9s ease' }}
            />
            <img
              src="/Pepsi_logo_2014.svg"
              className="bg-svg bg-svg-pepsi"
              alt=""
              style={{ opacity: activeBrand === 'pepsi' ? 0.7 : 0, transition: 'opacity 0.9s ease' }}
            />
          </div>

          {/* Three.js canvas — transparent bg, 3D objects render on top of SVG */}
          <div className="canvas-wrapper" ref={heroCanvasRef}>
            <Canvas
              camera={{ position: [0, 0, 8], fov: 50, near: 0.1, far: 100 }}
              gl={{ antialias: true, alpha: true }}
              dpr={[1, 2]}
              frameloop={heroInView ? 'always' : 'never'}
            >

              <ambientLight intensity={0.5} />
              <directionalLight position={[5, 6, 5]}   intensity={2.0} color="#ffffff" />
              <directionalLight position={[-5, 2, -4]}  intensity={0.8} color="#ffe0e0" />
              {/* Front fill — lights the face turned toward the camera so the can isn't dull */}
              <directionalLight position={[0, 2, 10]}  intensity={1.8} color="#ffffff" />
              <pointLight position={[0, 1, 7]}   intensity={1.4} color="#fff4f0" />
              <pointLight position={[0, -4, -5]} intensity={1.2} color="#ffffff" />
              <pointLight position={[3, 3, 3]}   intensity={0.5} color="#F40009" />

              <Suspense fallback={null}>
                <BubbleParticles />
                <CanModel />
                <EffectComposer>
                  <Bloom intensity={0.6} luminanceThreshold={0.4} luminanceSmoothing={0.9} mipmapBlur />
                </EffectComposer>
              </Suspense>
            </Canvas>
          </div>

          {/* Vignette + top accent */}
          <div className="vignette" />
          <div className="top-accent" />

          {/* ── Phase 2: Right text ── */}
          <div ref={rightContentRef} className="right-content">
            <span className="right-label">Since 1886</span>
            <RevealHeading className="right-title" lines={['More Than', 'A Drink.']} />
            <p className="right-body">
              A symbol of joy, togetherness,<br />
              and refreshment — shared by<br />
              billions across the globe.
            </p>
            <div className="right-divider" />
          </div>

          {/* ── Phase 3: Centre text (can flies out behind it) ── */}
          <div ref={phase3ContentRef} className="phase3-content">
            <span className="phase3-label">Real Magic</span>
            <RevealHeading className="phase3-title" lines={['Taste The', 'World.']} align="center" />
            <p className="phase3-body">
              Pure refreshment. Unmatched taste.<br />
              Made for every moment, everywhere.
            </p>
            <div className="phase3-divider" />
          </div>

          {/* Scroll hint */}
          <div ref={scrollHintRef} className="scroll-hint">
            <div className="scroll-line" />
            <span>Scroll</span>
          </div>

        </div>
      </div>

      {/* Bottom section — flavour trail follows the cursor */}
      <section className="bottom-section" ref={bottomSectionRef}>
        <div ref={bottomRef} className="bottom-content">
          <p className="est-label">Explore</p>
          <h2 className="flavors-title">Comes In<br />Different Flavors</h2>
          <p className="est-tagline">Move your cursor to taste the range.</p>
          <div className="red-divider" />
        </div>
        <FlavorTrail targetRef={bottomSectionRef} />
      </section>

      {/* Credits — mounted lazily once the user scrolls near this anchor */}
      <div ref={creditsAnchorRef} />
      {showCredits && (
        <Suspense fallback={null}>
          <ParticleImage url="/Pic.jpg" />
        </Suspense>
      )}

    </div>
  )
}
