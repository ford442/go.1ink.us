import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type * as THREE from 'three';
import type { ConstellationNode } from '../../lib/constellationLayout';

interface StarNodeProps {
  node: ConstellationNode;
  isHovered: boolean;
  isSelected: boolean;
  onHover: (id: number | null) => void;
  onSelect: (node: ConstellationNode) => void;
}

export default function StarNode({ node, isHovered, isSelected, onHover, onSelect }: StarNodeProps) {
  const meshRef = useRef<THREE.Mesh | null>(null);
  const scale = isSelected ? 1.6 : isHovered ? 1.35 : 1;

  useFrame(({ clock }) => {
    if (!meshRef.current) return;
    const pulse = 1 + Math.sin(clock.elapsedTime * 2.5 + node.id) * 0.06;
    meshRef.current.scale.setScalar(scale * pulse);
  });

  return (
    <group position={node.position}>
      <mesh
        ref={meshRef}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHover(node.id);
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          onHover(null);
          document.body.style.cursor = '';
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(node);
        }}
      >
        <sphereGeometry args={[0.22, 14, 14]} />
        <meshStandardMaterial
          color={node.color}
          emissive={node.color}
          emissiveIntensity={isSelected ? 1.4 : isHovered ? 1.1 : 0.65}
          toneMapped={false}
        />
      </mesh>
      {(isHovered || isSelected) && (
        <Html distanceFactor={14} center className="pointer-events-none select-none">
          <div className="px-2 py-1 rounded-md bg-black/80 border border-accent-500/40 font-mono text-[10px] text-accent-200 whitespace-nowrap shadow-[0_0_12px_rgba(var(--rgb-accent-400),0.35)]">
            {node.project.icon} {node.project.title}
          </div>
        </Html>
      )}
    </group>
  );
}

