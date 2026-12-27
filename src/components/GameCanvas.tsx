import { reviewedCells, zoneTargets, type ZoneReview } from '../game/zones';
import { pawnAnchor } from '../game/character/rest';
import { housingShape } from '../game/ai/projectSites';
import React, { useEffect, useRef } from 'react';
import { focusProject } from '../game/ai/projects';
import type { Project } from '../game/ai/planTypes';
import { isProjectJob, watchProject, watchSubject } from './WatchBar';
import { composeShot, present, visibleScenes, visibleThreat, type Scene } from './watchDirector';
import { TILE_SIZE } from '../game/constants';
import { isAtCamp } from '../game/character/journey';
import {
  applyToolBatch,
  commandDraftedAttack,
  commandDraftedMove,
  getDragTiles,
  relocateStructureWithHistory,
} from '../game/engine';
import { Camera, DragRect, getMinimapRect, renderGame } from '../game/renderer';
import { callRexToPawn, placePortableLamp } from '../game/story/firstLight';
import { ActiveTool, GameState, Pawn, ResourceType } from '../game/types';

export interface MissingResourceInfo {
  type: ResourceType;
  missing: number;
  required: number;
  available: number;
}

export interface GameCanvasProps {
  stateRef: React.MutableRefObject<GameState>;
  cameraRef: React.MutableRefObject<Camera>;
  selectedPawnIds: string[];
  setSelectedPawnIds: React.Dispatch<React.SetStateAction<string[]>>;
  activeTool: ActiveTool;
  showOverlay?: boolean;
  showMinimap?: boolean;
  onStateMutated: () => void;
  zoneReview?: ZoneReview|null;
  onZoneReview?: (review:ZoneReview)=>void;
  onZoneNotice?: (message:string)=>void;
  onTileTap?: (tx: number, ty: number) => void;
  onStructureTap?: (tx: number, ty: number) => void;
  movingStructureFrom?: { x: number; y: number } | null;
  onMoveStructureComplete?: (toX: number, toY: number, moved: boolean) => void;
  onVisitorTap?: (visitorId: string) => void;
  onLampTap?: () => void;
  onMissingResource?: (info: MissingResourceInfo) => void;
  active?: boolean;
  inputBlocked?: boolean;
  watching?: boolean;
  follow?: string | null;
  onFollow?: (id: string | null) => void;
  previewPlan?: boolean;
  previewId?: string;
}

/**
 * 7-State Zero-Conflict Touch Machine:
 * 1. 'idle'          - No active gesture
 * 2. 'tap_candidate' - 1-finger down in Select mode before exceeding drag threshold
 * 3. 'pan'           - 1-finger camera pan (Select drag > 8px or right/middle mouse drag)
 * 4. 'paint'         - 1-finger drag/tap for Build, Orders, Zones, or Prefab tools
 * 5. 'minimap'       - 1-finger drag/jump on the tactical minimap
 * 6. 'pinch'         - 2-finger simultaneous zoom-at-midpoint + 2-finger pan (all tools)
 * 7. 'cooldown'      - Post-pinch lingering-finger / 180ms guard (prevents accidental tap/build)
 */
type GestureMode =
  | 'idle'
  | 'tap_candidate'
  | 'pan'
  | 'paint'
  | 'minimap'
  | 'pinch'
  | 'cooldown';

interface GestureState {
  mode: GestureMode;
  primaryPointerId: number | null;
  pinchIds: [number, number] | null;
  startX: number;
  startY: number;
  camStartX: number;
  camStartY: number;
  pinchStartDist: number;
  pinchStartZoom: number;
  pinchWorldX: number;
  pinchWorldY: number;
  moved: boolean;
}

const PINCH_COOLDOWN_MS = 180;
const DRAG_THRESHOLD_PX = 8;
const IDLE_REDRAW_INTERVAL_MS = 200; // ~5 fps when paused & idle
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.2;

const SELECT: ActiveTool = { category: 'select' };

