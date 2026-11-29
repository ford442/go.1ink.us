import { useCallback, useMemo, useRef, useState } from 'react';
import type { ElementRef } from 'react';
import { OrbitControls, Stars } from '@react-three/drei';
import { buildConstellationLayout, buildConstellationLinks } from '../../lib/constellationLayout';
import type { ConstellationNode } from '../../lib/constellationLayout';
import soundSystem from '../../lib/SoundSystem';
import type { EnhancedProject, ThemeId } from '../../types';
import CameraRig from './CameraRig';
import ConstellationLinks from './ConstellationLinks';
import StarNode from './StarNode';
import { themeAccent } from './theme';

export interface ConstellationSceneProps {
  projects: EnhancedProject[];
  theme: ThemeId;
  onSelectProject: (project: EnhancedProject) => void;
}

export default function ConstellationScene({ projects, theme, onSelectProject }: ConstellationSceneProps) {
  const nodes = useMemo(() => buildConstellationLayout(projects), [projects]);
  const links = useMemo(() => buildConstellationLinks(nodes), [nodes]);
  const accent = themeAccent(theme);
  const controlsRef = useRef<ElementRef<typeof OrbitControls> | null>(null);
  const [hoverId, setHoverId] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [flyTarget, setFlyTarget] = useState<ConstellationNode | null>(null);

  const handleSelect = useCallback((node: ConstellationNode) => {
    soundSystem.playClick();
    setSelectedId(node.id);
    setFlyTarget(node);
  }, []);

  const handleFlyComplete = useCallback((project: EnhancedProject) => {
    setFlyTarget(null);
    setSelectedId(null);
    onSelectProject(project);
  }, [onSelectProject]);

  return (
    <>
      <color attach="background" args={['#020617']} />
      <fog attach="fog" args={['#020617', 35, 120]} />
      <ambientLight intensity={0.35} />
      <pointLight position={[10, 20, 10]} intensity={1.2} color={accent} />
      <pointLight position={[-15, -10, -8]} intensity={0.5} color="#6366f1" />
      <Stars radius={80} depth={40} count={1200} factor={3} saturation={0} fade speed={0.6} />

      <ConstellationLinks nodes={nodes} links={links} accent={accent} />

      {nodes.map((node) => (
        <StarNode
          key={node.id}
          node={node}
          isHovered={hoverId === node.id}
          isSelected={selectedId === node.id}
          onHover={setHoverId}
          onSelect={handleSelect}
        />
      ))}

      <OrbitControls
        ref={controlsRef}
        enablePan
        enableZoom
        minDistance={8}
        maxDistance={70}
        maxPolarAngle={Math.PI * 0.85}
      />

      <CameraRig
        flyTarget={flyTarget}
        onFlyComplete={handleFlyComplete}
        controlsRef={controlsRef}
      />
    </>
  );
}

