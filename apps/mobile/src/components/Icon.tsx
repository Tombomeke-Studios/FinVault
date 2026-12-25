import React from 'react';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../theme';

interface IconProps {
  name: string;
  size?: number;
  color?: string;
  style?: any;
  stroke?: number;
}

// Icons Feather doesn't ship — rendered via MaterialCommunityIcons instead.
const MCI_MAPPING: Record<string, keyof typeof MaterialCommunityIcons.glyphMap> = {
  flame: 'fire',
  faceId: 'face-recognition',
  fingerprint: 'fingerprint',
  // Feather's look-alikes were wrong here: an aperture for a QR code, a truck
  // for a taxi, a compass needle for a flight and wind for a frozen card.
  qr: 'qrcode',
  scan: 'qrcode-scan',
  car: 'car-outline',
  plane: 'airplane',
  snow: 'snowflake',
  split: 'call-split',
  swap: 'swap-vertical',
};

const MAPPING: Record<string, keyof typeof Feather.glyphMap> = {
  wifiOff: 'wifi-off',
  home: 'home',
  list: 'list',
  send: 'send',
  card: 'credit-card',
  chart: 'bar-chart-2',
  targetRing: 'target',
  settings: 'settings',
  bell: 'bell',
  search: 'search',
  plus: 'plus',
  bolt: 'zap',
  shield: 'shield',
  sparkle: 'star',
  x: 'x',
  check: 'check',
  arrowDownLeft: 'arrow-down-left',
  arrowUpRight: 'arrow-up-right',
  arrowLeft: 'arrow-left',
  arrowRight: 'arrow-right',
  chevRight: 'chevron-right',
  eye: 'eye',
  eyeOff: 'eye-off',
  download: 'download',
  laptop: 'monitor',
  lock: 'lock',
  copy: 'copy',
  logout: 'log-out',
  edit: 'edit-2',
  trash: 'trash-2',
  repeat: 'repeat',
  heart: 'heart',
  cart: 'shopping-cart',
  coffee: 'coffee',
  bag: 'shopping-bag',
  trend: 'trending-up',
  target: 'crosshair',
  clock: 'clock',
  gift: 'gift',
  globe: 'globe',
  user: 'user',
  users: 'users',
  alertTriangle: 'alert-triangle',
  info: 'info',
  calendar: 'calendar',
  file: 'file-text',
  inbox: 'inbox',
  percent: 'percent',
  moon: 'moon',
  smartphone: 'smartphone',
  grid: 'grid',
  dollarSign: 'dollar-sign',
  tag: 'tag',
  chevDown: 'chevron-down',
};

export function Icon({ name, size = 20, color = THEME.colors.text, style }: IconProps) {
  const mci = MCI_MAPPING[name];
  if (mci) return <MaterialCommunityIcons name={mci} size={size} color={color} style={style} />;
  const iconName = MAPPING[name] || 'help-circle';
  return <Feather name={iconName} size={size} color={color} style={style} />;
}
