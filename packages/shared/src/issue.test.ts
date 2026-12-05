import { describe as d2, expect as e2, it as i2 } from 'vitest';
import { hundredths, issueProblems as ip, parseTimesheet, timesheetTotal } from './issue';

d2('timesheets', () => {
  i2('adds hours exactly', () => {
    e2(hundredths('42.5')).toBe(4250);
    e2(timesheetTotal(['8', '7.5', '0.25'])).toBe(1575);
  });
  i2('parses pasted Excel rows in several date formats', () => {
    const r = parseTimesheet(
      'Date\tHours\tNote\n2026-11-02\t8\tAPI work\n03/11/2026\t7,5\nbad\t8\n04-11-2026;9;Release, deploy',
    );
    e2(r.rows).toEqual([
      { workDate: '2026-11-02', hours: '8', note: 'API work' },
      { workDate: '2026-11-03', hours: '7.5', note: null },
      { workDate: '2026-11-04', hours: '9', note: 'Release, deploy' },
    ]);
    e2(r.errors).toHaveLength(1);
  });
  i2('blocks issue when the timesheet total differs from the quantity', () => {
    const base = { clientId: 'c', currency: 'INR', bankAccountId: 'b', issueDate: '2026-12-01', total: 1 };
    e2(
      ip({
        ...base,
        lines: [{ title: 'Dev', sacCode: '998313', quantity: '16', timesheetHours: ['8', '8'] }],
      }).problems,
    ).toEqual([]);
    e2(
      ip({
        ...base,
        lines: [{ title: 'Dev', sacCode: '998313', quantity: '17', timesheetHours: ['8', '8'] }],
      }).problems[0]?.field,
    ).toBe('lines.0.timesheet');
  });
});
