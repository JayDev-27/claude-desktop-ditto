import { useEffect, useRef, type ReactNode } from "react";
import { X, Check } from "lucide-react";
export function Mark({ size = 23 }: { size?: number }) {
  return (
    <svg
      className="mark"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="currentColor"
    >
      {[4, 17].flatMap((x) =>
        [6, 18].map((y) => (
          <rect key={x + "," + y} x={x} y={y} width="11" height="8" rx="4" />
        )),
      )}
    </svg>
  );
}
export function IconButton({
  label,
  onClick,
  children,
  active = false,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={"iconbutton " + (active ? "selected" : "")}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
  full = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  full?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"modal " + (wide ? "wide " : "") + (full ? "full" : "")}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const b = ref.current!.getBoundingClientRect();
          if (
            e.clientX < b.left ||
            e.clientX > b.right ||
            e.clientY < b.top ||
            e.clientY > b.bottom
          )
            close();
        }
      }}
    >
      <div className="modal-head">
        <strong>{title}</strong>
        <IconButton label="Close dialog" onClick={close}>
          <X />
        </IconButton>
      </div>
      {children}
    </dialog>
  );
}
export function Toggle({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      className={"toggle " + (value ? "on" : "")}
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => onChange(!value)}
    >
      <i />
    </button>
  );
}
export function Row({
  name,
  help,
  children,
}: {
  name: string;
  help?: string;
  children: ReactNode;
}) {
  return (
    <div className="row">
      <div>
        <strong>{name}</strong>
        {help && <small>{help}</small>}
      </div>
      <div className="row-end">{children}</div>
    </div>
  );
}
export function Empty({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function Choice({
  checked,
  children,
  onClick,
}: {
  checked: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className={"choice " + (checked ? "chosen" : "")} onClick={onClick}>
      {children}
      {checked && <Check size={15} />}
    </button>
  );
}
