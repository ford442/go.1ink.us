import { useEffect, useRef } from 'react';
import type { ElementRef, RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { ConstellationNode } from '../../lib/constellationLayout';
import type { EnhancedProject } from '../../types';

const FLY_DURATION_MS = 650;
const FLY_DISTANCE = 10;

interface CameraRigProps {
  flyTarget: ConstellationNode | null;
  onFlyComplete: (project: EnhancedProject) => void;
  controlsRef: RefObject<ElementRef<typeof OrbitControls> | null>;
}

export default function CameraRig({ flyTarget, onFlyComplete, controlsRef }: CameraRigProps) {
  const { camera } = useThree();
  const flyStart = useRef<number | null>(null);
  const startPos = useRef(new THREE.Vector3());

  useEffect(() => {
    if (!flyTarget) {
      flyStart.current = null;
      if (controlsRef.current) controlsRef.current.enabled = true;
      return;
    }

    flyStart.current = performance.now();
    startPos.current.copy(camera.position);
    if (controlsRef.current) controlsRef.current.enabled = false;
  }, [flyTarget, camera, controlsRef]);

  useFrame(() => {
    if (!flyTarget || flyStart.current == null) return;

    const t = Math.min(1, (performance.now() - flyStart.current) / FLY_DURATION_MS);
    const eased = 1 - Math.pow(1 - t, 3);

    const targetPos = new THREE.Vector3(...flyTarget.position);
    const camDest = targetPos.clone().add(new THREE.Vector3(0, 1.5, FLY_DISTANCE));

    camera.position.lerpVectors(startPos.current, camDest, eased);
    camera.lookAt(targetPos);

    if (t >= 1) {
      flyStart.current = null;
      onFlyComplete(flyTarget.project);
    }
  });

  return null;
}

