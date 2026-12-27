import { Activity, BookOpenCheck, FileText, FolderClosed, Gamepad2, Globe, GraduationCap, HardDrive, Image as ImageIcon, LayoutDashboard, Library, PanelsTopLeft, Puzzle, Settings, Trash2, UserRound, type LucideIcon } from 'lucide-react';

/** The icons named in the page registry (backend/src/content/userPages.ts). */
export const PAGE_ICONS: Record<string, LucideIcon> = {
  landing: Globe,
  dashboard: LayoutDashboard,
  storage: HardDrive,
  folders: FolderClosed,
  media: ImageIcon,
  documents: FileText,
  trash: Trash2,
  activity: Activity,
  courses: BookOpenCheck,
  classes: GraduationCap,
  knowledge: Library,
  games: Gamepad2,
  'kid-games': Puzzle,
  profile: UserRound,
  settings: Settings,
};

/** For a page whose icon isn't listed above. */
export const FALLBACK_PAGE_ICON: LucideIcon = PanelsTopLeft;
