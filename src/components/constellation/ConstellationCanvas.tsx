import { Suspense, useCallback, useEffect, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useEffectsContext } from '../../app/context/EffectsContext';
import ConstellationScene from './ConstellationScene';
import type { ConstellationSceneProps } from './ConstellationScene';

export default function ConstellationCanvas({ projects, theme, onSelectProject, onFailure }: ConstellationSceneProps & { onFailure: () => void }) {
  const { flags } = useEffectsContext();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const failureRef = useRef(onFailure);
  const handleContextLost = useCallback(() => failureRef.current(), []);

  useEffect(() => { failureRef.current = onFailure; }, [onFailure]);
  useEffect(() => () => {
    canvasRef.current?.removeEventListener('webglcontextlost', handleContextLost);
  }, [handleContextLost]);

  return (
    <Canvas
      camera={{ position: [0, 8, 42], fov: 55, near: 0.1, far: 200 }}
      dpr={[1, flags.constellation3d ? 1.75 : 1.25]}
      gl={async (props) => {
        try {
          return new THREE.WebGLRenderer({ ...props, canvas: props.canvas as HTMLCanvasElement, alpha: false });
        } catch {
          onFailure();
          return new Promise<THREE.WebGLRenderer>(() => {});
        }
      }}
      onCreated={({ gl }) => {
        canvasRef.current = gl.domElement;
        gl.domElement.addEventListener('webglcontextlost', handleContextLost, { once: true });
      }}
      className="w-full h-full"
    >
      <Suspense fallback={null}>
        <ConstellationScene
          projects={projects}
          theme={theme}
          onSelectProject={onSelectProject}
        />
      </Suspense>
    </Canvas>
  );
}

