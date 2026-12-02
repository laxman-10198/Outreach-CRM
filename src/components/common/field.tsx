import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Label + control + validation message, for React Hook Form fields. */
export function Field({ label, error, hint, children, className, htmlFor, required }: { label: string; error?: string; hint?: string; children: React.ReactNode; className?: string; htmlFor?: string; required?: boolean }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-[13px] font-medium text-slate-700">
        {label}
        {required && <span className="text-rose-500">*</span>}
      </Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
