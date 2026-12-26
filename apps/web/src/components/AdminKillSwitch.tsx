import type { ReactNode } from "react";

type Props = {
  checked: boolean;
  status: string;
  tone: "live" | "paused" | "on" | "off";
  title: string;
  helper: ReactNode;
  onChange: (checked: boolean) => void;
};

export function AdminKillSwitch({ checked, status, tone, title, helper, onChange }: Props) {
  return (
    <label className={`royal-kill-switch is-${tone}`}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        <span className="royal-kill-switch-title">
          <strong>{title}</strong>
          <span className={`royal-kill-pill ${tone}`}>{status}</span>
        </span>
        <span className="muted">{helper}</span>
      </span>
    </label>
  );
}