// Keep cues in map space. Never paint the face or the work itself.
function drawWatchCue(ctx: CanvasRenderingContext2D, state: GameState, cam: Camera,
  width: number, height: number, scene?: Scene) {
  const size = TILE_SIZE * cam.zoom;
  const site = scene?.site;
  const threat = visibleThreat(state);
  if (!site && !threat) return;
  ctx.save();
  if (site) {
    const x = width/2 + (site.x*TILE_SIZE-cam.x)*cam.zoom;
    const y = height/2 + (site.y*TILE_SIZE-cam.y)*cam.zoom;
    ctx.save();
    ctx.translate(x,y);
    const h = size*.52;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffda8a';
    ctx.shadowColor = '#171408';
    ctx.shadowBlur = 3;
    for (let n=0;n<4;n++) {
      ctx.beginPath();
      ctx.moveTo(-h*.57,-h);
      ctx.lineTo(-h,-h);
      ctx.lineTo(-h,-h*.57);
      ctx.stroke();
      ctx.rotate(Math.PI/2);
    }
    ctx.restore();
  }
  if (threat) {
    const dx = (threat.x*TILE_SIZE-cam.x)*cam.zoom;
    const dy = (threat.y*TILE_SIZE-cam.y)*cam.zoom;
    if (Math.abs(dx) > width/2-15 || dy < -height/2+76 || dy > height/2-139) {
      const h = Math.max(34,height/2-112);
      const ratio = Math.min((width/2-65)/Math.abs(dx), h/Math.abs(dy+30));
      ctx.translate(width/2+dx*ratio,height/2-30+(dy+30)*ratio);
      ctx.fillStyle = '#331d18';
      ctx.beginPath();
      ctx.roundRect(-59,-14,118,28,12);
      ctx.fill();
      ctx.font = 'bold 13px system-ui';
      ctx.fillStyle = '#ffb5a8';
      ctx.fillText(threat.name || 'Danger',-30,5,82);
      ctx.translate(-44,0);
      ctx.rotate(Math.atan2(dy,dx));
      ctx.beginPath();
      ctx.moveTo(7,0); ctx.lineTo(-6,6); ctx.lineTo(-3,0); ctx.lineTo(-6,-6);
      ctx.fill();
    }
  }
  ctx.restore();
}

