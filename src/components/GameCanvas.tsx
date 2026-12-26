import React, { useEffect, useRef } from 'react';
import { TILE_SIZE } from '../game/constants';
import {
  applyToolAtTile,
  commandDraftedAttack,
  commandDraftedMove,
} from '../game/engine';
import { Camera, DragRect, getMinimapRect, renderGame } from '../game/renderer';
import { ActiveTool, GameState } from '../game/types';

interface GameCanvasProps {
  stateRef: React.MutableRefObject<GameState>;
  cameraRef: React.MutableRefObject<Camera>;
  selectedPawnIds: string[];
  setSelectedPawnIds: React.Dispatch<React.SetStateAction<string[]>>;
  activeTool: ActiveTool;
  showOverlay?: boolean;
  showMinimap?: boolean;
  onStateMutated: () => void;
  onTileTap?: (tx: number, ty: number) => void;
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  stateRef,
  cameraRef,
  selectedPawnIds,
  setSelectedPawnIds,
  activeTool,
  showOverlay = false,
  showMinimap = true,
  onStateMutated,
  onTileTap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRectRef = useRef<DragRect | null>(null);
  const selectedIdsRef = useRef(selectedPawnIds);
  const activeToolRef = useRef(activeTool);
  const showOverlayRef = useRef(showOverlay);
  const showMinimapRef = useRef(showMinimap);

  selectedIdsRef.current = selectedPawnIds;
  activeToolRef.current = activeTool;
  showOverlayRef.current = showOverlay;
  showMinimapRef.current = showMinimap;

