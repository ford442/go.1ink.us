import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { nodeMap } from '../../lib/constellationLayout';
import type { ConstellationNode, ConstellationLink } from '../../lib/constellationLayout';

interface ConstellationLinksProps {
  nodes: ConstellationNode[];
  links: ConstellationLink[];
  accent: string;
}

export default function ConstellationLinks({ nodes, links, accent }: ConstellationLinksProps) {
  const positions = useMemo(() => {
    const map = nodeMap(nodes);
    return links.map((link) => {
      const a = map.get(link.source);
      const b = map.get(link.target);
      if (!a || !b) return null;
      return {
        key: `${link.source}-${link.target}`,
        points: [a.position, b.position] as [[number, number, number], [number, number, number]],
        opacity: Math.min(0.45, link.strength * 0.35),
      };
    }).filter((line): line is NonNullable<typeof line> => line !== null);
  }, [nodes, links]);

  return (
    <>
      {positions.map((line) => (
        <Line
          key={line.key}
          points={line.points}
          color={accent}
          lineWidth={1}
          transparent
          opacity={line.opacity}
        />
      ))}
    </>
  );
}

