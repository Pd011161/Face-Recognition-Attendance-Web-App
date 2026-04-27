"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { name: "🎯 Live Detect", href: "/" },
  { name: "📋 Watchlist", href: "/images-management" },
  { name: "🚨 Alert Log", href: "/attendance-management" },
];

export default function Navbar() {
  const pathname = usePathname();

  return (
    <nav className="w-full px-5 py-3 bg-slate-950/95 backdrop-blur border-b border-slate-800 flex items-center z-20 sticky top-0">
      <div className="flex items-center gap-2 mr-8">
        <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-red-500 to-orange-500 grid place-items-center text-lg shadow-lg shadow-red-500/30">
          🎯
        </div>
        <div className="leading-tight">
          <div className="text-lg font-black tracking-wider text-slate-100">
            SENTINEL <span className="text-red-500">VISION</span>
          </div>
          <div className="text-[10px] text-slate-500 tracking-wide">Surveillance System</div>
        </div>
      </div>
      <div className="flex gap-1">
        {navItems.map((item) => {
          const active = pathname === item.href;
          return (
            <Link key={item.href} href={item.href}
              className={`px-3.5 py-1.5 rounded-lg font-semibold text-sm transition ${
                active
                  ? "bg-red-600/20 text-red-400 border border-red-600/40"
                  : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              }`}>
              {item.name}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}