// This ink layer has no footprint in the simulation. The same prefab as the
// build command defines all cells, including the entrance and the three beds.
function drawProposal(
  ctx: CanvasRenderingContext2D, state: GameState, cam: Camera, plan: Project,
  width: number, height: number, minimap: boolean
) {
  ctx.save();
  if (minimap) {
    const { mx, my, mw, mh } = getMinimapRect(width, height);
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.rect(mx, my, mw, mh);
    ctx.clip('evenodd');
  }
  const size = TILE_SIZE * cam.zoom;
  ctx.translate(width / 2 - cam.x * cam.zoom, height / 2 - cam.y * cam.zoom);
  ctx.scale(size, size);
  ctx.lineWidth = 1.6 / size;
  ctx.lineJoin = 'round';
  const { site } = plan;
  if (site && !plan.paid && plan.goal !== 'wood') {
    const room = plan.goal === 'dorm';
    const dorm = housingShape(plan.housing);
    const w = room ? dorm.width : plan.goal==='farm'?2:1;
    const h = room ? dorm.height : plan.goal==='farm'?2:1;
    ctx.save();
    ctx.translate(site.x, site.y);
    ctx.fillStyle = '#0d323754';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#bff6ff';
    ctx.setLineDash([5 / size, 3 / size]);
    ctx.strokeRect(0, 0, w, h);
    ctx.setLineDash([]);
    if (room) {
      for (const { dx, dy, structure } of dorm.cells) {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.fillStyle = '#7cdeed5e';
        ctx.strokeStyle = '#bff6ff';
        if (structure === 'wood_wall') {
          ctx.fillRect(.06, .06, .88, .88);
        } else if (structure === 'door') {
          ctx.strokeStyle = '#ffe09c';
          ctx.fillStyle = '#f7b75355';
          ctx.fillRect(.06, .06, .88, .88);
          ctx.beginPath();
          ctx.moveTo(.5, 1.2);
          ctx.lineTo(.5, .28);
          ctx.moveTo(.22, .56);
          ctx.lineTo(.5, .28);
          ctx.lineTo(.78, .56);
          ctx.stroke();
        } else if (structure === 'bed') {
          ctx.fillRect(.17, .09, .66, .82);
          ctx.strokeRect(.17, .09, .66, .82);
          ctx.fillStyle = '#d0f5f7';
          ctx.fillRect(.25, .17, .50, .20);
        } else if (structure === 'torch') {
          ctx.fillStyle = '#ffdb83';
          ctx.beginPath();
          ctx.arc(.5, .5, .13, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    } else if (plan.goal==='table') {
      ctx.fillStyle='#c08344';
      ctx.fillRect(.08,.18,.84,.64);
      ctx.strokeRect(.08,.18,.84,.64);
      ctx.fillStyle='#fff0c7';
      for (const x of [.3,.7]) {
        ctx.beginPath();
        ctx.arc(x,.5,.14,0,Math.PI*2);
        ctx.fill();
      }
    } else if (plan.goal==='farm') {
      ctx.fillStyle='#9bcd8199';
      for (const x of [0,1]) for (const y of [0,1]) ctx.fillRect(x+.08,y+.08,.84,.84);
    } else {
      ctx.strokeRect(.14, .22, .72, .45);
      ctx.fillStyle = '#d0f5f7';
      ctx.fillRect(.33, .71, .34, .12);
    }
    ctx.restore();
  }
  for (const tree of plan.trees) {
    if (state.tiles[tree.y]?.[tree.x]?.natural !== 'tree') continue;
    ctx.beginPath();
    ctx.arc(tree.x + .5, tree.y + .5, .56, 0, Math.PI * 2);
    ctx.lineWidth = 4 / size;
    ctx.strokeStyle = '#1b2729';
    ctx.stroke();
    ctx.lineWidth = 2 / size;
    ctx.strokeStyle = '#ffce70';
    ctx.stroke();
  }
  ctx.restore();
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
  zoneReview,
  onZoneReview,
  onZoneNotice,
  onTileTap,
  onStructureTap,
  movingStructureFrom = null,
  onMoveStructureComplete,
  onVisitorTap,
  onLampTap,
  onMissingResource,
  active = true,
  inputBlocked = false,
  watching = false,
  follow = null,
  onFollow,
  previewPlan = false,
  previewId,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pressStart = useRef(0);
  const zoneReviewRef = useRef(zoneReview);
  zoneReviewRef.current=zoneReview;
  const dragRectRef = useRef<DragRect | null>(null);
  const selectedIdsRef = useRef(selectedPawnIds);
  const activeToolRef = useRef(activeTool);
  const showOverlayRef = useRef(showOverlay);
  const showMinimapRef = useRef(showMinimap);
  const movingStructureFromRef = useRef(movingStructureFrom);
  const forceRedrawRef = useRef(true);
  const pinchCooldownUntilRef = useRef(0);
  const viewRef = useRef({ watching, follow, previewPlan, previewId, inputBlocked });
  viewRef.current = { watching, follow, previewPlan, previewId, inputBlocked };

  selectedIdsRef.current = selectedPawnIds;
  activeToolRef.current = watching ? SELECT : activeTool;
  showOverlayRef.current = showOverlay && !watching;
  showMinimapRef.current = showMinimap && !watching;
  movingStructureFromRef.current = watching ? null : movingStructureFrom;
  // Trigger an immediate redraw whenever props or parent state updates re-render the canvas
  forceRedrawRef.current = true;

  // Pointer tracking for 7-state zero-conflict mobile touch
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<GestureState>({
    mode: 'idle',
    primaryPointerId: null,
    pinchIds: null,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    pinchStartDist: 1,
    pinchStartZoom: 1,
    pinchWorldX: 0,
    pinchWorldY: 0,
    moved: false,
  });

  // Cancel captured gestures when a modal opens mid-drag. Pointer capture
  // otherwise delivers the release straight through the new overlay.
  useEffect(() => {
    pointersRef.current.clear();
    gestureRef.current.mode = 'idle';
    dragRectRef.current = null;
  }, [watching, inputBlocked]);

  const stopFollowing = () => {
    if (viewRef.current.follow) {
      viewRef.current.follow = null;
      onFollow?.(null);
    }
  };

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
    if (!active) {
      // Stop GPU work completely on Title screen & clear any lingering gestures
      pointersRef.current.clear();
      dragRectRef.current = null;
      gestureRef.current.mode = 'idle';
      gestureRef.current.primaryPointerId = null;
      gestureRef.current.pinchIds = null;
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastFrameTime = 0;
    let lastDrawTime = -IDLE_REDRAW_INTERVAL_MS;
    let lastCamX = Number.NaN;
    let lastCamY = Number.NaN;
    let lastCamZoom = Number.NaN;
    let lastGridVersion = -1;
    let lastCanvasW = 0;
    let lastCanvasH = 0;
    let shot = '';
    let lens = 1;
    const prefersStill = window.matchMedia('(prefers-reduced-motion: reduce)');
    forceRedrawRef.current = true;

    const handleWindowResize = () => {
      forceRedrawRef.current = true;
    };

    const handleWindowBlur = () => {
      pointersRef.current.clear();
      dragRectRef.current = null;
      gestureRef.current.mode = 'idle';
      gestureRef.current.primaryPointerId = null;
      gestureRef.current.pinchIds = null;
      forceRedrawRef.current = true;
    };

    window.addEventListener('resize', handleWindowResize);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleWindowBlur);

    const resize = (): { dpr: number; resized: boolean } => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const targetW = Math.floor(w * dpr);
      const targetH = Math.floor(h * dpr);
      let resized = false;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        resized = true;
      }
      return { dpr, resized };
    };

    const drawLoop = (now: number) => {
      const { dpr, resized } = resize();
      const state = stateRef.current;
      const cam = cameraRef.current;
      let camLerping = false;

      const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
      lastFrameTime = now;
      const view = viewRef.current;
      const preview = view.previewPlan || !!view.previewId;
      // An archived receipt has no live site. Never draw a newer proposal behind it.
      const plan = view.previewId
        ? state.autonomy?.projects.find(p => p.id === view.previewId)
        : view.watching ? watchProject(state) : preview ? focusProject(state) : undefined;
      const ghost = (preview || (view.watching && view.follow === 'project')) && plan &&
        ['proposed', 'blocked', 'gathering'].includes(plan.status);
      const director = view.watching && view.follow === 'director' && !view.inputBlocked;
      const scene = director ? visibleScenes.get(state) : undefined;
      const framing = composeShot(state,scene,canvas.clientWidth,canvas.clientHeight,TILE_SIZE);
      const subject = framing ?? (view.watching ? watchSubject(state, view.follow, plan) : undefined);
      const reduced = state.hudPrefs?.reducedMotion || prefersStill.matches;
      if (!director) shot = '';
      if (subject && !view.inputBlocked && !document.hidden && gestureRef.current.mode === 'idle') {
        cam.targetX = cam.targetY = undefined;
        if (framing && !reduced) {
          const group = scene!.group + ':' + canvas.clientWidth + ':' + canvas.clientHeight;
          // Lock the lens for a shot. Reframe outwards only if the action
          // spreads. Repeatedly zooming in on each new waypoint is distracting.
          lens = group === shot ? Math.min(lens,framing.zoom) : framing.zoom;
          shot = group;
          const dz = lens-cam.zoom;
          if (Math.abs(dz) > .002) {
            cam.zoom += dz*(1-Math.exp(-dt*7));
            camLerping = true;
          }
        }
        const dx = subject.x * TILE_SIZE - cam.x;
        const dy = subject.y * TILE_SIZE - cam.y;
        const distance = Math.hypot(dx, dy);
        // Follow without touching zoom. A dead zone in reduced-motion mode
        // keeps the viewport still until its subject approaches the edge.
        const move = reduced
          ? Math.abs(dx) * cam.zoom > canvas.clientWidth * .26 || Math.abs(dy) * cam.zoom > canvas.clientHeight * .22
          : distance > .25;
        if (move) {
          const amount = reduced ? 1 : director ? 1-Math.exp(-dt*7) :
            Math.min(1-Math.exp(-dt*6),620*dt/(distance*cam.zoom));
          cam.x += dx * amount;
          cam.y += dy * amount;
          camLerping = true;
        }
      } else if (cam.targetX !== undefined && cam.targetY !== undefined) {
        cam.x += (cam.targetX - cam.x) * 0.16;
        cam.y += (cam.targetY - cam.y) * 0.16;
        camLerping = true;
        if (Math.hypot(cam.targetX - cam.x, cam.targetY - cam.y) < 1.5) {
          cam.x = cam.targetX;
          cam.y = cam.targetY;
          cam.targetX = undefined;
          cam.targetY = undefined;
        }
      }

      const camChanged =
        camLerping ||
        cam.x !== lastCamX ||
        cam.y !== lastCamY ||
        cam.zoom !== lastCamZoom;
      const gridVersion = state.gridVersion ?? 0;
      const gridChanged = gridVersion !== lastGridVersion;
      const sizeChanged =
        resized || canvas.clientWidth !== lastCanvasW || canvas.clientHeight !== lastCanvasH;

      const isIdlePaused =
        state.speed === 0 &&
        !camChanged &&
        dragRectRef.current === null &&
        (state.crashPods?.length ?? 0) === 0 &&
        state.particles.length === 0;

      const shouldDraw =
        forceRedrawRef.current ||
        sizeChanged ||
        gridChanged ||
        !isIdlePaused ||
        now - lastDrawTime >= IDLE_REDRAW_INTERVAL_MS;

      if (shouldDraw) {
        forceRedrawRef.current = false;
        lastDrawTime = now;
        lastCamX = cam.x;
        lastCamY = cam.y;
        lastCamZoom = cam.zoom;
        lastGridVersion = gridVersion;
        lastCanvasW = canvas.clientWidth;
        lastCanvasH = canvas.clientHeight;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // Visual focus is separate from the player's actual selection.
        let highlight = selectedIdsRef.current;
        if (director && scene?.focus && present(state,scene.focus)) {
          highlight = [scene.focus];
        } else if (view.watching && subject && 'id' in subject && typeof subject.id === 'string') {
          highlight = [subject.id];
        } else if (plan && (ghost || (view.watching && view.follow === 'project' && plan.status === 'building'))) {
          const workers = state.pawns.filter(p => isProjectJob(p, plan));
          highlight = workers.length ? workers.map(p => p.id) : plan.crew?.length ? plan.crew : [plan.ownerId];
        }
        renderGame(
          ctx,
          canvas.clientWidth,
          canvas.clientHeight,
          state,
          cam,
          highlight,
          activeToolRef.current,
          dragRectRef.current,
          showOverlayRef.current,
          showMinimapRef.current,
          view.watching,
          zoneReviewRef.current ? reviewedCells(state,zoneReviewRef.current) : undefined
        );
        if (ghost && plan) {
          drawProposal(ctx, state, cam, plan, canvas.clientWidth, canvas.clientHeight, showMinimapRef.current);
        }
        if (view.watching && !view.inputBlocked) {
          drawWatchCue(ctx,state,cam,canvas.clientWidth,canvas.clientHeight,scene);
        }
      }

      rafId = requestAnimationFrame(drawLoop);
    };

    rafId = requestAnimationFrame(drawLoop);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleWindowResize);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleWindowBlur);
    };
  }, [stateRef, cameraRef, active]);

  const clampCamera = () => {
    const state = stateRef.current;
    const cam = cameraRef.current;
    const maxW = state.width * TILE_SIZE;
    const maxH = state.height * TILE_SIZE;
    cam.x = Math.max(0, Math.min(maxW, cam.x));
    cam.y = Math.max(0, Math.min(maxH, cam.y));
    cam.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom));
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
      stopFollowing();
      const rx = Math.max(0, Math.min(1, (sx - mx) / mw));
      const ry = Math.max(0, Math.min(1, (sy - my) / mh));
      cameraRef.current.x = rx * stateRef.current.width * TILE_SIZE;
      cameraRef.current.y = ry * stateRef.current.height * TILE_SIZE;
      clampCamera();
      forceRedrawRef.current = true;
      return true;
    }
    return false;
  };

  const enterPinchMode = () => {
    const entries = Array.from(pointersRef.current.entries());
    if (entries.length < 2) return;
    stopFollowing();
    const [id0, p0] = entries[0];
    const [id1, p1] = entries[1];
    const dist = Math.max(1, Math.hypot(p0.x - p1.x, p0.y - p1.y));
    const midX = (p0.x + p1.x) / 2;
    const midY = (p0.y + p1.y) / 2;
    const cam = cameraRef.current;
    const canvas = canvasRef.current;

    let worldMidX = cam.x;
    let worldMidY = cam.y;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      const sx0 = midX - rect.left - rect.width / 2;
      const sy0 = midY - rect.top - rect.height / 2;
      worldMidX = cam.x + sx0 / cam.zoom;
      worldMidY = cam.y + sy0 / cam.zoom;
    }

    const g = gestureRef.current;
    g.mode = 'pinch';
    g.primaryPointerId = null;
    g.pinchIds = [id0, id1];
    g.pinchStartDist = dist;
    g.pinchStartZoom = cam.zoom;
    g.pinchWorldX = worldMidX;
    g.pinchWorldY = worldMidY;
    g.camStartX = cam.x;
    g.camStartY = cam.y;
    g.moved = true;
    // Immediately abort any in-progress paint drag
    dragRectRef.current = null;
  };

  const safeReleasePointerCapture = (target: HTMLCanvasElement, pointerId: number) => {
    try {
      if (target.hasPointerCapture(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore synthetic or already-released capture errors
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    forceRedrawRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic pointer events
    }

    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cameraRef.current.targetX = undefined;
    cameraRef.current.targetY = undefined;

    const g = gestureRef.current;

    // 2+ pointers: Zero-Conflict Pinch + Simultaneous 2-Finger Pan in ALL tools
    if (pointersRef.current.size >= 2) {
      // Ignore 3rd/4th accidental palm touches without corrupting the 2-finger pinch anchor
      if (g.mode === 'pinch' && g.pinchIds) {
        return;
      }
      enterPinchMode();
      return;
    }

    // Guard against accidental tap/build immediately after releasing a pinch gesture
    if (performance.now() < pinchCooldownUntilRef.current) {
      g.mode = 'cooldown';
      g.primaryPointerId = null;
      dragRectRef.current = null;
      return;
    }

    if (jumpCameraFromMinimap(e.clientX, e.clientY)) {
      g.mode = 'minimap';
      g.primaryPointerId = e.pointerId;
      dragRectRef.current = null;
      return;
    }

    const tool = activeToolRef.current;
    g.primaryPointerId = e.pointerId;
    pressStart.current = performance.now();
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.camStartX = cameraRef.current.x;
    g.camStartY = cameraRef.current.y;
    g.moved = false;

    if (e.button === 2 || e.button === 1) {
      stopFollowing();
      g.mode = 'pan';
      dragRectRef.current = null;
    } else if (tool.category === 'select' || movingStructureFromRef.current) {
      g.mode = 'tap_candidate';
      dragRectRef.current = null;
    } else {
      g.mode = 'paint';
      const { tx, ty } = screenToTile(e.clientX, e.clientY);
      dragRectRef.current = { x0: tx, y0: ty, x1: tx, y1: ty };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    forceRedrawRef.current = true;

    const g = gestureRef.current;
    if (g.mode === 'idle' || g.mode === 'cooldown') return;

    if (g.mode === 'minimap') {
      if (e.pointerId === g.primaryPointerId) {
        jumpCameraFromMinimap(e.clientX, e.clientY);
      }
      return;
    }

    if (g.mode === 'pinch') {
      if (!g.pinchIds || !g.pinchIds.includes(e.pointerId)) {
        // Ignore 3rd/4th palm touches
        return;
      }
      const p0 = pointersRef.current.get(g.pinchIds[0]);
      const p1 = pointersRef.current.get(g.pinchIds[1]);
      if (!p0 || !p1) return;

      const dist = Math.max(1, Math.hypot(p0.x - p1.x, p0.y - p1.y));
      const midX = (p0.x + p1.x) / 2;
      const midY = (p0.y + p1.y) / 2;
      const newZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, g.pinchStartZoom * (dist / g.pinchStartDist))
      );

      const cam = cameraRef.current;
      const canvas = canvasRef.current;
      cam.zoom = newZoom;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const sx = midX - rect.left - rect.width / 2;
        const sy = midY - rect.top - rect.height / 2;
        // Pins initial world midpoint to current midpoint -> exact zoom-at-midpoint + 2-finger pan
        cam.x = g.pinchWorldX - sx / newZoom;
        cam.y = g.pinchWorldY - sy / newZoom;
      }
      clampCamera();
      return;
    }

    if (e.pointerId !== g.primaryPointerId) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
      g.moved = true;
      if (g.mode === 'tap_candidate') {
        stopFollowing();
        g.mode = 'pan';
      }
    }

    if (g.mode === 'pan') {
      cameraRef.current.x = g.camStartX - dx / cameraRef.current.zoom;
      cameraRef.current.y = g.camStartY - dy / cameraRef.current.zoom;
      clampCamera();
    } else if (g.mode === 'paint' && dragRectRef.current) {
      const { tx, ty } = screenToTile(e.clientX, e.clientY);
      if (activeToolRef.current.category === 'prefab' || activeToolRef.current.category === 'lamp') {
        dragRectRef.current = { x0: tx, y0: ty, x1: tx, y1: ty };
      } else {
        dragRectRef.current = { ...dragRectRef.current, x1: tx, y1: ty };
      }
    }
  };

  const handleSelectTap = (clientX: number, clientY: number) => {
    const { tx, ty, wx, wy } = screenToTile(clientX, clientY);
    const state = stateRef.current;
    const cam = cameraRef.current;

    const moveFrom = movingStructureFromRef.current;
    if (moveFrom) {
      if (tx >= 0 && ty >= 0 && tx < state.width && ty < state.height) {
        const moved = relocateStructureWithHistory(state, moveFrom.x, moveFrom.y, tx, ty);
        if (moved) {
          onStateMutated();
        }
        onMoveStructureComplete?.(tx, ty, moved);
      }
      return;
    }

    // Screen-space >= 48 CSS px diameter touch target even when zoomed out
    const hitRadiusPx = Math.max(24, 0.72 * TILE_SIZE * cam.zoom);
    const candidates: Array<{ pawn: Pawn; distPx: number }> = [];

    for (const p of state.pawns) {
      if (p.dead || !isAtCamp(p)) continue;
      const anchor = pawnAnchor(state,p);
      const distPx = Math.hypot(
        (anchor.x - wx) * TILE_SIZE * cam.zoom,
        (anchor.y - wy) * TILE_SIZE * cam.zoom
      );
      if (distPx <= hitRadiusPx) {
        candidates.push({ pawn: p, distPx });
      }
    }

    candidates.sort((a, b) => a.distPx - b.distPx);

    let tappedPawn: Pawn | undefined;
    if (candidates.length === 1) {
      tappedPawn = candidates[0].pawn;
    } else if (candidates.length > 1) {
      const currentSelectedId =
        selectedIdsRef.current.length === 1 ? selectedIdsRef.current[0] : null;
      const currentIdx = currentSelectedId
        ? candidates.findIndex((c) => c.pawn.id === currentSelectedId)
        : -1;
      tappedPawn =
        currentIdx >= 0
          ? candidates[(currentIdx + 1) % candidates.length].pawn
          : candidates[0].pawn;
    }

    if (watching) {
      if (tappedPawn?.faction === 'colony') onFollow?.('inspect:'+tappedPawn.id);
      else if (tappedPawn) setSelectedPawnIds([tappedPawn.id]);
      return;
    }

    const draftedSelected = state.pawns.filter(
      (p) =>
        selectedIdsRef.current.includes(p.id) &&
        p.faction === 'colony' &&
        isAtCamp(p) &&
        p.drafted &&
        !p.dead &&
        !p.downed
    );

    const zone = state.tiles[ty]?.[tx]?.zone;
    if (zone && zone!=='none' && !draftedSelected.length && onZoneReview &&
        (!tappedPawn || performance.now()-pressStart.current>=450)) {
      setSelectedPawnIds([]);
      onZoneReview({mode:'inspect',points:[{x:tx,y:ty}]});
      return;
    }
    const fl = state.firstLight;
    const findNearestLivingColonist = () => {
      let nearest: Pawn | undefined;
      let nearestDist = Infinity;
      for (const p of state.pawns) {
        if (p.faction !== 'colony' || p.dead || !isAtCamp(p)) continue;
        const d = Math.hypot(p.x - wx, p.y - wy);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = p;
        }
      }
      return { nearest, nearestDist };
    };

    if (tappedPawn) {
      // P0-04 Fix: Drafted colonists ONLY attack raiders, hostile animals, or wildlife marked for hunt
      const isValidHostileTarget =
        !tappedPawn.downed &&
        (tappedPawn.faction === 'raider' ||
          tappedPawn.faction === 'animal' ||
          (tappedPawn.faction === 'wildlife' && Boolean(tappedPawn.markedForHunt)));

      const attackTeam=draftedSelected.length ? draftedSelected :
        state.pawns.filter(p=>p.assault && p.drafted && p.faction==='colony' && !p.downed && !p.dead && isAtCamp(p));
      if (isValidHostileTarget && attackTeam.length > 0) {
        commandDraftedAttack(
          state,
          attackTeam.map((p) => p.id),
          tappedPawn.id
        );
        onStateMutated();
      } else if (
        tappedPawn.faction === 'pet' &&
        fl?.enabled &&
        fl.stage === 'rex_wrench' &&
        fl.rexHasWrench
      ) {
        const { nearest } = findNearestLivingColonist();
        callRexToPawn(state, nearest?.id, tx, ty);
        onStateMutated();
      } else if (tappedPawn.faction === 'trader' || tappedPawn.faction === 'visitor') {
        if (onVisitorTap) {
          onVisitorTap(tappedPawn.id);
        } else {
          setSelectedPawnIds([tappedPawn.id]);
        }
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
      // First Light Beat 1: tap near Rex or within 2.8 tiles of any living colonist to call Rex back
      if (fl?.enabled && fl.stage === 'rex_wrench' && fl.rexHasWrench) {
        const rex = state.pawns.find((p) => p.faction === 'pet' && !p.dead);
        const nearRex = rex ? Math.hypot(rex.x - wx, rex.y - wy) <= 1.8 : false;
        const { nearest, nearestDist } = findNearestLivingColonist();
        if (nearRex || nearestDist <= 2.8) {
          callRexToPawn(state, nearest?.id, tx, ty);
          onStateMutated();
          return;
        }
      }

      // First Light Portable Lamp: tap within 1.1 tiles of placed lamp to open inline Lamp Control chip
      if (
        fl?.enabled &&
        fl.lampPlaced &&
        fl.lampX !== undefined &&
        fl.lampY !== undefined
      ) {
        const distCenter = Math.hypot(wx - (fl.lampX + 0.5), wy - (fl.lampY + 0.5));
        const distTile = Math.hypot(tx - fl.lampX, ty - fl.lampY);
        if (distCenter <= 1.1 || distTile <= 1.1) {
          onLampTap?.();
          return;
        }
      }

      // 1-Tap Object History inspection for storied structures (built beds, campfires, tables, benches, etc.)
      const tappedTile =
        tx >= 0 && ty >= 0 && tx < state.width && ty < state.height
          ? state.tiles[ty]?.[tx]
          : null;
      if (tappedTile?.structure?.history) {
        setSelectedPawnIds([]);
        onStructureTap?.(tx, ty);
        return;
      }

      setSelectedPawnIds([]);
      onTileTap?.(tx, ty);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    forceRedrawRef.current = true;
    safeReleasePointerCapture(e.currentTarget, e.pointerId);
    pointersRef.current.delete(e.pointerId);

    const g = gestureRef.current;

    if (g.mode === 'pinch') {
      // Ignore lifting of an unanchored 3rd/4th palm touch
      if (g.pinchIds && !g.pinchIds.includes(e.pointerId)) {
        return;
      }
      g.pinchIds = null;
      g.primaryPointerId = null;
      dragRectRef.current = null;
      pinchCooldownUntilRef.current = performance.now() + PINCH_COOLDOWN_MS;
      g.mode = pointersRef.current.size > 0 ? 'cooldown' : 'idle';
      return;
    }

    if (g.mode === 'cooldown') {
      dragRectRef.current = null;
      if (pointersRef.current.size === 0) {
        g.mode = 'idle';
        g.primaryPointerId = null;
        g.pinchIds = null;
      }
      return;
    }

    if (g.mode === 'minimap') {
      if (e.pointerId === g.primaryPointerId || pointersRef.current.size === 0) {
        g.mode = 'idle';
        g.primaryPointerId = null;
      }
      return;
    }

    if (g.mode === 'paint' && e.pointerId === g.primaryPointerId) {
      const r = dragRectRef.current;
      dragRectRef.current = null;
      if (r && performance.now() >= pinchCooldownUntilRef.current) {
        if (activeToolRef.current.category === 'lamp') {
          const placed = placePortableLamp(stateRef.current, r.x1, r.y1);
          if (placed) {
            onStateMutated();
            onLampTap?.();
          }
        } else {
          const tool=activeToolRef.current;
          const coords = getDragTiles(r.x0, r.y0, r.x1, r.y1, tool);
          const state=stateRef.current;
          if (tool.category==='zones' && tool.zone==='clear') {
            const cells=zoneTargets(state,coords,tool);
            if (!cells.length) onZoneNotice?.(tool.resize?'Drag across this zone to trim it.':'No zones here. Nothing changed.');
            else onZoneReview?.({mode:'clear',points:cells,resize:tool.resize});
          } else if (tool.category==='orders' && tool.action==='deconstruct') {
            const hasZones=coords.some(p=>{const t=state.tiles[p.y]?.[p.x];return t && t.zone!=='none';});
            const hasBuildings=coords.some(p=>{
              const t=state.tiles[p.y]?.[p.x];return t?.structure && t.designation!=='deconstruct';
            });
            if (!hasZones && !hasBuildings) onZoneNotice?.('No structures to mark here.');
            else onZoneReview?.({mode:hasZones?hasBuildings?'choose':'clear':'structures',points:coords});
          } else {
            const res = applyToolBatch(state,coords,tool,true);
            if (res.missingResource) onMissingResource?.(res.missingResource);
            if (res.placed>0) onStateMutated();
            else if (tool.category==='zones') {
              if (coords.length===1 && zoneTargets(state,coords,{category:'zones',zone:'clear'}).length) {
                onZoneReview?.({mode:'inspect',points:coords});
              } else onZoneNotice?.(tool.resize?'Start beside the selected zone.':'Choose empty, suitable tiles.');
            }
          }
        }
      }
    } else if (
      g.mode === 'tap_candidate' &&
      !g.moved &&
      e.pointerId === g.primaryPointerId &&
      performance.now() >= pinchCooldownUntilRef.current
    ) {
      handleSelectTap(e.clientX, e.clientY);
    }

    if (pointersRef.current.size === 0) {
      g.mode = 'idle';
      g.primaryPointerId = null;
      g.pinchIds = null;
    }
  };

  /**
   * Dedicated pointer cancel handler: NEVER commits builds, orders, or taps!
   */
  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    forceRedrawRef.current = true;
    safeReleasePointerCapture(e.currentTarget, e.pointerId);
    pointersRef.current.delete(e.pointerId);
    dragRectRef.current = null;

    const g = gestureRef.current;
    if (g.mode === 'pinch') {
      if (g.pinchIds && !g.pinchIds.includes(e.pointerId)) {
        return;
      }
      g.pinchIds = null;
      g.primaryPointerId = null;
      pinchCooldownUntilRef.current = performance.now() + PINCH_COOLDOWN_MS;
      g.mode = pointersRef.current.size > 0 ? 'cooldown' : 'idle';
      return;
    }

    if (pointersRef.current.size === 0) {
      g.mode = 'idle';
      g.primaryPointerId = null;
      g.pinchIds = null;
    } else if (e.pointerId === g.primaryPointerId) {
      g.mode = 'cooldown';
      g.primaryPointerId = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    stopFollowing();
    forceRedrawRef.current = true;
    const cam = cameraRef.current;
    cam.targetX = undefined;
    cam.targetY = undefined;

    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const oldZoom = cam.zoom;
    const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldZoom * factor));
    const canvas = canvasRef.current;

    if (canvas && newZoom !== oldZoom) {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left - rect.width / 2;
      const sy = e.clientY - rect.top - rect.height / 2;
      const worldX = cam.x + sx / oldZoom;
      const worldY = cam.y + sy / oldZoom;
      cam.zoom = newZoom;
      cam.x = worldX - sx / newZoom;
      cam.y = worldY - sy / newZoom;
    } else {
      cam.zoom = newZoom;
    }
    clampCamera();
  };

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block cursor-crosshair touch-none"
      onPointerDown={inputBlocked || !active ? undefined : handlePointerDown}
      onPointerMove={inputBlocked || !active ? undefined : handlePointerMove}
      onPointerUp={inputBlocked || !active ? undefined : handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onWheel={inputBlocked || !active ? undefined : handleWheel}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
};

