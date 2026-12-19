import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Menu, QrCode, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export const PublicHeader: React.FC = () => {
  const { user, profile, isStaff } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { label: 'Catalogue', to: '/catalogue' },
    { label: 'Studio', to: '/studio' },
    { label: 'CRM', to: '/crm' },
    { label: 'Reports', to: '/reports' },
    { label: 'Admin', to: '/admin' },
  ];

  const isActive = (path: string) =>
    location.pathname === path || (path !== '/' && location.pathname.startsWith(path));

  const dispatchTool = (name: string) => {
    window.dispatchEvent(new CustomEvent(name));
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E5E2DC] no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Single-line display wordmark */}
        <Link
          to="/catalogue"
          className="font-display text-2xl font-semibold tracking-tight text-[#18181B] whitespace-nowrap shrink-0"
        >
          Pietra Atelier
        </Link>

        {/* Zone 2: Clean single-line text nav links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#52525B]">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`whitespace-nowrap shrink-0 py-1 transition-colors border-b ${
                isActive(item.to)
                  ? 'text-[#18181B] border-[#B08D57]'
                  : 'border-transparent hover:text-[#18181B] hover:border-[#D6D2C9]'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Zone 3: Quick tools + primary action */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => dispatchTool('pietra:open-palette')}
            aria-label="Quick search (Ctrl+K)"
            title="Quick Search (Ctrl+K)"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#52525B] hover:text-[#18181B] hover:bg-[#F2F0EB]"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => dispatchTool('pietra:open-scanner')}
            aria-label="Scan slab QR code"
            title="Scan QR Code"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#52525B] hover:text-[#18181B] hover:bg-[#F2F0EB]"
          >
            <QrCode className="w-4 h-4" />
          </button>
          {user && isStaff && (
            <button
              type="button"
              onClick={() => dispatchTool('pietra:open-notifications')}
              aria-label="Action alerts"
              title="Action Alerts"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-[#52525B] hover:text-[#18181B] hover:bg-[#F2F0EB]"
            >
              <Bell className="w-4 h-4" />
            </button>
          )}

          {user && isStaff ? (
            <Link
              to={profile?.role === 'SALES_REP' ? '/crm' : '/admin'}
              className="hidden sm:inline-flex items-center ml-1 px-4 py-2 text-xs font-medium bg-[#18181B] text-white rounded-md hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              Workspace
            </Link>
          ) : (
            <Link
              to="/login"
              className="hidden sm:inline-flex items-center ml-1 px-4 py-2 text-xs font-medium bg-[#18181B] text-white rounded-md hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </Link>
          )}

          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center text-[#18181B]"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-[#E5E2DC] bg-white px-4 py-4 space-y-2">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className="block py-2.5 text-sm font-medium text-[#18181B] border-b border-[#F2F0EB]"
            >
              {item.label}
            </Link>
          ))}
          <Link
            to="/seller"
            onClick={() => setMobileOpen(false)}
            className="block py-2.5 text-sm font-medium text-[#52525B] border-b border-[#F2F0EB]"
          >
            Seller Showroom
          </Link>
          <Link
            to="/compare"
            onClick={() => setMobileOpen(false)}
            className="block py-2.5 text-sm font-medium text-[#52525B] border-b border-[#F2F0EB]"
          >
            Compare Slabs
          </Link>
          <Link
            to={user && isStaff ? '/admin' : '/login'}
            onClick={() => setMobileOpen(false)}
            className="block w-full text-center py-2.5 mt-2 bg-[#18181B] text-white text-sm font-medium rounded-md"
          >
            {user && isStaff ? 'Open Workspace' : 'Staff Sign In'}
          </Link>
        </div>
      )}
    </header>
  );
};
