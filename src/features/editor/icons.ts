import {
  AlertTriangle, Bell, BookOpen, Bookmark, Briefcase, Calendar, Check, CircleHelp, Clock, Cloud, Code, Flag, Globe, Heart,
  Home, Image as ImageIcon, Info, Key, Lightbulb, Link2, Lock, Mail, MapPin, MessageSquare, Phone, Rocket, Settings, Star,
  Target, ThumbsUp, TrendingUp, User, Users, Wrench, Zap,
  type LucideIcon,
} from 'lucide-react'

/** Curated Lucide set offered by the "Icons" tab (kept small on purpose — no full icon-pack bundle). */
export const lucideIcons: Record<string, LucideIcon> = {
  AlertTriangle, Bell, BookOpen, Bookmark, Briefcase, Calendar, Check, CircleHelp, Clock, Cloud, Code, Flag, Globe, Heart,
  Home, Image: ImageIcon, Info, Key, Lightbulb, Link2, Lock, Mail, MapPin, MessageSquare, Phone, Rocket, Settings, Star,
  Target, ThumbsUp, TrendingUp, User, Users, Wrench, Zap,
}

export const emojiGroups: Array<{ label: string; items: string[] }> = [
  { label: 'Status', items: ['✅', '❌', '⚠️', '❓', '❗', '⭐', '🔥', '💡', '🚩', '⏳', '🔒', '🔔'] },
  { label: 'Work', items: ['📌', '📅', '📎', '📝', '📊', '📈', '💼', '🧭', '🎯', '🚀', '🛠️', '🧪'] },
  { label: 'People', items: ['👍', '👎', '👏', '🙌', '🤝', '👀', '🧠', '💬', '😀', '🙂', '😎', '🤔'] },
  { label: 'Nature & fun', items: ['🌱', '🌳', '🌊', '☀️', '🌙', '🎉', '🎁', '🏆', '❤️', '💎', '🍀', '🎵'] },
]
