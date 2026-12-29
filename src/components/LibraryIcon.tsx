/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  BookOpen,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Car,
  CheckSquare,
  ClipboardCheck,
  Clock,
  Compass,
  Cpu,
  Database,
  FileText,
  Flame,
  Globe,
  GraduationCap,
  Heart,
  Home,
  KeyRound,
  Layers,
  Leaf,
  MapPin,
  Music,
  Package,
  Plane,
  Shield,
  ShoppingCart,
  Star,
  Stethoscope,
  Tag,
  Truck,
  Users,
  Utensils,
  Wallet,
  Wrench,
} from 'lucide-react';
import { LibraryIconName } from '../types/database';

const ICON_MAP: Record<
  LibraryIconName,
  React.ComponentType<{ className?: string; style?: React.CSSProperties }>
> = {
  building: Building2,
  users: Users,
  checkSquare: CheckSquare,
  clipboard: ClipboardCheck,
  package: Package,
  wallet: Wallet,
  fileText: FileText,
  layers: Layers,
  calendar: Calendar,
  briefcase: Briefcase,
  compass: Compass,
  bookmark: Bookmark,
  home: Home,
  heart: Heart,
  star: Star,
  shoppingCart: ShoppingCart,
  truck: Truck,
  wrench: Wrench,
  cpu: Cpu,
  globe: Globe,
  mapPin: MapPin,
  camera: Camera,
  music: Music,
  bookOpen: BookOpen,
  graduationCap: GraduationCap,
  stethoscope: Stethoscope,
  utensils: Utensils,
  car: Car,
  plane: Plane,
  shield: Shield,
  key: KeyRound,
  tag: Tag,
  clock: Clock,
  flame: Flame,
  leaf: Leaf,
  database: Database,
};

export const LIBRARY_ICON_OPTIONS: Array<{ name: LibraryIconName; label: string }> = [
  { name: 'layers', label: 'Layers' },
  { name: 'database', label: 'Database' },
  { name: 'checkSquare', label: 'Tasks' },
  { name: 'users', label: 'People' },
  { name: 'building', label: 'Org' },
  { name: 'clipboard', label: 'Log' },
  { name: 'package', label: 'Assets' },
  { name: 'wallet', label: 'Finance' },
  { name: 'fileText', label: 'Notes' },
  { name: 'calendar', label: 'Events' },
  { name: 'briefcase', label: 'Projects' },
  { name: 'compass', label: 'Field' },
  { name: 'bookmark', label: 'Saved' },
  { name: 'home', label: 'Home' },
  { name: 'heart', label: 'Health' },
  { name: 'star', label: 'Star' },
  { name: 'shoppingCart', label: 'Orders' },
  { name: 'truck', label: 'Fleet' },
  { name: 'wrench', label: 'Support' },
  { name: 'cpu', label: 'Tech' },
  { name: 'globe', label: 'Web' },
  { name: 'mapPin', label: 'Places' },
  { name: 'camera', label: 'Photos' },
  { name: 'music', label: 'Audio' },
  { name: 'bookOpen', label: 'Books' },
  { name: 'graduationCap', label: 'Study' },
  { name: 'stethoscope', label: 'Clinic' },
  { name: 'utensils', label: 'Recipes' },
  { name: 'car', label: 'Vehicles' },
  { name: 'plane', label: 'Travel' },
  { name: 'shield', label: 'Safety' },
  { name: 'key', label: 'Keys' },
  { name: 'tag', label: 'Tags' },
  { name: 'clock', label: 'Time' },
  { name: 'flame', label: 'Habits' },
  { name: 'leaf', label: 'Nature' },
];

export function LibraryIcon({
  name,
  className = 'w-4 h-4',
  style,
}: {
  name: LibraryIconName;
  className?: string;
  style?: React.CSSProperties;
}) {
  const Icon = ICON_MAP[name] || Layers;
  return <Icon className={className} style={style} />;
}
