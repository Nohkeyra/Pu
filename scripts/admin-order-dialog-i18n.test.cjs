const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/**
 * The admin order dialog once showed "MENU DETAILS :" and "PREPARATION TYPE :"
 * in English capitals (and BM mode showed English) while other fields went through LanguageContext.
 * Every label in its field list goes through t(), and the keys exist in both
 * languages.
 */
const root = path.resolve(__dirname, '..');
const dialog = fs.readFileSync(path.join(root, 'src/components/admin/OrderDetailModal.tsx'), 'utf8');
const language = fs.readFileSync(path.join(root, 'src/context/LanguageContext.tsx'), 'utf8');

test('admin order dialog field labels are translated', () => {
  const untranslated = [...dialog.matchAll(/label:\s*([^,\n]+)/g)].map((m) => m[1].trim()).filter((label) => !label.startsWith('t('));
  assert.deepEqual(untranslated, [], `labels not using t(): ${untranslated.join(' | ')}`);
  const keys = [
    'admin_menu_details', 'admin_serving_style', 'admin_serving_style_buffet', 'admin_serving_style_meal_box',
    'admin_field_submitted', 'admin_field_client', 'admin_field_company_code', 'admin_field_department',
    'admin_field_attn', 'admin_field_contact_person', 'admin_field_contact_number', 'admin_field_email', 'admin_field_notes',
  ];
  for (const key of keys) {
    assert.match(dialog, new RegExp(`t\\('${key}'\\)`), `${key} is used`);
    assert.match(language, new RegExp(`${key}: \\{ en: '[^']+', bm: '[^']+' \\}`), `${key} has en and bm`);
  }
});
