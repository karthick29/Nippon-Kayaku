'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Database, History, KeyRound, SlidersHorizontal, Users } from 'lucide-react';
import { cx } from '@/lib/cn';
import type { Permission, Role } from '@/lib/types';
import { can } from '@/server/rbac';

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  exact?: boolean;
  /** Shown only to roles that hold this permission. The page itself checks it too. */
  permission?: Permission;
}

const ITEMS: NavItem[] = [
  { href: '/settings', label: 'Preferences', icon: <SlidersHorizontal size={15} />, exact: true },
  { href: '/settings/users', label: 'Users', icon: <Users size={15} />, permission: 'user:manage' },
  { href: '/settings/roles', label: 'Roles & Permissions', icon: <KeyRound size={15} /> },
  { href: '/settings/master-data', label: 'Master Data', icon: <Database size={15} />, permission: 'settings:manage' },
  { href: '/settings/audit', label: 'Audit Logs', icon: <History size={15} />, permission: 'audit:read' },
];

export function SettingsNav({ role }: { role?: Role }) {
  const pathname = usePathname();
  const items = ITEMS.filter((item) => !item.permission || can(role, item.permission));

  return (
    <nav className="astra-settings__nav" aria-label="Settings sections">
      {items.map((item) => {
        const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cx('astra-nav-item', active && 'astra-nav-item--active')}
          >
            <span className="astra-nav-item__icon" aria-hidden="true">
              {item.icon}
            </span>
            <span className="astra-nav-item__label">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
