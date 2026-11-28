import {
  ArrowUpRight, Award, BookOpen, Briefcase, Calendar, Code2, Database, ExternalLink, FileText, Globe, GraduationCap,
  Layers, Mail, MapPin, Phone, Send, Sparkles, Star, User, Zap,
} from '@lucide/vue'
import type { Component } from 'vue'
import SocialIcon from '@/components/SocialIcon.vue'

export interface NodeIconDef {
  label: string
  component: Component
  /** Set for icons rendered through SocialIcon (needs an `id` prop). */
  socialId?: 'github' | 'linkedin'
}

export const nodeIcons: Record<string, NodeIconDef> = {
  github: { label: 'GitHub', component: SocialIcon, socialId: 'github' },
  linkedin: { label: 'LinkedIn', component: SocialIcon, socialId: 'linkedin' },
  code: { label: 'Code', component: Code2 },
  mail: { label: 'Email', component: Mail },
  phone: { label: 'Phone', component: Phone },
  sparkles: { label: 'Sparkles', component: Sparkles },
  star: { label: 'Star', component: Star },
  zap: { label: 'Lightning', component: Zap },
  briefcase: { label: 'Briefcase', component: Briefcase },
  book: { label: 'Book', component: BookOpen },
  database: { label: 'Database', component: Database },
  layers: { label: 'Layers', component: Layers },
  globe: { label: 'Globe', component: Globe },
  location: { label: 'Location', component: MapPin },
  link: { label: 'External link', component: ArrowUpRight },
  'map-pin': { label: 'Map pin', component: MapPin },
  'graduation-cap': { label: 'Graduation cap', component: GraduationCap },
  award: { label: 'Award', component: Award },
  'file-text': { label: 'Document', component: FileText },
  'external-link': { label: 'Open link', component: ExternalLink },
  send: { label: 'Send', component: Send },
  calendar: { label: 'Calendar', component: Calendar },
  user: { label: 'User', component: User },
}

export function getNodeIcon(name?: string): NodeIconDef | undefined {
  return name && Object.hasOwn(nodeIcons, name) ? nodeIcons[name] : undefined
}

/** Props to bind to an icon component (adds the SocialIcon id when required). */
export function nodeIconId(name?: string): 'github' | 'linkedin' | undefined {
  return getNodeIcon(name)?.socialId
}
