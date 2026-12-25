"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useMounted } from "@/hooks/useMounted";
import Socials from "../socials";
import ThemeSwitcher from "../ThemeSwitcher";
import { Sheet, SheetContent } from "@/components/ui/sheet";
interface IMenu {
  title: string;
  url: string;
  count: number;
  icon: string;
}

const Nav = () => {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const mounted = useMounted();

  const menus: IMenu[] = [
    { title: "About", url: "/about", count: 0, icon: "" },
    { title: "Projects", url: "/projects", count: 0, icon: "" },
    { title: "Blog", url: "/blogs", count: 0, icon: "" },
    // { title: "Contact", url: "/contact", count: 0, icon: "" },
  ];

  const navLinks = menus.map((menu) => {
    const isActive = pathname === menu.url;
    return (
      <Link
        key={menu.title}
        href={menu.url}
        onClick={() => setIsOpen(false)}
        className={`relative px-2 py-1 font-mono text-slate-300 transition-all duration-300 ease-in-out ${
          isActive ? "opacity-100" : "opacity-60 hover:opacity-100"
        } after:absolute after:bottom-0 after:left-0 after:h-[2px] after:w-full after:origin-bottom-right after:scale-x-0 after:bg-red-500 after:transition-transform after:duration-300 after:ease-in-out ${
          isActive
            ? "after:origin-bottom-left after:scale-x-100"
            : "hover:after:origin-bottom-left hover:after:scale-x-100"
        }`}
      >
        {menu.title}
      </Link>
    );
  });

  return (
    <>
      {/* Desktop Navigation */}
      <div className="navbar relative ml-auto hidden gap-3 text-sm md:absolute md:ml-0 md:flex md:w-auto md:rounded-full md:bg-stone-950 md:px-5 md:py-2">
        {navLinks}
      </div>

      {/* Mobile Menu Button */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="ml-auto block rounded-full bg-stone-950 p-2 text-slate-300 md:hidden"
        aria-label="Open menu"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={1.5}
          stroke="currentColor"
          className="h-6 w-6"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"
          />
        </svg>
      </button>

      {/* Mobile Menu Sheet */}
      {mounted && (
        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetContent side="right" className="w-3/4 sm:max-w-sm">
            {/* Accessible Name and Description (Visually Hidden) */}
            <h2 id="sheet-title-right" className="sr-only">
              Menu
            </h2>
            <p id="sheet-description-right" className="sr-only">
              Main navigation links and options
            </p>

            {/* Navigation Links */}
            <div className="flex flex-1 flex-col items-center justify-center gap-4 py-12">
              {navLinks}
            </div>

            {/* Bottom Section */}
            <div className="flex flex-col items-center gap-4 p-4">
              <Socials />
              <ThemeSwitcher />
            </div>
          </SheetContent>
        </Sheet>
      )}
    </>
  );
};

export default Nav;
