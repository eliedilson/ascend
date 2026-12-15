import { Award, BookOpen, CalendarCheck, Coins, Dumbbell, Flame, Footprints, HandHeart, Hexagon, Moon, Mountain, Orbit, Sparkles, Users, Wallet, type LucideIcon } from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  footprints: Footprints,
  flame: Flame,
  calendar: CalendarCheck,
  "book-open": BookOpen,
  coins: Coins,
  wallet: Wallet,
  dumbbell: Dumbbell,
  moon: Moon,
  sparkles: Sparkles,
  "hand-heart": HandHeart,
  users: Users,
  mountain: Mountain,
  hexagon: Hexagon,
  orbit: Orbit,
};

export function BadgeIcon({ icon, size = 20, className }: { icon: string; size?: number; className?: string }) {
  const Icon = ICONS[icon] ?? Award;
  return <Icon size={size} className={className} aria-hidden />;
}
