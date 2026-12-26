"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Loader2 } from "lucide-react";

export function DeleteCustomerButton({ customerId, email, serviceCount }: { customerId: string; email: string; serviceCount: number }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const del = async () => {
    const warn = serviceCount > 0
      ? `\n\nThey have ${serviceCount} hosting/email service(s) — local records will be deleted (WHM cPanel accounts are NOT removed).`
      : "";
    if (!confirm(`Permanently delete customer ${email}?${warn}\n\nThis removes their account, orders, invoices and tickets. It cannot be undone.`)) return;

    setLoading(true);
    const r = await fetch(`/api/admin/customers/${customerId}`, { method: "DELETE" });
    const d = await r.json() as { success?: boolean; error?: string };
    if (!r.ok || !d.success) {
      alert(d.error ?? "Failed to delete customer.");
      setLoading(false);
      return;
    }
    router.refresh();
  };

  return (
    <button
      onClick={del}
      disabled={loading}
      className="text-slate-400 hover:text-red-600 transition-colors disabled:opacity-40"
      title="Delete customer"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
    </button>
  );
}
