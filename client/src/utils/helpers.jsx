export const TAGS = [
  'All',
  'Academics',
  'Coding and programming',
  'Career guidance',
  'Internships',
  'Placements',
  'Hackathons',
  'College events',
  'Campus life',
  'General questions',
  'Academic Help',
  'Course Advice',
  'Events',
  'General',
];

export const TAG_COLORS = {
  Academics: 'badge-accent',
  'Coding and programming': 'badge-success',
  'Career guidance': 'badge-accent',
  Internships: 'badge-success',
  Placements: 'badge-accent',
  Hackathons: 'badge-warning',
  'College events': 'badge-warning',
  'Campus life': 'badge-neutral',
  'General questions': 'badge-neutral',
  'Academic Help': 'badge-accent',
  'Course Advice': 'badge-success',
  Events: 'badge-warning',
  General: 'badge-neutral',
};

export function timeAgo(timestamp) {
  if (!timestamp) return 'recently';
  const now = Date.now();
  const date = new Date(timestamp);
  const diffInMinutes = Math.floor((now - date.getTime()) / 60000);

  if (diffInMinutes < 1) return 'just now';
  if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h ago`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 30) return `${diffInDays}d ago`;
  return date.toLocaleDateString();
}

export function getInitial(name) {
  if (!name) return '?';
  return name.trim().charAt(0).toUpperCase();
}

export function formatBadgeCount(count) {
  const num = Number(count) || 0;
  if (num <= 0) return null;
  if (num > 99) return '99+';
  return String(num);
}

export function formatPurchaseStatus(status) {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'approved':
      return 'Accepted';
    case 'rejected':
      return 'Rejected';
    case 'cancelled':
      return 'Cancelled';
    case 'completed':
      return 'Completed';
    default:
      return status || 'Unknown';
  }
}