  // Pointer tracking for smooth mobile touch (1-finger pan/paint, 2-finger pinch zoom)
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'paint' | 'pinch' | 'minimap';
    startX: number;
    startY: number;
    camStartX: number;
    camStartY: number;
    pinchStartDist: number;
    pinchStartZoom: number;
    moved: boolean;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    pinchStartDist: 1,
    pinchStartZoom: 1,
    moved: false,
  });

  const screenToTile = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { tx: 0, ty: 0, wx: 0, wy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = cameraRef.current;
    const wx = (sx - rect.width / 2) / cam.zoom + cam.x;
    const wy = (sy - rect.height / 2) / cam.zoom + cam.y;
    return {
      tx: Math.floor(wx / TILE_SIZE),
      ty: Math.floor(wy / TILE_SIZE),
      wx: wx / TILE_SIZE,
      wy: wy / TILE_SIZE,
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawLoop = () => {
      resize();
      const cam = cameraRef.current;
      if (cam.targetX !== undefined && cam.targetY !== undefined) {
        cam.x += (cam.targetX - cam.x) * 0.16;
        cam.y += (cam.targetY - cam.y) * 0.16;
        if (Math.hypot(cam.targetX - cam.x, cam.targetY - cam.y) < 1.5) {
          cam.x = cam.targetX;
          cam.y = cam.targetY;
          cam.targetX = undefined;
          cam.targetY = undefined;
        }
      }
      renderGame(
        ctx,
        canvas.clientWidth,
        canvas.clientHeight,
        stateRef.current,
        cam,
        selectedIdsRef.current,
        activeToolRef.current,
        dragRectRef.current,
        showOverlayRef.current,
        showMinimapRef.current
      );
      rafId = requestAnimationFrame(drawLoop);
    };

    rafId = requestAnimationFrame(drawLoop);
    return () => cancelAnimationFrame(rafId);
  }, [stateRef, cameraRef]);

  const clampCamera = () => {
    const state = stateRef.current;
    const cam = cameraRef.current;
    const maxW = state.width * TILE_SIZE;
    const maxH = state.height * TILE_SIZE;
    cam.x = Math.max(0, Math.min(maxW, cam.x));
    cam.y = Math.max(0, Math.min(maxH, cam.y));
    cam.zoom = Math.max(0.45, Math.min(2.2, cam.zoom));
  };

  const jumpCameraFromMinimap = (clientX: number, clientY: number): boolean => {
    if (!showMinimapRef.current) return false;
    const canvas = canvasRef.current;
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { mx, my, mw, mh } = getMinimapRect(rect.width, rect.height);
    if (sx >= mx - 4 && sx <= mx + mw + 4 && sy >= my - 4 && sy <= my + mh + 4) {
      const rx = Math.max(0, Math.min(1, (sx - mx) / mw));
      const ry = Math.max(0, Math.min(1, (sy - my) / mh));
      cameraRef.current.x = rx * stateRef.current.width * TILE_SIZE;
      cameraRef.current.y = ry * stateRef.current.height * TILE_SIZE;
      clampCamera();
      return true;
    }
    return false;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cameraRef.current.targetX = undefined;
    cameraRef.current.targetY = undefined;

    if (pointersRef.current.size === 1 && jumpCameraFromMinimap(e.clientX, e.clientY)) {
      gestureRef.current.mode = 'minimap';
      return;
    }

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      gestureRef.current.mode = 'pinch';
      gestureRef.current.pinchStartDist = dist;
      gestureRef.current.pinchStartZoom = cameraRef.current.zoom;
      dragRectRef.current = null;
      return;
    }

    const tool = activeToolRef.current;
    const g = gestureRef.current;
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.camStartX = cameraRef.current.x;
    g.camStartY = cameraRef.current.y;
    g.moved = false;

    if (tool.category === 'select' || e.button === 2 || e.button === 1) {
      g.mode = 'pan';
    } else {
      g.mode = 'paint';
      const { tx, ty } = screenToTile(e.clientX, e.clientY);
      dragRectRef.current = { x0: tx, y0: ty, x1: tx, y1: ty };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const g = gestureRef.current;
    if (g.mode === 'minimap') {
      jumpCameraFromMinimap(e.clientX, e.clientY);
      return;
    }
    if (g.mode === 'pinch' && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      cameraRef.current.zoom = g.pinchStartZoom * (dist / g.pinchStartDist);
      clampCamera();
      return;
    }

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.hypot(dx, dy) > 8) g.moved = true;

    if (g.mode === 'pan') {
      cameraRef.current.x = g.camStartX - dx / cameraRef.current.zoom;
      cameraRef.current.y = g.camStartY - dy / cameraRef.current.zoom;
      clampCamera();
    } else if (g.mode === 'paint' && dragRectRef.current) {
      const { tx, ty } = screenToTile(e.clientX, e.clientY);
      dragRectRef.current = { ...dragRectRef.current, x1: tx, y1: ty };
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    const g = gestureRef.current;

    if (g.mode === 'paint' && dragRectRef.current) {
      const r = dragRectRef.current;
      const minX = Math.min(r.x0, r.x1);
      const maxX = Math.max(r.x0, r.x1);
      const minY = Math.min(r.y0, r.y1);
      const maxY = Math.max(r.y0, r.y1);
      let anyChanged = false;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          if (applyToolAtTile(stateRef.current, x, y, activeToolRef.current)) {
            anyChanged = true;
          }
        }
      }
      dragRectRef.current = null;
      if (anyChanged) onStateMutated();
    } else if (g.mode === 'pan' && !g.moved) {
      // Tap in Select mode!
      const { tx, ty, wx, wy } = screenToTile(e.clientX, e.clientY);
      const state = stateRef.current;

      // Check if tapped a pawn
      const tappedPawn = state.pawns.find(
        (p) => !p.dead && Math.hypot(p.x - wx, p.y - wy) < 0.72
      );

      const draftedSelected = state.pawns.filter(
        (p) => selectedIdsRef.current.includes(p.id) && p.faction === 'colony' && p.drafted && !p.dead
      );

      if (tappedPawn) {
        if (
          tappedPawn.faction !== 'colony' &&
          tappedPawn.faction !== 'pet' &&
          !tappedPawn.downed &&
          draftedSelected.length > 0
        ) {
          commandDraftedAttack(
            state,
            draftedSelected.map((p) => p.id),
            tappedPawn.id
          );
          onStateMutated();
        } else {
          setSelectedPawnIds([tappedPawn.id]);
        }
      } else if (draftedSelected.length > 0) {
        commandDraftedMove(
          state,
          draftedSelected.map((p) => p.id),
          tx,
          ty
        );
        onStateMutated();
      } else {
        setSelectedPawnIds([]);
        onTileTap?.(tx, ty);
      }
    }

    if (pointersRef.current.size === 0) {
      g.mode = 'none';
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    cameraRef.current.zoom *= factor;
    clampCamera();
  };

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block cursor-crosshair touch-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
};
