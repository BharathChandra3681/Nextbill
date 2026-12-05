import type { ComponentType } from 'react';
import { CompanySettings } from './CompanySettings';
import { BankSettings } from './BankSettings';
import { NumberingSettings } from './NumberingSettings';
import { CurrencySettings } from './CurrencySettings';
import { TaxSettings } from './TaxSettings';
import { LookSettings } from './LookSettings';
import { SecuritySettings } from './SecuritySettings';
import { EmailSettings, ReminderSettings, TemplateSettings } from './EmailSettings';
import { BackupSettings } from './BackupSettings';

export const settingsSections: Array<{ path: string; label: string; Component: ComponentType }> = [
  { path: 'company', label: 'Company', Component: CompanySettings },
  { path: 'banks', label: 'Bank accounts', Component: BankSettings },
  { path: 'numbering', label: 'Numbering', Component: NumberingSettings },
  { path: 'currencies', label: 'Currencies', Component: CurrencySettings },
  { path: 'tax', label: 'Tax', Component: TaxSettings },
  { path: 'email', label: 'Email', Component: EmailSettings },
  { path: 'templates', label: 'Email templates', Component: TemplateSettings },
  { path: 'reminders', label: 'Reminders', Component: ReminderSettings },
  { path: 'look', label: 'Invoice look', Component: LookSettings },
  { path: 'security', label: 'Security', Component: SecuritySettings },
  { path: 'backup', label: 'Backup', Component: BackupSettings },
];
