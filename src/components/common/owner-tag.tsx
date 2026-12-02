/** "Shared" for the Super Admin's senders, "Yours" for the user's own. */
export function OwnerTag({ shared, mine, superAdmin }: { shared?: boolean; mine?: boolean; superAdmin: boolean }) {
  if (superAdmin) return shared ? null : <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">User&apos;s own</span>;
  if (mine) return <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-700">Yours</span>;
  if (shared) return <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">Shared</span>;
  return null;
}
