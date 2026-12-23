import { useEffect, useRef, useState, type PointerEvent } from "react";
import { RexAvatar } from "@/features/assist/RexAvatar";

type Point = { x: number; y: number };
const STORAGE_KEY = "ec.rex-return-button-position.v1";
const EDGE = 10;

export function DraggableRexReturnButton({ onClick }: { onClick: () => void }) {
  const [position, setPosition] = useState<Point | null>(null);
  const drag = useRef<{ pointerId: number; startX: number; startY: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    const fallback = { x: Math.max(EDGE, window.innerWidth - 166), y: Math.max(72, window.innerHeight - 112) };
    const clampPoint = (point: Point) => ({
      x: Math.min(Math.max(EDGE, point.x), Math.max(EDGE, window.innerWidth - 150)),
      y: Math.min(Math.max(72, point.y), Math.max(72, window.innerHeight - 58)),
    });
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Point | null;
      setPosition(clampPoint(saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? saved : fallback));
    } catch { setPosition(clampPoint(fallback)); }
    const resize = () => setPosition(current => current ? clampPoint(current) : current);
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
    };
  }, []);

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: rect.left, top: rect.top, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (!current.moved && Math.hypot(dx, dy) < 7) return;
    current.moved = true;
    const next = {
      x: Math.min(Math.max(EDGE, current.left + dx), Math.max(EDGE, window.innerWidth - 150)),
      y: Math.min(Math.max(72, current.top + dy), Math.max(72, window.innerHeight - 58)),
    };
    setPosition(next);
  }

  function onPointerUp(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (current.moved) {
      suppressClick.current = true;
      setPosition(currentPosition => {
        if (currentPosition) {
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(currentPosition)); } catch {}
        }
        return currentPosition;
      });
      window.setTimeout(() => { suppressClick.current = false; }, 250);
    }
    drag.current = null;
  }

  if (!position) return null;
  return (
    <button
      type="button"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={(event) => {
        if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); return; }
        onClick();
      }}
      className="fixed z-[120] inline-flex min-h-12 items-center gap-2 rounded-full bg-brand px-3 py-2 text-sm font-bold text-white shadow-2xl ring-2 ring-background touch-none select-none cursor-grab active:cursor-grabbing"
      style={{ left: position.x, top: position.y }}
      aria-label="Return to Rex conversation. Drag to move this button."
      title="Drag to move · Tap to return to Rex"
    >
      <RexAvatar size="tiny" /> Return to Rex
    </button>
  );
}
