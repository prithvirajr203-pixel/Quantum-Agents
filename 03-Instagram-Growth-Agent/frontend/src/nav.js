import { Activity, Film, BarChart3, ClipboardCheck, FileText, FlaskConical, FileSearch, Hash, History, Images, LayoutDashboard, MessageCircle, Rocket, ScanSearch, Send, Share2, Swords, UserPlus, Users } from 'lucide-react';

export const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, seed: 'yge-overview-city', blurb: 'Profile, growth and performance at a glance' },
  { to: '/posts', label: 'Instagram Posts', icon: Images, seed: 'yge-posts-gallery', blurb: 'Every post with its ID and metrics' },
  { to: '/selected', label: 'Selected Post Analysis', icon: ScanSearch, seed: 'yge-selected-lens', blurb: 'Pick a post and run all 10 agents' },
  { to: '/post-analysis', label: 'Post Analysis', icon: FileSearch, seed: 'yge-analysis-desk', blurb: 'Quality, caption and visual review', step: 'post_analysis' },
  { to: '/reel-analysis', label: 'Reel Analysis', icon: Film, seed: 'yge-reels-studio', blurb: 'Gemini watches the Reel: hook, scenes, audio' },
  { to: '/audience', label: 'Audience Discovery', icon: Users, seed: 'yge-audience-crowd', blurb: 'Who this post speaks to', step: 'audience' },
  { to: '/hashtags', label: 'Hashtag Research', icon: Hash, seed: 'yge-hashtag-neon', blurb: 'Hashtags and keywords that fit', step: 'hashtags' },
  { to: '/competitors', label: 'Competitor Research', icon: Swords, seed: 'yge-competitor-chess', blurb: 'Content gaps and opportunities', step: 'competitors' },
  { to: '/engagement', label: 'Engagement', icon: MessageCircle, seed: 'yge-engagement-talk', blurb: 'Comments and reply suggestions', step: 'engagement' },
  { to: '/distribution', label: 'Content Distribution', icon: Share2, seed: 'yge-distribution-roads', blurb: 'Where and when to share', step: 'distribution' },
  { to: '/follower-growth', label: 'Follower Growth', icon: UserPlus, seed: 'yge-followers-mountain', blurb: 'Organic follower plan', step: 'growth' },
  { to: '/analytics', label: 'Analytics', icon: BarChart3, seed: 'yge-analytics-skyline', blurb: 'Reach, likes, shares and saves', step: 'analytics' },
  { to: '/optimization', label: 'Growth Optimization', icon: Rocket, seed: 'yge-optimize-sunrise', blurb: 'One unified growth strategy', step: 'optimization' },
  { to: '/master', label: 'Master Growth Report', icon: ClipboardCheck, seed: 'yge-master-summit', blurb: 'Final report for human approval', step: 'master' },
  { to: '/reports', label: 'Daily Reports', icon: FileText, seed: 'yge-reports-notebook', blurb: 'Morning briefing and evening report' },
  { to: '/experiments', label: 'Growth Experiments', icon: FlaskConical, seed: 'yge-experiments-lab', blurb: 'Test an idea, measure the result' },
  { to: '/history', label: 'Workflow History', icon: History, seed: 'yge-history-library', blurb: 'Every run, its status and time' },
  { to: '/automation', label: 'Automation Monitoring', icon: Activity, seed: 'yge-automation-control', blurb: 'Health, schedule, settings and audit log' },
  { to: '/studio', label: 'Posting Agent', icon: Send, seed: 'yge-posting-studio', blurb: 'Write captions & hashtags for the selected post, approve, and publish' },
];