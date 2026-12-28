import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type MemberActionId =
  | "profile"
  | "timeline"
  | "preview"
  | "notify"
  | "warn"
  | "suspend"
  | "unsuspend"
  | "ban"
  | "unban"
  | "delete"
  | "reset-sessions"
  | "grant"
  | "extend"
  | "revoke"
  | "verified"
  | "background"
  | "role"
  | "tag"
  | "note"
  | "verify-approve"
  | "verify-reject"
  | "reports"
  | "bookings"
  | "listings"
  | "payments"
  | "payouts";

const ACTIONS: Array<{ id: MemberActionId; label: string; danger?: boolean }> = [
  { id: "profile", label: "View profile" },
  { id: "timeline", label: "View timeline" },
  { id: "preview", label: "Preview as user" },
  { id: "notify", label: "Message / notify" },
  { id: "warn", label: "Warn" },
  { id: "suspend", label: "Suspend", danger: true },
  { id: "unsuspend", label: "Unsuspend" },
  { id: "ban", label: "Ban / block", danger: true },
  { id: "unban", label: "Unban" },
  { id: "reset-sessions", label: "Reset sessions" },
  { id: "grant", label: "Grant membership" },
  { id: "extend", label: "Extend membership" },
  { id: "revoke", label: "Revoke membership" },
  { id: "verified", label: "Toggle verified badge" },
  { id: "background", label: "Toggle background-checked badge" },
  { id: "role", label: "Toggle admin role" },
  { id: "tag", label: "Add tag" },
  { id: "note", label: "Add note" },
  { id: "verify-approve", label: "Approve verification" },
  { id: "verify-reject", label: "Reject verification" },
  { id: "reports", label: "View reports" },
  { id: "bookings", label: "View bookings" },
  { id: "listings", label: "View listings" },
  { id: "payments", label: "View payments" },
  { id: "payouts", label: "View payouts" },
  { id: "delete", label: "Delete account", danger: true },
];

export function isProtectedTesterEmail(email: string) {
  return /^tester(0[1-9]|1[0-5])@playbunny\.app$/i.test(email.trim());
}

export function AdminMemberActions({
  memberName,
  memberEmail,
  suspended,
  banned,
  disabled,
  onAction,
}: {
  memberName: string;
  memberEmail: string;
  suspended?: boolean;
  banned?: boolean;
  disabled?: boolean;
  onAction: (action: MemberActionId) => void;
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, maxHeight: 320 });
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const protectedTester = isProtectedTesterEmail(memberEmail);

  function placeMenu() {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const width = Math.min(260, window.innerWidth - 16);
    const dock = document.querySelector(".owner-os-dock")?.getBoundingClientRect();
    const floor = Math.min(window.innerHeight - 8, (dock?.top ?? window.innerHeight) - 8);
    const spaceBelow = floor - rect.bottom - 4;
    const spaceAbove = rect.top - 12;
    const openUp = spaceBelow < 240 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(160, Math.min(420, openUp ? spaceAbove : Math.max(spaceBelow, 160)));
    const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8);
    let top = openUp ? Math.max(8, rect.top - maxHeight - 4) : rect.bottom + 4;
    if (top + maxHeight > floor) top = Math.max(8, floor - maxHeight);
    setCoords({ top, left, maxHeight });
  }

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }
      if (!menuRef.current) return;
      const items = Array.from(menuRef.current.querySelectorAll<HTMLButtonElement>("[role='menuitem']"));
      if (!items.length) return;
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = event.key === "ArrowDown"
          ? items[(index + 1 + items.length) % items.length]
          : items[(index - 1 + items.length) % items.length];
        next?.focus({ preventScroll: true });
        next?.scrollIntoView({ block: "nearest" });
      }
      if (event.key === "Home") {
        event.preventDefault();
        items[0]?.focus({ preventScroll: true });
      }
      if (event.key === "End") {
        event.preventDefault();
        items[items.length - 1]?.focus({ preventScroll: true });
      }
    }
    function onPageScroll(event: Event) {
      if (menuRef.current?.contains(event.target as Node)) return;
      placeMenu();
    }
    function onResize() {
      placeMenu();
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onPageScroll, true);
    const first = menuRef.current?.querySelector<HTMLButtonElement>("[role='menuitem']");
    first?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onPageScroll, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    placeMenu();
  }, [open]);

  const menu = open
    ? createPortal(
        <div
          ref={menuRef}
          className="admin-member-menu"
          role="menu"
          aria-label={`Member actions for ${memberName}`}
          style={{ top: coords.top, left: coords.left, maxHeight: coords.maxHeight }}
        >
          {ACTIONS.filter((action) => {
            if (action.id === "suspend" && suspended) return false;
            if (action.id === "unsuspend" && !suspended) return false;
            if (action.id === "ban" && banned) return false;
            if (action.id === "unban" && !banned) return false;
            if (protectedTester && ["suspend", "ban", "delete", "reset-sessions"].includes(action.id)) return false;
            return true;
          }).map((action) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              className={action.danger ? "danger" : ""}
              onClick={() => {
                setOpen(false);
                onAction(action.id);
              }}
            >
              {action.label}
            </button>
          ))}
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="admin-member-actions" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="admin-member-kebab"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Actions for ${memberName}`}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        ⋮
      </button>
      {menu}
    </div>
  );
}
