import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { orderMealKeys, orderMenuGroups } from '@/lib/customerOrderDetails';
import type { Order } from '@/types';
import './order-details.css';

/** The parts of an order's details that the customer's and the admin's screens share. */
export function OrderDetailsSection({ title, aside, className = '', children }: { title: string; aside?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <section className={`order-details-section ${className}`}>
      <div className="order-details-section-head">
        <h3>{title}</h3>
        {aside && <span>{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** A section folded down to its heading and one short fact; a tap opens the rest. */
export function OrderDetailsFold({ title, aside, children }: { title: string; aside: ReactNode; children: ReactNode }) {
  return (
    <details className="order-details-section order-details-fold">
      <summary>
        <h3>{title}</h3>
        <span>{aside}</span>
        <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
      </summary>
      {children}
    </details>
  );
}

export function OrderDetailsRows({ rows }: { rows: Array<{ label: string; value: ReactNode }> }) {
  return (
    <dl className="order-details-rows">
      {rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
    </dl>
  );
}

/** The menu by meal, one dish to a line. */
export function OrderDetailsMenu({ order }: { order: Order }) {
  const { t } = useLanguage();
  const groups = orderMenuGroups(order);
  const shown = new Set(groups.map((group) => group.key));
  const mealsWithoutDishes = orderMealKeys(order).filter((meal) => !shown.has(meal));
  return (
    <OrderDetailsSection title={t('order_details_menu')} aside={mealsWithoutDishes.map((meal) => t(`order_details_menu_${meal}`)).join(', ')}>
      {groups.length === 0 && <p className="order-details-muted">{t('order_details_no_menu')}</p>}
      {groups.map((group) => (
        <div key={group.key} className="order-details-group">
          <h4>
            {t(`order_details_menu_${group.key}`)}
            {group.pax !== null && <span> · {group.pax} {t('order_details_people')}</span>}
          </h4>
          <ul>{group.items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}</ul>
        </div>
      ))}
    </OrderDetailsSection>
  );
}
