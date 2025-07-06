"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { name: "Check-in/out", href: "/" },
  { name: "Employees", href: "/images-management" },
  { name: "Attendance Log", href: "/attendance-management" },
];



export default function Navbar() {
  const pathname = usePathname();

  return (
    <nav className="w-full px-5 py-3 bg-white border-b border-gray-200 shadow-sm flex items-center z-20">
      <span className="text-2xl font-extrabold text-indigo-800 mr-8 tracking-tight">Face Attendance</span>
      <div className="flex gap-3">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`px-3 py-1 rounded font-medium transition
              ${
                pathname === item.href
                  ? "bg-indigo-100 text-indigo-800 shadow"
                  : "text-gray-700 hover:bg-gray-100"
              }
            `}
          >
            {item.name}
          </Link>
        ))}
      </div>
    </nav>
  );
}
