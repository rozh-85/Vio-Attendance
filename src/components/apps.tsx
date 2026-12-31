import type { ReactElement, SVGProps } from 'react';
import {
  Box,
  Building,
  CalendarDays,
  Clock,
  DollarSign,
  Download,
  FileText,
  Home,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  Settings,
  Tag,
  TrendingUp,
  User,
  UserPlus,
  Users,
  Wallet,
} from './icons';
import { paths } from '@/routes';
import { POS_OPEN } from '@/services/pos/open';
import type { HrTab } from '@/services/hr/navigation';

type Icon = (p: SVGProps<SVGSVGElement>) => ReactElement;

/**
 * Every page of the admin area, as a square on Home. The same list
 * names the page in the top bar, so the two never disagree.
 */
export interface AppTile {
  id: string;
  to: string;
  label: string;
  /** One line under the name. */
  about: string;
  icon: Icon;
  /** Its square on Home from a tablet up: small 1×1, wide 2×1, big 2×2. */
  size: 'small' | 'wide' | 'big';
  group: 'attendance' | 'people' | 'owner';
  /** Only after the owner password, like the pages themselves. */
  owner?: boolean;
  /** Switched off for now: on the list, but it does not open. */
  closed?: boolean;
  /** Pages that belong to this one besides `to` itself. */
  under?: string[];
}

export const APP_GROUPS: { id: AppTile['group']; label: string; about: string }[] = [
  { id: 'attendance', label: 'Attendance', about: 'Check-in sessions, reports and leave' },
  { id: 'people', label: 'People', about: 'The HR building and its rooms' },
  { id: 'owner', label: 'Owner area', about: 'Sales, profit and private reports' },
];

export const APPS: AppTile[] = [
  {
    id: 'attendance',
    to: paths.dashboard,
    label: 'Attendance',
    about: 'Sessions and QR codes',
    icon: Home,
    size: 'big',
    group: 'attendance',
    under: ['/session/'],
  },
  { id: 'employees', to: paths.employees, label: 'Employee report', about: 'One person’s history', icon: Search, size: 'small', group: 'attendance' },
  { id: 'leave', to: paths.leave, label: 'Leave', about: 'Days off', icon: CalendarDays, size: 'small', group: 'attendance' },
  {
    id: 'locations',
    to: paths.checkInLocations,
    label: 'Check-in locations',
    about: 'Check-ins away from work',
    icon: MapPin,
    size: 'wide',
    group: 'attendance',
  },
  {
    id: 'hr',
    to: paths.hr,
    label: 'HR building',
    about: 'All 11 rooms: people, time, hiring',
    icon: Building,
    size: 'big',
    group: 'people',
  },
  {
    id: 'profit',
    to: paths.profit,
    label: 'Profit',
    about: 'Sales − goods − sponsors',
    icon: TrendingUp,
    size: 'big',
    group: 'owner',
    owner: true,
  },
  {
    id: 'voice',
    to: paths.voiceRooms,
    label: 'Employee voice',
    about: 'What they think, with no name',
    icon: MessageSquare,
    size: 'big',
    group: 'owner',
    owner: true,
  },
  {
    id: 'orders',
    to: paths.socialOrders,
    label: 'Social media orders',
    about: 'Every seller’s orders',
    icon: Wallet,
    size: 'small',
    group: 'owner',
    owner: true,
  },
  { id: 'products', to: paths.profitModels, label: 'Products', about: 'Models and costs', icon: Tag, size: 'small', group: 'owner', owner: true },
  { id: 'devices', to: paths.devices, label: 'Shared phones', about: 'One phone, many names', icon: Phone, size: 'small', group: 'owner', owner: true },
  { id: 'posReport', to: paths.posReport, label: 'POS report', about: 'What the till sold, and its prices', icon: FileText, size: 'wide', group: 'owner', owner: true },
  { id: 'pos', to: paths.pos, label: 'Point of sale', about: 'The till, open with its link', icon: DollarSign, size: 'small', group: 'owner', owner: true, closed: !POS_OPEN },
  { id: 'posStock', to: paths.posStock, label: 'Stock', about: 'How many are left of each item', icon: Box, size: 'small', group: 'owner', owner: true },
  { id: 'gashben', to: paths.gashbenReport, label: 'Gashben places', about: 'Places and their orders', icon: Building, size: 'small', group: 'owner', owner: true },
];

/** The busiest HR rooms, as shortcuts into the building from Home. */
export const HR_SHORTCUTS: { tab: HrTab; about: string; size: AppTile['size'] }[] = [
  { tab: 'people', about: 'Everyone on staff', size: 'small' },
  { tab: 'time', about: 'Shifts and timesheets', size: 'small' },
  { tab: 'leave', about: 'Requests and holidays', size: 'wide' },
];

/** One icon per HR room, the same in the lobby, the corridor and on Home. */
export const HR_ROOM_ICONS: Record<HrTab, Icon> = {
  overview: Home,
  people: Users,
  'employee-details': User,
  organization: Building,
  time: Clock,
  leave: CalendarDays,
  hiring: FileText,
  interviews: UserPlus,
  locations: MapPin,
  rules: Settings,
  reports: Download,
};

/** One colour per HR floor. */
export const HR_FLOOR_COLORS: Record<string, string> = {
  People: '#3F4F8F',
  Workforce: '#2F7A57',
  Talent: '#B06A35',
  Administration: '#4B5563',
};

/** The entry a page belongs to: the longest address that matches. */
export function appFor(pathname: string): AppTile | undefined {
  const matches = APPS.filter((a) =>
    a.to === '/'
      ? pathname === '/'
      : pathname === a.to || pathname.startsWith(`${a.to}/`) || a.under?.some((u) => pathname.startsWith(u)),
  );
  // Profit's Products page sits under /rozhadmin/profit: the longer address wins.
  return matches.sort((a, b) => b.to.length - a.to.length)[0];
}
