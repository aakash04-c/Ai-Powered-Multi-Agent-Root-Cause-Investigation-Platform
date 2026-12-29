import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import {
  Float,
  MeshDistortMaterial,
  Environment,
  Sparkles,
} from "@react-three/drei";

function CoreModel() {
  return (
    <Float
      speed={1.8}
      rotationIntensity={0.7}
      floatIntensity={0.8}
    >
      <mesh>
        <icosahedronGeometry args={[1.1, 5]} />
        <MeshDistortMaterial
          color="#287f83"
          roughness={0.16}
          metalness={0.65}
          distort={0.3}
          speed={2}
        />
      </mesh>

      <mesh scale={1.35}>
        <icosahedronGeometry args={[1.1, 2]} />
        <meshBasicMaterial
          color="#8bd8ca"
          wireframe
          transparent
          opacity={0.25}
        />
      </mesh>

      <mesh scale={0.55}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshBasicMaterial
          color="#b7f0df"
          transparent
          opacity={0.35}
        />
      </mesh>
    </Float>
  );
}

export default function AICore3D() {
  return (
    <div className="ai-core-3d-container">
      <Canvas camera={{ position: [0, 0, 4], fov: 45 }}>
        <ambientLight intensity={1.5} />
        <directionalLight position={[3, 3, 4]} intensity={2} />
        <pointLight
          position={[-3, -2, 2]}
          color="#75c6c3"
          intensity={3}
        />

        <Suspense fallback={null}>
          <Environment preset="studio" />
          <Sparkles
            count={35}
            scale={3.5}
            size={2}
            speed={0.4}
            color="#75c6c3"
          />
          <CoreModel />
        </Suspense>
      </Canvas>
    </div>
  );
}