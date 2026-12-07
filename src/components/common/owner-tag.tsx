/** Who a sender account belongs to: you, your company/platform (shared), or — for admins — one of your users. */
export function OwnerTag({ shared, mine, admin }: { shared?: boolean; mine?: boolean; admin: boolean }) {
  if (mine) return <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-700">Yours</span>;
  if (shared) return <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">Shared</span>;
  if (admin) return <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">User&apos;s own</span>;
  return null;
}
