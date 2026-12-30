import { createRoot } from 'react-dom/client'
import { ModelViewer } from '../../starter/src/model-viewer'

function createModel(T) {
  return new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 'red' }))
}

const main = document.querySelector('main')
if (location.pathname === '/procedural' || location.pathname === '/blank') {
  const THREE = await import('three')
  const renderer = new THREE.WebGLRenderer()
  renderer.setSize(300, 300)
  main.append(renderer.domElement)
  const scene = new THREE.Scene()
  if (location.pathname === '/procedural') scene.add(createModel(THREE))
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 10)
  camera.position.z = 3
  renderer.render(scene, camera)
} else {
  const model = location.pathname === '/box' ? { create: createModel } : {
    src: `/src/models/${location.pathname === '/broken' ? 'broken' : 'triangle'}.glb`,
  }
  createRoot(main).render(<ModelViewer {...model} label="Test model" fallback={<span>Fallback</span>} />)
}
