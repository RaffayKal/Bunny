import { useEffect, useMemo, useRef, useState } from "react";

export type AdminNavItem = { id: string; label: string };
export type AdminNavGroup = { id: string; label: string; items: AdminNavItem[] };

export function AdminSectionNav({
  overview,
  groups,
  currentId,
  currentLabel,
  open,
  onOpenChange,
  onSelect,
}: {
  overview: AdminNavItem;
  groups: AdminNavGroup[];
  currentId: string;
  currentLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const filteredGroups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return groups
      .map((group) => ({
        ...group,
        items: needle
          ? group.items.filter((item) => item.label.toLowerCase().includes(needle) || group.label.toLowerCase().includes(needle))
          : group.items,
      }))
      .filter((group) => group.items.length > 0);
  }, [groups, query]);

  const flatItems = useMemo(() => {
    const items = [overview];
    for (const group of filteredGroups) {
      if (!collapsed[group.id] || query.trim()) items.push(...group.items);
    }
    return items;
  }, [collapsed, filteredGroups, overview, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(Math.max(0, flatItems.findIndex((item) => item.id === currentId)));
    const timer = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) onOpenChange(false);
    }
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open, onOpenChange]);

  function choose(id: string) {
    onSelect(id);
    onOpenChange(false);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!open && (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      onOpenChange(true);
      return;
    }
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onOpenChange(false);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(flatItems.length - 1, index + 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(0, flatItems.length - 1));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const item = flatItems[activeIndex];
      if (item) choose(item.id);
    }
  }

  return (
    <div className="admin-section-nav" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="admin-section-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Control Center sections"
        onClick={() => onOpenChange(!open)}
      >
        <span>
          <span className="muted">Section</span>
          <strong>{currentLabel}</strong>
        </span>
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div className="admin-section-menu" role="listbox" aria-label="Control Center sections">
          <input
            ref={searchRef}
            className="admin-section-search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            placeholder="Filter sections"
            aria-label="Filter Control Center sections"
          />
          <button
            type="button"
            role="option"
            aria-selected={currentId === overview.id}
            className={`admin-section-item pinned${currentId === overview.id ? " active" : ""}${flatItems[activeIndex]?.id === overview.id ? " focused" : ""}`}
            onClick={() => choose(overview.id)}
          >
            {overview.label}
          </button>
          <div className="admin-section-scroll">
            {filteredGroups.map((group) => {
              const isCollapsed = Boolean(collapsed[group.id]) && !query.trim();
              return (
                <div key={group.id} className="admin-section-group">
                  <button
                    type="button"
                    className="admin-section-group-toggle"
                    aria-expanded={!isCollapsed}
                    onClick={() => setCollapsed((current) => ({ ...current, [group.id]: !current[group.id] }))}
                  >
                    <span>{group.label}</span>
                    <span aria-hidden="true">{isCollapsed ? "+" : "−"}</span>
                  </button>
                  {isCollapsed
                    ? null
                    : group.items.map((item) => {
                        const focused = flatItems[activeIndex]?.id === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="option"
                            aria-selected={currentId === item.id}
                            className={`admin-section-item${currentId === item.id ? " active" : ""}${focused ? " focused" : ""}`}
                            onClick={() => choose(item.id)}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                </div>
              );
            })}
            {filteredGroups.length === 0 ? <p className="muted">No matching sections.</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
