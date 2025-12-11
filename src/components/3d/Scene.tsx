"use client";

import { useRef, useEffect } from "react";
import { Canvas, useThree, useFrame } from "@react-three/fiber";
import * as THREE from 'three';
import { OrbitControls } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { Graph } from "./Graph";

function CameraController() {
  const { camera, controls } = useThree() as any;
  const target = useRef(new THREE.Vector3(0, 0, 0));
  const isTransitioning = useRef(false);
  const transitionStart = useRef(new THREE.Vector3());
  const transitionEndPosition = useRef(new THREE.Vector3());
  const transitionEndTarget = useRef(new THREE.Vector3());
  const transitionStartTime = useRef(0);
  
  useFrame(() => {
    if (isTransitioning.current) {
        const now = performance.now();
        const progress = Math.min(1, (now - transitionStartTime.current) / 1000); // 1s duration
        const functionProgress = 1 - Math.pow(1 - progress, 3); // Cubic ease out
        
        // Interpolate position
        camera.position.lerpVectors(transitionStart.current, transitionEndPosition.current, functionProgress);
        
        // Interpolate target
        const currentTarget = new THREE.Vector3().lerpVectors(target.current, transitionEndTarget.current, functionProgress);
        
        if (controls) {
            controls.target.copy(currentTarget);
            controls.update();
        } else {
            camera.lookAt(currentTarget);
        }
        
        if (progress >= 1) {
            isTransitioning.current = false;
            target.current.copy(transitionEndTarget.current);
        }
    }
  });
  
  useEffect(() => {
    const handleGestureOrbitDelta = (e: any) => {
        const { deltaX, deltaY } = e.detail;
        
        // Calculate position relative to target
        const offset = camera.position.clone().sub(target.current);
        const radius = offset.length();
        let theta = Math.atan2(offset.x, offset.z);
        let phi = Math.acos(offset.y / radius);
        
        theta += deltaX;
        phi += deltaY;
        phi = Math.max(0.1, Math.min(Math.PI - 0.1, phi));
        
        offset.x = radius * Math.sin(phi) * Math.sin(theta);
        offset.y = radius * Math.cos(phi);
        offset.z = radius * Math.sin(phi) * Math.cos(theta);
        
        camera.position.copy(target.current).add(offset);
        camera.lookAt(target.current);
        if (controls) controls.target.copy(target.current);
    };

    const handleFocusNode = (e: any) => {
        const { x, y, z } = e.detail;
        if (x === undefined || y === undefined || z === undefined) return;
        
        const newTarget = new THREE.Vector3(x, y, z);
        
        // Calculate new position (zoom in keeping same direction if possible, or some standard offset)
        // Let's keep a consistent distance, e.g., 8 units away
        const currentDir = camera.position.clone().sub(target.current).normalize();
        if (currentDir.length() < 0.1) currentDir.set(0, 0, 1);
        
        const dist = 8;
        const newPos = newTarget.clone().add(currentDir.multiplyScalar(dist));
        
        // Start transition
        isTransitioning.current = true;
        transitionStart.current.copy(camera.position);
        transitionEndPosition.current.copy(newPos);
        transitionEndTarget.current.copy(newTarget); // Interpolate target too?
        // Wait, if we interpolate target, we need to track separate 'current target' state during frame
        // For simplicity, we 'target.current' is the *start* orbit center during transition? 
        // Actually, let's just lerp 'target.current' in useFrame if valid.
        // But here we want 'target' ref to be the FINAL state math-wise.
        // Let's use transitionEndTarget for the visual lerp.
        transitionStartTime.current = performance.now();
    };
    
    // ... Existing zoom handlers ...
    const handleGestureZoom = (e: any) => {
        const { direction, amount } = e.detail;
        const zoomSpeed = amount || 1;
        const currentPos = camera.position.clone().sub(target.current);

        if (direction === 'in') {
            currentPos.multiplyScalar(Math.max(0.95, 1 - zoomSpeed * 0.01));
        } else if (direction === 'out') {
            currentPos.multiplyScalar(Math.min(1.05, 1 + zoomSpeed * 0.01));
        }

        // Clamp distance
        const dist = currentPos.length();
        if (dist < 5) currentPos.setLength(5);
        if (dist > 500) currentPos.setLength(500);

        camera.position.copy(target.current).add(currentPos);
    };

    const handleReset = () => {
        // Reset to initial
        isTransitioning.current = false;
        target.current.set(0, 0, 0);
        camera.position.set(0, 0, 120);
        camera.lookAt(0, 0, 0);
        if (controls) {
            controls.target.set(0, 0, 0);
            controls.update();
        }
    };

    const handleButtonZoom = (e: any) => {
        const { direction } = e.detail;
        const currentPos = camera.position.clone().sub(target.current);
        if (direction === 'in') {
            currentPos.multiplyScalar(0.75);
        } else if (direction === 'out') {
            currentPos.multiplyScalar(1.5);
        }
        const dist = currentPos.length();
        if (dist < 5) currentPos.setLength(5);
        if (dist > 500) currentPos.setLength(500);

        camera.position.copy(target.current).add(currentPos);
    };
    
    window.addEventListener('gestureOrbitDelta', handleGestureOrbitDelta);
    window.addEventListener('gestureZoom', handleGestureZoom);
    window.addEventListener('resetCamera', handleReset);
    window.addEventListener('cameraZoom', handleButtonZoom);
    window.addEventListener('focusNode', handleFocusNode);
    return () => {
        window.removeEventListener('gestureOrbitDelta', handleGestureOrbitDelta);
        window.removeEventListener('gestureZoom', handleGestureZoom);
        window.removeEventListener('resetCamera', handleReset);
        window.removeEventListener('cameraZoom', handleButtonZoom);
        window.removeEventListener('focusNode', handleFocusNode);
    };
  }, [camera, controls]);
  return null;
}

export function Scene({ data, onNodeClick }: { data: any, onNodeClick?: (node: any) => void }) {
  return (
    <div className="w-full h-full">
      <Canvas camera={{ position: [0, 0, 120], fov: 75 }}>
        <CameraController />
        <color attach="background" args={["#000a00"]} />

        <ambientLight intensity={0.3} />
        <pointLight position={[10, 10, 10]} intensity={1} color="#00ff41" />
        <pointLight position={[-10, -10, -10]} intensity={0.5} color="#003300" />

        <Graph data={data} onNodeClick={onNodeClick} />

        <OrbitControls makeDefault maxDistance={500} minDistance={5} />

        <EffectComposer>
            <Bloom luminanceThreshold={0.6} luminanceSmoothing={0.9} height={300} intensity={0.8} />
        </EffectComposer>
      </Canvas>
    </div>
  );
}
