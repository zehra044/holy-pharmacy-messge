import { SymbolView } from 'expo-symbols';

const icons = {
  menu: { ios: 'line.3.horizontal', android: 'menu', web: 'menu' },
  add: { ios: 'plus', android: 'add', web: 'add' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  home: { ios: 'house.fill', android: 'home', web: 'home' },
  reminders: { ios: 'bubble.left.and.bubble.right.fill', android: 'sms', web: 'sms' },
  signOut: {
    ios: 'rectangle.portrait.and.arrow.right',
    android: 'logout',
    web: 'logout',
  },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  chevron: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  phone: { ios: 'phone.fill', android: 'call', web: 'call' },
  person: { ios: 'person.crop.circle.fill', android: 'account_circle', web: 'account_circle' },
  payments: { ios: 'creditcard.fill', android: 'payments', web: 'payments' },
  credit: { ios: 'receipt.fill', android: 'receipt_long', web: 'receipt_long' },
  archive: { ios: 'archivebox', android: 'archive', web: 'archive' },
} as const;

type Props = {
  name: keyof typeof icons;
  color?: string;
  size?: number;
};

export default function AppIcon({ name, color = '#183126', size = 20 }: Props) {
  return <SymbolView name={icons[name]} tintColor={color} size={size} />;
}
