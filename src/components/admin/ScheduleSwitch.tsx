import { Link } from 'react-router-dom';
import { useLanguage } from '@/context/LanguageContext';
import './schedule-switch.css';

/** The admin's one Jadual, read two ways: the list of events and the month calendar. */
export default function ScheduleSwitch({ current }: { current: 'list' | 'month' }) {
  const { t } = useLanguage();
  return (
    <nav className="schedule-switch" aria-label={t('admin_schedule_views')}>
      <Link to="/admin?view=schedule" replace aria-current={current === 'list' ? 'page' : undefined}>{t('admin_schedule_list')}</Link>
      <Link to="/calendar" replace aria-current={current === 'month' ? 'page' : undefined}>{t('admin_schedule_month')}</Link>
    </nav>
  );
}
