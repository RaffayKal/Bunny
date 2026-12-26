import { useRef, useState, type PointerEvent, type ReactNode } from "react";

const THRESHOLD = 100;

export function DatingSwipeCard({
  children,
  disabled,
  onLike,
  onPass,
}: {
  children: ReactNode;
  disabled?: boolean;
  onLike: () => void;
  onPass: () => void;
}) {
  const start = useRef({ x: 0, y: 0 });
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [fly, setFly] = useState<"like" | "pass" | "">("");

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || fly) return;
    const target = event.target as HTMLElement;
    if (target.closest("button, a, input, textarea, select")) return;
    start.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ x: 0, y: 0, active: true });
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.active || fly) return;
    setDrag({
      x: event.clientX - start.current.x,
      y: event.clientY - start.current.y,
      active: true,
    });
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!drag.active || fly) return;
    const dx = event.clientX - start.current.x;
    if (Math.abs(dx) >= THRESHOLD) {
      const action = dx > 0 ? "like" : "pass";
      setFly(action);
      window.setTimeout(() => {
        if (action === "like") onLike();
        else onPass();
        setFly("");
        setDrag({ x: 0, y: 0, active: false });
      }, 220);
      return;
    }
    setDrag({ x: 0, y: 0, active: false });
  }

  const x = fly === "like" ? 520 : fly === "pass" ? -520 : drag.x;
  const y = fly ? drag.y : drag.y * 0.35;
  const rotate = x * 0.05;
  const likeOpacity = Math.max(0, Math.min(1, drag.x / THRESHOLD));
  const passOpacity = Math.max(0, Math.min(1, -drag.x / THRESHOLD));

  return (
    <div
      className={`dating-swipe-card ${drag.active ? "dragging" : ""} ${fly ? `fly-${fly}` : ""}`}
      style={{
        transform: `translate(${x}px, ${y}px) rotate(${rotate}deg)`,
        transition: drag.active && !fly ? "none" : "transform 0.22s ease",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
    >
      <div className="dating-stamp like" style={{ opacity: fly === "like" ? 1 : likeOpacity }}>LIKE</div>
      <div className="dating-stamp pass" style={{ opacity: fly === "pass" ? 1 : passOpacity }}>PASS</div>
      {children}
    </div>
  );
}
