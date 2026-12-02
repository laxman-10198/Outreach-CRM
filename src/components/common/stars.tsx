import { Star } from "lucide-react";

export function Stars({ rating, count }: { rating?: number; count?: number }) {
  if (rating == null) return <span className="text-xs text-muted-foreground">No rating</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm" aria-label={`Rated ${rating} out of 5`}>
      <span className="flex">
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} className={i <= Math.round(rating) ? "size-3.5 fill-amber-400 text-amber-400" : "size-3.5 text-slate-300"} />
        ))}
      </span>
      <span className="font-medium text-slate-700">{rating.toFixed(1)}</span>
      {count != null && <span className="text-muted-foreground">({count.toLocaleString()})</span>}
    </span>
  );
}
