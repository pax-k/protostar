import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as force3d from 'd3-force-3d';
import { Node } from './Node';
import { Link } from './Link';

interface GraphProps {
  data: {
    nodes: any[];
    links: any[];
  };
}

export function Graph({ data, onNodeClick }: GraphProps & { onNodeClick?: (node: any) => void }) {
  const [simulation, setSimulation] = useState<any>(null);
  const [tick, setTick] = useState(0);
  
  // Fixed bounding box dimensions for consistent, large graph
  const bounds = {
    minX: -50, maxX: 50,
    minY: -50, maxY: 50,
    minZ: -50, maxZ: 50
  };

  useEffect(() => {
    if (!data.nodes.length) return;

    // Initialize layout with RANDOM 3D positions in larger space
    data.nodes.forEach((node: any) => {
        node.x = (Math.random() - 0.5) * 80;
        node.y = (Math.random() - 0.5) * 80;
        node.z = (Math.random() - 0.5) * 80;
        node.vx = 0;
        node.vy = 0;
        node.vz = 0;
    });

    // Custom containment force to keep nodes within bounds
    const boundingForce = () => {
      const strength = 0.1;
      const padding = 5; // Keep nodes slightly inside the bounds

      return () => {
        data.nodes.forEach((node: any) => {
          // X-axis containment
          if (node.x > bounds.maxX - padding) {
            node.vx -= (node.x - (bounds.maxX - padding)) * strength;
          } else if (node.x < bounds.minX + padding) {
            node.vx -= (node.x - (bounds.minX + padding)) * strength;
          }

          // Y-axis containment
          if (node.y > bounds.maxY - padding) {
            node.vy -= (node.y - (bounds.maxY - padding)) * strength;
          } else if (node.y < bounds.minY + padding) {
            node.vy -= (node.y - (bounds.minY + padding)) * strength;
          }

          // Z-axis containment
          if (node.z > bounds.maxZ - padding) {
            node.vz -= (node.z - (bounds.maxZ - padding)) * strength;
          } else if (node.z < bounds.minZ + padding) {
            node.vz -= (node.z - (bounds.minZ + padding)) * strength;
          }
        });
      };
    };

    const sim = force3d.forceSimulation(data.nodes)
      .numDimensions(3)
      .force("charge", force3d.forceManyBody().strength(-200)) // Stronger repulsion for spread
      .force("link", force3d.forceLink(data.links).id((d: any) => d.id).distance(12)) // Longer links
      .force("center", force3d.forceCenter(0, 0, 0))
      .force("collide", force3d.forceCollide().radius(3))
      .force("bound", boundingForce()) // Keep nodes within cube bounds
      .velocityDecay(0.5)
      .alpha(1)
      .alphaDecay(0.03)
      .stop();

    setSimulation(sim);

    return () => {
      sim.stop();
    };
  }, [data]);

  // Smooth animation loop - tick simulation
  useFrame(() => {
     if (simulation && data.nodes.length) {
         simulation.tick();
     }
  });

  // Calculate cube dimensions from bounding box
  const cubeWidth = bounds.maxX - bounds.minX;
  const cubeHeight = bounds.maxY - bounds.minY;
  const cubeDepth = bounds.maxZ - bounds.minZ;
  const centerX = (bounds.maxX + bounds.minX) / 2;
  const centerY = (bounds.maxY + bounds.minY) / 2;
  const centerZ = (bounds.maxZ + bounds.minZ) / 2;

  const cornerLen = Math.min(cubeWidth, cubeHeight, cubeDepth) * 0.15; // Proportional corners
  const halfW = cubeWidth / 2;
  const halfH = cubeHeight / 2;
  const halfD = cubeDepth / 2;

  // 8 corner positions
  const corners = [
    [-1, -1, -1], [-1, -1, 1], [-1, 1, -1], [-1, 1, 1],
    [1, -1, -1], [1, -1, 1], [1, 1, -1], [1, 1, 1]
  ];

  return (
    <group>
      {/* FIRST: Render the graph nodes and links */}
      {data.links.map((link: any, i) => (
        <Link 
            key={i} 
            link={link}
        />
      ))}
      {data.nodes.map((node: any) => (
        <Node 
            key={node.id} 
            node={node}
            type={node.type}
            onClick={() => onNodeClick?.(node)}
        />
      ))}

      {/* THEN: Render the dynamic bounding cube around the graph */}
      <group position={[centerX, centerY, centerZ]}>

        {/* Corner brackets - Matrix green */}
        {corners.map(([cx, cy, cz], i) => (
          <group key={i} position={[cx * halfW, cy * halfH, cz * halfD]}>
            {/* X-axis bracket line */}
            <mesh position={[-cx * cornerLen / 2, 0, 0]}>
              <boxGeometry args={[cornerLen, 0.2, 0.2]} />
              <meshBasicMaterial color="#00ff41" />
            </mesh>
            {/* Y-axis bracket line */}
            <mesh position={[0, -cy * cornerLen / 2, 0]}>
              <boxGeometry args={[0.2, cornerLen, 0.2]} />
              <meshBasicMaterial color="#00ff41" />
            </mesh>
            {/* Z-axis bracket line */}
            <mesh position={[0, 0, -cz * cornerLen / 2]}>
              <boxGeometry args={[0.2, 0.2, cornerLen]} />
              <meshBasicMaterial color="#00ff41" />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

