import { useRef, useState, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text, Billboard } from '@react-three/drei';
import * as THREE from 'three';

interface NodeProps {
  position: [number, number, number];
  name: string;
  color?: string;
  isHovered?: boolean;
  onHover?: (hover: boolean) => void;
}

// Map types to colors
const TYPE_COLORS: Record<string, string> = {
  person: "#4287f5", // Blue
  company: "#f542e6", // Magenta
  location: "#42f56f", // Green
  product: "#f5a742", // Orange
  concept: "#a642f5", // Purple
  default: "#cccccc"
};

export function Node({ node, type = "default", onHover, onClick }: any) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  // Update Group position (movement) and Mesh rotation (effect)
  useFrame((state) => {
    // 1. Move the entire GROUP (Hologram + Text + Glow)
    if (groupRef.current) {
      const x = node.x || 0;
      const y = node.y || 0;
      const z = node.z || 0;
      groupRef.current.position.set(x, y, z);
    }

    // 2. Rotate the Hologram Mesh independently
    if (meshRef.current) {
      meshRef.current.rotation.y += 0.01;
      meshRef.current.rotation.x += 0.005;
    }
  });

  const color = TYPE_COLORS[type] || TYPE_COLORS.default;

  return (
    <group ref={groupRef}>
      {/* Core Hologram */}
      <mesh
        ref={meshRef}
        onClick={(e) => { e.stopPropagation(); onClick?.(); }}
        onPointerOver={() => { setHovered(true); onHover?.(true); }}
        onPointerOut={() => { setHovered(false); onHover?.(false); }}
      >
        {/* Geometry based on Type - WIREFRAME - Scaled up 2x */}
        {type === 'person' && <sphereGeometry args={[1.2, 16, 16]} />}
        {type === 'company' && <boxGeometry args={[2, 2, 2]} />}
        {(type === 'location' || type === 'event') && <coneGeometry args={[1.2, 3, 4]} />}
        {type === 'product' && <dodecahedronGeometry args={[1.2, 0]} />}
        {(type === 'concept' || type === 'default') && <torusGeometry args={[0.8, 0.4, 8, 16]} />}

        <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={hovered ? 2 : 0.5} // Pulse on hover
            wireframe={true} // MATRIX STYLE
            transparent
            opacity={0.8}
        />
      </mesh>

      {/* Inner Glow Core (Solid but transparent) */}
      <mesh position={[0, 0, 0]} scale={1}>
         <sphereGeometry args={[0.6, 8, 8]} />
         <meshBasicMaterial color={color} transparent opacity={0.2} />
      </mesh>

      <Billboard>
        <Text
          position={[0, 2.4, 0]}
          fontSize={0.8}
          color="white"
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.08}
          outlineColor="#000000"
        >
          {node.name}
        </Text>
        <Text
          position={[0, 1.8, 0]}
          fontSize={0.4}
          color={color}
          anchorX="center"
          anchorY="middle"
          fillOpacity={0.8}
        >
          {type.toUpperCase()}
        </Text>
      </Billboard>
    </group>
  );
}
