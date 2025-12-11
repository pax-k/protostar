import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Text } from '@react-three/drei';
import * as THREE from 'three';

interface LinkProps {
  link: any; // D3 link object
}

export function Link({ link }: LinkProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const textRef = useRef<any>(null);

  useFrame(() => {
    if (meshRef.current && link.source && link.target) {
        const start = new THREE.Vector3(link.source.x || 0, link.source.y || 0, link.source.z || 0);
        const end = new THREE.Vector3(link.target.x || 0, link.target.y || 0, link.target.z || 0);

        // Calculate midpoint and direction
        const midpoint = new THREE.Vector3().lerpVectors(start, end, 0.5);
        const direction = new THREE.Vector3().subVectors(end, start);
        const length = direction.length();

        // Position cylinder at midpoint
        meshRef.current.position.copy(midpoint);

        // Orient cylinder to point from start to end
        meshRef.current.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          direction.clone().normalize()
        );

        // Scale cylinder to match link length
        meshRef.current.scale.set(1, length, 1);

        // Update text position to midpoint
        if (textRef.current) {
            textRef.current.position.copy(midpoint);
        }
    }
  });

  const sentiment = link.sentiment;
  const color =
    sentiment === 'positive' ? '#42f56f' :
    sentiment === 'negative' ? '#f54242' :
    '#4444ff'; // Blue for neutral/data

  const opacity = sentiment === 'neutral' ? 0.3 : 0.8;

  return (
    <group>
      <mesh ref={meshRef}>
        <cylinderGeometry args={[0.1, 0.1, 1, 8]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={opacity}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <Text
        ref={textRef}
        fontSize={0.5}
        color={color}
        anchorX="center"
        anchorY="middle"
        outlineWidth={0.04}
        outlineColor="black"
      >
        {link.label}
      </Text>
    </group>
  );
}
