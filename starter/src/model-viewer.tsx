import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Mesh, Object3D, SkinnedMesh, Texture, WebGLRenderer } from 'three'

type Factory = (three: typeof import('three')) => Object3D
type ModelProps = {
  label: string
  fallback: ReactNode
} & ({ create: Factory; src?: never } | { src: string; create?: never })

async function loadModel(src: string, signal: AbortSignal, three: typeof import('three')) {
  const url = new URL(src, document.baseURI)
  if (url.origin !== location.origin || !/^\/(?:src\/models|assets)\/[\w-]+\.glb$/.test(url.pathname))
    throw Error('Expected a local model asset')
  const [{ GLTFLoader }, response] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    fetch(url, { signal, mode: 'same-origin', redirect: 'error' }),
  ])
  if (!response.ok) throw Error('Model unavailable')
  const manager = new three.LoadingManager()
  manager.setURLModifier((uri) => {
    if (/^(blob|data):/.test(uri)) return uri
    throw Error('Model must embed its resources')
  })
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength > 8 * 1024 * 1024 || new DataView(bytes).getUint32(0) !== 0x676c5446)
    throw Error('Expected a GLB of at most 8 MiB')
  return new GLTFLoader(manager).parseAsync(bytes, '')
}

function disposeModel(scenes: Object3D[]) {
  const resources = new Set<{ dispose(): void }>()
  for (const scene of scenes) {
    scene.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.geometry) return
      resources.add(mesh.geometry)
      if ((mesh as SkinnedMesh).isSkinnedMesh) resources.add((mesh as SkinnedMesh).skeleton)
      for (const material of [mesh.material].flat()) {
        resources.add(material)
        for (const value of Object.values(material)) {
          if ((value as Texture | null)?.isTexture) resources.add(value as Texture)
        }
      }
    })
  }
  for (const resource of resources) {
    const image = (resource as Texture).image
    if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) image.close()
    resource.dispose()
  }
}

/** A static product view. Keep the SSR alternative visible until the first frame. */
export function ModelViewer(props: ModelProps) {
  return <ModelViewport key={props.src} {...props} />
}

function ModelViewport({ src, create, label, fallback }: ModelProps) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'fallback'>('loading')

  useEffect(() => {
    const container = host.current!
    const canvas = document.createElement('canvas')
    const controller = new AbortController()
    const { signal } = controller
    let renderer: WebGLRenderer | undefined
    let scenes: Object3D[] = []
    let observer: ResizeObserver | undefined

    function dispose() {
      if (signal.aborted) return
      controller.abort()
      observer?.disconnect()
      canvas.remove()
      disposeModel(scenes)
      renderer?.dispose()
      renderer?.forceContextLoss()
    }

    function fail() {
      if (signal.aborted) return
      setState('fallback')
      dispose()
    }

    async function load() {
      setState('loading')
      const THREE = await import('three')
      if (signal.aborted) return
      const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
      if (!context) return fail()
      canvas.addEventListener('webglcontextlost', fail, { signal })
      const view = new THREE.WebGLRenderer({ canvas, context, alpha: true })
      renderer = view
      let object: Object3D
      if (create) {
        object = create(THREE)
        scenes = [object]
      } else {
        const model = await loadModel(src, signal, THREE)
        // Parsing may complete after navigation or a source change.
        if (signal.aborted) return disposeModel(model.scenes)
        object = model.scene
        scenes = model.scenes
      }
      const scene = new THREE.Scene()
      const bounds = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere())
      if (!Number.isFinite(bounds.radius) || bounds.radius <= 0) return fail()
      object.position.sub(bounds.center)
      const key = new THREE.DirectionalLight(0xffffff, 2)
      key.position.set(2, 3, 4)
      scene.add(object, new THREE.HemisphereLight(0xffffff, 0x999999, 2), key)
      const camera = new THREE.PerspectiveCamera(40)
      canvas.style.cssText = 'display:block;width:100%;height:100%'
      observer = new ResizeObserver(([entry]) => {
        if (signal.aborted) return
        const { width, height } = entry.contentRect
        if (!width || !height) return
        try {
          camera.aspect = width / height
          const halfAngle = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect))
          const distance = 1.1 * bounds.radius / Math.sin(halfAngle)
          camera.position.z = distance
          camera.near = distance - 2 * bounds.radius
          camera.far = distance + 2 * bounds.radius
          camera.updateProjectionMatrix()
          view.setPixelRatio(Math.min(devicePixelRatio, 2))
          view.setSize(width, height, false)
          view.render(scene, camera)
          if (!canvas.parentNode) container.append(canvas)
          setState('ready')
        } catch {
          fail()
        }
      })
      observer.observe(container)
    }

    load().catch(fail)
    return dispose
  }, [src, create])

  return (
    <div data-model-state={state} role="img" aria-label={label} style={{ width: '100%', height: '100%', position: 'relative' }}>
      {state !== 'ready' && fallback}
      <div ref={host} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
    </div>
  )
}
