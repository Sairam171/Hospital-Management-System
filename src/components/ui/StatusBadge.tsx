import { cn } from "@/lib/utils";

type BadgeVariant =
  | "blue"
  | "green"
  | "amber"
  | "red"
  | "slate"
  | "indigo"
  | "teal";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  blue: "bg-clinical-50 text-clinical-700 border-clinical-200",
  green: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-700 border-amber-200",
  red: "bg-rose-50 text-rose-700 border-rose-200",
  slate: "bg-slate-100 text-slate-700 border-slate-200",
  indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
  teal: "bg-teal-50 text-teal-700 border-teal-200",
};

interface StatusBadgeProps {
  label: string;
  variant?: BadgeVariant;
  className?: string;
}

export function StatusBadge({
  label,
  variant = "slate",
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        VARIANT_CLASSES[variant],
        className
      )}
    >
      {label}
    </span>
  );
}

export function getRoleBadgeVariant(role: string): BadgeVariant {
  switch (role) {
    case "ADMIN":
      return "indigo";
    case "DOCTOR":
      return "blue";
    case "RECEPTIONIST":
      return "teal";
    case "PATIENT":
      return "green";
    default:
      return "slate";
  }
}
