import { useEffect, useRef, useState } from 'react';
import Webcam from 'react-webcam';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

interface GraphNode {
  id: string;
  name: string;
  x?: number;
  y?: number;
  z?: number;
  [key: string]: unknown;
}

interface GestureControllerProps {
  enabled?: boolean;
  nodes?: GraphNode[];
  onNodeSelect?: (node: GraphNode) => void;
}

type GestureMode = 'NONE' | 'SWIM' | 'ORBIT' | 'ZOOM' | 'SINGLE' | 'POINT' | 'FIST';

export function GestureController({ enabled = true, nodes = [], onNodeSelect }: GestureControllerProps) {
  const webcamRef = useRef<Webcam>(null);
  const [handLandmarker, setHandLandmarker] = useState<HandLandmarker | null>(null);
  const requestRef = useRef<number | null>(null);
  const [gestureMode, setGestureMode] = useState<GestureMode>('NONE');
  const [handsDetected, setHandsDetected] = useState(0);
  const selectedNodeIndexRef = useRef(0);
  const [displayNodeIndex, setDisplayNodeIndex] = useState(0);

  // Delta tracking for both hands
  const prevLeftRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const prevRightRef = useRef<{ x: number; y: number; z: number } | null>(null);
  const prevSpreadRef = useRef<number | null>(null);
  const prevCenterRef = useRef<{ x: number; y: number } | null>(null);
  const lastFistTimeRef = useRef<number>(0);
  const consecutiveFistFramesRef = useRef<number>(0);

  // Helper: Detect if finger is extended (stricter threshold)
  const isFingerExtended = (hand: any, fingerTip: number, fingerPip: number) => {
    const tip = hand[fingerTip];
    const pip = hand[fingerPip];
    const wrist = hand[0];

    // Finger is extended if tip is farther from wrist than pip
    const tipDist = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
    const pipDist = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
    return tipDist > pipDist * 1.15; // Stricter: 15% difference required
  };

  // Helper: Check if thumb is tucked (for fist)
  const isThumbTucked = (hand: any) => {
    const thumbTip = hand[4];
    const thumbBase = hand[2];
    const indexBase = hand[5];
    const palmBase = hand[0];

    // Thumb should be close to palm/index base when tucked
    const thumbToIndex = Math.hypot(thumbTip.x - indexBase.x, thumbTip.y - indexBase.y);
    const thumbToPalm = Math.hypot(thumbTip.x - palmBase.x, thumbTip.y - palmBase.y);
    const thumbExtent = Math.hypot(thumbTip.x - thumbBase.x, thumbTip.y - thumbBase.y);

    // Thumb is tucked if it's close to palm or index, and not extended far from base
    return (thumbToIndex < 0.15 || thumbToPalm < 0.15) && thumbExtent < 0.12;
  };

  // Helper: Detect fist (all fingers AND thumb closed)
  const isFist = (hand: any) => {
    const indexExtended = isFingerExtended(hand, 8, 6);
    const middleExtended = isFingerExtended(hand, 12, 10);
    const ringExtended = isFingerExtended(hand, 16, 14);
    const pinkyExtended = isFingerExtended(hand, 20, 18);
    const thumbTucked = isThumbTucked(hand);

    // All fingers must be closed AND thumb must be tucked
    return !indexExtended && !middleExtended && !ringExtended && !pinkyExtended && thumbTucked;
  };

  useEffect(() => {
    if (!enabled) return;

    const createHandLandmarker = async () => {
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm"
      );
      const handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
          delegate: "GPU"
        },
        runningMode: "VIDEO",
        numHands: 2 // TRACK BOTH HANDS
      });
      setHandLandmarker(handLandmarker);
    };
    createHandLandmarker();
  }, [enabled]);

  const detect = () => {
    if (
      typeof webcamRef.current !== "undefined" &&
      webcamRef.current !== null &&
      webcamRef.current.video &&
      webcamRef.current.video.readyState === 4 &&
      handLandmarker
    ) {
      const video = webcamRef.current.video;
      // eslint-disable-next-line react-hooks/purity
      const startTimeMs = performance.now();
      const results = handLandmarker.detectForVideo(video, startTimeMs);

      const numHands = results.landmarks?.length || 0;
      setHandsDetected(numHands);

      if (numHands === 2) {
        // TWO HANDS DETECTED - SWIMMING MODE
        const hand1 = results.landmarks[0];
        const hand2 = results.landmarks[1];
        
        // Use wrist positions for each hand
        const wrist1 = hand1[0];
        const wrist2 = hand2[0];
        
        // Determine which is left/right based on X position
        const [leftHand, rightHand] = wrist1.x > wrist2.x 
          ? [{ wrist: wrist1, palm: hand1[9] }, { wrist: wrist2, palm: hand2[9] }]
          : [{ wrist: wrist2, palm: hand2[9] }, { wrist: wrist1, palm: hand1[9] }];
        
        // Calculate hand spread (distance between hands)
        const spread = Math.hypot(
          leftHand.wrist.x - rightHand.wrist.x,
          leftHand.wrist.y - rightHand.wrist.y
        );
        
        // Calculate center point between hands
        const center = {
          x: (leftHand.wrist.x + rightHand.wrist.x) / 2,
          y: (leftHand.wrist.y + rightHand.wrist.y) / 2
        };
        
        // Average depth (Z) of both hands
        const avgZ = (leftHand.wrist.z + rightHand.wrist.z) / 2;
        
        let mode: GestureMode = 'SWIM';
        
        if (prevCenterRef.current && prevSpreadRef.current !== null) {
          const deltaX = center.x - prevCenterRef.current.x;
          const deltaY = center.y - prevCenterRef.current.y;
          const deltaSpread = spread - prevSpreadRef.current;
          
          // SWIMMING: Move both hands together to orbit
          if (Math.abs(deltaX) > 0.003 || Math.abs(deltaY) > 0.003) {
            window.dispatchEvent(new CustomEvent('gestureOrbitDelta', {
              detail: {
                deltaX: -deltaX * 4,
                deltaY: -deltaY * 3
              }
            }));
          }
          
          // SPREAD/PINCH: Change distance between hands to zoom
          if (Math.abs(deltaSpread) > 0.005) {
            const direction = deltaSpread > 0 ? 'out' : 'in';
            window.dispatchEvent(new CustomEvent('gestureZoom', {
              detail: { direction, amount: Math.abs(deltaSpread) * 150 }
            }));
            mode = 'ZOOM';
          }
          
          // PUSH/PULL: Both hands moving forward/back (Z axis)
          // Pull hands toward you = fly forward, push away = fly back
          const leftZ = leftHand.wrist.z;
          const rightZ = rightHand.wrist.z;
          const prevLeftZ = prevLeftRef.current?.z || leftZ;
          const prevRightZ = prevRightRef.current?.z || rightZ;
          const avgDeltaZ = ((leftZ - prevLeftZ) + (rightZ - prevRightZ)) / 2;
          
          if (Math.abs(avgDeltaZ) > 0.01) {
            // Push/pull controls zoom as a "swimming" motion
            const direction = avgDeltaZ > 0 ? 'out' : 'in';
            window.dispatchEvent(new CustomEvent('gestureZoom', {
              detail: { direction, amount: Math.abs(avgDeltaZ) * 200 }
            }));
          }
        }
        
        // Store for next frame
        prevCenterRef.current = center;
        prevSpreadRef.current = spread;
        prevLeftRef.current = { x: leftHand.wrist.x, y: leftHand.wrist.y, z: leftHand.wrist.z };
        prevRightRef.current = { x: rightHand.wrist.x, y: rightHand.wrist.y, z: rightHand.wrist.z };
        setGestureMode(mode);
        
      } else if (numHands === 1) {
        // SINGLE HAND - Simple fist or orbit
        const hand = results.landmarks[0];
        const palmBase = hand[9];

        // Check for FIST gesture - jump to next node
        const fistDetected = isFist(hand);

        if (fistDetected) {
          consecutiveFistFramesRef.current += 1;

          // Require fist to be held for at least 3 consecutive frames (stability check)
          if (consecutiveFistFramesRef.current >= 3) {
            // eslint-disable-next-line react-hooks/purity
            const now = performance.now();
            if (now - lastFistTimeRef.current > 800 && nodes.length > 0) { // Increased cooldown to 800ms
            // Jump to next node using ref (avoids closure issues)
            const nextIndex = (selectedNodeIndexRef.current + 1) % nodes.length;
            selectedNodeIndexRef.current = nextIndex;
            setDisplayNodeIndex(nextIndex);

            const targetNode = nodes[nextIndex];
            console.log('[Gesture] Fist detected, jumping to node:', targetNode?.name, {
              index: nextIndex,
              currentRef: selectedNodeIndexRef.current,
              position: { x: targetNode?.x, y: targetNode?.y, z: targetNode?.z },
              hasPosition: targetNode?.x !== undefined && targetNode?.y !== undefined && targetNode?.z !== undefined
            });

            // Update cooldown BEFORE position check (prevents getting stuck)
            lastFistTimeRef.current = now;

            // Check that ALL coordinates are defined (not just x)
            if (targetNode &&
                targetNode.x !== undefined &&
                targetNode.y !== undefined &&
                targetNode.z !== undefined) {
              window.dispatchEvent(new CustomEvent('focusNode', {
                detail: { x: targetNode.x, y: targetNode.y, z: targetNode.z }
              }));

              // Notify parent component to update selected node
              onNodeSelect?.(targetNode);

              console.log('[Gesture] Dispatched focusNode event');
            } else {
              console.warn('[Gesture] Node missing position data, but cooldown updated:', {
                name: targetNode?.name,
                x: targetNode?.x,
                y: targetNode?.y,
                z: targetNode?.z
              });
            }
            }
          }
          setGestureMode('FIST');
        } else {
          // Reset consecutive frames counter when fist is not detected
          consecutiveFistFramesRef.current = 0;

          // Default - orbit mode
          if (prevCenterRef.current) {
            const deltaX = palmBase.x - prevCenterRef.current.x;
            const deltaY = palmBase.y - prevCenterRef.current.y;

            if (Math.abs(deltaX) > 0.003 || Math.abs(deltaY) > 0.003) {
              window.dispatchEvent(new CustomEvent('gestureOrbitDelta', {
                detail: {
                  deltaX: -deltaX * 3,
                  deltaY: -deltaY * 2
                }
              }));
            }
          }

          prevCenterRef.current = { x: palmBase.x, y: palmBase.y };
          setGestureMode('SINGLE');
        }

      } else {
        // No hands - reset tracking
        setGestureMode('NONE');
        prevCenterRef.current = null;
        prevSpreadRef.current = null;
        prevLeftRef.current = null;
        prevRightRef.current = null;
        consecutiveFistFramesRef.current = 0;
      }
    }
    requestRef.current = requestAnimationFrame(detect);
  };

  useEffect(() => {
    if (handLandmarker && enabled) {
      requestRef.current = requestAnimationFrame(detect);
    }
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [handLandmarker, enabled]);

  if (!enabled) return null;

  const modeColors: Record<GestureMode, string> = {
    'NONE': 'text-gray-500',
    'SWIM': 'text-cyan-400',
    'ORBIT': 'text-blue-400',
    'ZOOM': 'text-yellow-400',
    'SINGLE': 'text-green-400',
    'POINT': 'text-purple-400',
    'FIST': 'text-red-400'
  };

  const selectedNode = nodes[displayNodeIndex];

  return (
    <div className="fixed bottom-4 right-4 w-64 border-2 border-green-500/30 rounded-lg overflow-hidden z-50 bg-black/90">
      <div className="relative">
        <Webcam
          ref={webcamRef}
          className="w-full h-44 object-cover transform -scale-x-100"
          screenshotFormat="image/jpeg"
        />
        {/* Gesture overlay indicator */}
        {handsDetected > 0 && (
          <div className={`absolute inset-0 border-4 ${
            handsDetected === 2 ? 'border-cyan-500/50' : 'border-green-500/50'
          } pointer-events-none`}>
            <div className="absolute top-2 right-2 text-white font-mono text-xs bg-black/50 px-2 py-1 rounded">
              {handsDetected} ✋
            </div>
          </div>
        )}
      </div>
      
      {/* HUD */}
      <div className="p-2 border-t border-green-500/30 font-mono text-xs">
        <div className="flex justify-between items-center mb-1">
          <span className="text-green-400">SWIM_CTRL</span>
          <div className="flex gap-1">
            <div className={`w-2 h-2 rounded-full ${handsDetected >= 1 ? 'bg-green-500' : 'bg-gray-600'}`}></div>
            <div className={`w-2 h-2 rounded-full ${handsDetected >= 2 ? 'bg-cyan-500 animate-pulse' : 'bg-gray-600'}`}></div>
          </div>
        </div>
        <div className={`${modeColors[gestureMode]} font-bold`}>
          MODE: {gestureMode}
        </div>
        {selectedNode && nodes.length > 0 && (
          <div className="text-cyan-400 text-[10px] mt-1 truncate">
            → {selectedNode.name} ({displayNodeIndex + 1}/{nodes.length})
          </div>
        )}
        <div className="text-green-500/50 text-[10px] mt-1 space-y-0.5">
          <div>✊ FIST = JUMP TO NEXT NODE</div>
          <div>✋ OPEN = ORBIT CAMERA</div>
          <div>🏊 2 HANDS = SWIM MODE</div>
        </div>
      </div>
    </div>
  );
}




