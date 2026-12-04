import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Plus, Search, Users } from "lucide-react";
import { api } from "../api/client";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { Input } from "../components/Input";
import { Skeleton } from "../components/Skeleton";
import { useApp } from "../state/AppContext";

function initials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export const KhataPage: React.FC = () => {
  const { dashboard, refreshState } = useApp();
  const [query, setQuery] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [shopName, setShopName] = useState("");
  const [phone, setPhone] = useState("");
  const [creditLimit, setCreditLimit] = useState("5000");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const customers = useMemo(() => {
    const list = dashboard?.customers || [];
    if (!query.trim()) return list;
    const q = query.toLowerCase();
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.shop_name.toLowerCase().includes(q) ||
        c.phone.includes(q)
    );
  }, [dashboard?.customers, query]);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.createCustomer({
        name,
        shop_name: shopName,
        phone,
        credit_limit: Number(creditLimit),
        opening_balance: Number(openingBalance),
      });
      setName("");
      setShopName("");
      setPhone("");
      setCreditLimit("5000");
      setOpeningBalance("0");
      setShowAdd(false);
      await refreshState();
    } catch (err: any) {
      setError(err.message || "Could not add customer.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Khata</h1>
          <p className="text-sm text-ink-secondary">
            Customer credit balances and append-only ledger statements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-secondary pointer-events-none"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customers..."
              aria-label="Search customers"
              className="w-full rounded-2xl border border-hairline bg-surface pl-10 pr-4 py-2.5 text-sm text-ink placeholder:text-ink-secondary/60 focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <Button variant="primary" size="sm" onClick={() => setShowAdd(!showAdd)}>
            <Plus size={15} />
            Add customer
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/20 px-4 py-3 text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {showAdd && (
        <Card className="p-6 space-y-4">
          <h2 className="text-base font-semibold">Add new customer</h2>
          <form onSubmit={handleAddCustomer} className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Customer name"
              placeholder="e.g. Suresh Verma"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Input
              label="Shop / address"
              placeholder="Verma Provision, Market Road"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
            />
            <Input
              label="Phone"
              placeholder="+91 98111 22334"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
            <Input
              label="Credit limit (₹)"
              type="number"
              min="1"
              value={creditLimit}
              onChange={(e) => setCreditLimit(e.target.value)}
              required
            />
            <Input
              label="Opening balance (₹)"
              type="number"
              min="0"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              required
            />
            <div className="sm:col-span-3 flex gap-2">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Saving..." : "Save customer"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {!dashboard ? (
        <Card className="p-6 space-y-4">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </Card>
      ) : customers.length === 0 ? (
        <Card className="p-12 text-center space-y-2">
          <Users size={28} className="mx-auto text-ink-secondary opacity-60" />
          <p className="text-sm font-medium">No matching customers</p>
          <p className="text-xs text-ink-secondary">Try another name or clear your search filter.</p>
        </Card>
      ) : (
        <Card className="divide-y divide-hairline overflow-hidden">
          {customers.map((c) => {
            const owed = c.balance > 0;
            return (
              <Link
                key={c.id}
                to={`/app/khata/${c.id}`}
                className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent/10 text-accent font-semibold text-sm">
                    {initials(c.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-ink truncate">{c.name}</p>
                    <p className="text-xs text-ink-secondary truncate">{c.shop_name}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p
                      className={`text-sm font-semibold tabular-nums ${
                        owed
                          ? "text-red-600 dark:text-red-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {owed ? `₹${c.balance.toFixed(0)}` : "Settled"}
                    </p>
                    <p className="text-[11px] text-ink-secondary">
                      Limit ₹{c.credit_limit.toFixed(0)}
                    </p>
                  </div>
                  <ChevronRight size={16} className="text-ink-secondary" />
                </div>
              </Link>
            );
          })}
        </Card>
      )}
    </div>
  );
};
