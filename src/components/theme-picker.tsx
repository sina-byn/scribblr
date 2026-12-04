import { useTheme } from '../hooks/use-theme.ts';
import { Icon } from './icon.tsx';

export function ThemePicker() {
  const { preference, chooseTheme } = useTheme();

  return (
    <label className='theme-picker'>
      <Icon
        name={preference === 'system' ? 'monitor' : preference === 'dark' ? 'moon' : 'sun'}
        size={15}
      />
      <span className='sr-only'>Site theme</span>
      <select value={preference} onChange={event => chooseTheme(event.target.value)}>
        <option value='system'>System</option>
        <option value='light'>Light</option>
        <option value='dark'>Dark</option>
      </select>
    </label>
  );
}
