"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, Utensils, ChefHat, Package, BarChart3 } from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/sales", label: "Ventas", icon: Calendar },
  { href: "/tables", label: "Mesas", icon: Utensils },
  { href: "/kitchen", label: "Cocina", icon: ChefHat },
  { href: "/inventory", label: "Inventario", icon: Package },
  { href: "/reports", label: "Reportes", icon: BarChart3 },
];

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-card">
      <div className="flex h-16 items-center justify-between px-6">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded bg-primary text-primary-foreground">
              <Calendar className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold text-primary">RestoPro</span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors",
                    isActive
                      ? "text-primary"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-4">
          <div className="rounded-lg bg-primary px-4 py-2 text-sm">
            <span className="text-primary-foreground/80">Caja:</span>
            <span className="ml-1 font-medium text-primary-foreground">
              Abierta
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
