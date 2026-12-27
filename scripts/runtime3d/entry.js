/* What an exported page's 3D may use (built by scripts/build-runtime3d.mts into public/runtime/scene3d.js). Only these are kept. */
export {
  AmbientLight, Box3, BufferGeometry, Color, DirectionalLight, DoubleSide, Euler, Group, HemisphereLight, MathUtils, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NoToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion, Raycaster, SRGBColorSpace, Scene, ShadowMaterial,
  TextureLoader, Vector2, Vector3, WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** Reads a .glb (geometry packed with meshopt or not) from a URL. */
export function loadModel(url) {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
}
